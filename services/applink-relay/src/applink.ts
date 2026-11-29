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
const UPSTREAM_TIMEOUT_MS = 15_000;

export interface ApplinkSmsRequest {
  message: string;
  destinationAddresses: string[];
  deliveryStatusRequest?: "0" | "1";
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
    destinationAddresses: payload.destinationAddresses,
    deliveryStatusRequest: payload.deliveryStatusRequest ?? "1"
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
    subscriberId: payload.subscriberId,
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
    return { ...base, referenceNo: payload.referenceNo };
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
