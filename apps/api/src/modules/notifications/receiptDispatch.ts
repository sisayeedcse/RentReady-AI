import { getDhakaBillingMonthString, isBanglalinkPrefix } from "@rentready/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EnvBindings } from "../../app.js";
import { logSecurityEvent } from "../../lib/security.js";
import { buildPaymentReceiptSms } from "./applink.js";
import { dispatchRoutedSms } from "./router.js";

export interface PaymentReceiptSmsOutcome {
  attempted: boolean;
  ok: boolean;
  idempotent_replay?: boolean;
  skipped_reason?: string;
  status_code?: string;
  status_detail?: string;
  request_id?: string | null;
  receipt_code?: string | null;
  recipient_phone?: string | null;
}

export function formatReceiptCodeFromPayment(paymentId: string | null, paidAtIso?: string): string | null {
  if (!paymentId) return null;
  const date = paidAtIso ? new Date(paidAtIso) : new Date();
  const ym = getDhakaBillingMonthString(Number.isNaN(date.getTime()) ? new Date() : date)
    .slice(0, 7)
    .replace("-", "");
  const shortId = paymentId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
  if (shortId.length < 6) return null;
  return `RR-${ym}-${shortId}`;
}

/**
 * Dispatches a confirmed Banglalink AppLink SMS receipt strictly AFTER a payment
 * has committed via `record_payment_atomic`.
 *
 * Safety & Accounting Invariants:
 * - Only called when landlord explicitly confirms `send_receipt_sms: true`.
 * - 100% RLS-scoped (uses caller's Supabase JWT, never `service_role`).
 * - Remaining balance is read strictly from PostgreSQL (`v_obligation_balances`).
 * - Restricted to Banglalink subscribers (`019` / `014`) via unmasked `tel:880...`.
 * - Enforces `idempotency_key = pay-rcpt:<payment_id>` so retries never double-send SMS.
 * - Never throws or rolls back the committed payment on transient SMS errors.
 */
export async function dispatchConfirmedPaymentReceiptSms(params: {
  supabase: SupabaseClient;
  landlordId: string;
  paymentId: string | null;
  tenancyId: string;
  obligationId?: string | null;
  amountPaisa: number;
  referenceNo?: string | null;
  language: "bn" | "en";
  source: "ui" | "voice";
  env: EnvBindings;
  fetchImpl?: typeof fetch;
}): Promise<PaymentReceiptSmsOutcome> {
  const {
    supabase,
    landlordId,
    paymentId,
    tenancyId,
    obligationId,
    amountPaisa,
    referenceNo,
    language,
    source,
    env,
    fetchImpl
  } = params;

  try {
    const relayUrl = env.APPLINK_RELAY_URL;
    const relaySecret = env.RELAY_SHARED_SECRET;
    if (!relayUrl || !relaySecret) {
      return { attempted: false, ok: false, skipped_reason: "relay_not_configured" };
    }

    const { data: tenancyRow, error: tenancyErr } = await supabase
      .from("tenancies")
      .select("id, tenant_id, unit_id")
      .eq("id", tenancyId)
      .maybeSingle();

    if (tenancyErr || !tenancyRow) {
      return { attempted: false, ok: false, skipped_reason: "tenancy_not_found" };
    }

    const [tenantRes, unitRes, oblsRes] = await Promise.all([
      supabase
        .from("tenants")
        .select("id, full_name, phone_e164")
        .eq("id", tenancyRow.tenant_id)
        .maybeSingle(),
      supabase
        .from("units")
        .select("unit_code")
        .eq("id", tenancyRow.unit_id)
        .maybeSingle(),
      (() => {
        let q = supabase
          .from("v_obligation_balances")
          .select("obligation_id, billing_month, outstanding_paisa")
          .eq("tenancy_id", tenancyId)
          .eq("obligation_status", "open");
        if (obligationId) {
          q = q.eq("obligation_id", obligationId);
        }
        return q.order("billing_month", { ascending: false }).limit(12);
      })()
    ]);

    const tenant = tenantRes.data;
    if (!tenant?.phone_e164) {
      return { attempted: false, ok: false, skipped_reason: "tenant_phone_missing" };
    }

    if (!isBanglalinkPrefix(tenant.phone_e164)) {
      return {
        attempted: false,
        ok: false,
        skipped_reason: "non_banglalink_number",
        recipient_phone: tenant.phone_e164
      };
    }

    const obls = oblsRes.data ?? [];
    const remainingPaisa = obls.reduce(
      (sum, row) => sum + Math.max(0, Number(row.outstanding_paisa ?? 0)),
      0
    );
    const billingMonthRaw =
      (obls[0]?.billing_month as string | undefined) ?? getDhakaBillingMonthString();
    const billingMonth = billingMonthRaw.slice(0, 7);
    const unitCode = unitRes.data?.unit_code ?? "-";
    const receiptCode = formatReceiptCodeFromPayment(paymentId);

    const baseSms = buildPaymentReceiptSms({
      tenantName: tenant.full_name,
      unitCode,
      paidPaisa: amountPaisa,
      remainingPaisa,
      billingMonth,
      language
    });
    const suffixParts: string[] = [];
    if (receiptCode) suffixParts.push(`ID: ${receiptCode}`);
    if (referenceNo) suffixParts.push(`Ref: ${referenceNo}`);
    const messageBody =
      suffixParts.length > 0 ? `${baseSms} (${suffixParts.join(", ")})` : baseSms;

    const idempotencyKey = paymentId
      ? `pay-rcpt:${paymentId}`
      : `pay-rcpt:${crypto.randomUUID()}`;

    const { data: notif, error: nErr } = await supabase
      .from("notifications")
      .insert({
        landlord_id: landlordId,
        tenant_id: tenant.id,
        channel: "applink_sms",
        template_type: "payment_receipt",
        recipient_phone_e164: tenant.phone_e164,
        message_body: messageBody,
        status: "queued",
        idempotency_key: idempotencyKey
      })
      .select("id")
      .single();

    if (nErr) {
      if (nErr.code === "23505") {
        return {
          attempted: true,
          ok: true,
          idempotent_replay: true,
          status_code: "S1000",
          receipt_code: receiptCode,
          recipient_phone: tenant.phone_e164
        };
      }
      logSecurityEvent("warn", "payment_receipt_sms_queue_failed", {
        error_code: nErr.code ?? "unknown",
        source
      });
      return {
        attempted: false,
        ok: false,
        skipped_reason: "notification_queue_failed",
        receipt_code: receiptCode,
        recipient_phone: tenant.phone_e164
      };
    }

    const relayRes = await dispatchRoutedSms({
      phoneE164: tenant.phone_e164,
      applinkSubscriberId: null,
      message: messageBody,
      env: {
        relayUrl,
        relaySecret,
        allowInsecureLocalRelay: env.ALLOW_INSECURE_LOCAL_RELAY === "true"
      },
      fetchImpl
    });

    const finalStatus = relayRes.ok ? "sent" : "failed";
    await supabase.from("notifications").update({ status: finalStatus }).eq("id", notif.id);

    await supabase.from("notification_logs").insert({
      landlord_id: landlordId,
      notification_id: notif.id,
      provider: relayRes.provider,
      provider_request_id: relayRes.requestId,
      provider_status_code: relayRes.statusCode,
      provider_status_detail: relayRes.statusDetail,
      http_status: relayRes.httpStatus
    });

    await supabase.from("audit_logs").insert({
      landlord_id: landlordId,
      actor_user_id: landlordId,
      entity_type: "notification",
      entity_id: notif.id,
      action: "send_payment_receipt_sms",
      source,
      after_data: {
        payment_id: paymentId,
        receipt_code: receiptCode,
        status: finalStatus,
        provider_status_code: relayRes.statusCode,
        provider_request_id: relayRes.requestId
      }
    });

    return {
      attempted: true,
      ok: relayRes.ok,
      status_code: relayRes.statusCode,
      status_detail: relayRes.statusDetail,
      request_id: relayRes.requestId,
      receipt_code: receiptCode,
      recipient_phone: tenant.phone_e164
    };
  } catch (err) {
    logSecurityEvent("warn", "payment_receipt_sms_error", {
      source,
      message: err instanceof Error ? err.message : "unknown"
    });
    return {
      attempted: true,
      ok: false,
      status_code: "RECEIPT_SMS_ERROR",
      status_detail: "Payment saved, but receipt SMS could not be dispatched."
    };
  }
}
