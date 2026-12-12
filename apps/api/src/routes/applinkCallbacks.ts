import {
  normalizeBdPhone,
  ReceiptCodeSchema,
  SubmitPublicLeaseRequestSchema
} from "@rentready/shared";
import { createClient } from "@supabase/supabase-js";
import { Hono } from "hono";
import { z } from "zod";
import type { EnvBindings } from "../app.js";
import { createRateLimiter, logSecurityEvent, type SecurityVariables } from "../lib/security.js";

const SubscriptionCallbackSchema = z.object({
  applicationId: z.string().trim().min(2).max(64),
  password: z.string().max(256).optional(),
  subscriberId: z.string().trim().min(4).max(200),
  status: z.string().trim().min(2).max(40),
  frequency: z.string().trim().max(32).optional(),
  timeStamp: z.string().trim().min(6).max(32).optional(),
  version: z.string().trim().max(16).optional()
});

const DeliveryReportCallbackSchema = z.object({
  requestId: z.string().trim().min(2).max(120),
  destinationAddress: z.string().trim().min(4).max(200).optional(),
  deliveryStatus: z.string().trim().min(2).max(64),
  timeStamp: z.string().trim().min(6).max(32).optional()
});

function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function maskSubscriber(sub: string): string {
  if (sub.length <= 10) return "tel:****";
  return `${sub.slice(0, 8)}****${sub.slice(-2)}`;
}

export function createPublicAndCallbackRoutes(): Hono<{
  Bindings: EnvBindings;
  Variables: SecurityVariables;
}> {
  const r = new Hono<{ Bindings: EnvBindings; Variables: SecurityVariables }>();

  const callbackRateLimiter = createRateLimiter({
    bucketName: "applink_callbacks",
    maxRequests: 120,
    windowMs: 60_000,
    keyBy: "ip"
  });

  const receiptVerifyLimiter = createRateLimiter({
    bucketName: "receipt_verify_public",
    maxRequests: 30,
    windowMs: 60_000,
    keyBy: "ip"
  });

  const seenCallbacks = new Map<string, number>();

  /**
   * 2-Way Banglalink AppLink Inbound Subscription Notification Callback
   * Per official hSenidMobileCPaaS/Applink-as-a-Skill (07-callbacks.md):
   * - Validates applicationId + constant-time password when configured
   * - STRICTLY redacts password before any logging
   * - Deduplicates on (subscriberId, status, timeStamp)
   * - Responds with { statusCode: "S1000", statusDetail: "Success" }
   */
  r.post("/applink/subscription/notify", callbackRateLimiter, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = SubscriptionCallbackSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ statusCode: "E1312", statusDetail: "Invalid subscription callback payload" }, 400);
    }

    const expectedAppId = c.env.APPLINK_APPLICATION_ID ?? "APP_019181";
    if (parsed.data.applicationId !== expectedAppId) {
      logSecurityEvent("warn", "applink_callback_app_mismatch", {
        request_id: c.var.requestId,
        received_app_id: parsed.data.applicationId
      });
      return c.json({ statusCode: "E1313", statusDetail: "Application mismatch" }, 401);
    }

    if (c.env.APPLINK_CALLBACK_PASSWORD) {
      const providedPw = parsed.data.password ?? "";
      if (!timingSafeEqualStr(providedPw, c.env.APPLINK_CALLBACK_PASSWORD)) {
        logSecurityEvent("warn", "applink_callback_auth_failed", {
          request_id: c.var.requestId,
          application_id: expectedAppId
        });
        return c.json({ statusCode: "E1313", statusDetail: "Authentication failed" }, 401);
      }
    }

    const now = Date.now();
    for (const [k, exp] of seenCallbacks.entries()) {
      if (exp <= now) seenCallbacks.delete(k);
    }
    const dedupeKey = `${parsed.data.subscriberId}|${parsed.data.status}|${parsed.data.timeStamp ?? ""}`;
    const isDuplicate = seenCallbacks.has(dedupeKey);
    seenCallbacks.set(dedupeKey, now + 10 * 60_000);

    // NEVER log parsed.data.password
    logSecurityEvent("info", "applink_subscription_callback", {
      request_id: c.var.requestId,
      application_id: parsed.data.applicationId,
      subscriber_masked: maskSubscriber(parsed.data.subscriberId),
      subscription_status: parsed.data.status,
      frequency: parsed.data.frequency ?? null,
      duplicate: isDuplicate
    });

    return c.json({ statusCode: "S1000", statusDetail: "Success" }, 200);
  });

  /**
   * 2-Way Banglalink AppLink Inbound SMS Delivery Status Report Callback
   */
  r.post("/applink/sms/report", callbackRateLimiter, async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = DeliveryReportCallbackSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ statusCode: "E1312", statusDetail: "Invalid delivery report payload" }, 400);
    }

    logSecurityEvent("info", "applink_delivery_report", {
      request_id: c.var.requestId,
      provider_request_id: parsed.data.requestId,
      delivery_status: parsed.data.deliveryStatus,
      destination_masked: parsed.data.destinationAddress
        ? maskSubscriber(parsed.data.destinationAddress)
        : null
    });

    return c.json({ statusCode: "S1000", statusDetail: "Success" }, 200);
  });

  /**
   * Public Read-Only QR Receipt Verification Endpoint (Zero PII, Zero service_role)
   * Calls SECURITY DEFINER verify_receipt_public(p_receipt_code) strictly validated against RR-YYYYMM-XXXXXX.
   */
  r.get("/receipts/verify/:code", receiptVerifyLimiter, async (c) => {
    const codeParsed = ReceiptCodeSchema.safeParse(c.req.param("code"));
    if (!codeParsed.success) {
      return c.json(
        { verified: false, error: "Invalid receipt code format (expected RR-YYYYMM-XXXXXX)" },
        400
      );
    }

    if (!c.env.SUPABASE_URL || !c.env.SUPABASE_ANON_KEY) {
      return c.json({ verified: false, error: "Verification service unavailable" }, 503);
    }

    const supabase = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data, error } = await supabase.rpc("verify_receipt_public", {
      p_receipt_code: codeParsed.data
    });

    if (error) {
      logSecurityEvent("warn", "receipt_verify_rpc_error", {
        request_id: c.var.requestId,
        code: error.code
      });
      return c.json({ verified: false, error: "Unable to verify receipt right now" }, 503);
    }

    if (!data) {
      return c.json({ verified: false, error: "Receipt code not found" }, 404);
    }

    return c.json({ verified: true, receipt: data }, 200);
  });

  const publicListingLimiter = createRateLimiter({
    bucketName: "public_flat_discovery",
    maxRequests: 60,
    windowMs: 60_000,
    keyBy: "ip"
  });

  const publicLeaseSubmitLimiter = createRateLimiter({
    bucketName: "public_lease_request",
    maxRequests: 10,
    windowMs: 10 * 60_000,
    keyBy: "ip"
  });

  /**
   * Public Read-Only Vacant Flat Discovery Endpoint (Zero landlord PII, Zero service_role)
   */
  r.get("/public/flats", publicListingLimiter, async (c) => {
    if (!c.env?.SUPABASE_URL || !c.env?.SUPABASE_ANON_KEY) {
      return c.json({ error: "Listing service unavailable" }, 503);
    }

    const rawCity = (c.req.query("city") ?? "").trim().slice(0, 60);
    const rawCategory = (c.req.query("category") ?? "").trim();
    const validCategories = new Set(["family", "student_dorm", "bachelor", "sublet", "commercial"]);
    const cleanCategory = validCategories.has(rawCategory) ? rawCategory : null;

    const supabase = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data, error } = await supabase.rpc("list_public_available_flats", {
      p_city: rawCity || null,
      p_category: cleanCategory
    });

    if (error) {
      logSecurityEvent("warn", "public_flats_rpc_error", {
        request_id: c.var.requestId,
        code: error.code
      });
      return c.json({ error: "Unable to load available flats right now" }, 503);
    }

    return c.json({ data: Array.isArray(data) ? data : [] }, 200);
  });

  /**
   * Public Lease Request Submission (Prospective Tenant -> RLS-protected lease_requests via RPC)
   */
  r.post("/public/lease-requests", publicLeaseSubmitLimiter, async (c) => {
    const parsed = SubmitPublicLeaseRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: "Please provide your name, valid BD mobile number, and move-in date." },
        400
      );
    }

    let phoneE164: string;
    try {
      phoneE164 = normalizeBdPhone(parsed.data.applicant_phone);
    } catch {
      return c.json({ error: "Valid Bangladesh mobile number (01XXXXXXXXX) is required" }, 400);
    }

    if (!c.env?.SUPABASE_URL || !c.env?.SUPABASE_ANON_KEY) {
      return c.json({ error: "Lease request service unavailable" }, 503);
    }

    const authHeader = c.req.header("authorization");
    const validBearer =
      authHeader && authHeader.startsWith("Bearer ") && authHeader.length <= 4096
        ? authHeader
        : null;

    const supabase = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      ...(validBearer
        ? {
            global: {
              headers: {
                Authorization: validBearer
              }
            }
          }
        : {})
    });

    const { data, error } = await supabase.rpc("submit_public_lease_request", {
      p_unit_id: parsed.data.unit_id,
      p_applicant_name: parsed.data.applicant_name,
      p_applicant_phone_e164: phoneE164,
      p_preferred_move_in: parsed.data.preferred_move_in,
      p_message: parsed.data.message ?? null
    });

    if (error) {
      if (error.code === "P0002") {
        return c.json({ error: "This flat is no longer available for lease requests." }, 404);
      }
      logSecurityEvent("warn", "public_lease_request_rpc_error", {
        request_id: c.var.requestId,
        code: error.code
      });
      return c.json({ error: "Unable to submit lease request right now" }, 503);
    }

    return c.json({ ok: true, data }, 201);
  });

  return r;
}
