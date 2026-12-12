import {
  ModerateListingSchema,
  ReviewBoostRequestSchema,
  ReviewSubscriptionRequestSchema,
  UpdateLandlordPlanSchema,
  UuidSchema
} from "@rentready/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { EnvBindings } from "../app.js";
import { logSecurityEvent, mapSafeDbError, type SecurityVariables } from "../lib/security.js";
import { type AuthVariables, requireAuth } from "../lib/supabase.js";
import { warmApplinkRelay } from "../modules/notifications/applink.js";

/**
 * 100% RLS-Safe Platform Operations Admin Routes (ZERO service_role used).
 * Every route requires a valid Supabase user JWT forwarded to PostgreSQL,
 * and every admin RPC enforces `EXISTS (SELECT 1 FROM platform_admins WHERE landlord_id = auth.uid())`.
 */
export function createAdminRoutes(): Hono<{
  Bindings: EnvBindings;
  Variables: AuthVariables & SecurityVariables;
}> {
  const r = new Hono<{ Bindings: EnvBindings; Variables: AuthVariables & SecurityVariables }>();

  r.use("*", requireAuth);

  // Check if current authenticated user is a verified platform admin (gracefully returns false if not)
  r.get("/me", async (c) => {
    const { data, error } = await c.var.supabase
      .from("platform_admins")
      .select("role")
      .eq("landlord_id", c.var.userId)
      .maybeSingle();

    if (error) {
      // Gracefully return false if Migration 008 is not yet applied or access denied
      return c.json({ is_admin: false, role: null });
    }

    return c.json({
      is_admin: Boolean(data?.role),
      role: data?.role ?? null
    });
  });

  // Platform aggregate KPIs + AppLink S1000 health + Fixie monthly quota + live relay check
  r.get("/overview", async (c) => {
    const [rpcRes, relayRes] = await Promise.all([
      c.var.supabase.rpc("get_platform_admin_overview"),
      c.env.APPLINK_RELAY_URL
        ? warmApplinkRelay({
            relayUrl: c.env.APPLINK_RELAY_URL,
            allowInsecureHttpRelay: c.env.ALLOW_INSECURE_LOCAL_RELAY === "true",
            timeoutMs: 6_000
          })
        : Promise.resolve({ ok: false, httpStatus: 0, reason: "not_configured" })
    ]);

    if (rpcRes.error) {
      if (rpcRes.error.code === "42501") {
        logSecurityEvent("warn", "admin_access_denied", {
          request_id: c.var.requestId,
          user_id: c.var.userId,
          path: "/api/admin/overview"
        });
        return c.json({ error: "Platform admin access required" }, 403);
      }
      const mapped = mapSafeDbError(rpcRes.error, "admin_overview", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({
      data: rpcRes.data,
      relay_health: {
        ok: relayRes.ok,
        http_status: relayRes.httpStatus,
        reason: relayRes.reason ?? "ok",
        otp_enabled: c.env.APPLINK_OTP_ENABLED === "true"
      }
    });
  });

  // Sanitized landlord directory & PDPA closure queue (zero raw tenant PII)
  r.get("/landlords", async (c) => {
    const { data, error } = await c.var.supabase.rpc("list_platform_landlords");
    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Platform admin access required" }, 403);
      }
      const mapped = mapSafeDbError(error, "admin_list_landlords", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: data ?? [] });
  });

  // Upgrade / downgrade landlord SaaS plan tier (super_admin only; immutable financial ledger untouched)
  r.patch("/landlords/:id/plan", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid landlord ID" }, 400);
    }

    const bodyParsed = UpdateLandlordPlanSchema.safeParse(await c.req.json().catch(() => null));
    if (!bodyParsed.success) {
      return c.json(
        { error: "Invalid plan tier (expected free, pro, or multi_building)", details: z.flattenError(bodyParsed.error) },
        400
      );
    }

    const { data, error } = await c.var.supabase.rpc("update_landlord_plan_admin", {
      p_target_landlord_id: idParsed.data,
      p_plan_tier: bodyParsed.data.plan_tier,
      p_duration_days: bodyParsed.data.duration_days ?? 30
    });

    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Super admin access required" }, 403);
      }
      if (error.code === "P0002") {
        return c.json({ error: "Landlord not found" }, 404);
      }
      const mapped = mapSafeDbError(error, "admin_update_plan", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    logSecurityEvent("info", "admin_plan_updated", {
      request_id: c.var.requestId,
      actor_id: c.var.userId,
      target_id: idParsed.data,
      plan_tier: bodyParsed.data.plan_tier
    });

    return c.json({ data });
  });

  // Paid 30-Day Subscription Renewal Payment Verification Queue (Admin review)
  r.get("/renewal-requests", async (c) => {
    const { data, error } = await c.var.supabase.rpc("list_subscription_requests_admin");
    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Platform admin access required" }, 403);
      }
      const mapped = mapSafeDbError(error, "admin_list_renewal_requests", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: Array.isArray(data) ? data : [] });
  });

  r.post("/renewal-requests/:id/review", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid renewal request ID" }, 400);
    }

    const bodyParsed = ReviewSubscriptionRequestSchema.safeParse(
      await c.req.json().catch(() => null)
    );
    if (!bodyParsed.success) {
      return c.json({ error: "Decision must be approve or reject" }, 400);
    }

    const { data, error } = await c.var.supabase.rpc("review_subscription_request_admin", {
      p_request_id: idParsed.data,
      p_decision: bodyParsed.data.decision,
      p_admin_note: bodyParsed.data.admin_note ?? null
    });

    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Super admin access required" }, 403);
      }
      if (error.code === "P0002") {
        return c.json({ error: "Renewal request not found" }, 404);
      }
      if (error.code === "P0001") {
        return c.json({ error: "Renewal request has already been reviewed" }, 409);
      }
      const mapped = mapSafeDbError(error, "admin_review_renewal", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    logSecurityEvent("info", "admin_renewal_reviewed", {
      request_id: c.var.requestId,
      actor_id: c.var.userId,
      renewal_request_id: idParsed.data,
      decision: bodyParsed.data.decision
    });

    return c.json({ ok: true, data });
  });

  // Marketplace Featured Boost Verification Queue (Admin review)
  r.get("/boost-requests", async (c) => {
    const { data, error } = await c.var.supabase.rpc("list_boost_requests_admin");
    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Platform admin access required" }, 403);
      }
      const mapped = mapSafeDbError(error, "admin_list_boost_requests", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: Array.isArray(data) ? data : [] });
  });

  r.post("/boost-requests/:id/review", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid boost request ID" }, 400);
    }

    const bodyParsed = ReviewBoostRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!bodyParsed.success) {
      return c.json({ error: "Decision must be approve or reject" }, 400);
    }

    const { data, error } = await c.var.supabase.rpc("review_boost_request_admin", {
      p_request_id: idParsed.data,
      p_decision: bodyParsed.data.decision,
      p_admin_note: bodyParsed.data.admin_note ?? null
    });

    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Super admin access required" }, 403);
      }
      if (error.code === "P0002") {
        return c.json({ error: "Boost request not found" }, 404);
      }
      if (error.code === "23505") {
        return c.json({ error: "Boost request has already been reviewed" }, 409);
      }
      const mapped = mapSafeDbError(error, "admin_review_boost", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    logSecurityEvent("info", "admin_boost_reviewed", {
      request_id: c.var.requestId,
      actor_id: c.var.userId,
      boost_request_id: idParsed.data,
      decision: bodyParsed.data.decision
    });

    return c.json({ ok: true, data });
  });

  // Marketplace Listing Moderation Queue (Platform Admin)
  r.get("/listings", async (c) => {
    const { data, error } = await c.var.supabase.rpc("list_marketplace_listings_admin");
    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Platform admin access required" }, 403);
      }
      const mapped = mapSafeDbError(error, "admin_list_listings", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: Array.isArray(data) ? data : [] });
  });

  r.post("/listings/:id/moderate", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid unit ID" }, 400);
    }

    const bodyParsed = ModerateListingSchema.safeParse(await c.req.json().catch(() => null));
    if (!bodyParsed.success) {
      return c.json({ error: "Valid moderation payload is required" }, 400);
    }

    const { data, error } = await c.var.supabase.rpc("moderate_marketplace_listing_admin", {
      p_unit_id: idParsed.data,
      p_is_listed_public: bodyParsed.data.is_listed_public,
      p_reason: bodyParsed.data.reason ?? null
    });

    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Super admin access required" }, 403);
      }
      if (error.code === "P0002") {
        return c.json({ error: "Listing unit not found" }, 404);
      }
      const mapped = mapSafeDbError(error, "admin_moderate_listing", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({ ok: true, data });
  });

  // Global Platform Audit Log Stream (Platform Admin)
  r.get("/audit", async (c) => {
    const rawLimit = Number(c.req.query("limit") ?? 50);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.trunc(rawLimit))) : 50;
    const { data, error } = await c.var.supabase.rpc("list_platform_audit_admin", {
      p_limit: limit
    });
    if (error) {
      if (error.code === "42501") {
        return c.json({ error: "Platform admin access required" }, 403);
      }
      const mapped = mapSafeDbError(error, "admin_audit", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: Array.isArray(data) ? data : [] });
  });

  return r;
}
