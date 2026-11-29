import { ProxyAgent, fetch as undiciFetch } from "undici";

/**
 * Validates and builds an outbound HTTP/HTTPS proxy-backed fetch implementation
 * (e.g. Fixie static-IP proxy via FIXIE_URL) without ever logging embedded credentials.
 */
export function createProxiedFetch(proxyUrl: string): {
  fetchImpl: typeof fetch;
  proxyHostLabel: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(proxyUrl.trim());
  } catch {
    throw new Error("Invalid FIXIE_URL / OUTBOUND_PROXY_URL format");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("FIXIE_URL / OUTBOUND_PROXY_URL must use http:// or https://");
  }

  const agent = new ProxyAgent(parsed.toString());
  const proxyHostLabel = `${parsed.protocol}//${parsed.host}`;

  const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
    return undiciFetch(input as Parameters<typeof undiciFetch>[0], {
      ...(init as Parameters<typeof undiciFetch>[1]),
      dispatcher: agent
    }) as unknown as Promise<Response>;
  }) as typeof fetch;

  return { fetchImpl, proxyHostLabel };
}
