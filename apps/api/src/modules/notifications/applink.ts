import { formatBdt, toApplinkAddress } from "@rentready/shared";
import { signRelayPayloadWebCrypto } from "../../lib/hmac.js";

const RELAY_TIMEOUT_MS = 30_000;
const RELAY_WARM_TIMEOUT_MS = 25_000;

export interface ApplinkRelayResult {
  ok: boolean;
  httpStatus: number;
  statusCode: string;
  statusDetail: string;
  requestId: string | null;
  errorCategory: string;
}

export function isAllowedRelayUrl(relayUrl: string, allowInsecureLocal = true): boolean {
  try {
    const parsed = new URL(relayUrl);
    if (parsed.protocol === "https:") return true;
    if (
      allowInsecureLocal &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function buildPaymentReceiptSms(params: {
  tenantName: string;
  unitCode: string;
  paidPaisa: number;
  remainingPaisa: number;
  billingMonth: string;
  language: "bn" | "en";
}): string {
  const paidStr = formatBdt(params.paidPaisa, params.language);
  const remStr = formatBdt(Math.max(0, params.remainingPaisa), params.language);
  if (params.language === "bn") {
    return `RentReady: ${params.tenantName} (ফ্ল্যাট ${params.unitCode}), ${params.billingMonth} এর ভাড়া বাবদ ${paidStr} গৃহীত হয়েছে। বকেয়া: ${remStr}। ধন্যবাদ।`;
  }
  return `RentReady: Payment of ${paidStr} received from ${params.tenantName} (Unit ${params.unitCode}) for ${params.billingMonth}. Remaining due: ${remStr}. Thank you.`;
}

export function buildRentReminderSms(params: {
  tenantName: string;
  unitCode: string;
  outstandingPaisa: number;
  billingMonth: string;
  language: "bn" | "en";
}): string {
  const dueStr = formatBdt(params.outstandingPaisa, params.language);
  if (params.language === "bn") {
    return `RentReady রিমাইন্ডার: প্রিয় ${params.tenantName} (ফ্ল্যাট ${params.unitCode}), ${params.billingMonth} এর বকেয়া ভাড়া ${dueStr}। অনুগ্রহ করে দ্রুত পরিশোধ করুন। ধন্যবাদ।`;
  }
  return `RentReady Reminder: Dear ${params.tenantName} (Unit ${params.unitCode}), your outstanding rent for ${params.billingMonth} is ${dueStr}. Please settle at your earliest convenience.`;
}

export async function dispatchApplinkSmsViaRelay(params: {
  relayUrl: string;
  sharedSecret: string;
  phoneE164: string;
  applinkSubscriberId?: string | null;
  message: string;
  allowInsecureHttpRelay?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkRelayResult> {
  const {
    relayUrl,
    sharedSecret,
    phoneE164,
    applinkSubscriberId,
    message,
    allowInsecureHttpRelay = false,
    fetchImpl = (...args: Parameters<typeof fetch>) => globalThis.fetch(...args)
  } = params;

  if (!allowInsecureHttpRelay && !isAllowedRelayUrl(relayUrl, true)) {
    return {
      ok: false,
      httpStatus: 0,
      statusCode: "INSECURE_RELAY_URL",
      statusDetail: "Relay URL must use HTTPS in production (HTTP is only allowed for localhost)",
      requestId: null,
      errorCategory: "network_or_parse_error"
    };
  }

  const endpoint = `${relayUrl.replace(/\/+$/, "")}/relay/applink/sms/send`;
  const trimmedSub = applinkSubscriberId?.trim() ?? "";
  // Never allow broadcast "tel:all" on an individual tenant SMS path; route directly to the tenant's Banglalink number (or real masked subscriberId).
  const destinationAddress =
    trimmedSub.startsWith("tel:") && trimmedSub.toLowerCase() !== "tel:all"
      ? trimmedSub
      : toApplinkAddress(phoneE164);
  const rawBody = JSON.stringify({
    message,
    destinationAddresses: [destinationAddress],
    deliveryStatusRequest: "0"
  });

  const timestampSec = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID();
  const signature = await signRelayPayloadWebCrypto(sharedSecret, timestampSec, rawBody, nonce);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RELAY_TIMEOUT_MS);

  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-relay-timestamp": timestampSec,
        "x-relay-nonce": nonce,
        "x-relay-signature": signature
      },
      body: rawBody,
      signal: controller.signal
    });

    const data = (await res.json().catch(() => null)) as Partial<ApplinkRelayResult> | null;
    if (!data) {
      return {
        ok: false,
        httpStatus: res.status,
        statusCode: "RELAY_PARSE_ERROR",
        statusDetail: `Relay returned non-JSON response (HTTP ${res.status})`,
        requestId: null,
        errorCategory: "network_or_parse_error"
      };
    }

    return {
      ok: data.ok === true && data.statusCode === "S1000",
      httpStatus: data.httpStatus ?? res.status,
      statusCode: data.statusCode ?? "UNKNOWN",
      statusDetail: String(data.statusDetail ?? "Unknown relay response").slice(0, 200),
      requestId: data.requestId ?? null,
      errorCategory: data.errorCategory ?? "unknown"
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      statusCode: isAbort ? "RELAY_TIMEOUT" : "RELAY_UNREACHABLE",
      statusDetail: isAbort ? "AppLink relay timed out" : "Unable to contact AppLink relay",
      requestId: null,
      errorCategory: "network_or_parse_error"
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface ApplinkOtpRelayResult extends ApplinkRelayResult {
  referenceNo: string | null;
  subscriberId?: string | null;
  subscriptionStatus?: string | null;
}

async function postSignedRelayJson<T extends Partial<ApplinkRelayResult>>(params: {
  relayUrl: string;
  path: string;
  sharedSecret: string;
  body: Record<string, unknown>;
  allowInsecureHttpRelay?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; status: number; data: T } | { ok: false; error: ApplinkRelayResult }> {
  const {
    relayUrl,
    path,
    sharedSecret,
    body,
    allowInsecureHttpRelay = false,
    fetchImpl = (...args: Parameters<typeof fetch>) => globalThis.fetch(...args)
  } = params;

  if (!allowInsecureHttpRelay && !isAllowedRelayUrl(relayUrl, true)) {
    return {
      ok: false,
      error: {
        ok: false,
        httpStatus: 0,
        statusCode: "INSECURE_RELAY_URL",
        statusDetail: "Relay URL must use HTTPS in production (HTTP is only allowed for localhost)",
        requestId: null,
        errorCategory: "network_or_parse_error"
      }
    };
  }

  const endpoint = `${relayUrl.replace(/\/+$/, "")}${path}`;
  const rawBody = JSON.stringify(body);
  const timestampSec = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID();
  const signature = await signRelayPayloadWebCrypto(sharedSecret, timestampSec, rawBody, nonce);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RELAY_TIMEOUT_MS);

  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-relay-timestamp": timestampSec,
        "x-relay-nonce": nonce,
        "x-relay-signature": signature
      },
      body: rawBody,
      signal: controller.signal
    });

    const data = (await res.json().catch(() => null)) as T | null;
    if (!data) {
      return {
        ok: false,
        error: {
          ok: false,
          httpStatus: res.status,
          statusCode: "RELAY_PARSE_ERROR",
          statusDetail: `Relay returned non-JSON response (HTTP ${res.status})`,
          requestId: null,
          errorCategory: "network_or_parse_error"
        }
      };
    }

    return { ok: true, status: res.status, data };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      error: {
        ok: false,
        httpStatus: 0,
        statusCode: isAbort ? "RELAY_TIMEOUT" : "RELAY_UNREACHABLE",
        statusDetail: isAbort ? "AppLink relay timed out" : "Unable to contact AppLink relay",
        requestId: null,
        errorCategory: "network_or_parse_error"
      }
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function requestApplinkOtpViaRelay(params: {
  relayUrl: string;
  sharedSecret: string;
  phoneE164: string;
  allowInsecureHttpRelay?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkOtpRelayResult> {
  const res = await postSignedRelayJson<Partial<ApplinkOtpRelayResult>>({
    relayUrl: params.relayUrl,
    path: "/relay/applink/otp/request",
    sharedSecret: params.sharedSecret,
    body: { subscriberId: toApplinkAddress(params.phoneE164) },
    allowInsecureHttpRelay: params.allowInsecureHttpRelay,
    fetchImpl: params.fetchImpl
  });

  if (!res.ok) return { ...res.error, referenceNo: null };
  return {
    ok: res.data.ok === true && res.data.statusCode === "S1000",
    httpStatus: res.data.httpStatus ?? res.status,
    statusCode: res.data.statusCode ?? "UNKNOWN",
    statusDetail: String(res.data.statusDetail ?? "Unknown OTP response").slice(0, 200),
    requestId: res.data.requestId ?? null,
    referenceNo: res.data.referenceNo ?? null,
    errorCategory: res.data.errorCategory ?? "unknown"
  };
}

export async function verifyApplinkOtpViaRelay(params: {
  relayUrl: string;
  sharedSecret: string;
  referenceNo: string;
  otp: string;
  allowInsecureHttpRelay?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkOtpRelayResult> {
  const res = await postSignedRelayJson<Partial<ApplinkOtpRelayResult>>({
    relayUrl: params.relayUrl,
    path: "/relay/applink/otp/verify",
    sharedSecret: params.sharedSecret,
    body: { referenceNo: params.referenceNo, otp: params.otp },
    allowInsecureHttpRelay: params.allowInsecureHttpRelay,
    fetchImpl: params.fetchImpl
  });

  if (!res.ok) return { ...res.error, referenceNo: params.referenceNo, subscriberId: null, subscriptionStatus: null };
  return {
    ok: res.data.ok === true && res.data.statusCode === "S1000",
    httpStatus: res.data.httpStatus ?? res.status,
    statusCode: res.data.statusCode ?? "UNKNOWN",
    statusDetail: String(res.data.statusDetail ?? "Unknown OTP verify response").slice(0, 200),
    requestId: res.data.requestId ?? null,
    referenceNo: res.data.referenceNo ?? params.referenceNo,
    subscriberId: typeof res.data.subscriberId === "string" ? res.data.subscriberId : null,
    subscriptionStatus:
      typeof res.data.subscriptionStatus === "string" ? res.data.subscriptionStatus : null,
    errorCategory: res.data.errorCategory ?? "unknown"
  };
}

export interface RelayWarmResult {
  ok: boolean;
  httpStatus: number;
  reason?: string;
}

/**
 * Safely pings `<relayUrl>/health` (GET, no credentials sent) to keep free-tier
 * container relays warm before confirmed AppLink SMS dispatches.
 */
export async function warmApplinkRelay(params: {
  relayUrl: string;
  allowInsecureHttpRelay?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<RelayWarmResult> {
  const {
    relayUrl,
    allowInsecureHttpRelay = false,
    timeoutMs = RELAY_WARM_TIMEOUT_MS,
    fetchImpl = (...args: Parameters<typeof fetch>) => globalThis.fetch(...args)
  } = params;

  if (!allowInsecureHttpRelay && !isAllowedRelayUrl(relayUrl, true)) {
    return {
      ok: false,
      httpStatus: 0,
      reason: "INSECURE_RELAY_URL"
    };
  }

  const healthUrl = `${relayUrl.replace(/\/+$/, "")}/health`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(healthUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    return {
      ok: res.ok,
      httpStatus: res.status
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      reason: isAbort ? "RELAY_WARM_TIMEOUT" : "RELAY_WARM_UNREACHABLE"
    };
  } finally {
    clearTimeout(timeout);
  }
}
