import {
  ActivateSubscriptionSchema,
  AddMaintenanceNoteSchema,
  BOOST_CATALOG,
  CheckPaymentWarningsSchema,
  CreateBuildingNoticeSchema,
  CreateDepositSchema,
  CreateExpenseRequestSchema,
  CreateMaintenanceSchema,
  CreatePropertySchema,
  CreateTenancySchema,
  CreateTenantSchema,
  CreateUnitSchema,
  DecideLeaseRequestSchema,
  EndTenancySchema,
  evaluateSubscriptionStatus,
  FREE_PLAN_MAX_UNITS,
  GenerateObligationsSchema,
  isBanglalinkPrefix,
  normalizeBdPhone,
  PLAN_CATALOG,
  RecordPaymentRequestSchema,
  RequestAccountClosureSchema,
  RequestOtpSchema,
  ReversePaymentRequestSchema,
  ReviewTenantPaymentClaimSchema,
  SendSmsRequestSchema,
  SubmitBoostRequestSchema,
  SubmitSubscriptionRenewalSchema,
  UpdateDepositSchema,
  UpdateObligationUtilitySchema,
  UpdateProfileSchema,
  UpdatePropertySchema,
  UpdateTenantSchema,
  UpdateUnitSchema,
  UuidSchema,
  VerifyNidSchema,
  VerifyOtpSchema
} from "@rentready/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { EnvBindings } from "../app.js";
import {
  createRateLimiter,
  logSecurityEvent,
  mapSafeDbError,
  MAX_IMAGE_BYTES,
  runWithPgrst201Fallback,
  validateImageUpload
} from "../lib/security.js";
import {
  type AuthVariables,
  getCurrentDhakaBillingMonth,
  getCurrentDhakaDate,
  requireAuth
} from "../lib/supabase.js";
import {
  buildAnnualTaxReport,
  buildMonthlyOwnerReport,
  buildOverdueReminderQueue,
  detectPaymentWarnings,
  type ExistingPaymentSnapshot,
  getMonthDateRange
} from "../modules/finance/reconciliation.js";
import {
  buildRentReminderSms,
  requestApplinkOtpViaRelay,
  verifyApplinkOtpViaRelay
} from "../modules/notifications/applink.js";
import {
  dispatchConfirmedPaymentReceiptSms,
  type PaymentReceiptSmsOutcome
} from "../modules/notifications/receiptDispatch.js";
import { dispatchRoutedSms } from "../modules/notifications/router.js";

export interface DomainRouteOptions {
  smsRateLimitMax?: number;
}

export function createDomainRoutes(
  options: DomainRouteOptions = {}
): Hono<{ Bindings: EnvBindings; Variables: AuthVariables }> {
  const r = new Hono<{ Bindings: EnvBindings; Variables: AuthVariables }>();
  r.use("*", requireAuth);

  const smsRateLimiter = createRateLimiter({
    bucketName: "sms_send",
    maxRequests: options.smsRateLimitMax ?? 20,
    windowMs: 15 * 60_000,
    keyBy: "user_or_ip"
  });

  const otpRateLimiter = createRateLimiter({
    bucketName: "otp_verify",
    maxRequests: 3,
    windowMs: 15 * 60_000,
    keyBy: "user_or_ip"
  });

  const mediaUploadRateLimiter = createRateLimiter({
    bucketName: "media_upload",
    maxRequests: 30,
    windowMs: 15 * 60_000,
    keyBy: "user_or_ip"
  });

  // 0. User Profile + Role + Payout Details + Computed Subscription Lifecycle (RLS: id = auth.uid())
  r.get("/profile", async (c) => {
    const [profileRes, unitCountRes] = await Promise.all([
      c.var.supabase
        .from("profiles")
        .select(
          "id, full_name, phone_e164, preferred_lang, account_role, payout_bkash, payout_nagad, payout_bank_details, phone_verified_at, plan_tier, trial_used_at, subscription_started_at, subscription_expires_at, nid_status, nid_last4, nid_verified_at, account_status, closure_requested_at, created_at, updated_at"
        )
        .eq("id", c.var.userId)
        .maybeSingle(),
      c.var.supabase.from("units").select("id", { count: "exact", head: true })
    ]);

    if (profileRes.error) {
      const mapped = mapSafeDbError(profileRes.error, "get_profile", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const row = profileRes.data ?? {
      id: c.var.userId,
      full_name: "",
      phone_e164: null,
      preferred_lang: "bn",
      account_role: "landlord",
      payout_bkash: null,
      payout_nagad: null,
      payout_bank_details: null,
      phone_verified_at: null,
      plan_tier: "free",
      trial_used_at: null,
      subscription_started_at: null,
      subscription_expires_at: null,
      nid_status: "unverified",
      nid_last4: null,
      nid_verified_at: null,
      account_status: "active",
      closure_requested_at: null
    };

    const subscription = evaluateSubscriptionStatus({
      planTier: row.plan_tier,
      subscriptionStartedAt: row.subscription_started_at,
      subscriptionExpiresAt: row.subscription_expires_at,
      trialUsedAt: row.trial_used_at,
      unitCount: unitCountRes.count ?? 0
    });

    return c.json({
      data: {
        ...row,
        subscription
      }
    });
  });

  // 0b. Strict One-Time 30-Day Pro Free Trial (Enforced atomically in PostgreSQL; cannot be replayed)
  r.post("/subscription/trial", async (c) => {
    const { data, error } = await c.var.supabase.rpc("start_free_trial_subscription");
    if (error) {
      if (error.code === "P0001") {
        return c.json(
          { error: "Your one-time 30-day free trial has already been used. Submit a bKash/Nagad renewal request to continue on Pro." },
          409
        );
      }
      const mapped = mapSafeDbError(error, "start_free_trial", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const unitCountRes = await c.var.supabase
      .from("units")
      .select("id", { count: "exact", head: true });
    const rpcData = data as {
      plan_tier?: string;
      trial_used_at?: string | null;
      subscription_started_at?: string | null;
      subscription_expires_at?: string | null;
    } | null;

    const subscription = evaluateSubscriptionStatus({
      planTier: rpcData?.plan_tier ?? "pro",
      subscriptionStartedAt: rpcData?.subscription_started_at ?? null,
      subscriptionExpiresAt: rpcData?.subscription_expires_at ?? null,
      trialUsedAt: rpcData?.trial_used_at ?? new Date().toISOString(),
      unitCount: unitCountRes.count ?? 0
    });

    return c.json({ data: rpcData, subscription }, 200);
  });

  // 0c. Paid 30-Day Subscription Renewal Payment Request Queue (Landlord submits TrxID -> Admin Ops verifies & approves)
  r.get("/subscription/renewal-requests", async (c) => {
    const { data, error } = await c.var.supabase
      .from("subscription_payment_requests")
      .select("id, plan_tier, duration_days, amount_paisa, payment_method, reference_no, status, admin_note, created_at, reviewed_at")
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      const mapped = mapSafeDbError(error, "list_renewal_requests", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: data ?? [] });
  });

  r.post("/subscription/renewal-requests", async (c) => {
    const parsed = SubmitSubscriptionRenewalSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Valid plan, payment method, and TrxID (min 4 chars) are required", details: z.flattenError(parsed.error) },
        400
      );
    }

    // Price is strictly derived server-side from PLAN_CATALOG (client cannot spoof amount)
    const expectedAmountPaisa = PLAN_CATALOG[parsed.data.plan_tier].pricePaisaPer30Days;

    const { data, error } = await c.var.supabase
      .from("subscription_payment_requests")
      .insert({
        landlord_id: c.var.userId,
        plan_tier: parsed.data.plan_tier,
        duration_days: 30,
        amount_paisa: expectedAmountPaisa,
        payment_method: parsed.data.payment_method,
        reference_no: parsed.data.reference_no,
        status: "pending"
      })
      .select("id, plan_tier, duration_days, amount_paisa, payment_method, reference_no, status, created_at")
      .single();

    if (error) {
      const mapped = mapSafeDbError(error, "submit_renewal_request", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "subscription_payment_request",
      entity_id: data.id,
      action: "submit_subscription_renewal",
      source: "ui",
      after_data: {
        plan_tier: data.plan_tier,
        amount_paisa: data.amount_paisa,
        payment_method: data.payment_method,
        reference_no: data.reference_no
      }
    });

    return c.json({ ok: true, data }, 201);
  });

  // Legacy endpoint locked to prevent unpaid self-upgrades
  r.post("/subscription/activate", async (c) => {
    const parsed = ActivateSubscriptionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid subscription payload" }, 400);
    }
    return c.json(
      {
        error:
          "Paid plan upgrades require a verified payment TrxID via /api/subscription/renewal-requests, or start your 1-time 30-day free trial via /api/subscription/trial."
      },
      403
    );
  });

  r.patch("/profile", async (c) => {
    const parsed = UpdateProfileSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid profile payload", details: z.flattenError(parsed.error) }, 400);
    }

    let phoneE164: string | null | undefined;
    if (parsed.data.phone !== undefined) {
      const trimmedPhone = parsed.data.phone.trim();
      if (!trimmedPhone) {
        phoneE164 = null;
      } else {
        try {
          phoneE164 = normalizeBdPhone(trimmedPhone);
        } catch {
          return c.json(
            { error: "Invalid Bangladesh mobile number (expected 01XXXXXXXXX or +8801XXXXXXXXX)" },
            400
          );
        }
      }
    }

    const updatePayload: Record<string, unknown> = {
      full_name: parsed.data.full_name
    };
    let phoneChanged = false;
    if (phoneE164 !== undefined) {
      const { data: existingProfile } = await c.var.supabase
        .from("profiles")
        .select("phone_e164")
        .eq("id", c.var.userId)
        .maybeSingle();
      if ((existingProfile?.phone_e164 ?? null) !== phoneE164) {
        phoneChanged = true;
        updatePayload.phone_verified_at = null;
        updatePayload.applink_subscriber_id = null;
      }
      updatePayload.phone_e164 = phoneE164;
    }
    if (parsed.data.preferred_lang !== undefined) {
      updatePayload.preferred_lang = parsed.data.preferred_lang;
    }
    if (parsed.data.account_role !== undefined) {
      updatePayload.account_role = parsed.data.account_role;
    }
    if (parsed.data.payout_bkash !== undefined) {
      const cleanBkash = (parsed.data.payout_bkash ?? "").trim();
      updatePayload.payout_bkash = cleanBkash ? cleanBkash : null;
    }
    if (parsed.data.payout_nagad !== undefined) {
      const cleanNagad = (parsed.data.payout_nagad ?? "").trim();
      updatePayload.payout_nagad = cleanNagad ? cleanNagad : null;
    }
    if (parsed.data.payout_bank_details !== undefined) {
      const cleanBank = (parsed.data.payout_bank_details ?? "").trim();
      updatePayload.payout_bank_details = cleanBank ? cleanBank : null;
    }

    const { data, error } = await c.var.supabase
      .from("profiles")
      .update(updatePayload)
      .eq("id", c.var.userId)
      .select(
        "id, full_name, phone_e164, preferred_lang, account_role, payout_bkash, payout_nagad, payout_bank_details, phone_verified_at, updated_at"
      )
      .single();

    if (error) {
      const mapped = mapSafeDbError(error, "update_profile", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "profile",
      entity_id: c.var.userId,
      action: "update_profile",
      source: "ui",
      after_data: {
        full_name: data.full_name,
        preferred_lang: data.preferred_lang,
        phone_verification_reset: phoneChanged
      }
    });

    return c.json({ data });
  });

  // 1. Dashboard Summary (100% DB-computed + pending action counters)
  r.get("/dashboard", async (c) => {
    const supabase = c.var.supabase;
    const [summaryRes, overdueRes, paymentsRes, maintRes, claimsCountRes, leaseReqCountRes] =
      await Promise.all([
        supabase.from("v_dashboard_summary").select("*").maybeSingle(),
        supabase
          .from("v_obligation_balances")
          .select("*")
          .eq("obligation_status", "open")
          .gt("outstanding_paisa", 0)
          .order("due_date", { ascending: true })
          .limit(10),
        runWithPgrst201Fallback(
          () =>
            supabase
              .from("payments")
              .select("id, amount_paisa, payment_method, paid_at, is_reversal, notes, tenant_id, tenants(full_name)")
              .order("paid_at", { ascending: false })
              .limit(10),
          () =>
            supabase
              .from("payments")
              .select(
                "id, amount_paisa, payment_method, paid_at, is_reversal, notes, tenant_id, tenants!fk_payments_tenant_landlord(full_name)"
              )
              .order("paid_at", { ascending: false })
              .limit(10)
        ),
        supabase
          .from("maintenance_requests")
          .select("id, title, priority, status, created_at, units(unit_code)")
          .in("status", ["open", "in_progress"])
          .order("created_at", { ascending: false })
          .limit(10),
        supabase
          .from("tenant_payment_claims")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        supabase
          .from("lease_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
      ]);

    if (summaryRes.error) {
      const mapped = mapSafeDbError(summaryRes.error, "dashboard_summary", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({
      summary: summaryRes.data,
      overdue_obligations: overdueRes.data ?? [],
      recent_payments: paymentsRes.data ?? [],
      open_maintenance: maintRes.data ?? [],
      pending_claims_count: claimsCountRes.error ? 0 : (claimsCountRes.count ?? 0),
      pending_lease_requests_count: leaseReqCountRes.error ? 0 : (leaseReqCountRes.count ?? 0)
    });
  });

  // 2. Properties
  r.get("/properties", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("properties")
          .select("*, buildings(id, name)")
          .eq("is_archived", false)
          .order("created_at", { ascending: false }),
      () =>
        c.var.supabase
          .from("properties")
          .select("*, buildings!fk_buildings_property_landlord(id, name)")
          .eq("is_archived", false)
          .order("created_at", { ascending: false })
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_properties", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/properties", async (c) => {
    const parsed = CreatePropertySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid property payload", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    const { data: prop, error } = await supabase
      .from("properties")
      .insert({ ...parsed.data, landlord_id: c.var.userId })
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "create_property", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    // Auto-create default "Main Building" for streamlined MVP UX
    const { data: bldg } = await supabase
      .from("buildings")
      .insert({ landlord_id: c.var.userId, property_id: prop.id, name: "Main Building" })
      .select()
      .single();

    return c.json({ data: { ...prop, default_building_id: bldg?.id ?? null } }, 201);
  });

  r.patch("/properties/:id", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid property ID" }, 400);

    const parsed = UpdatePropertySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid property update payload", details: z.flattenError(parsed.error) }, 400);
    }

    const { data, error } = await c.var.supabase
      .from("properties")
      .update(parsed.data)
      .eq("id", idParsed.data)
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "update_property", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "property",
      entity_id: data.id,
      action: parsed.data.is_archived ? "archive_property" : "update_property",
      source: "ui",
      after_data: parsed.data
    });

    return c.json({ data });
  });

  // 3. Units
  r.get("/units", async (c) => {
    const propertyId = c.req.query("property_id");
    if (propertyId !== undefined && !UuidSchema.safeParse(propertyId).success) {
      return c.json({ error: "Invalid property_id query parameter" }, 400);
    }

    const { data, error } = await runWithPgrst201Fallback(
      () => {
        let query = c.var.supabase
          .from("units")
          .select("*, properties(name)")
          .order("unit_code", { ascending: true });
        if (propertyId) query = query.eq("property_id", propertyId);
        return query;
      },
      () => {
        let query = c.var.supabase
          .from("units")
          .select("*, properties!fk_units_property_landlord(name)")
          .order("unit_code", { ascending: true });
        if (propertyId) query = query.eq("property_id", propertyId);
        return query;
      }
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_units", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/units", async (c) => {
    const parsed = CreateUnitSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid unit payload", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    // Enforce Free Plan (1–2 flats) & time-based 30-day Pro subscription cap deterministically
    const [profileSubRes, unitCountRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("plan_tier, subscription_started_at, subscription_expires_at")
        .eq("id", c.var.userId)
        .maybeSingle(),
      supabase.from("units").select("id", { count: "exact", head: true })
    ]);

    const sub = evaluateSubscriptionStatus({
      planTier: profileSubRes.data?.plan_tier ?? "free",
      subscriptionStartedAt: profileSubRes.data?.subscription_started_at ?? null,
      subscriptionExpiresAt: profileSubRes.data?.subscription_expires_at ?? null,
      unitCount: unitCountRes.count ?? 0
    });

    if (!sub.can_add_unit) {
      const errorMsg =
        sub.status === "expired"
          ? "Your 30-day Pro subscription has expired. Renew your plan to add more flats."
          : sub.effective_tier === "free"
            ? `Free Plan is limited to ${FREE_PLAN_MAX_UNITS} flats. Upgrade to the 30-day Pro Plan (৳350/30 days) to manage 3 or more flats.`
            : `Your current plan limit of ${sub.unit_limit} flats has been reached. Upgrade to Multi-Building for unlimited flats.`;
      return c.json(
        {
          error: errorMsg,
          code: "PLAN_LIMIT_REACHED",
          subscription: sub
        },
        403
      );
    }

    // Explicitly verify caller owns the target property
    const { data: ownedProp } = await supabase
      .from("properties")
      .select("id")
      .eq("id", parsed.data.property_id)
      .maybeSingle();
    if (!ownedProp) {
      return c.json({ error: "Property not found or access denied" }, 404);
    }

    const { data: bldg } = await supabase
      .from("buildings")
      .select("id")
      .eq("property_id", parsed.data.property_id)
      .limit(1)
      .maybeSingle();

    let buildingId = bldg?.id;
    if (!buildingId) {
      const { data: createdBldg, error: bErr } = await supabase
        .from("buildings")
        .insert({ landlord_id: c.var.userId, property_id: parsed.data.property_id, name: "Main Building" })
        .select("id")
        .single();
      if (bErr) {
        const mapped = mapSafeDbError(bErr, "create_default_building", c.var.requestId);
        return c.json({ error: mapped.message }, mapped.status);
      }
      buildingId = createdBldg.id;
    }

    const { data, error } = await supabase
      .from("units")
      .insert({
        landlord_id: c.var.userId,
        property_id: parsed.data.property_id,
        building_id: buildingId,
        unit_code: parsed.data.unit_code,
        floor_label: parsed.data.floor_label,
        size_sqft: parsed.data.size_sqft,
        default_rent_paisa: parsed.data.default_rent_paisa
      })
      .select()
      .single();

    if (error) {
      const mapped = mapSafeDbError(error, "create_unit", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data }, 201);
  });

  r.patch("/units/:id", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid unit ID" }, 400);

    const parsed = UpdateUnitSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid unit update payload", details: z.flattenError(parsed.error) }, 400);
    }

    const { data, error } = await c.var.supabase
      .from("units")
      .update(parsed.data)
      .eq("id", idParsed.data)
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "update_unit", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "unit",
      entity_id: data.id,
      action: "update_unit",
      source: "ui",
      after_data: parsed.data
    });

    return c.json({ data });
  });

  // 4. Tenants
  r.get("/tenants", async (c) => {
    const { data, error } = await c.var.supabase
      .from("tenants")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      const mapped = mapSafeDbError(error, "list_tenants", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({
      data: (data ?? []).map((t) => {
        const { nid_hash: _omitHash, ...safeTenant } = t as Record<string, unknown>;
        return {
          ...safeTenant,
          is_banglalink: isBanglalinkPrefix(String(t.phone_e164 ?? ""))
        };
      })
    });
  });

  r.post("/tenants", async (c) => {
    const parsed = CreateTenantSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid tenant payload", details: z.flattenError(parsed.error) }, 400);
    }

    let phoneE164: string;
    try {
      phoneE164 = normalizeBdPhone(parsed.data.phone);
    } catch {
      return c.json({ error: "Invalid Bangladesh mobile number (expected 01XXXXXXXXX or +8801XXXXXXXXX)" }, 400);
    }

    const { data, error } = await c.var.supabase
      .from("tenants")
      .insert({
        landlord_id: c.var.userId,
        full_name: parsed.data.full_name,
        phone_e164: phoneE164,
        email: parsed.data.email || null,
        notes: parsed.data.notes || null
      })
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "create_tenant", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: { ...data, is_banglalink: isBanglalinkPrefix(phoneE164) } }, 201);
  });

  r.patch("/tenants/:id", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid tenant ID" }, 400);

    const parsed = UpdateTenantSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid tenant update payload", details: z.flattenError(parsed.error) }, 400);
    }

    const updatePayload: Record<string, unknown> = {};
    if (parsed.data.full_name !== undefined) updatePayload.full_name = parsed.data.full_name;
    if (parsed.data.email !== undefined) updatePayload.email = parsed.data.email || null;
    if (parsed.data.notes !== undefined) updatePayload.notes = parsed.data.notes || null;
    if (parsed.data.is_active !== undefined) updatePayload.is_active = parsed.data.is_active;
    if (parsed.data.applink_subscriber_id !== undefined) {
      const cleanedSub = parsed.data.applink_subscriber_id?.trim() || null;
      updatePayload.applink_subscriber_id = cleanedSub;
      updatePayload.applink_verified_at = cleanedSub ? new Date().toISOString() : null;
    }
    if (parsed.data.phone !== undefined) {
      try {
        updatePayload.phone_e164 = normalizeBdPhone(parsed.data.phone);
      } catch {
        return c.json({ error: "Invalid Bangladesh mobile number (expected 01XXXXXXXXX or +8801XXXXXXXXX)" }, 400);
      }
    }

    const { data, error } = await c.var.supabase
      .from("tenants")
      .update(updatePayload)
      .eq("id", idParsed.data)
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "update_tenant", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "tenant",
      entity_id: data.id,
      action: "update_tenant",
      source: "ui",
      after_data: updatePayload
    });

    return c.json({ data: { ...data, is_banglalink: isBanglalinkPrefix(data.phone_e164) } });
  });

  // 5. Tenancies
  r.get("/tenancies", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("tenancies")
          .select("*, tenants(full_name, phone_e164), units(unit_code, property_id, properties(name))")
          .order("created_at", { ascending: false }),
      () =>
        c.var.supabase
          .from("tenancies")
          .select(
            "*, tenants!fk_tenancies_tenant_landlord(full_name, phone_e164), units!fk_tenancies_unit_landlord(unit_code, property_id, properties!fk_units_property_landlord(name))"
          )
          .order("created_at", { ascending: false })
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_tenancies", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/tenancies", async (c) => {
    const parsed = CreateTenancySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid tenancy payload", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    // Verify caller owns both unit and tenant
    const [unitRes, tenantRes] = await Promise.all([
      supabase.from("units").select("id").eq("id", parsed.data.unit_id).maybeSingle(),
      supabase.from("tenants").select("id").eq("id", parsed.data.tenant_id).maybeSingle()
    ]);
    if (!unitRes.data || !tenantRes.data) {
      return c.json({ error: "Unit or tenant not found or access denied" }, 404);
    }

    const { data, error } = await supabase
      .from("tenancies")
      .insert({ ...parsed.data, landlord_id: c.var.userId, status: "active" })
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "create_tenancy", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("units").update({ status: "occupied" }).eq("id", parsed.data.unit_id);
    return c.json({ data }, 201);
  });

  r.patch("/tenancies/:id/end", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid tenancy ID" }, 400);

    const parsed = EndTenancySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Valid move-out end_date (YYYY-MM-DD) is required", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    const { data: existing, error: fetchErr } = await supabase
      .from("tenancies")
      .select("id, unit_id, tenant_id, start_date, status")
      .eq("id", idParsed.data)
      .maybeSingle();
    if (fetchErr) {
      const mapped = mapSafeDbError(fetchErr, "get_tenancy_for_end", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (!existing) return c.json({ error: "Tenancy not found or access denied" }, 404);
    if (existing.status === "ended") {
      return c.json({ error: "This tenancy has already ended" }, 409);
    }
    if (parsed.data.end_date < existing.start_date) {
      return c.json({ error: "Move-out date cannot be earlier than lease start date" }, 400);
    }

    const { data, error } = await supabase
      .from("tenancies")
      .update({ status: "ended", end_date: parsed.data.end_date })
      .eq("id", idParsed.data)
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "end_tenancy", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("units").update({ status: "vacant" }).eq("id", existing.unit_id);

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "tenancy",
      entity_id: data.id,
      action: "end_tenancy",
      source: "ui",
      before_data: { status: existing.status, unit_id: existing.unit_id },
      after_data: { status: "ended", end_date: parsed.data.end_date, unit_id: existing.unit_id }
    });

    return c.json({ data });
  });

  // 6. Rent Obligations
  r.get("/obligations", async (c) => {
    const { data, error } = await c.var.supabase
      .from("v_obligation_balances")
      .select("*")
      .order("billing_month", { ascending: false });
    if (error) {
      const mapped = mapSafeDbError(error, "list_obligations", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/obligations/generate", async (c) => {
    const rawBody = await c.req.json().catch(() => ({}));
    const parsed = GenerateObligationsSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      return c.json({ error: "Invalid billing_month format (expected YYYY-MM)", details: z.flattenError(parsed.error) }, 400);
    }

    const billingMonth = parsed.data.billing_month
      ? `${parsed.data.billing_month.slice(0, 7)}-01`
      : getCurrentDhakaBillingMonth();

    const { data, error } = await c.var.supabase.rpc("generate_monthly_obligations", {
      p_billing_month: billingMonth
    });
    if (error) {
      const mapped = mapSafeDbError(error, "generate_obligations", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ billing_month: billingMonth, generated_count: data });
  });

  // Update utility/service charges on an open rent obligation (Postgres recomputes amount_due_paisa)
  r.patch("/obligations/:id/utility", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid obligation ID" }, 400);
    }

    const parsed = UpdateObligationUtilitySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Invalid utility charge amount", details: z.flattenError(parsed.error) },
        400
      );
    }

    const supabase = c.var.supabase;
    const { data: beforeRow, error: beforeErr } = await supabase
      .from("rent_obligations")
      .select("id, utility_charges_paisa, base_rent_paisa, amount_due_paisa, status")
      .eq("id", idParsed.data)
      .maybeSingle();

    if (beforeErr) {
      const mapped = mapSafeDbError(beforeErr, "get_obligation_utility", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (!beforeRow) {
      return c.json({ error: "Rent bill not found or access denied" }, 404);
    }
    if (beforeRow.status !== "open") {
      return c.json({ error: "Cannot adjust utility charges on a voided bill" }, 409);
    }

    const { data: updated, error: updErr } = await supabase
      .from("rent_obligations")
      .update({ utility_charges_paisa: parsed.data.utility_charges_paisa })
      .eq("id", idParsed.data)
      .select("id, base_rent_paisa, utility_charges_paisa, amount_due_paisa, status")
      .single();

    if (updErr) {
      const mapped = mapSafeDbError(updErr, "update_obligation_utility", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "rent_obligation",
      entity_id: updated.id,
      action: "update_utility_charge",
      source: "ui",
      before_data: {
        utility_charges_paisa: beforeRow.utility_charges_paisa,
        amount_due_paisa: beforeRow.amount_due_paisa
      },
      after_data: {
        utility_charges_paisa: updated.utility_charges_paisa,
        amount_due_paisa: updated.amount_due_paisa
      }
    });

    return c.json({ data: updated });
  });

  // 7. Payments, Pre-Confirmation Reconciliation Checks & Immutable Reversals
  r.get("/payments", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("payments")
          .select(
            "*, tenants(full_name, phone_e164), tenancies(units(unit_code, property_id, properties(name, address))), payment_allocations(amount_paisa, rent_obligations(billing_month))"
          )
          .order("paid_at", { ascending: false })
          .limit(200),
      () =>
        c.var.supabase
          .from("payments")
          .select(
            "*, tenants!fk_payments_tenant_landlord(full_name, phone_e164), tenancies!fk_payments_tenancy_landlord(units!fk_tenancies_unit_landlord(unit_code, property_id, properties!fk_units_property_landlord(name, address))), payment_allocations!fk_allocations_payment_landlord(amount_paisa, rent_obligations!fk_allocations_obligation_landlord(billing_month))"
          )
          .order("paid_at", { ascending: false })
          .limit(200)
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_payments", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  // Pre-confirmation deterministic check for duplicate references, 48h duplicates & amount mismatches
  r.post("/payments/check", async (c) => {
    const parsed = CheckPaymentWarningsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid payment check payload", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    const [oblRes, payRes] = await Promise.all([
      parsed.data.obligation_id
        ? supabase
            .from("v_obligation_balances")
            .select("outstanding_paisa")
            .eq("obligation_id", parsed.data.obligation_id)
            .eq("tenancy_id", parsed.data.tenancy_id)
            .eq("obligation_status", "open")
        : supabase
            .from("v_obligation_balances")
            .select("outstanding_paisa")
            .eq("tenancy_id", parsed.data.tenancy_id)
            .eq("obligation_status", "open")
            .gt("outstanding_paisa", 0),
      supabase
        .from("payments")
        .select("id, tenancy_id, amount_paisa, paid_at, reference_no, payment_method, is_reversal, reversal_of_payment_id")
        .order("paid_at", { ascending: false })
        .limit(250)
    ]);

    if (oblRes.error) {
      const mapped = mapSafeDbError(oblRes.error, "check_payment_obligations", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (payRes.error) {
      const mapped = mapSafeDbError(payRes.error, "check_payment_history", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const outstandingPaisa = (oblRes.data ?? []).reduce(
      (sum, row) => sum + Number(row.outstanding_paisa ?? 0),
      0
    );

    const warnings = detectPaymentWarnings({
      tenancyId: parsed.data.tenancy_id,
      amountPaisa: parsed.data.amount_paisa,
      outstandingPaisa,
      referenceNo: parsed.data.reference_no ?? null,
      existingPayments: (payRes.data ?? []) as ExistingPaymentSnapshot[]
    });

    return c.json({
      outstanding_paisa: outstandingPaisa,
      warnings
    });
  });

  r.post("/payments", async (c) => {
    const parsed = RecordPaymentRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid payment payload", details: z.flattenError(parsed.error) }, 400);
    }

    const { data, error } = await c.var.supabase.rpc("record_payment_atomic", {
      p_tenancy_id: parsed.data.tenancy_id,
      p_amount_paisa: parsed.data.amount_paisa,
      p_payment_method: parsed.data.payment_method,
      p_idempotency_key: parsed.data.idempotency_key,
      p_obligation_id: parsed.data.obligation_id ?? null,
      p_reference_no: parsed.data.reference_no ?? null,
      p_notes: parsed.data.notes ?? null,
      p_source: "ui"
    });
    if (error) {
      const mapped = mapSafeDbError(error, "record_payment", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    let receiptSms: PaymentReceiptSmsOutcome | null = null;
    const rpcPayload = data as { payment_id?: string; idempotent_replay?: boolean } | null;
    if (parsed.data.send_receipt_sms === true && !rpcPayload?.idempotent_replay) {
      receiptSms = await dispatchConfirmedPaymentReceiptSms({
        supabase: c.var.supabase,
        landlordId: c.var.userId,
        paymentId: rpcPayload?.payment_id ?? null,
        tenancyId: parsed.data.tenancy_id,
        obligationId: parsed.data.obligation_id ?? null,
        amountPaisa: parsed.data.amount_paisa,
        referenceNo: parsed.data.reference_no ?? null,
        language: parsed.data.receipt_sms_language ?? "bn",
        source: "ui",
        env: c.env
      });
    }

    return c.json({ data, receipt_sms: receiptSms }, 201);
  });

  r.post("/payments/:id/reverse", async (c) => {
    const paymentIdParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!paymentIdParsed.success) {
      return c.json({ error: "Invalid payment ID" }, 400);
    }

    const parsed = ReversePaymentRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid reversal payload", details: z.flattenError(parsed.error) }, 400);
    }

    const { data, error } = await c.var.supabase.rpc("reverse_payment_atomic", {
      p_payment_id: paymentIdParsed.data,
      p_reason: parsed.data.reason,
      p_idempotency_key: parsed.data.idempotency_key
    });
    if (error) {
      const mapped = mapSafeDbError(error, "reverse_payment", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data }, 201);
  });

  // 8. Expenses (with optional Maintenance Request linking & immutable soft-void)
  r.get("/expenses", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("expenses")
          .select("*, properties(name), units(unit_code), maintenance_requests(title)")
          .eq("is_void", false)
          .order("incurred_on", { ascending: false }),
      () =>
        c.var.supabase
          .from("expenses")
          .select("*, properties!fk_expenses_property_landlord(name), units(unit_code), maintenance_requests(title)")
          .eq("is_void", false)
          .order("incurred_on", { ascending: false })
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_expenses", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/expenses", async (c) => {
    const parsed = CreateExpenseRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid expense payload", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    const { data: existing } = await supabase
      .from("expenses")
      .select("*")
      .eq("idempotency_key", parsed.data.idempotency_key)
      .maybeSingle();
    if (existing) return c.json({ data: existing, idempotent_replay: true }, 200);

    const { data: ownedProp } = await supabase
      .from("properties")
      .select("id")
      .eq("id", parsed.data.property_id)
      .maybeSingle();
    if (!ownedProp) {
      return c.json({ error: "Property not found or access denied" }, 404);
    }

    if (parsed.data.maintenance_request_id) {
      const { data: ownedMaint } = await supabase
        .from("maintenance_requests")
        .select("id")
        .eq("id", parsed.data.maintenance_request_id)
        .maybeSingle();
      if (!ownedMaint) {
        return c.json({ error: "Maintenance request not found or access denied" }, 404);
      }
    }

    const { data, error } = await supabase
      .from("expenses")
      .insert({ ...parsed.data, landlord_id: c.var.userId })
      .select()
      .single();
    if (error) {
      if (error.code === "23505") {
        const { data: replayRow } = await supabase
          .from("expenses")
          .select("*")
          .eq("idempotency_key", parsed.data.idempotency_key)
          .maybeSingle();
        if (replayRow) return c.json({ data: replayRow, idempotent_replay: true }, 200);
      }
      const mapped = mapSafeDbError(error, "create_expense", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "expense",
      entity_id: data.id,
      action: "record_expense",
      source: "ui",
      after_data: data
    });

    return c.json({ data }, 201);
  });

  // Soft-void an erroneous expense (Migration 004 enforces financial fields stay immutable; never hard-deletes)
  r.patch("/expenses/:id/void", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid expense ID" }, 400);

    const supabase = c.var.supabase;
    const { data: beforeRow } = await supabase
      .from("expenses")
      .select("id, amount_paisa, description, is_void")
      .eq("id", idParsed.data)
      .maybeSingle();
    if (!beforeRow) return c.json({ error: "Expense not found or access denied" }, 404);
    if (beforeRow.is_void) return c.json({ error: "Expense is already voided" }, 409);

    const { data, error } = await supabase
      .from("expenses")
      .update({ is_void: true })
      .eq("id", idParsed.data)
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "void_expense", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "expense",
      entity_id: data.id,
      action: "void_expense",
      source: "ui",
      before_data: { amount_paisa: beforeRow.amount_paisa, is_void: false },
      after_data: { amount_paisa: beforeRow.amount_paisa, is_void: true }
    });

    return c.json({ data });
  });

  // 8b. Security Deposits (immutable no-delete table with held/refunded/forfeited tracking)
  r.get("/deposits", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("deposits")
          .select("*, tenants(full_name, phone_e164), tenancies(status, units(unit_code, properties(name)))")
          .order("received_at", { ascending: false }),
      () =>
        c.var.supabase
          .from("deposits")
          .select(
            "*, tenants!fk_deposits_tenant_landlord(full_name, phone_e164), tenancies!fk_deposits_tenancy_landlord(status, units!fk_tenancies_unit_landlord(unit_code, properties!fk_units_property_landlord(name)))"
          )
          .order("received_at", { ascending: false })
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_deposits", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/deposits", async (c) => {
    const parsed = CreateDepositSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid deposit payload", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    const { data: tenancy } = await supabase
      .from("tenancies")
      .select("id, tenant_id")
      .eq("id", parsed.data.tenancy_id)
      .maybeSingle();
    if (!tenancy) return c.json({ error: "Tenancy not found or access denied" }, 404);

    const { data, error } = await supabase
      .from("deposits")
      .insert({
        landlord_id: c.var.userId,
        tenancy_id: tenancy.id,
        tenant_id: tenancy.tenant_id,
        amount_paisa: parsed.data.amount_paisa,
        held_paisa: parsed.data.amount_paisa,
        status: "held",
        notes: parsed.data.notes || null
      })
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "create_deposit", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "deposit",
      entity_id: data.id,
      action: "record_deposit",
      source: "ui",
      after_data: data
    });

    return c.json({ data }, 201);
  });

  r.patch("/deposits/:id", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid deposit ID" }, 400);

    const parsed = UpdateDepositSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid deposit update payload", details: z.flattenError(parsed.error) }, 400);
    }

    const supabase = c.var.supabase;
    const { data: beforeRow } = await supabase
      .from("deposits")
      .select("id, amount_paisa, held_paisa, status")
      .eq("id", idParsed.data)
      .maybeSingle();
    if (!beforeRow) return c.json({ error: "Deposit not found or access denied" }, 404);
    if (parsed.data.held_paisa > beforeRow.amount_paisa) {
      return c.json({ error: "Held deposit amount cannot exceed original deposit amount" }, 400);
    }

    const { data, error } = await supabase
      .from("deposits")
      .update({
        held_paisa: parsed.data.held_paisa,
        status: parsed.data.status,
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes || null } : {})
      })
      .eq("id", idParsed.data)
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "update_deposit", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "deposit",
      entity_id: data.id,
      action: "update_deposit",
      source: "ui",
      before_data: { held_paisa: beforeRow.held_paisa, status: beforeRow.status },
      after_data: { held_paisa: data.held_paisa, status: data.status, notes: data.notes }
    });

    return c.json({ data });
  });

  // 9. Maintenance Requests
  r.get("/maintenance", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("maintenance_requests")
          .select("*, properties(name), units(unit_code), tenants(full_name)")
          .order("created_at", { ascending: false }),
      () =>
        c.var.supabase
          .from("maintenance_requests")
          .select("*, properties!fk_maintenance_property_landlord(name), units(unit_code), tenants(full_name)")
          .order("created_at", { ascending: false })
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_maintenance", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/maintenance", async (c) => {
    const parsed = CreateMaintenanceSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Invalid maintenance payload", details: z.flattenError(parsed.error) }, 400);
    }

    const { data: ownedProp } = await c.var.supabase
      .from("properties")
      .select("id")
      .eq("id", parsed.data.property_id)
      .maybeSingle();
    if (!ownedProp) {
      return c.json({ error: "Property not found or access denied" }, 404);
    }

    const { data, error } = await c.var.supabase
      .from("maintenance_requests")
      .insert({ ...parsed.data, landlord_id: c.var.userId })
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "create_maintenance", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data }, 201);
  });

  r.patch("/maintenance/:id", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid maintenance request ID" }, 400);
    }

    const body = z
      .object({ status: z.enum(["open", "in_progress", "resolved", "closed"]) })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Invalid status" }, 400);

    const { data, error } = await c.var.supabase
      .from("maintenance_requests")
      .update({
        status: body.data.status,
        resolved_at: body.data.status === "resolved" ? new Date().toISOString() : null
      })
      .eq("id", idParsed.data)
      .select()
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "update_maintenance", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "maintenance_request",
      entity_id: data.id,
      action: "update_maintenance_status",
      source: "ui",
      after_data: { status: body.data.status }
    });

    return c.json({ data });
  });

  // Append-only maintenance comments / updates (stored in RLS-protected audit_logs)
  r.get("/maintenance/notes", async (c) => {
    const { data, error } = await c.var.supabase
      .from("audit_logs")
      .select("id, entity_id, action, after_data, created_at")
      .eq("entity_type", "maintenance_request")
      .in("action", ["add_maintenance_note", "update_maintenance_status"])
      .order("created_at", { ascending: false })
      .limit(150);
    if (error) {
      const mapped = mapSafeDbError(error, "list_maintenance_notes", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/maintenance/:id/notes", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid maintenance request ID" }, 400);

    const parsed = AddMaintenanceNoteSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Note must be between 2 and 1000 characters", details: z.flattenError(parsed.error) }, 400);
    }

    const { data: ownedMaint } = await c.var.supabase
      .from("maintenance_requests")
      .select("id")
      .eq("id", idParsed.data)
      .maybeSingle();
    if (!ownedMaint) return c.json({ error: "Maintenance request not found or access denied" }, 404);

    const { data, error } = await c.var.supabase
      .from("audit_logs")
      .insert({
        landlord_id: c.var.userId,
        actor_user_id: c.var.userId,
        entity_type: "maintenance_request",
        entity_id: idParsed.data,
        action: "add_maintenance_note",
        source: "ui",
        after_data: { note: parsed.data.note }
      })
      .select("id, entity_id, action, after_data, created_at")
      .single();
    if (error) {
      const mapped = mapSafeDbError(error, "add_maintenance_note", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data }, 201);
  });

  // 10. Confirmed Banglalink AppLink SMS Dispatch, Safe Overdue Reminder Queue & Notification Logs
  r.get("/notifications/reminder-queue", async (c) => {
    const todayDhaka = getCurrentDhakaDate();
    const cutoffIso = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
    const supabase = c.var.supabase;

    const [oblRes, notifRes] = await Promise.all([
      supabase
        .from("v_obligation_balances")
        .select(
          "tenancy_id, tenant_id, tenant_name, tenant_phone, unit_code, property_name, billing_month, due_date, outstanding_paisa"
        )
        .eq("obligation_status", "open")
        .gt("outstanding_paisa", 0)
        .lte("due_date", todayDhaka)
        .order("due_date", { ascending: true }),
      supabase
        .from("notifications")
        .select("tenant_id, created_at, template_type, status")
        .eq("template_type", "rent_reminder")
        .eq("status", "sent")
        .gte("created_at", cutoffIso)
    ]);

    if (oblRes.error) {
      const mapped = mapSafeDbError(oblRes.error, "reminder_queue_obligations", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (notifRes.error) {
      const mapped = mapSafeDbError(notifRes.error, "reminder_queue_notifications", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const queue = buildOverdueReminderQueue({
      obligations: (oblRes.data ?? []).map((o) => ({
        tenancy_id: String(o.tenancy_id),
        tenant_id: String(o.tenant_id),
        tenant_name: String(o.tenant_name ?? ""),
        tenant_phone: String(o.tenant_phone ?? ""),
        unit_code: String(o.unit_code ?? ""),
        property_name: String(o.property_name ?? ""),
        billing_month: String(o.billing_month ?? ""),
        due_date: String(o.due_date ?? ""),
        outstanding_paisa: Number(o.outstanding_paisa ?? 0)
      })),
      recentNotifications: (notifRes.data ?? []).map((n) => ({
        tenant_id: String(n.tenant_id),
        created_at: String(n.created_at),
        template_type: String(n.template_type ?? ""),
        status: String(n.status ?? "")
      })),
      isBanglalinkFn: isBanglalinkPrefix,
      buildDraftFn: buildRentReminderSms
    });

    return c.json({
      as_of_date: todayDhaka,
      requires_explicit_confirmation: true,
      data: queue
    });
  });

  r.get("/notifications", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("notifications")
          .select("*, tenants(full_name), notification_logs(*)")
          .order("created_at", { ascending: false })
          .limit(50),
      () =>
        c.var.supabase
          .from("notifications")
          .select(
            "*, tenants!fk_notifications_tenant_landlord(full_name), notification_logs!fk_notification_logs_notification_landlord(*)"
          )
          .order("created_at", { ascending: false })
          .limit(50)
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_notifications", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  r.post("/notifications/send", smsRateLimiter, async (c) => {
    const parsed = SendSmsRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "SMS requires confirmed: true and valid idempotency_key", details: z.flattenError(parsed.error) },
        400
      );
    }

    const relayUrl = c.env.APPLINK_RELAY_URL;
    const relaySecret = c.env.RELAY_SHARED_SECRET;
    if (!relayUrl || !relaySecret) {
      return c.json({ error: "AppLink fixed-IP relay is not configured on server" }, 503);
    }

    const supabase = c.var.supabase;
    const { data: existing } = await runWithPgrst201Fallback(
      () =>
        supabase
          .from("notifications")
          .select("*, notification_logs(*)")
          .eq("idempotency_key", parsed.data.idempotency_key)
          .maybeSingle(),
      () =>
        supabase
          .from("notifications")
          .select("*, notification_logs!fk_notification_logs_notification_landlord(*)")
          .eq("idempotency_key", parsed.data.idempotency_key)
          .maybeSingle()
    );
    if (existing) {
      return c.json({ data: existing, idempotent_replay: true }, 200);
    }

    const { data: tenant, error: tErr } = await supabase
      .from("tenants")
      .select("*")
      .eq("id", parsed.data.tenant_id)
      .single();
    if (tErr || !tenant) return c.json({ error: "Tenant not found" }, 404);
    const tenantApplinkSubscriberId =
      typeof (tenant as Record<string, unknown>).applink_subscriber_id === "string"
        ? ((tenant as Record<string, unknown>).applink_subscriber_id as string)
        : null;

    const { data: notif, error: nErr } = await supabase
      .from("notifications")
      .insert({
        landlord_id: c.var.userId,
        tenant_id: tenant.id,
        channel: "applink_sms",
        template_type: parsed.data.template_type,
        recipient_phone_e164: tenant.phone_e164,
        message_body: parsed.data.message_body,
        status: "queued",
        idempotency_key: parsed.data.idempotency_key
      })
      .select()
      .single();
    if (nErr) {
      if (nErr.code === "23505") {
        const { data: replayRow } = await runWithPgrst201Fallback(
          () =>
            supabase
              .from("notifications")
              .select("*, notification_logs(*)")
              .eq("idempotency_key", parsed.data.idempotency_key)
              .maybeSingle(),
          () =>
            supabase
              .from("notifications")
              .select("*, notification_logs!fk_notification_logs_notification_landlord(*)")
              .eq("idempotency_key", parsed.data.idempotency_key)
              .maybeSingle()
        );
        if (replayRow) return c.json({ data: replayRow, idempotent_replay: true }, 200);
      }
      const mapped = mapSafeDbError(nErr, "queue_notification", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const relayRes = await dispatchRoutedSms({
      phoneE164: tenant.phone_e164,
      applinkSubscriberId: tenantApplinkSubscriberId,
      message: parsed.data.message_body,
      env: {
        relayUrl,
        relaySecret,
        allowInsecureLocalRelay: c.env.ALLOW_INSECURE_LOCAL_RELAY === "true",
        bdSmsGatewayUrl: c.env.BD_SMS_GATEWAY_URL,
        bdSmsApiKey: c.env.BD_SMS_API_KEY,
        bdSmsSenderId: c.env.BD_SMS_SENDER_ID
      }
    });

    const finalStatus = relayRes.ok ? "sent" : "failed";
    await supabase.from("notifications").update({ status: finalStatus }).eq("id", notif.id);

    const { data: logRow } = await supabase
      .from("notification_logs")
      .insert({
        landlord_id: c.var.userId,
        notification_id: notif.id,
        provider: relayRes.provider,
        provider_request_id: relayRes.requestId,
        provider_status_code: relayRes.statusCode,
        provider_status_detail: relayRes.statusDetail,
        http_status: relayRes.httpStatus
      })
      .select()
      .single();

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "notification",
      entity_id: notif.id,
      action: "send_sms",
      source: "ui",
      after_data: {
        template_type: parsed.data.template_type,
        status: finalStatus,
        provider_status_code: relayRes.statusCode,
        request_id: relayRes.requestId
      }
    });

    logSecurityEvent(relayRes.ok ? "info" : "warn", "sms_dispatch_completed", {
      request_id: c.var.requestId,
      notification_id: notif.id,
      status_code: relayRes.statusCode,
      ok: relayRes.ok
    });

    return c.json(
      {
        ok: relayRes.ok,
        notification: { ...notif, status: finalStatus },
        provider_log: logRow,
        is_banglalink_prefix: isBanglalinkPrefix(tenant.phone_e164)
      },
      relayRes.ok ? 200 : 502
    );
  });

  // 11. Monthly Owner Report (Per-Building or All Buildings, 100% DB-backed integer paisa)
  r.get("/reports/monthly", async (c) => {
    const rawMonth = c.req.query("month") ?? getCurrentDhakaBillingMonth().slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)) {
      return c.json({ error: "Invalid month parameter (expected YYYY-MM)" }, 400);
    }

    const rawPropId = c.req.query("property_id") ?? "all";
    const filterPropId = rawPropId !== "all" ? rawPropId : null;
    if (filterPropId && !UuidSchema.safeParse(filterPropId).success) {
      return c.json({ error: "Invalid property_id parameter" }, 400);
    }

    const { billingMonth, periodStart, periodEnd } = getMonthDateRange(rawMonth);
    const supabase = c.var.supabase;

    const [propsRes, unitsRes, oblsRes, expRes] = await Promise.all([
      supabase.from("properties").select("id, name, address, city").eq("is_archived", false),
      runWithPgrst201Fallback(
        () => {
          let q = supabase.from("units").select("id, unit_code, status, property_id, properties(name)");
          if (filterPropId) q = q.eq("property_id", filterPropId);
          return q;
        },
        () => {
          let q = supabase
            .from("units")
            .select("id, unit_code, status, property_id, properties!fk_units_property_landlord(name)");
          if (filterPropId) q = q.eq("property_id", filterPropId);
          return q;
        }
      ),
      (() => {
        let q = supabase
          .from("v_obligation_balances")
          .select(
            "unit_id, property_id, tenant_name, base_rent_paisa, utility_charges_paisa, amount_due_paisa, allocated_paisa, outstanding_paisa, derived_status"
          )
          .eq("billing_month", billingMonth)
          .eq("obligation_status", "open");
        if (filterPropId) q = q.eq("property_id", filterPropId);
        return q;
      })(),
      runWithPgrst201Fallback(
        () => {
          let q = supabase
            .from("expenses")
            .select("id, incurred_on, category_name, description, amount_paisa, property_id, properties(name)")
            .eq("is_void", false)
            .gte("incurred_on", periodStart)
            .lte("incurred_on", periodEnd)
            .order("incurred_on", { ascending: false });
          if (filterPropId) q = q.eq("property_id", filterPropId);
          return q;
        },
        () => {
          let q = supabase
            .from("expenses")
            .select(
              "id, incurred_on, category_name, description, amount_paisa, property_id, properties!fk_expenses_property_landlord(name)"
            )
            .eq("is_void", false)
            .gte("incurred_on", periodStart)
            .lte("incurred_on", periodEnd)
            .order("incurred_on", { ascending: false });
          if (filterPropId) q = q.eq("property_id", filterPropId);
          return q;
        }
      )
    ]);

    if (propsRes.error) {
      const mapped = mapSafeDbError(propsRes.error, "report_properties", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (unitsRes.error) {
      const mapped = mapSafeDbError(unitsRes.error, "report_units", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (oblsRes.error) {
      const mapped = mapSafeDbError(oblsRes.error, "report_obligations", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (expRes.error) {
      const mapped = mapSafeDbError(expRes.error, "report_expenses", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const propertiesList = propsRes.data ?? [];
    let selectedProperty = {
      id: "all",
      name: "All Properties",
      address: `${propertiesList.length} building(s)`,
      city: "Bangladesh"
    };
    if (filterPropId) {
      const found = propertiesList.find((p) => p.id === filterPropId);
      if (!found) {
        return c.json({ error: "Property not found or access denied" }, 404);
      }
      selectedProperty = {
        id: found.id,
        name: found.name,
        address: found.address,
        city: found.city
      };
    }

    const report = buildMonthlyOwnerReport({
      monthYm: rawMonth,
      property: selectedProperty,
      units: (unitsRes.data ?? []).map((u) => {
        const p = u.properties as unknown as { name: string } | null;
        return {
          id: u.id,
          unit_code: u.unit_code,
          status: u.status,
          property_id: u.property_id,
          property_name: p?.name ?? ""
        };
      }),
      obligations: (oblsRes.data ?? []).map((o) => ({
        unit_id: String(o.unit_id),
        tenant_name: String(o.tenant_name ?? ""),
        base_rent_paisa: Number(o.base_rent_paisa ?? 0),
        utility_charges_paisa: Number(o.utility_charges_paisa ?? 0),
        amount_due_paisa: Number(o.amount_due_paisa ?? 0),
        allocated_paisa: Number(o.allocated_paisa ?? 0),
        outstanding_paisa: Number(o.outstanding_paisa ?? 0),
        derived_status: String(o.derived_status ?? "unpaid")
      })),
      expenses: (expRes.data ?? []).map((ex) => {
        const p = ex.properties as unknown as { name: string } | null;
        return {
          id: ex.id,
          incurred_on: ex.incurred_on,
          category_name: ex.category_name,
          description: ex.description,
          property_name: p?.name ?? "",
          amount_paisa: Number(ex.amount_paisa ?? 0)
        };
      })
    });

    return c.json({ data: report });
  });

  // 11b. Annual Tax & NRB Portfolio Summary (12-Month Integer-Paisa Breakdown)
  r.get("/reports/annual", async (c) => {
    const defaultYear = getCurrentDhakaBillingMonth().slice(0, 4);
    const rawYear = c.req.query("year") ?? defaultYear;
    if (!/^20[2-9]\d$/.test(rawYear)) {
      return c.json({ error: "Invalid year parameter (expected YYYY between 2020 and 2099)" }, 400);
    }

    const rawPropId = c.req.query("property_id") ?? "all";
    const filterPropId = rawPropId !== "all" ? rawPropId : null;
    if (filterPropId && !UuidSchema.safeParse(filterPropId).success) {
      return c.json({ error: "Invalid property_id parameter" }, 400);
    }

    const supabase = c.var.supabase;
    const yearStart = `${rawYear}-01-01`;
    const yearEnd = `${rawYear}-12-31`;

    const [propsRes, unitsRes, oblsRes, expRes] = await Promise.all([
      supabase.from("properties").select("id, name, address, city").eq("is_archived", false),
      (() => {
        let q = supabase.from("units").select("id, status, property_id");
        if (filterPropId) q = q.eq("property_id", filterPropId);
        return q;
      })(),
      (() => {
        let q = supabase
          .from("v_obligation_balances")
          .select("billing_month, amount_due_paisa, allocated_paisa, outstanding_paisa, property_id")
          .eq("obligation_status", "open")
          .gte("billing_month", yearStart)
          .lte("billing_month", `${rawYear}-12-01`);
        if (filterPropId) q = q.eq("property_id", filterPropId);
        return q;
      })(),
      (() => {
        let q = supabase
          .from("expenses")
          .select("incurred_on, category_name, amount_paisa, property_id")
          .eq("is_void", false)
          .gte("incurred_on", yearStart)
          .lte("incurred_on", yearEnd);
        if (filterPropId) q = q.eq("property_id", filterPropId);
        return q;
      })()
    ]);

    const firstErr = propsRes.error ?? unitsRes.error ?? oblsRes.error ?? expRes.error;
    if (firstErr) {
      const mapped = mapSafeDbError(firstErr, "annual_tax_report", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const propertiesList = propsRes.data ?? [];
    let selectedProperty = {
      id: "all",
      name: "All Properties",
      address: `${propertiesList.length} building(s)`,
      city: "Bangladesh"
    };
    if (filterPropId) {
      const found = propertiesList.find((p) => p.id === filterPropId);
      if (!found) {
        return c.json({ error: "Property not found or access denied" }, 404);
      }
      selectedProperty = {
        id: found.id,
        name: found.name,
        address: found.address,
        city: found.city
      };
    }

    const annualReport = buildAnnualTaxReport({
      year: rawYear,
      property: selectedProperty,
      units: (unitsRes.data ?? []).map((u) => ({ id: u.id, status: u.status })),
      obligations: (oblsRes.data ?? []).map((o) => ({
        billing_month: String(o.billing_month ?? ""),
        amount_due_paisa: Number(o.amount_due_paisa ?? 0),
        allocated_paisa: Number(o.allocated_paisa ?? 0),
        outstanding_paisa: Number(o.outstanding_paisa ?? 0)
      })),
      expenses: (expRes.data ?? []).map((ex) => ({
        incurred_on: String(ex.incurred_on ?? ""),
        category_name: String(ex.category_name ?? ""),
        amount_paisa: Number(ex.amount_paisa ?? 0)
      }))
    });

    return c.json({ data: annualReport });
  });

  // 11c. Banglalink AppLink OTP Phone Verification (Feature-Gated for Release B Portal Provisioning)
  r.post("/auth/otp/request", otpRateLimiter, async (c) => {
    if (c.env.APPLINK_OTP_ENABLED !== "true") {
      return c.json(
        {
          error:
            "AppLink OTP verification will activate once Banglalink provisions the OTP API on APP_019181."
        },
        503
      );
    }

    const parsed = RequestOtpSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Valid Banglalink mobile number is required" }, 400);
    }

    let phoneE164: string;
    try {
      phoneE164 = normalizeBdPhone(parsed.data.phone);
    } catch {
      return c.json({ error: "Invalid Bangladesh mobile number" }, 400);
    }
    if (!isBanglalinkPrefix(phoneE164)) {
      return c.json(
        { error: "AppLink OTP supports Banglalink numbers (019 or 014) only" },
        400
      );
    }

    const relayUrl = c.env.APPLINK_RELAY_URL;
    const relaySecret = c.env.RELAY_SHARED_SECRET;
    if (!relayUrl || !relaySecret) {
      return c.json({ error: "AppLink fixed-IP relay is not configured on server" }, 503);
    }

    const res = await requestApplinkOtpViaRelay({
      relayUrl,
      sharedSecret: relaySecret,
      phoneE164,
      allowInsecureHttpRelay: c.env.ALLOW_INSECURE_LOCAL_RELAY === "true"
    });

    if (!res.ok) {
      return c.json({ error: res.statusDetail, status_code: res.statusCode }, 502);
    }

    return c.json({
      ok: true,
      reference_no: res.referenceNo,
      status_code: res.statusCode
    });
  });

  r.post("/auth/otp/verify", otpRateLimiter, async (c) => {
    if (c.env.APPLINK_OTP_ENABLED !== "true") {
      return c.json(
        {
          error:
            "AppLink OTP verification will activate once Banglalink provisions the OTP API on APP_019181."
        },
        503
      );
    }

    const parsed = VerifyOtpSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Valid reference_no and 4-8 digit OTP are required" }, 400);
    }

    const relayUrl = c.env.APPLINK_RELAY_URL;
    const relaySecret = c.env.RELAY_SHARED_SECRET;
    if (!relayUrl || !relaySecret) {
      return c.json({ error: "AppLink fixed-IP relay is not configured on server" }, 503);
    }

    const res = await verifyApplinkOtpViaRelay({
      relayUrl,
      sharedSecret: relaySecret,
      referenceNo: parsed.data.reference_no,
      otp: parsed.data.otp,
      allowInsecureHttpRelay: c.env.ALLOW_INSECURE_LOCAL_RELAY === "true"
    });

    if (!res.ok) {
      return c.json({ error: res.statusDetail, status_code: res.statusCode }, 400);
    }

    const verifiedAt = new Date().toISOString();
    if (parsed.data.tenant_id) {
      const tenantPatch: Record<string, unknown> = { applink_verified_at: verifiedAt };
      if (res.subscriberId) tenantPatch.applink_subscriber_id = res.subscriberId;
      await c.var.supabase
        .from("tenants")
        .update(tenantPatch)
        .eq("id", parsed.data.tenant_id);

      await c.var.supabase.from("audit_logs").insert({
        landlord_id: c.var.userId,
        actor_user_id: c.var.userId,
        entity_type: "tenant",
        entity_id: parsed.data.tenant_id,
        action: "verify_tenant_applink_otp",
        source: "ui",
        after_data: {
          provider: "applink_otp",
          status_code: res.statusCode,
          subscription_status: res.subscriptionStatus ?? null,
          has_subscriber_id: Boolean(res.subscriberId),
          verified_at: verifiedAt
        }
      });

      return c.json({
        ok: true,
        status_code: res.statusCode,
        subscription_status: res.subscriptionStatus ?? null,
        subscriber_id: res.subscriberId ?? null,
        applink_verified_at: verifiedAt
      });
    }

    const profilePatch: Record<string, unknown> = { phone_verified_at: verifiedAt };
    let verifiedPhoneE164: string | null = null;
    if (parsed.data.phone) {
      try {
        verifiedPhoneE164 = normalizeBdPhone(parsed.data.phone);
        profilePatch.phone_e164 = verifiedPhoneE164;
      } catch {
        // Keep existing phone_e164 if optional phone input is malformed
      }
    }
    if (res.subscriberId) profilePatch.applink_subscriber_id = res.subscriberId;
    await c.var.supabase
      .from("profiles")
      .update(profilePatch)
      .eq("id", c.var.userId);

    // Best-effort Welcome SMS via Banglalink AppLink once OTP verifies account activation
    let welcomeSmsStatus: string | null = null;
    let welcomeSmsRequestId: string | null = null;
    if (verifiedPhoneE164 && isBanglalinkPrefix(verifiedPhoneE164)) {
      const welcomeRes = await dispatchRoutedSms({
        phoneE164: verifiedPhoneE164,
        applinkSubscriberId: res.subscriberId ?? null,
        message:
          "RentReady: Welcome! Your Banglalink number is verified and active for digital rent receipts & SMS alerts.",
        env: {
          relayUrl,
          relaySecret,
          allowInsecureLocalRelay: c.env.ALLOW_INSECURE_LOCAL_RELAY === "true"
        }
      }).catch(() => null);
      welcomeSmsStatus = welcomeRes?.statusCode ?? null;
      welcomeSmsRequestId = welcomeRes?.requestId ?? null;
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "profile",
      entity_id: c.var.userId,
      action: "verify_phone_otp",
      source: "ui",
      after_data: {
        provider: "applink_otp",
        status_code: res.statusCode,
        subscription_status: res.subscriptionStatus ?? null,
        welcome_sms_status: welcomeSmsStatus,
        verified_at: verifiedAt
      }
    });

    return c.json({
      ok: true,
      status_code: res.statusCode,
      subscription_status: res.subscriptionStatus ?? null,
      subscriber_id: res.subscriberId ?? null,
      phone_verified_at: verifiedAt,
      welcome_sms_status_code: welcomeSmsStatus,
      welcome_sms_request_id: welcomeSmsRequestId
    });
  });

  // 11d. Private Property, Unit & Maintenance Photo Attachments (Supabase Storage 'property-media' + RLS)
  const MEDIA_BUCKET = "property-media";
  const MediaEntityTypeSchema = z.enum(["property", "unit", "maintenance_request"]);

  r.get("/media", async (c) => {
    const entityTypeParsed = MediaEntityTypeSchema.safeParse(c.req.query("entity_type"));
    const entityIdParsed = UuidSchema.safeParse(c.req.query("entity_id"));
    if (!entityTypeParsed.success || !entityIdParsed.success) {
      return c.json({ error: "Valid entity_type and entity_id query parameters are required" }, 400);
    }

    const supabase = c.var.supabase;
    const { data: rows, error } = await supabase
      .from("media_attachments")
      .select("id, entity_type, entity_id, storage_path, mime_type, byte_size, caption, created_at")
      .eq("entity_type", entityTypeParsed.data)
      .eq("entity_id", entityIdParsed.data)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      const mapped = mapSafeDbError(error, "list_media", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const items = rows ?? [];
    if (items.length === 0) {
      return c.json({ data: [] });
    }

    const paths = items.map((item) => item.storage_path);
    const { data: signedList } = await supabase.storage
      .from(MEDIA_BUCKET)
      .createSignedUrls(paths, 900);

    const signedByPath = new Map<string, string>();
    for (const entry of signedList ?? []) {
      if (entry.path && entry.signedUrl) {
        signedByPath.set(entry.path, entry.signedUrl);
      }
    }

    return c.json({
      data: items.map((item) => ({
        ...item,
        signed_url: signedByPath.get(item.storage_path) ?? null
      }))
    });
  });

  r.post("/media/upload", mediaUploadRateLimiter, async (c) => {
    const contentLength = c.req.header("content-length");
    if (contentLength && Number(contentLength) > MAX_IMAGE_BYTES + 256 * 1024) {
      return c.json({ error: "Photo exceeds the 5 MB maximum file size." }, 413);
    }

    const formData = await c.req.formData().catch(() => null);
    if (!formData) {
      return c.json({ error: "Expected multipart/form-data upload" }, 400);
    }

    const entityTypeParsed = MediaEntityTypeSchema.safeParse(formData.get("entity_type"));
    const entityIdParsed = UuidSchema.safeParse(formData.get("entity_id"));
    if (!entityTypeParsed.success || !entityIdParsed.success) {
      return c.json({ error: "Valid entity_type and entity_id are required" }, 400);
    }

    const rawCaption = formData.get("caption");
    const caption =
      typeof rawCaption === "string" && rawCaption.trim().length > 0
        ? rawCaption.trim().slice(0, 200)
        : null;

    const fileEntry = formData.get("file") as File | string | null;
    if (!fileEntry || typeof fileEntry === "string") {
      return c.json({ error: "Image file is required" }, 400);
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const imgCheck = validateImageUpload(fileEntry.type, arrayBuffer);
    if (!imgCheck.ok) {
      return c.json({ error: imgCheck.error }, 400);
    }

    const supabase = c.var.supabase;
    const parentTable =
      entityTypeParsed.data === "property"
        ? "properties"
        : entityTypeParsed.data === "unit"
          ? "units"
          : "maintenance_requests";

    const { data: ownedParent } = await supabase
      .from(parentTable)
      .select("id")
      .eq("id", entityIdParsed.data)
      .maybeSingle();
    if (!ownedParent) {
      return c.json({ error: "Target record not found or access denied" }, 404);
    }

    const storagePath = `${c.var.userId}/${entityTypeParsed.data}/${entityIdParsed.data}/${crypto.randomUUID()}.${imgCheck.extension}`;
    const { error: uploadErr } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(storagePath, arrayBuffer, {
        contentType: imgCheck.normalizedMimeType,
        upsert: false
      });

    if (uploadErr) {
      logSecurityEvent("warn", "media_storage_upload_failed", {
        request_id: c.var.requestId,
        detail: uploadErr.message
      });
      return c.json(
        { error: "Unable to upload photo to storage right now. Check bucket permissions." },
        502
      );
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("media_attachments")
      .insert({
        landlord_id: c.var.userId,
        entity_type: entityTypeParsed.data,
        entity_id: entityIdParsed.data,
        storage_path: storagePath,
        mime_type: imgCheck.normalizedMimeType,
        byte_size: arrayBuffer.byteLength,
        caption
      })
      .select("id, entity_type, entity_id, storage_path, mime_type, byte_size, caption, created_at")
      .single();

    if (insertErr) {
      await supabase.storage.from(MEDIA_BUCKET).remove([storagePath]).catch(() => {});
      const mapped = mapSafeDbError(insertErr, "insert_media_attachment", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: entityTypeParsed.data,
      entity_id: entityIdParsed.data,
      action: "upload_media",
      source: "ui",
      after_data: {
        media_id: inserted.id,
        mime_type: inserted.mime_type,
        byte_size: inserted.byte_size
      }
    });

    const { data: signed } = await supabase.storage
      .from(MEDIA_BUCKET)
      .createSignedUrl(storagePath, 900);

    return c.json({ data: { ...inserted, signed_url: signed?.signedUrl ?? null } }, 201);
  });

  r.delete("/media/:id", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid media ID" }, 400);
    }

    const supabase = c.var.supabase;
    const { data: existing, error: fetchErr } = await supabase
      .from("media_attachments")
      .select("id, entity_type, entity_id, storage_path")
      .eq("id", idParsed.data)
      .maybeSingle();

    if (fetchErr) {
      const mapped = mapSafeDbError(fetchErr, "get_media_for_delete", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (!existing) {
      return c.json({ error: "Photo not found or access denied" }, 404);
    }

    await supabase.storage.from(MEDIA_BUCKET).remove([existing.storage_path]).catch(() => {});

    const { error: delErr } = await supabase
      .from("media_attachments")
      .delete()
      .eq("id", existing.id);
    if (delErr) {
      const mapped = mapSafeDbError(delErr, "delete_media_attachment", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: existing.entity_type,
      entity_id: existing.entity_id,
      action: "delete_media",
      source: "ui",
      before_data: { media_id: existing.id }
    });

    return c.json({ ok: true, deleted_id: existing.id });
  });

  // 12. PDPA Self-Service Full Data Export & Account Closure Request (strictly RLS-scoped user JWT; zero service_role)
  r.post("/account/request-closure", async (c) => {
    const parsed = RequestAccountClosureSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: 'Confirmation phrase "CLOSE MY ACCOUNT" is required' },
        400
      );
    }

    const requestedAt = new Date().toISOString();
    const { error: profErr } = await c.var.supabase
      .from("profiles")
      .update({
        account_status: "closure_requested",
        closure_requested_at: requestedAt
      })
      .eq("id", c.var.userId);

    if (profErr) {
      const mapped = mapSafeDbError(profErr, "update_profile_closure", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const { error } = await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "profile",
      entity_id: c.var.userId,
      action: "request_account_closure",
      source: "ui",
      after_data: {
        requested_at: requestedAt,
        cooling_off_days: 30,
        reason: parsed.data.reason || null
      }
    });

    if (error) {
      const mapped = mapSafeDbError(error, "request_account_closure", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json(
      {
        ok: true,
        status: "closure_requested",
        closure_requested_at: requestedAt,
        cooling_off_days: 30
      },
      202
    );
  });
  r.get("/account/export", async (c) => {
    const supabase = c.var.supabase;
    const [
      profileRes,
      propsRes,
      unitsRes,
      tenantsRes,
      tenanciesRes,
      oblsRes,
      paymentsRes,
      depositsRes,
      expensesRes,
      maintRes,
      notifsRes,
      auditsRes
    ] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", c.var.userId).maybeSingle(),
      supabase.from("properties").select("*").order("created_at", { ascending: false }),
      supabase.from("units").select("*").order("unit_code", { ascending: true }),
      supabase.from("tenants").select("*").order("created_at", { ascending: false }),
      supabase.from("tenancies").select("*").order("created_at", { ascending: false }),
      supabase.from("v_obligation_balances").select("*").order("billing_month", { ascending: false }),
      supabase.from("payments").select("*").order("paid_at", { ascending: false }),
      supabase.from("deposits").select("*").order("received_at", { ascending: false }),
      supabase.from("expenses").select("*").order("incurred_on", { ascending: false }),
      supabase.from("maintenance_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("notifications").select("*").order("created_at", { ascending: false }),
      supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(500)
    ]);

    const firstError =
      profileRes.error ??
      propsRes.error ??
      unitsRes.error ??
      tenantsRes.error ??
      tenanciesRes.error ??
      oblsRes.error ??
      paymentsRes.error ??
      depositsRes.error ??
      expensesRes.error ??
      maintRes.error ??
      notifsRes.error ??
      auditsRes.error;

    if (firstError) {
      const mapped = mapSafeDbError(firstError, "export_account_data", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "profile",
      entity_id: c.var.userId,
      action: "export_account_data",
      source: "ui",
      after_data: { exported_at: new Date().toISOString() }
    });

    return c.json({
      exported_at_utc: new Date().toISOString(),
      account_email: c.var.userEmail,
      profile: profileRes.data,
      properties: propsRes.data ?? [],
      units: unitsRes.data ?? [],
      tenants: tenantsRes.data ?? [],
      tenancies: tenanciesRes.data ?? [],
      rent_obligations: oblsRes.data ?? [],
      payments: paymentsRes.data ?? [],
      deposits: depositsRes.data ?? [],
      expenses: expensesRes.data ?? [],
      maintenance_requests: maintRes.data ?? [],
      notifications: notifsRes.data ?? [],
      audit_logs: auditsRes.data ?? []
    });
  });

  // 13. PDPA-Safe Hashed NID Verification (Zero raw NID numbers or ID card photos stored)
  async function computeSaltedNidHash(nidNumber: string, dob: string, saltSeed: string): Promise<string> {
    const encoder = new TextEncoder();
    const digest = await crypto.subtle.digest(
      "SHA-256",
      encoder.encode(`rentready-nid-v1:${saltSeed}:${nidNumber}:${dob}`)
    );
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  r.post("/profile/verify-nid", async (c) => {
    const parsed = VerifyNidSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Valid Bangladesh NID (10, 13, or 17 digits) and Date of Birth are required" },
        400
      );
    }

    const saltSeed = c.env.RELAY_SHARED_SECRET ?? c.var.userId;
    const nidHash = await computeSaltedNidHash(
      parsed.data.nid_number,
      parsed.data.date_of_birth,
      saltSeed
    );
    const nidLast4 = parsed.data.nid_number.slice(-4);
    const verifiedAt = new Date().toISOString();

    const { error } = await c.var.supabase
      .from("profiles")
      .update({
        nid_hash: nidHash,
        nid_last4: nidLast4,
        nid_verified_at: verifiedAt,
        nid_status: "verified_hashed"
      })
      .eq("id", c.var.userId);

    if (error) {
      const mapped = mapSafeDbError(error, "verify_profile_nid", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "profile",
      entity_id: c.var.userId,
      action: "verify_nid_pdpa",
      source: "ui",
      after_data: {
        nid_status: "verified_hashed",
        nid_last4: nidLast4,
        verified_at: verifiedAt
      }
    });

    return c.json({
      ok: true,
      nid_status: "verified_hashed",
      nid_last4: nidLast4,
      nid_verified_at: verifiedAt
    });
  });

  r.post("/tenants/:id/verify-nid", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid tenant ID" }, 400);

    const parsed = VerifyNidSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Valid Bangladesh NID (10, 13, or 17 digits) and Date of Birth are required" },
        400
      );
    }

    const saltSeed = c.env.RELAY_SHARED_SECRET ?? c.var.userId;
    const nidHash = await computeSaltedNidHash(
      parsed.data.nid_number,
      parsed.data.date_of_birth,
      saltSeed
    );
    const nidLast4 = parsed.data.nid_number.slice(-4);
    const verifiedAt = new Date().toISOString();

    const { data, error } = await c.var.supabase
      .from("tenants")
      .update({
        nid_hash: nidHash,
        nid_last4: nidLast4,
        nid_verified_at: verifiedAt,
        nid_status: "verified_hashed"
      })
      .eq("id", idParsed.data)
      .select("id, nid_status, nid_last4, nid_verified_at")
      .single();

    if (error) {
      const mapped = mapSafeDbError(error, "verify_tenant_nid", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await c.var.supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "tenant",
      entity_id: data.id,
      action: "verify_tenant_nid_pdpa",
      source: "ui",
      after_data: {
        nid_status: "verified_hashed",
        nid_last4: nidLast4,
        verified_at: verifiedAt
      }
    });

    return c.json({ ok: true, data });
  });

  // 14. Landlord Lease Request Inbox (RLS: landlord_id = auth.uid())
  r.get("/lease-requests", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("lease_requests")
          .select("*, units(id, unit_code, default_rent_paisa, status), properties(id, name, address, city)")
          .order("created_at", { ascending: false })
          .limit(50),
      () =>
        c.var.supabase
          .from("lease_requests")
          .select(
            "*, units!fk_lease_requests_unit_landlord(id, unit_code, default_rent_paisa, status), properties!fk_lease_requests_property_landlord(id, name, address, city)"
          )
          .order("created_at", { ascending: false })
          .limit(50)
    );

    if (error) {
      const mapped = mapSafeDbError(error, "list_lease_requests", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({
      data: (data ?? []).map((row) => ({
        ...row,
        is_banglalink: isBanglalinkPrefix(String(row.applicant_phone_e164 ?? ""))
      }))
    });
  });

  r.post("/lease-requests/:id/decision", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) return c.json({ error: "Invalid lease request ID" }, 400);

    const parsed = DecideLeaseRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: "Action must be approve or decline" }, 400);
    }

    const supabase = c.var.supabase;
    const { data: reqRow, error: reqErr } = await supabase
      .from("lease_requests")
      .select("*")
      .eq("id", idParsed.data)
      .single();

    if (reqErr || !reqRow) {
      return c.json({ error: "Lease request not found" }, 404);
    }

    if (reqRow.status !== "pending") {
      return c.json({ error: `Lease request is already ${reqRow.status}` }, 409);
    }

    const reviewedAt = new Date().toISOString();

    if (parsed.data.action === "decline") {
      const { data: declined, error: dErr } = await supabase
        .from("lease_requests")
        .update({ status: "declined", reviewed_at: reviewedAt })
        .eq("id", reqRow.id)
        .select()
        .single();
      if (dErr) {
        const mapped = mapSafeDbError(dErr, "decline_lease_request", c.var.requestId);
        return c.json({ error: mapped.message }, mapped.status);
      }

      await supabase.from("audit_logs").insert({
        landlord_id: c.var.userId,
        actor_user_id: c.var.userId,
        entity_type: "lease_request",
        entity_id: reqRow.id,
        action: "decline_lease_request",
        source: "ui",
        after_data: { status: "declined" }
      });

      return c.json({ ok: true, data: declined });
    }

    // Approve: verify unit is still vacant, find/create tenant, create active tenancy, unlist unit
    const { data: unitRow, error: uErr } = await supabase
      .from("units")
      .select("id, unit_code, status, default_rent_paisa")
      .eq("id", reqRow.unit_id)
      .single();

    if (uErr || !unitRow) {
      return c.json({ error: "Target unit not found" }, 404);
    }
    if (unitRow.status !== "vacant") {
      return c.json({ error: "This unit is no longer vacant" }, 409);
    }

    let tenantId: string;
    const { data: existingTenant } = await supabase
      .from("tenants")
      .select("id")
      .eq("phone_e164", reqRow.applicant_phone_e164)
      .limit(1)
      .maybeSingle();

    if (existingTenant?.id) {
      tenantId = existingTenant.id;
    } else {
      const { data: newTenant, error: tErr } = await supabase
        .from("tenants")
        .insert({
          landlord_id: c.var.userId,
          full_name: reqRow.applicant_name,
          phone_e164: reqRow.applicant_phone_e164,
          notes: reqRow.message ? `Lease request note: ${reqRow.message}` : "Created via RentReady Flat Discovery"
        })
        .select("id")
        .single();
      if (tErr || !newTenant) {
        const mapped = mapSafeDbError(tErr ?? { message: "Tenant creation failed" }, "approve_lease_tenant", c.var.requestId);
        return c.json({ error: mapped.message }, mapped.status);
      }
      tenantId = newTenant.id;
    }

    const { data: tenancy, error: tnErr } = await supabase
      .from("tenancies")
      .insert({
        landlord_id: c.var.userId,
        unit_id: unitRow.id,
        tenant_id: tenantId,
        start_date: reqRow.preferred_move_in,
        monthly_rent_paisa: unitRow.default_rent_paisa,
        billing_day: 1,
        due_day: 10,
        status: "active"
      })
      .select()
      .single();

    if (tnErr || !tenancy) {
      const mapped = mapSafeDbError(tnErr ?? { message: "Tenancy creation failed" }, "approve_lease_tenancy", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase
      .from("units")
      .update({ status: "occupied", is_listed_public: false })
      .eq("id", unitRow.id);

    const { data: approved } = await supabase
      .from("lease_requests")
      .update({ status: "approved", reviewed_at: reviewedAt })
      .eq("id", reqRow.id)
      .select()
      .single();

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "lease_request",
      entity_id: reqRow.id,
      action: "approve_lease_request",
      source: "ui",
      after_data: {
        status: "approved",
        tenant_id: tenantId,
        tenancy_id: tenancy.id,
        unit_id: unitRow.id
      }
    });

    return c.json({ ok: true, data: approved, tenant_id: tenantId, tenancy }, 200);
  });

  // 12b. Landlord Marketplace Featured Boost Requests (Server-priced from BOOST_CATALOG; Admin-verified)
  r.get("/marketplace/boost-requests", async (c) => {
    const { data, error } = await c.var.supabase
      .from("listing_boost_requests")
      .select("id, unit_id, property_id, package_code, duration_days, amount_paisa, payment_method, reference_no, status, admin_note, created_at, reviewed_at")
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      const mapped = mapSafeDbError(error, "list_boost_requests", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: data ?? [], catalog: BOOST_CATALOG });
  });

  r.post("/marketplace/boost-requests", async (c) => {
    const parsed = SubmitBoostRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Please select a boost package and enter a valid payment TrxID (min 4 chars).", details: z.flattenError(parsed.error) },
        400
      );
    }

    const supabase = c.var.supabase;
    const { data: unitRow, error: uErr } = await supabase
      .from("units")
      .select("id, property_id, unit_code, status, is_listed_public")
      .eq("id", parsed.data.unit_id)
      .maybeSingle();

    if (uErr) {
      const mapped = mapSafeDbError(uErr, "boost_lookup_unit", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    if (!unitRow) {
      return c.json({ error: "Unit not found" }, 404);
    }
    if (unitRow.status !== "vacant") {
      return c.json({ error: "Only vacant units can be boosted on the marketplace." }, 409);
    }

    // Automatically ensure the unit is publicly listed when boosting
    if (!unitRow.is_listed_public) {
      await supabase
        .from("units")
        .update({ is_listed_public: true })
        .eq("id", unitRow.id);
    }

    const pkg = BOOST_CATALOG[parsed.data.package_code];
    const { data: created, error } = await supabase
      .from("listing_boost_requests")
      .insert({
        landlord_id: c.var.userId,
        property_id: unitRow.property_id,
        unit_id: unitRow.id,
        package_code: pkg.code,
        duration_days: pkg.duration_days,
        amount_paisa: pkg.amount_paisa,
        payment_method: parsed.data.payment_method,
        reference_no: parsed.data.reference_no,
        status: "pending"
      })
      .select("id, unit_id, package_code, duration_days, amount_paisa, payment_method, reference_no, status, created_at")
      .single();

    if (error) {
      const mapped = mapSafeDbError(error, "submit_boost_request", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    await supabase.from("audit_logs").insert({
      landlord_id: c.var.userId,
      actor_user_id: c.var.userId,
      entity_type: "listing_boost_request",
      entity_id: created.id,
      action: "submit_boost_request",
      source: "ui",
      after_data: {
        unit_id: unitRow.id,
        unit_code: unitRow.unit_code,
        package_code: pkg.code,
        amount_paisa: pkg.amount_paisa,
        payment_method: parsed.data.payment_method,
        reference_no: parsed.data.reference_no
      }
    });

    return c.json({ ok: true, data: created }, 201);
  });

  // 12b. Tenant-Submitted Payment Claims Verification Queue (Landlord reviews TrxID -> Atomic RPC + Optional AppLink S1000 SMS)
  r.get("/payment-claims", async (c) => {
    const supabase = c.var.supabase;
    const [claimsRes, existingPaymentsRes] = await Promise.all([
      runWithPgrst201Fallback(
        () =>
          supabase
            .from("tenant_payment_claims")
            .select(
              "id, tenancy_id, tenant_id, obligation_id, amount_paisa, payment_method, reference_no, note, status, landlord_note, payment_id, created_at, reviewed_at, tenants(full_name, phone_e164), tenancies(unit_id, units(unit_code, properties(name)))"
            )
            .order("created_at", { ascending: false })
            .limit(50),
        () =>
          supabase
            .from("tenant_payment_claims")
            .select(
              "id, tenancy_id, tenant_id, obligation_id, amount_paisa, payment_method, reference_no, note, status, landlord_note, payment_id, created_at, reviewed_at, tenants!fk_claims_tenant_landlord(full_name, phone_e164), tenancies!fk_claims_tenancy_landlord(unit_id, units!fk_tenancies_unit_landlord(unit_code, properties!fk_units_property_landlord(name)))"
            )
            .order("created_at", { ascending: false })
            .limit(50)
      ),
      supabase
        .from("payments")
        .select("id, reference_no, amount_paisa, paid_at, is_reversal")
        .eq("is_reversal", false)
        .not("reference_no", "is", null)
        .order("paid_at", { ascending: false })
        .limit(200)
    ]);

    if (claimsRes.error) {
      const mapped = mapSafeDbError(claimsRes.error, "list_payment_claims", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    const confirmedRefs = new Set(
      (existingPaymentsRes.data ?? [])
        .map((p) => (p.reference_no ?? "").trim().toUpperCase())
        .filter(Boolean)
    );

    const enriched = (claimsRes.data ?? []).map((claim) => {
      const refUpper = (claim.reference_no ?? "").trim().toUpperCase();
      return {
        ...claim,
        duplicate_trx_warning: claim.status === "pending" && Boolean(refUpper) && confirmedRefs.has(refUpper)
      };
    });

    return c.json({ data: enriched });
  });

  r.post("/payment-claims/:id/review", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid payment claim ID" }, 400);
    }

    const parsed = ReviewTenantPaymentClaimSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Decision must be approve or reject", details: z.flattenError(parsed.error) },
        400
      );
    }

    const { data, error } = await c.var.supabase.rpc("review_tenant_payment_claim", {
      p_claim_id: idParsed.data,
      p_decision: parsed.data.decision,
      p_landlord_note: parsed.data.landlord_note ?? null
    });

    if (error) {
      if (error.code === "P0002") {
        return c.json({ error: "Payment claim not found" }, 404);
      }
      if (error.code === "P0001") {
        return c.json({ error: "Payment claim has already been reviewed" }, 409);
      }
      const mapped = mapSafeDbError(error, "review_payment_claim", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    let receiptSms: PaymentReceiptSmsOutcome | null = null;
    const rpcResult = (data ?? {}) as {
      decision?: string;
      payment_id?: string | null;
      tenancy_id?: string | null;
      obligation_id?: string | null;
      amount_paisa?: number;
      reference_no?: string | null;
    };

    if (
      parsed.data.decision === "approve" &&
      parsed.data.send_receipt_sms === true &&
      rpcResult.payment_id &&
      rpcResult.tenancy_id &&
      typeof rpcResult.amount_paisa === "number"
    ) {
      receiptSms = await dispatchConfirmedPaymentReceiptSms({
        supabase: c.var.supabase,
        landlordId: c.var.userId,
        paymentId: rpcResult.payment_id,
        tenancyId: rpcResult.tenancy_id,
        obligationId: rpcResult.obligation_id ?? null,
        amountPaisa: rpcResult.amount_paisa,
        referenceNo: rpcResult.reference_no ?? null,
        language: parsed.data.receipt_sms_language ?? "bn",
        source: "ui",
        env: c.env
      });
    }

    return c.json({ ok: true, data: rpcResult, receipt_sms: receiptSms });
  });

  // 12c. Building Notice Board (Landlord CRUD -> visible in linked Tenant Portals)
  r.get("/notices", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("building_notices")
          .select("id, property_id, title, body, is_pinned, created_at, updated_at, properties(name)")
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(50),
      () =>
        c.var.supabase
          .from("building_notices")
          .select(
            "id, property_id, title, body, is_pinned, created_at, updated_at, properties!fk_building_notices_property_landlord(name)"
          )
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(50)
    );
    if (error) {
      const mapped = mapSafeDbError(error, "list_notices", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data: data ?? [] });
  });

  r.post("/notices", async (c) => {
    const parsed = CreateBuildingNoticeSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Valid property, title, and message are required", details: z.flattenError(parsed.error) },
        400
      );
    }

    const { data, error } = await c.var.supabase
      .from("building_notices")
      .insert({
        landlord_id: c.var.userId,
        property_id: parsed.data.property_id,
        title: parsed.data.title,
        body: parsed.data.body,
        is_pinned: parsed.data.is_pinned ?? false
      })
      .select("id, property_id, title, body, is_pinned, created_at")
      .single();

    if (error) {
      const mapped = mapSafeDbError(error, "create_notice", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({ ok: true, data }, 201);
  });

  r.delete("/notices/:id", async (c) => {
    const idParsed = UuidSchema.safeParse(c.req.param("id"));
    if (!idParsed.success) {
      return c.json({ error: "Invalid notice ID" }, 400);
    }

    const { error } = await c.var.supabase
      .from("building_notices")
      .delete()
      .eq("id", idParsed.data);

    if (error) {
      const mapped = mapSafeDbError(error, "delete_notice", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ ok: true });
  });

  // 13. Audit Logs (append-only)
  r.get("/audit-logs", async (c) => {
    const { data, error } = await c.var.supabase
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      const mapped = mapSafeDbError(error, "list_audit_logs", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }
    return c.json({ data });
  });

  return r;
}
