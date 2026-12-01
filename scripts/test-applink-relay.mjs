/**
 * Manual Banglalink AppLink Relay Smoke Test (for whitelisted test numbers ONLY).
 * NEVER run in automated CI tests. NEVER logs APPLINK_PASSWORD or RELAY_SHARED_SECRET.
 *
 * Usage (PowerShell):
 *   $env:APPLINK_RELAY_URL="https://rentready-applink-relay.onrender.com"
 *   node scripts/test-applink-relay.mjs 88019XXXXXXXX
 *   node scripts/test-applink-relay.mjs 88019XXXXXXXX --subscribe
 *   node scripts/test-applink-relay.mjs --base-size
 */

import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function parseEnvFile(filePath) {
  const out = {};
  if (!existsSync(filePath)) return out;
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[key] = val;
  }
  return out;
}

const args = process.argv.slice(2);
const wantBaseSize = args.includes("--base-size");
const wantSubscribe = args.includes("--subscribe");
const rawPhone = args.find((a) => !a.startsWith("--"))?.trim();

if (!wantBaseSize && !rawPhone) {
  console.error("Usage: node scripts/test-applink-relay.mjs 88019XXXXXXXX [--subscribe] | --base-size");
  process.exit(1);
}

const apiVars = parseEnvFile(resolve(process.cwd(), "apps/api/.dev.vars"));
const relayUrl = (
  process.env.APPLINK_RELAY_URL ||
  apiVars.APPLINK_RELAY_URL ||
  "http://127.0.0.1:8788"
).replace(/\/+$/, "");
const sharedSecret = process.env.RELAY_SHARED_SECRET || apiVars.RELAY_SHARED_SECRET;

if (!sharedSecret) {
  console.error("Missing RELAY_SHARED_SECRET in environment or apps/api/.dev.vars");
  process.exit(1);
}

async function callRelay(path, payload) {
  const rawBody = JSON.stringify(payload);
  const timestampSec = String(Math.floor(Date.now() / 1000));
  const nonce = randomUUID();
  const signature = createHmac("sha256", sharedSecret)
    .update(`${timestampSec}.${nonce}.${rawBody}`)
    .digest("hex");

  const res = await fetch(`${relayUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-relay-timestamp": timestampSec,
      "x-relay-nonce": nonce,
      "x-relay-signature": signature
    },
    body: rawBody
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

if (wantBaseSize) {
  console.log(`Querying subscriber base size via ${relayUrl}/relay/applink/subscription/query-base`);
  const { status, data } = await callRelay("/relay/applink/subscription/query-base", {});
  console.log("HTTP Status:", status);
  console.log("Sanitized Response:", JSON.stringify(data, null, 2));
  process.exit(data?.ok ? 0 : 1);
}

const cleaned = rawPhone.replace(/[\s\-()]/g, "");
const normalized = cleaned.startsWith("01")
  ? `880${cleaned.slice(1)}`
  : cleaned.startsWith("+8801")
    ? cleaned.slice(1)
    : cleaned;

if (!/^8801[3-9]\d{8}$/.test(normalized)) {
  console.error(`Invalid Bangladesh phone number: ${rawPhone}`);
  process.exit(1);
}

const maskedLabel = `tel:${normalized.slice(0, 7)}****`;

if (wantSubscribe) {
  console.log(`Subscribing ${maskedLabel} via ${relayUrl}/relay/applink/subscription/send (action=1)`);
  const sub = await callRelay("/relay/applink/subscription/send", {
    subscriberId: `tel:${normalized}`,
    action: "1"
  });
  console.log("Subscription HTTP Status:", sub.status);
  console.log("Subscription Response:", JSON.stringify(sub.data, null, 2));
}

const payload = {
  message: "RentReady Test SMS (APP_019181): AppLink integration verified.",
  destinationAddresses: [`tel:${normalized}`],
  deliveryStatusRequest: "0"
};

console.log(`Sending signed test SMS via ${relayUrl}/relay/applink/sms/send -> ${maskedLabel}`);

const { status, data } = await callRelay("/relay/applink/sms/send", payload);
console.log("HTTP Status:", status);
console.log("Sanitized Response:", JSON.stringify(data, null, 2));

if (data?.ok === true && data?.statusCode === "S1000") {
  console.log("\nSUCCESS: AppLink accepted the SMS (statusCode: S1000)!");
  process.exit(0);
}

if (data?.statusCode === "E1303") {
  console.error("\nACTION NEEDED (E1303): Your outbound IPv4 is not whitelisted in AppLink.");
} else if (data?.statusCode === "E1313") {
  console.error("\nACTION NEEDED (E1313): Auth failed. Check APPLINK_APPLICATION_ID & APPLINK_PASSWORD.");
} else if (data?.statusCode === "E1951") {
  console.error(
    "\nACTION NEEDED (E1951): Subscriber is not registered to APP_019181 yet (or masked ID required). Try re-running with --subscribe, or send 'START <keyword>' to 21213 from your Banglalink handset."
  );
}
process.exit(1);
