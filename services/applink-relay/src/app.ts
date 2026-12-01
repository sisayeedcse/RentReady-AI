import { Hono, type Context } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import {
  queryApplinkBaseSize,
  requestApplinkOtp,
  sendApplinkSms,
  sendApplinkSubscription,
  verifyApplinkOtp
} from "./applink.js";
import { MAX_TIMESTAMP_SKEW_SECONDS, verifyRelaySignature } from "./hmac.js";

const MAX_RELAY_BODY_BYTES = 16 * 1024; // 16 KB
const REPLAY_TTL_MS = MAX_TIMESTAMP_SKEW_SECONDS * 2 * 1000;
const RATE_WINDOW_MS = 60_000;

// Accepts plain BD MSISDNs (tel:8801...), tel:all, OR AppLink opaque/masked subscriberIds (e.g. tel:B%3D...)
const ApplinkAddressSchema = z
  .string()
  .regex(
    /^tel:(?:\+?8801[3-9]\d{8}|all|[^\s]{6,200})$/,
    "Must be tel:8801XXXXXXXXX, tel:all, or an AppLink masked subscriberId (tel:...)"
  );

const RelaySmsBodySchema = z.object({
  message: z.string().trim().min(1).max(480),
  destinationAddresses: z.array(ApplinkAddressSchema).min(1).max(10),
  deliveryStatusRequest: z.enum(["0", "1"]).optional().default("0")
});

const RelayOtpRequestBodySchema = z.object({
  subscriberId: z
    .string()
    .regex(/^tel:\+?8801[49]\d{8}$/, "AppLink OTP requires a Banglalink number (tel:88019... or tel:88014...)"),
  applicationHash: z.string().trim().max(64).optional()
});

const RelayOtpVerifyBodySchema = z.object({
  referenceNo: z.string().trim().min(3).max(120),
  otp: z.string().trim().regex(/^\d{4,8}$/, "OTP must be 4 to 8 digits")
});

const RelaySubscriptionBodySchema = z.object({
  subscriberId: z
    .string()
    .regex(
      /^tel:(?:\+?8801[49]\d{8}|[A-Za-z0-9%+=_/-]{12,180})$/,
      "AppLink Subscription requires a Banglalink number or masked subscriberId"
    ),
  action: z.enum(["0", "1"])
});

export interface RelayConfig {
  sharedSecret: string;
  applicationId: string;
  password: string;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  maxRequestsPerMinute?: number;
}

function logRelayEvent(level: "info" | "warn" | "error", event: string, meta: Record<string, unknown>) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    service: "rentready-applink-relay",
    level,
    event,
    ...meta
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export function createRelayApp(config: RelayConfig): Hono {
  const app = new Hono();
  const seenSignatures = new Map<string, number>();
  const rateBuckets = new Map<string, number[]>();
  const maxPerMinute = config.maxRequestsPerMinute ?? 60;

  const getNow = () => config.nowMs?.() ?? Date.now();

  app.use(
    "*",
    secureHeaders({
      xContentTypeOptions: "nosniff",
      xFrameOptions: "DENY",
      referrerPolicy: "no-referrer"
    })
  );

  app.use("*", async (c, next) => {
    await next();
    c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    c.header("Cache-Control", "no-store");
  });

  app.get("/health", (c) => {
    return c.json({
      status: "ok",
      service: "rentready-applink-relay",
      version: "0.3.2",
      timestamp: new Date().toISOString()
    });
  });

  async function verifyAuthenticatedRelayJson(
    c: Context
  ): Promise<{ ok: true; json: unknown } | { ok: false; response: Response }> {
    const now = getNow();

    const clientIp =
      c.req.header("cf-connecting-ip") ??
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
      "unknown";
    const bucket = (rateBuckets.get(clientIp) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (bucket.length >= maxPerMinute) {
      logRelayEvent("warn", "relay_rate_limited", { client_ip: clientIp });
      c.header("Retry-After", "60");
      return { ok: false, response: c.json({ ok: false, error: "Too many relay requests" }, 429) };
    }
    bucket.push(now);
    rateBuckets.set(clientIp, bucket);

    const contentLengthHeader = c.req.header("content-length");
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_RELAY_BODY_BYTES) {
      return { ok: false, response: c.json({ ok: false, error: "Payload too large" }, 413) };
    }

    const rawBody = await c.req.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_RELAY_BODY_BYTES) {
      return { ok: false, response: c.json({ ok: false, error: "Payload too large" }, 413) };
    }

    const sigCheck = verifyRelaySignature({
      secret: config.sharedSecret,
      timestampHeader: c.req.header("x-relay-timestamp"),
      signatureHeader: c.req.header("x-relay-signature"),
      nonceHeader: c.req.header("x-relay-nonce"),
      rawBody,
      nowMs: now
    });

    if (!sigCheck.ok) {
      logRelayEvent("warn", "relay_auth_failed", { reason: sigCheck.error, client_ip: clientIp });
      return { ok: false, response: c.json({ ok: false, error: sigCheck.error }, 401) };
    }

    for (const [key, exp] of seenSignatures.entries()) {
      if (exp <= now) seenSignatures.delete(key);
    }
    if (seenSignatures.has(sigCheck.replayKey)) {
      logRelayEvent("warn", "relay_replay_rejected", { client_ip: clientIp });
      return {
        ok: false,
        response: c.json({ ok: false, error: "Replayed relay request rejected" }, 401)
      };
    }
    seenSignatures.set(sigCheck.replayKey, now + REPLAY_TTL_MS);

    try {
      return { ok: true, json: JSON.parse(rawBody) };
    } catch {
      return { ok: false, response: c.json({ ok: false, error: "Invalid JSON body" }, 400) };
    }
  }

  app.post("/relay/applink/sms/send", async (c) => {
    const auth = await verifyAuthenticatedRelayJson(c);
    if (!auth.ok) return auth.response;

    const validated = RelaySmsBodySchema.safeParse(auth.json);
    if (!validated.success) {
      return c.json(
        { ok: false, error: "Validation failed", details: z.flattenError(validated.error) },
        400
      );
    }

    const result = await sendApplinkSms({
      applicationId: config.applicationId,
      password: config.password,
      payload: validated.data,
      fetchImpl: config.fetchImpl
    });

    logRelayEvent(result.ok ? "info" : "warn", "applink_sms_dispatched", {
      ok: result.ok,
      status_code: result.statusCode,
      error_category: result.errorCategory,
      request_id: result.requestId,
      recipient_count: validated.data.destinationAddresses.length
    });

    // Return sanitized provider status (NEVER echoes credentials)
    return c.json(result, result.ok ? 200 : 502);
  });

  app.post("/relay/applink/otp/request", async (c) => {
    const auth = await verifyAuthenticatedRelayJson(c);
    if (!auth.ok) return auth.response;

    const validated = RelayOtpRequestBodySchema.safeParse(auth.json);
    if (!validated.success) {
      return c.json(
        { ok: false, error: "Validation failed", details: z.flattenError(validated.error) },
        400
      );
    }

    const result = await requestApplinkOtp({
      applicationId: config.applicationId,
      password: config.password,
      payload: validated.data,
      fetchImpl: config.fetchImpl
    });

    logRelayEvent(result.ok ? "info" : "warn", "applink_otp_requested", {
      ok: result.ok,
      status_code: result.statusCode,
      error_category: result.errorCategory,
      has_reference: Boolean(result.referenceNo)
    });

    return c.json(result, result.ok ? 200 : 502);
  });

  app.post("/relay/applink/otp/verify", async (c) => {
    const auth = await verifyAuthenticatedRelayJson(c);
    if (!auth.ok) return auth.response;

    const validated = RelayOtpVerifyBodySchema.safeParse(auth.json);
    if (!validated.success) {
      return c.json(
        { ok: false, error: "Validation failed", details: z.flattenError(validated.error) },
        400
      );
    }

    const result = await verifyApplinkOtp({
      applicationId: config.applicationId,
      password: config.password,
      payload: validated.data,
      fetchImpl: config.fetchImpl
    });

    // NEVER log the OTP digits
    logRelayEvent(result.ok ? "info" : "warn", "applink_otp_verified", {
      ok: result.ok,
      status_code: result.statusCode,
      error_category: result.errorCategory
    });

    return c.json(result, result.ok ? 200 : 502);
  });

  app.post("/relay/applink/subscription/send", async (c) => {
    const auth = await verifyAuthenticatedRelayJson(c);
    if (!auth.ok) return auth.response;

    const validated = RelaySubscriptionBodySchema.safeParse(auth.json);
    if (!validated.success) {
      return c.json(
        { ok: false, error: "Validation failed", details: z.flattenError(validated.error) },
        400
      );
    }

    const result = await sendApplinkSubscription({
      applicationId: config.applicationId,
      password: config.password,
      payload: validated.data,
      fetchImpl: config.fetchImpl
    });

    logRelayEvent(result.ok ? "info" : "warn", "applink_subscription_updated", {
      ok: result.ok,
      action: validated.data.action,
      status_code: result.statusCode,
      subscription_status: result.subscriptionStatus,
      error_category: result.errorCategory
    });

    return c.json(result, result.ok ? 200 : 502);
  });

  app.post("/relay/applink/subscription/query-base", async (c) => {
    const auth = await verifyAuthenticatedRelayJson(c);
    if (!auth.ok) return auth.response;

    const result = await queryApplinkBaseSize({
      applicationId: config.applicationId,
      password: config.password,
      fetchImpl: config.fetchImpl
    });

    logRelayEvent(result.ok ? "info" : "warn", "applink_base_size_queried", {
      ok: result.ok,
      status_code: result.statusCode,
      base_size: result.baseSize,
      error_category: result.errorCategory
    });

    return c.json(result, result.ok ? 200 : 502);
  });

  app.notFound((c) => c.json({ ok: false, error: "Not Found" }, 404));

  app.onError((err, c) => {
    logRelayEvent("error", "relay_unhandled_error", { message: err.message });
    return c.json({ ok: false, error: "Internal Server Error" }, 500);
  });

  return app;
}
