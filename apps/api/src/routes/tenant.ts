import {
  ClaimTenantLinkSchema,
  MarkNotificationReadSchema,
  SubmitTenantMaintenanceSchema,
  SubmitTenantPaymentClaimSchema
} from "@rentready/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { EnvBindings } from "../app.js";
import { createRateLimiter, logSecurityEvent, mapSafeDbError, type SecurityVariables } from "../lib/security.js";
import { type AuthVariables, requireAuth } from "../lib/supabase.js";

/**
 * 100% RLS-Safe Authenticated Tenant & User Portal Routes (ZERO service_role used).
 * Every route forwards the caller's Supabase user JWT to PostgreSQL where
 * auth.uid()-enforced RPCs strictly isolate tenant data from other tenants and landlords.
 */
export function createTenantRoutes(): Hono<{
  Bindings: EnvBindings;
  Variables: AuthVariables & SecurityVariables;
}> {
  const r = new Hono<{ Bindings: EnvBindings; Variables: AuthVariables & SecurityVariables }>();
  r.use("*", requireAuth);

  const linkLimiter = createRateLimiter({
    bucketName: "tenant_link_code",
    maxRequests: 15,
    windowMs: 15 * 60_000,
    keyBy: "user_or_ip"
  });

  const claimLimiter = createRateLimiter({
    bucketName: "tenant_payment_claim",
    maxRequests: 25,
    windowMs: 15 * 60_000,
    keyBy: "user_or_ip"
  });

  // 1. Tenant Portal Home Bundle (auto-links matching unlinked phone records first, then loads scoped data)
  r.get("/home", async (c) => {
    // Best-effort auto-link by verified/profile phone number (ignores gracefully if no match)
    try {
      await c.var.supabase.rpc("auto_link_tenant_by_phone");
    } catch {
      // Ignore transient/unmigrated auto-link failures
    }

    const { data, error } = await c.var.supabase.rpc("get_tenant_portal_home");
    if (error) {
      const mapped = mapSafeDbError(error, "tenant_portal_home", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    return c.json({
      data: {
        tenancies: Array.isArray(payload.tenancies) ? payload.tenancies : [],
        obligations: Array.isArray(payload.obligations) ? payload.obligations : [],
        payments: Array.isArray(payload.payments) ? payload.payments : [],
        claims: Array.isArray(payload.claims) ? payload.claims : [],
        notices: Array.isArray(payload.notices) ? payload.notices : [],
        maintenance: Array.isArray(payload.maintenance) ? payload.maintenance : [],
        applications: Array.isArray(payload.applications) ? payload.applications : [],
        notifications: Array.isArray(payload.notifications) ? payload.notifications : [],
        unread_notifications_count:
          typeof payload.unread_notifications_count === "number"
            ? payload.unread_notifications_count
            : 0
      }
    });
  });

  // 1b. Mark single notification or all unread user notifications as read (auth.uid()-scoped)
  r.post("/notifications/read", async (c) => {
    const rawBody = await c.req.json().catch(() => ({}));
    const parsed = MarkNotificationReadSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      return c.json(
        { error: "Invalid notification_id", details: z.flattenError(parsed.error) },
        400
      );
    }

    const { data, error } = await c.var.supabase.rpc("mark_user_notification_read", {
      p_notification_id: parsed.data.notification_id ?? null
    });

    if (error) {
      const mapped = mapSafeDbError(error, "mark_user_notification_read", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({ ok: true, data });
  });

  // 2. Link Tenant Account via 6-character Landlord Invite Code
  r.post("/link", linkLimiter, async (c) => {
    const parsed = ClaimTenantLinkSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Valid invite code (5-16 letters/numbers) is required", details: z.flattenError(parsed.error) },
        400
      );
    }

    const { data, error } = await c.var.supabase.rpc("claim_tenant_portal_link", {
      p_invite_code: parsed.data.invite_code
    });

    if (error) {
      if (error.code === "P0002") {
        return c.json({ error: "Invite code not found or inactive. Please check with your landlord." }, 404);
      }
      if (error.code === "P0001") {
        return c.json({ error: error.message || "This invite code cannot be linked to this account." }, 409);
      }
      const mapped = mapSafeDbError(error, "tenant_claim_link", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    logSecurityEvent("info", "tenant_portal_linked", {
      request_id: c.var.requestId,
      user_id: c.var.userId
    });

    return c.json({ ok: true, data }, 200);
  });

  // 3. Submit bKash / Nagad / Bank / Cash Payment Proof Claim (Requires Landlord verification; never writes to payments directly)
  r.post("/payment-claims", claimLimiter, async (c) => {
    const parsed = SubmitTenantPaymentClaimSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Valid tenancy, positive amount, payment method, TrxID, and idempotency_key are required", details: z.flattenError(parsed.error) },
        400
      );
    }

    const { data, error } = await c.var.supabase.rpc("submit_tenant_payment_claim", {
      p_tenancy_id: parsed.data.tenancy_id,
      p_amount_paisa: parsed.data.amount_paisa,
      p_payment_method: parsed.data.payment_method,
      p_reference_no: parsed.data.reference_no,
      p_idempotency_key: parsed.data.idempotency_key,
      p_obligation_id: parsed.data.obligation_id ?? null,
      p_note: parsed.data.note ?? null
    });

    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "You do not have an active tenancy matching this request." }, 403);
      }
      const mapped = mapSafeDbError(error, "submit_tenant_payment_claim", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const replay = Boolean((data as { idempotent_replay?: boolean } | null)?.idempotent_replay);
    return c.json({ ok: true, data }, replay ? 200 : 201);
  });

  // 4. Submit Maintenance Repair Ticket from Tenant Portal
  r.post("/maintenance", async (c) => {
    const parsed = SubmitTenantMaintenanceSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Valid tenancy, title, and description are required", details: z.flattenError(parsed.error) },
        400
      );
    }

    const { data, error } = await c.var.supabase.rpc("submit_tenant_maintenance_request", {
      p_tenancy_id: parsed.data.tenancy_id,
      p_title: parsed.data.title,
      p_description: parsed.data.description,
      p_priority: parsed.data.priority
    });

    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "You do not have an active tenancy matching this request." }, 403);
      }
      const mapped = mapSafeDbError(error, "submit_tenant_maintenance", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({ ok: true, data }, 201);
  });

  return r;
}
