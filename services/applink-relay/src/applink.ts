/**
 * Banglalink AppLink SMS MT client & strict response parser.
 * Follows official hSenidMobileCPaaS/Applink-as-a-Skill rules:
 * - Hardcoded allowlist endpoint: https://api.applink.com.bd/sms/send
 * - POST Content-Type: application/json;charset=utf-8
 * - Credentials in JSON body; NEVER log password
 * - CRITICAL: AppLink often returns HTTP 200 OK for logical failures (E1303, E1313, etc.).
 *   Success is ONLY body.statusCode === "S1000".
 */

export const APPLINK_SMS_SEND_URL = "https://api.applink.com.bd/sms/send" as const;
export const APPLINK_OTP_REQUEST_URL = "https://api.applink.com.bd/otp/request" as const;
export const APPLINK_OTP_VERIFY_URL = "https://api.applink.com.bd/otp/verify" as const;
export const APPLINK_SUBSCRIPTION_SEND_URL = "https://api.applink.com.bd/subscription/send" as const;
export const APPLINK_SUBSCRIPTION_QUERY_BASE_URL =
  "https://api.applink.com.bd/subscription/query-base" as const;
const UPSTREAM_TIMEOUT_MS = 15_000;

/**
 * Per official hSenidMobileCPaaS/Applink-as-a-Skill:
 * Send the no-`+` tel:880... form across SMS, Subscription, and OTP endpoints
 * so one normalized address format works consistently (avoids E1951 / E1325).
 */
export function normalizeApplinkTelAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.startsWith("tel:+")) {
    return `tel:${trimmed.slice(5)}`;
  }
  return trimmed;
}

export interface ApplinkSmsRequest {
  message: string;
  destinationAddresses: string[];
  deliveryStatusRequest?: "0" | "1";
}

export interface ApplinkSubscriptionRequestPayload {
  subscriberId: string;
  action: "0" | "1";
}

export interface ApplinkSubscriptionParsedResult extends ApplinkParsedResult {
  subscriptionStatus: string | null;
}

export interface ApplinkBaseSizeParsedResult extends ApplinkParsedResult {
  baseSize: number | null;
}

export interface ApplinkOtpRequestPayload {
  subscriberId: string;
  applicationHash?: string;
}

export interface ApplinkOtpVerifyPayload {
  referenceNo: string;
  otp: string;
}

export interface ApplinkOtpParsedResult extends ApplinkParsedResult {
  referenceNo: string | null;
  subscriberId?: string | null;
  subscriptionStatus?: string | null;
}

export interface ApplinkParsedResult {
  ok: boolean;
  httpStatus: number;
  statusCode: string;
  statusDetail: string;
  requestId: string | null;
  errorCategory:
    | "none"
    | "ip_not_provisioned"
    | "auth_failed"
    | "provider_rejected"
    | "network_or_parse_error";
}

export function parseApplinkResponse(httpStatus: number, rawBody: unknown): ApplinkParsedResult {
  const body = (typeof rawBody === "object" && rawBody !== null ? rawBody : {}) as Record<
    string,
    unknown
  >;

  const statusCode = typeof body.statusCode === "string" ? body.statusCode : "UNKNOWN";
  const statusDetail =
    typeof body.statusDetail === "string"
      ? body.statusDetail.slice(0, 200)
      : `Unexpected AppLink response (HTTP ${httpStatus})`;
  const requestId = typeof body.requestId === "string" ? body.requestId : null;

  if (statusCode === "S1000") {
    // Per Applink-as-a-Skill: also inspect destinationResponses so partial/per-recipient errors are never misreported as success.
    if (Array.isArray(body.destinationResponses) && body.destinationResponses.length > 0) {
      const failedEntry = (body.destinationResponses as Array<Record<string, unknown>>).find(
        (entry) => typeof entry?.statusCode === "string" && entry.statusCode !== "S1000"
      );
      if (failedEntry) {
        const entryCode = String(failedEntry.statusCode);
        const entryDetail =
          typeof failedEntry.statusDetail === "string"
            ? failedEntry.statusDetail.slice(0, 200)
            : `Recipient rejected (${entryCode})`;
        return {
          ok: false,
          httpStatus,
          statusCode: entryCode,
          statusDetail: entryDetail,
          requestId,
          errorCategory:
            entryCode === "E1303"
              ? "ip_not_provisioned"
              : entryCode === "E1313"
                ? "auth_failed"
                : "provider_rejected"
        };
      }
    }
    return {
      ok: true,
      httpStatus,
      statusCode,
      statusDetail,
      requestId,
      errorCategory: "none"
    };
  }

  if (statusCode === "E1303") {
    return {
      ok: false,
      httpStatus,
      statusCode,
      statusDetail,
      requestId,
      errorCategory: "ip_not_provisioned"
    };
  }

  if (statusCode === "E1313") {
    return {
      ok: false,
      httpStatus,
      statusCode,
      statusDetail,
      requestId,
      errorCategory: "auth_failed"
    };
  }

  return {
    ok: false,
    httpStatus,
    statusCode,
    statusDetail,
    requestId,
    errorCategory: statusCode === "UNKNOWN" ? "network_or_parse_error" : "provider_rejected"
  };
}

export async function sendApplinkSms(params: {
  applicationId: string;
  password: string;
  payload: ApplinkSmsRequest;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkParsedResult> {
  const { applicationId, password, payload, fetchImpl = fetch } = params;

  const requestBody = {
    version: "1.0",
    applicationId,
    password,
    message: payload.message,
    destinationAddresses: payload.destinationAddresses.map(normalizeApplinkTelAddress),
    deliveryStatusRequest: payload.deliveryStatusRequest ?? "0"
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetchImpl(APPLINK_SMS_SEND_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json;charset=utf-8"
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    let json: unknown = null;
    try {
      json = await response.json();
    } catch {
      return {
        ok: false,
        httpStatus: response.status,
        statusCode: "PARSE_ERROR",
        statusDetail: `Non-JSON response from AppLink (HTTP ${response.status})`,
        requestId: null,
        errorCategory: "network_or_parse_error"
      };
    }

    return parseApplinkResponse(response.status, json);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      statusCode: isAbort ? "UPSTREAM_TIMEOUT" : "NETWORK_ERROR",
      statusDetail: isAbort ? "AppLink gateway timed out" : "Network error contacting AppLink",
      requestId: null,
      errorCategory: "network_or_parse_error"
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function requestApplinkOtp(params: {
  applicationId: string;
  password: string;
  payload: ApplinkOtpRequestPayload;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkOtpParsedResult> {
  const { applicationId, password, payload, fetchImpl = fetch } = params;

  const requestBody: Record<string, unknown> = {
    applicationId,
    password,
    subscriberId: normalizeApplinkTelAddress(payload.subscriberId),
    applicationMetaData: {
      client: "WEBAPP",
      device: "RentReady-Web",
      os: "web",
      appCode: "https://rentready-ai.thenerds.workers.dev"
    }
  };
  if (payload.applicationHash) {
    requestBody.applicationHash = payload.applicationHash;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetchImpl(APPLINK_OTP_REQUEST_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=utf-8" },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!json) {
      return {
        ok: false,
        httpStatus: response.status,
        statusCode: "PARSE_ERROR",
        statusDetail: `Non-JSON response from AppLink OTP (HTTP ${response.status})`,
        requestId: null,
        referenceNo: null,
        errorCategory: "network_or_parse_error"
      };
    }

    const base = parseApplinkResponse(response.status, json);
    const referenceNo = typeof json.referenceNo === "string" ? json.referenceNo : null;
    return { ...base, referenceNo };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      statusCode: isAbort ? "UPSTREAM_TIMEOUT" : "NETWORK_ERROR",
      statusDetail: isAbort ? "AppLink OTP gateway timed out" : "Network error contacting AppLink OTP",
      requestId: null,
      referenceNo: null,
      errorCategory: "network_or_parse_error"
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyApplinkOtp(params: {
  applicationId: string;
  password: string;
  payload: ApplinkOtpVerifyPayload;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkOtpParsedResult> {
  const { applicationId, password, payload, fetchImpl = fetch } = params;

  const requestBody = {
    applicationId,
    password,
    referenceNo: payload.referenceNo,
    otp: payload.otp
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetchImpl(APPLINK_OTP_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=utf-8" },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!json) {
      return {
        ok: false,
        httpStatus: response.status,
        statusCode: "PARSE_ERROR",
        statusDetail: `Non-JSON response from AppLink OTP verify (HTTP ${response.status})`,
        requestId: null,
        referenceNo: payload.referenceNo,
        errorCategory: "network_or_parse_error"
      };
    }

    const base = parseApplinkResponse(response.status, json);
    const subscriberId = typeof json.subscriberId === "string" ? json.subscriberId : null;
    const subscriptionStatus =
      typeof json.subscriptionStatus === "string" ? json.subscriptionStatus : null;
    return { ...base, referenceNo: payload.referenceNo, subscriberId, subscriptionStatus };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      statusCode: isAbort ? "UPSTREAM_TIMEOUT" : "NETWORK_ERROR",
      statusDetail: isAbort ? "AppLink OTP verify timed out" : "Network error contacting AppLink OTP",
      requestId: null,
      referenceNo: payload.referenceNo,
      errorCategory: "network_or_parse_error"
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendApplinkSubscription(params: {
  applicationId: string;
  password: string;
  payload: ApplinkSubscriptionRequestPayload;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkSubscriptionParsedResult> {
  const { applicationId, password, payload, fetchImpl = fetch } = params;

  const requestBody = {
    applicationId,
    password,
    subscriberId: normalizeApplinkTelAddress(payload.subscriberId),
    action: payload.action
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetchImpl(APPLINK_SUBSCRIPTION_SEND_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=utf-8" },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!json) {
      return {
        ok: false,
        httpStatus: response.status,
        statusCode: "PARSE_ERROR",
        statusDetail: `Non-JSON response from AppLink Subscription (HTTP ${response.status})`,
        requestId: null,
        subscriptionStatus: null,
        errorCategory: "network_or_parse_error"
      };
    }

    const base = parseApplinkResponse(response.status, json);
    const subscriptionStatus =
      typeof json.subscriptionStatus === "string" ? json.subscriptionStatus : null;
    return { ...base, subscriptionStatus };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      statusCode: isAbort ? "UPSTREAM_TIMEOUT" : "NETWORK_ERROR",
      statusDetail: isAbort
        ? "AppLink subscription gateway timed out"
        : "Network error contacting AppLink subscription",
      requestId: null,
      subscriptionStatus: null,
      errorCategory: "network_or_parse_error"
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function queryApplinkBaseSize(params: {
  applicationId: string;
  password: string;
  fetchImpl?: typeof fetch;
}): Promise<ApplinkBaseSizeParsedResult> {
  const { applicationId, password, fetchImpl = fetch } = params;

  const requestBody = {
    applicationId,
    password
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const response = await fetchImpl(APPLINK_SUBSCRIPTION_QUERY_BASE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json;charset=utf-8" },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!json) {
      return {
        ok: false,
        httpStatus: response.status,
        statusCode: "PARSE_ERROR",
        statusDetail: `Non-JSON response from AppLink Base Size (HTTP ${response.status})`,
        requestId: null,
        baseSize: null,
        errorCategory: "network_or_parse_error"
      };
    }

    const base = parseApplinkResponse(response.status, json);
    const parsedSize =
      typeof json.baseSize === "string" || typeof json.baseSize === "number"
        ? Number.parseInt(String(json.baseSize), 10)
        : Number.NaN;
    return { ...base, baseSize: Number.isFinite(parsedSize) ? parsedSize : null };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      statusCode: isAbort ? "UPSTREAM_TIMEOUT" : "NETWORK_ERROR",
      statusDetail: isAbort ? "AppLink query-base timed out" : "Network error contacting AppLink",
      requestId: null,
      baseSize: null,
      errorCategory: "network_or_parse_error"
    };
  } finally {
    clearTimeout(timeout);
  }
}
