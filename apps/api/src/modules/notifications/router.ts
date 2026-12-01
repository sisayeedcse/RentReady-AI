import { isBanglalinkPrefix } from "@rentready/shared";
import { type ApplinkRelayResult, dispatchApplinkSmsViaRelay } from "./applink.js";

export type SmsProviderRoute = "applink" | "bd_aggregator";

export interface SmsRouterEnv {
  relayUrl?: string;
  relaySecret?: string;
  allowInsecureLocalRelay?: boolean;
  bdSmsGatewayUrl?: string;
  bdSmsApiKey?: string;
  bdSmsSenderId?: string;
}

export interface RoutedSmsResult extends ApplinkRelayResult {
  provider: SmsProviderRoute;
}

/**
 * Deterministically picks the outbound SMS provider for a Bangladesh mobile number:
 * - Banglalink (019 / 014) -> Banglalink AppLink SMS MT via fixed-IP relay.
 * - Non-Banglalink (GP/Robi/Airtel/Teletalk) -> BTRC aggregator if configured, else AppLink relay.
 */
export function selectSmsProviderRoute(phoneE164: string, env: SmsRouterEnv): SmsProviderRoute {
  if (isBanglalinkPrefix(phoneE164)) {
    return "applink";
  }
  if (env.bdSmsGatewayUrl && env.bdSmsApiKey && env.bdSmsGatewayUrl.startsWith("https://")) {
    return "bd_aggregator";
  }
  return "applink";
}

export async function dispatchRoutedSms(params: {
  phoneE164: string;
  applinkSubscriberId?: string | null;
  message: string;
  env: SmsRouterEnv;
  fetchImpl?: typeof fetch;
}): Promise<RoutedSmsResult> {
  const route = selectSmsProviderRoute(params.phoneE164, params.env);

  if (route === "bd_aggregator" && params.env.bdSmsGatewayUrl && params.env.bdSmsApiKey) {
    const fetchImpl =
      params.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetchImpl(params.env.bdSmsGatewayUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.env.bdSmsApiKey}`
        },
        body: JSON.stringify({
          to: params.phoneE164,
          sender_id: params.env.bdSmsSenderId ?? "RentReady",
          message: params.message
        }),
        signal: controller.signal
      });
      const json = (await res.json().catch(() => null)) as {
        statusCode?: string;
        messageId?: string;
        statusDetail?: string;
      } | null;
      const ok = res.ok && (!json?.statusCode || json.statusCode === "S1000" || json.statusCode === "200");
      return {
        provider: "bd_aggregator",
        ok,
        httpStatus: res.status,
        statusCode: json?.statusCode ?? (ok ? "S1000" : `HTTP_${res.status}`),
        statusDetail: String(json?.statusDetail ?? (ok ? "Accepted by BD SMS gateway" : "Gateway rejected SMS")).slice(0, 200),
        requestId: json?.messageId ?? null,
        errorCategory: ok ? "none" : "provider_rejected"
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      return {
        provider: "bd_aggregator",
        ok: false,
        httpStatus: 0,
        statusCode: isAbort ? "GATEWAY_TIMEOUT" : "GATEWAY_UNREACHABLE",
        statusDetail: isAbort ? "BD SMS gateway timed out" : "Unable to reach BD SMS gateway",
        requestId: null,
        errorCategory: "network_or_parse_error"
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  if (!params.env.relayUrl || !params.env.relaySecret) {
    return {
      provider: "applink",
      ok: false,
      httpStatus: 503,
      statusCode: "RELAY_NOT_CONFIGURED",
      statusDetail: "AppLink fixed-IP relay is not configured on server",
      requestId: null,
      errorCategory: "network_or_parse_error"
    };
  }

  const res = await dispatchApplinkSmsViaRelay({
    relayUrl: params.env.relayUrl,
    sharedSecret: params.env.relaySecret,
    phoneE164: params.phoneE164,
    applinkSubscriberId: params.applinkSubscriberId,
    message: params.message,
    allowInsecureHttpRelay: params.env.allowInsecureLocalRelay,
    fetchImpl: params.fetchImpl
  });

  return {
    provider: "applink",
    ...res
  };
}
