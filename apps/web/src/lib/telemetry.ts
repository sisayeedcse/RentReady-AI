/**
 * PII-Scrubbing Client Telemetry Utility (Sentry / Incident Collector Ready).
 * Strips JWTs, Bangladesh phone numbers, emails, and voice transcripts before any outbound log.
 */

const JWT_RE = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BD_PHONE_RE = /(?:\+?88)?01[3-9]\d{8}\b/g;

export function scrubPiiText(raw: string): string {
  return raw
    .replace(JWT_RE, "[REDACTED_JWT]")
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(BD_PHONE_RE, "[REDACTED_PHONE]");
}

const SENSITIVE_KEYS = new Set([
  "authorization",
  "token",
  "access_token",
  "password",
  "otp",
  "transcript",
  "raw_transcript",
  "edited_transcript",
  "phone",
  "phone_e164",
  "email"
]);

export function scrubTelemetryPayload(value: unknown): unknown {
  if (typeof value === "string") return scrubPiiText(value);
  if (Array.isArray(value)) return value.map(scrubTelemetryPayload);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = scrubTelemetryPayload(v);
      }
    }
    return out;
  }
  return value;
}
