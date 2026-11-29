import {
  CheckPaymentWarningsSchema,
  CreateExpenseRequestSchema,
  CreateMaintenanceSchema,
  CreatePropertySchema,
  CreateTenancySchema,
  CreateTenantSchema,
  CreateUnitSchema,
  GenerateObligationsSchema,
  isBanglalinkPrefix,
  normalizeBdPhone,
  RecordPaymentRequestSchema,
  ReversePaymentRequestSchema,
  SendSmsRequestSchema,
  UpdateObligationUtilitySchema,
  UpdateProfileSchema,
  UuidSchema
} from "@rentready/shared";
import { Hono } from "hono";
import { z } from "zod";
import type { EnvBindings } from "../app.js";
import {
  createRateLimiter,
  logSecurityEvent,
  mapSafeDbError,
  runWithPgrst201Fallback
} from "../lib/security.js";
import {
  type AuthVariables,
  getCurrentDhakaBillingMonth,
  requireAuth
} from "../lib/supabase.js";
import {
  buildMonthlyOwnerReport,
  detectPaymentWarnings,
  type ExistingPaymentSnapshot,
  getMonthDateRange
} from "../modules/finance/reconciliation.js";
import { dispatchApplinkSmsViaRelay } from "../modules/notifications/applink.js";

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

  // 0. Landlord Profile (RLS: id = auth.uid())
  r.get("/profile", async (c) => {
    const { data, error } = await c.var.supabase
      .from("profiles")
      .select("id, full_name, phone_e164, preferred_lang, created_at, updated_at")
      .eq("id", c.var.userId)
      .maybeSingle();

    if (error) {
      const mapped = mapSafeDbError(error, "get_profile", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({
      data: data ?? {
        id: c.var.userId,
        full_name: "",
        phone_e164: null,
        preferred_lang: "bn"
      }
    });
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
    if (phoneE164 !== undefined) {
      updatePayload.phone_e164 = phoneE164;
    }
    if (parsed.data.preferred_lang !== undefined) {
      updatePayload.preferred_lang = parsed.data.preferred_lang;
    }

    const { data, error } = await c.var.supabase
      .from("profiles")
      .update(updatePayload)
      .eq("id", c.var.userId)
      .select("id, full_name, phone_e164, preferred_lang, updated_at")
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
        preferred_lang: data.preferred_lang
      }
    });

    return c.json({ data });
  });

  // 1. Dashboard Summary (100% DB-computed)
  r.get("/dashboard", async (c) => {
    const supabase = c.var.supabase;
    const [summaryRes, overdueRes, paymentsRes, maintRes] = await Promise.all([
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
        .limit(10)
    ]);

    if (summaryRes.error) {
      const mapped = mapSafeDbError(summaryRes.error, "dashboard_summary", c.var.requestId);
      return c.json({ error: mapped.message }, mapped.status);
    }

    return c.json({
      summary: summaryRes.data,
      overdue_obligations: overdueRes.data ?? [],
      recent_payments: paymentsRes.data ?? [],
      open_maintenance: maintRes.data ?? []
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
      data: (data ?? []).map((t) => ({
        ...t,
        is_banglalink: isBanglalinkPrefix(t.phone_e164)
      }))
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
    return c.json({ data }, 201);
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

  // 8. Expenses
  r.get("/expenses", async (c) => {
    const { data, error } = await runWithPgrst201Fallback(
      () =>
        c.var.supabase
          .from("expenses")
          .select("*, properties(name), units(unit_code)")
          .eq("is_void", false)
          .order("incurred_on", { ascending: false }),
      () =>
        c.var.supabase
          .from("expenses")
          .select("*, properties!fk_expenses_property_landlord(name), units(unit_code)")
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
    return c.json({ data });
  });

  // 10. Confirmed Banglalink AppLink SMS Dispatch & Notification Logs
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
      .select("id, full_name, phone_e164")
      .eq("id", parsed.data.tenant_id)
      .single();
    if (tErr || !tenant) return c.json({ error: "Tenant not found" }, 404);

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

    const relayRes = await dispatchApplinkSmsViaRelay({
      relayUrl,
      sharedSecret: relaySecret,
      phoneE164: tenant.phone_e164,
      message: parsed.data.message_body,
      allowInsecureHttpRelay: c.env.ALLOW_INSECURE_LOCAL_RELAY === "true"
    });

    const finalStatus = relayRes.ok ? "sent" : "failed";
    await supabase.from("notifications").update({ status: finalStatus }).eq("id", notif.id);

    const { data: logRow } = await supabase
      .from("notification_logs")
      .insert({
        landlord_id: c.var.userId,
        notification_id: notif.id,
        provider: "applink",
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

  // 12. Audit Logs (append-only)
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
