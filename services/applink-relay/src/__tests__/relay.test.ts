import { describe, expect, it, vi } from "vitest";
import {
  APPLINK_OTP_REQUEST_URL,
  APPLINK_OTP_VERIFY_URL,
  APPLINK_SMS_SEND_URL,
  APPLINK_SUBSCRIPTION_QUERY_BASE_URL,
  APPLINK_SUBSCRIPTION_SEND_URL
} from "../applink.js";
import { createRelayApp } from "../app.js";
import { signRelayPayload } from "../hmac.js";
import { createProxiedFetch } from "../proxy.js";

const TEST_SECRET = "test-relay-secret-32-chars-minimum";
const TEST_APP_ID = "APP_TEST_01";
const TEST_PASSWORD = "SUPER_SECRET_PASSWORD_DO_NOT_LEAK";
const FIXED_NOW_MS = 1_763_812_800_000;
const FIXED_TS = String(Math.floor(FIXED_NOW_MS / 1000));

function makeMockFetch(status: number, body: unknown): typeof fetch {
  return vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
}

describe("AppLink Fixed-IP Relay", () => {
  it("returns 200 on GET /health", async () => {
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD
    });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string; service: string };
    expect(json.status).toBe("ok");
    expect(json.service).toBe("rentready-applink-relay");
  });

  it("rejects unsigned requests with 401", async () => {
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD
    });
    const res = await app.request("/relay/applink/sms/send", {
      method: "POST",
      body: JSON.stringify({ message: "hi", destinationAddresses: ["tel:+8801959979376"] })
    });
    expect(res.status).toBe(401);
  });

  it("rejects expired timestamps (>60s skew) with 401", async () => {
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      nowMs: () => FIXED_NOW_MS
    });
    const staleTs = String(Math.floor(FIXED_NOW_MS / 1000) - 120);
    const rawBody = JSON.stringify({
      message: "Rent reminder",
      destinationAddresses: ["tel:+8801959979376"]
    });
    const sig = signRelayPayload(TEST_SECRET, staleTs, rawBody);

    const res = await app.request("/relay/applink/sms/send", {
      method: "POST",
      headers: { "x-relay-timestamp": staleTs, "x-relay-signature": sig },
      body: rawBody
    });
    expect(res.status).toBe(401);
  });

  it("succeeds ONLY when AppLink returns statusCode S1000 and never leaks password", async () => {
    const mockFetch = makeMockFetch(200, {
      statusCode: "S1000",
      statusDetail: "Success",
      requestId: "MSG_20261122_001"
    });
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      fetchImpl: mockFetch,
      nowMs: () => FIXED_NOW_MS
    });

    const rawBody = JSON.stringify({
      message: "RentReady: BDT 8,000 received for Unit 3B.",
      destinationAddresses: ["tel:+8801959979376"]
    });
    const sig = signRelayPayload(TEST_SECRET, FIXED_TS, rawBody);

    const res = await app.request("/relay/applink/sms/send", {
      method: "POST",
      headers: { "x-relay-timestamp": FIXED_TS, "x-relay-signature": sig },
      body: rawBody
    });

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(TEST_PASSWORD);
    const json = JSON.parse(text) as { ok: boolean; statusCode: string; requestId: string };
    expect(json.ok).toBe(true);
    expect(json.statusCode).toBe("S1000");
    expect(json.requestId).toBe("MSG_20261122_001");
    expect(mockFetch).toHaveBeenCalledWith(
      APPLINK_SMS_SEND_URL,
      expect.objectContaining({ method: "POST" })
    );
  });

  it("treats HTTP 200 OK with E1303 (unprovisioned IP) as a failure", async () => {
    const mockFetch = makeMockFetch(200, {
      statusCode: "E1303",
      statusDetail: "IP address is not provisioned"
    });
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      fetchImpl: mockFetch,
      nowMs: () => FIXED_NOW_MS
    });

    const rawBody = JSON.stringify({
      message: "Test SMS",
      destinationAddresses: ["tel:+8801959979376"]
    });
    const sig = signRelayPayload(TEST_SECRET, FIXED_TS, rawBody);

    const res = await app.request("/relay/applink/sms/send", {
      method: "POST",
      headers: { "x-relay-timestamp": FIXED_TS, "x-relay-signature": sig },
      body: rawBody
    });

    expect(res.status).toBe(502);
    const json = (await res.json()) as { ok: boolean; statusCode: string; errorCategory: string };
    expect(json.ok).toBe(false);
    expect(json.statusCode).toBe("E1303");
    expect(json.errorCategory).toBe("ip_not_provisioned");
  });

  it("treats HTTP 200 OK with E1313 (auth failed) as a failure", async () => {
    const mockFetch = makeMockFetch(200, {
      statusCode: "E1313",
      statusDetail: "Authentication failed"
    });
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      fetchImpl: mockFetch,
      nowMs: () => FIXED_NOW_MS
    });

    const rawBody = JSON.stringify({
      message: "Test SMS",
      destinationAddresses: ["tel:+8801959979376"]
    });
    const sig = signRelayPayload(TEST_SECRET, FIXED_TS, rawBody);

    const res = await app.request("/relay/applink/sms/send", {
      method: "POST",
      headers: { "x-relay-timestamp": FIXED_TS, "x-relay-signature": sig },
      body: rawBody
    });

    expect(res.status).toBe(502);
    const json = (await res.json()) as { ok: boolean; statusCode: string; errorCategory: string };
    expect(json.ok).toBe(false);
    expect(json.statusCode).toBe("E1313");
    expect(json.errorCategory).toBe("auth_failed");
  });

  it("rejects replayed signed requests within the 60s window with 401", async () => {
    const mockFetch = makeMockFetch(200, {
      statusCode: "S1000",
      statusDetail: "Success",
      requestId: "MSG_REPLAY_001"
    });
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      fetchImpl: mockFetch,
      nowMs: () => FIXED_NOW_MS
    });

    const rawBody = JSON.stringify({
      message: "RentReady receipt",
      destinationAddresses: ["tel:+8801959979376"]
    });
    const nonce = "nonce-12345678";
    const sig = signRelayPayload(TEST_SECRET, FIXED_TS, rawBody, nonce);
    const headers = {
      "x-relay-timestamp": FIXED_TS,
      "x-relay-nonce": nonce,
      "x-relay-signature": sig
    };

    const first = await app.request("/relay/applink/sms/send", { method: "POST", headers, body: rawBody });
    expect(first.status).toBe(200);
    expect(first.headers.get("x-content-type-options")).toBe("nosniff");
    expect(first.headers.get("cache-control")).toBe("no-store");

    const replay = await app.request("/relay/applink/sms/send", { method: "POST", headers, body: rawBody });
    expect(replay.status).toBe(401);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("rejects oversized payloads with 413 and enforces rate limiting with 429", async () => {
    const mockFetch = makeMockFetch(200, { statusCode: "S1000", statusDetail: "Success", requestId: "R1" });
    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      fetchImpl: mockFetch,
      nowMs: () => FIXED_NOW_MS,
      maxRequestsPerMinute: 2
    });

    const huge = "x".repeat(20_000);
    const bigRes = await app.request("/relay/applink/sms/send", { method: "POST", body: huge });
    expect(bigRes.status).toBe(413);

    const res2 = await app.request("/relay/applink/sms/send", { method: "POST", body: "{}" });
    expect(res2.status).toBe(401);

    const limited = await app.request("/relay/applink/sms/send", { method: "POST", body: "{}" });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
  });

  it("validates FIXIE_URL / OUTBOUND_PROXY_URL and redacts credentials from proxyHostLabel", () => {
    const proxied = createProxiedFetch("http://fixie:super-secret-pass@criterium.usefixie.com:80");
    expect(proxied.proxyHostLabel).toBe("http://criterium.usefixie.com");
    expect(proxied.proxyHostLabel).not.toContain("super-secret-pass");
    expect(() => createProxiedFetch("ftp://bad-proto.example")).toThrow();
    expect(() => createProxiedFetch("not-a-url")).toThrow();
  });

  it("handles HMAC-signed AppLink OTP request & verify strictly on S1000, enforces Banglalink prefix, and never leaks secrets", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: "S1000",
            statusDetail: "OTP sent",
            referenceNo: "OTP_REF_9001"
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: "S1000",
            statusDetail: "Verified",
            subscriptionStatus: "REGISTERED",
            subscriberId: "tel:B%3DMaskedSubscriberToken12345"
          }),
          { status: 200 }
        )
      ) as unknown as typeof fetch;

    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      fetchImpl: mockFetch,
      nowMs: () => FIXED_NOW_MS
    });

    // Non-Banglalink 017 number must be rejected with 400
    const badBody = JSON.stringify({ subscriberId: "tel:+8801711000111" });
    const badSig = signRelayPayload(TEST_SECRET, FIXED_TS, badBody, "otp-nonce-bad");
    const badRes = await app.request("/relay/applink/otp/request", {
      method: "POST",
      headers: {
        "x-relay-timestamp": FIXED_TS,
        "x-relay-nonce": "otp-nonce-bad",
        "x-relay-signature": badSig
      },
      body: badBody
    });
    expect(badRes.status).toBe(400);

    // Valid Banglalink OTP request
    const reqBody = JSON.stringify({ subscriberId: "tel:+8801959979376" });
    const reqSig = signRelayPayload(TEST_SECRET, FIXED_TS, reqBody, "otp-nonce-1");
    const reqRes = await app.request("/relay/applink/otp/request", {
      method: "POST",
      headers: {
        "x-relay-timestamp": FIXED_TS,
        "x-relay-nonce": "otp-nonce-1",
        "x-relay-signature": reqSig
      },
      body: reqBody
    });
    expect(reqRes.status).toBe(200);
    const reqText = await reqRes.text();
    expect(reqText).not.toContain(TEST_PASSWORD);
    expect(JSON.parse(reqText)).toMatchObject({ ok: true, statusCode: "S1000", referenceNo: "OTP_REF_9001" });
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      APPLINK_OTP_REQUEST_URL,
      expect.objectContaining({ method: "POST" })
    );

    // Valid OTP verification
    const verBody = JSON.stringify({ referenceNo: "OTP_REF_9001", otp: "482910" });
    const verSig = signRelayPayload(TEST_SECRET, FIXED_TS, verBody, "otp-nonce-2");
    const verRes = await app.request("/relay/applink/otp/verify", {
      method: "POST",
      headers: {
        "x-relay-timestamp": FIXED_TS,
        "x-relay-nonce": "otp-nonce-2",
        "x-relay-signature": verSig
      },
      body: verBody
    });
    expect(verRes.status).toBe(200);
    const verText = await verRes.text();
    expect(verText).not.toContain(TEST_PASSWORD);
    expect(verText).not.toContain("482910");
    expect(JSON.parse(verText)).toMatchObject({
      ok: true,
      statusCode: "S1000",
      subscriptionStatus: "REGISTERED",
      subscriberId: "tel:B%3DMaskedSubscriberToken12345"
    });
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      APPLINK_OTP_VERIFY_URL,
      expect.objectContaining({ method: "POST" })
    );
  });

  it("normalizes tel:+880 to tel:880 on the wire, inspects destinationResponses, and supports Subscription + Base Size", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: "S1000",
            statusDetail: "Success.",
            requestId: "REQ_NORM_1",
            destinationResponses: [
              { address: "tel:8801924112064", statusCode: "E1951", statusDetail: "User Already UnRegistered" }
            ]
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: "S1000",
            statusDetail: "Success.",
            subscriptionStatus: "REGISTERED"
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: "S1000",
            statusDetail: "Success.",
            baseSize: "2"
          }),
          { status: 200 }
        )
      );

    const app = createRelayApp({
      sharedSecret: TEST_SECRET,
      applicationId: TEST_APP_ID,
      password: TEST_PASSWORD,
      fetchImpl: mockFetch as unknown as typeof fetch,
      nowMs: () => FIXED_NOW_MS
    });

    // 1. SMS with tel:+880 must be normalized to tel:880 and per-recipient E1951 must fail (502)
    const smsBody = JSON.stringify({
      message: "Rent receipt test",
      destinationAddresses: ["tel:+8801924112064"]
    });
    const smsSig = signRelayPayload(TEST_SECRET, FIXED_TS, smsBody, "sub-nonce-1");
    const smsRes = await app.request("/relay/applink/sms/send", {
      method: "POST",
      headers: {
        "x-relay-timestamp": FIXED_TS,
        "x-relay-nonce": "sub-nonce-1",
        "x-relay-signature": smsSig
      },
      body: smsBody
    });
    expect(smsRes.status).toBe(502);
    expect(await smsRes.json()).toMatchObject({ ok: false, statusCode: "E1951" });
    const sentPayload = JSON.parse((mockFetch.mock.calls[0]?.[1] as RequestInit).body as string);
    expect(sentPayload.destinationAddresses).toEqual(["tel:8801924112064"]);
    expect(sentPayload.deliveryStatusRequest).toBe("0");

    // 2. Subscription register
    const subBody = JSON.stringify({ subscriberId: "tel:+8801924112064", action: "1" });
    const subSig = signRelayPayload(TEST_SECRET, FIXED_TS, subBody, "sub-nonce-2");
    const subRes = await app.request("/relay/applink/subscription/send", {
      method: "POST",
      headers: {
        "x-relay-timestamp": FIXED_TS,
        "x-relay-nonce": "sub-nonce-2",
        "x-relay-signature": subSig
      },
      body: subBody
    });
    expect(subRes.status).toBe(200);
    expect(await subRes.json()).toMatchObject({
      ok: true,
      statusCode: "S1000",
      subscriptionStatus: "REGISTERED"
    });
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      APPLINK_SUBSCRIPTION_SEND_URL,
      expect.objectContaining({ method: "POST" })
    );
    const subSent = JSON.parse((mockFetch.mock.calls[1]?.[1] as RequestInit).body as string);
    expect(subSent.subscriberId).toBe("tel:8801924112064");

    // 3. Base size query
    const baseBody = JSON.stringify({});
    const baseSig = signRelayPayload(TEST_SECRET, FIXED_TS, baseBody, "sub-nonce-3");
    const baseRes = await app.request("/relay/applink/subscription/query-base", {
      method: "POST",
      headers: {
        "x-relay-timestamp": FIXED_TS,
        "x-relay-nonce": "sub-nonce-3",
        "x-relay-signature": baseSig
      },
      body: baseBody
    });
    expect(baseRes.status).toBe(200);
    expect(await baseRes.json()).toMatchObject({ ok: true, statusCode: "S1000", baseSize: 2 });
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      APPLINK_SUBSCRIPTION_QUERY_BASE_URL,
      expect.objectContaining({ method: "POST" })
    );
  });
});
