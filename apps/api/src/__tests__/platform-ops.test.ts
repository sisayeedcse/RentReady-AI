import { describe, expect, it } from "vitest";
import { createApiApp } from "../app.js";

describe("Phase 2 & 3 — AppLink 2-Way Callbacks, QR Receipt Verify & Admin Ops Security", () => {
  it("fails closed with 401 on all /api/admin/* endpoints when unauthenticated", async () => {
    const app = createApiApp();
    const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon" };

    const routes: Array<[string, string, string?]> = [
      ["GET", "/api/admin/me"],
      ["GET", "/api/admin/overview"],
      ["GET", "/api/admin/landlords"],
      [
        "PATCH",
        "/api/admin/landlords/11111111-1111-4111-8111-111111111111/plan",
        JSON.stringify({ plan_tier: "pro" })
      ]
    ];

    for (const [method, path, body] of routes) {
      const res = await app.request(
        path,
        {
          method,
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body
        },
        env
      );
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it("authenticates 2-way AppLink subscription callbacks, enforces password when set, and never leaks secrets", async () => {
    const app = createApiApp();
    const secretPw = "APPLINK_CB_SECRET_999";
    const env = {
      APPLINK_APPLICATION_ID: "APP_019181",
      APPLINK_CALLBACK_PASSWORD: secretPw
    };

    // Wrong app ID -> 401 E1313
    const badApp = await app.request(
      "/api/applink/subscription/notify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: "APP_WRONG",
          password: secretPw,
          subscriberId: "tel:B%3DMasked123456",
          status: "REGISTERED"
        })
      },
      env
    );
    expect(badApp.status).toBe(401);
    expect(await badApp.json()).toMatchObject({ statusCode: "E1313" });

    // Wrong password -> 401 E1313
    const badPw = await app.request(
      "/api/applink/subscription/notify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: "APP_019181",
          password: "wrong-password",
          subscriberId: "tel:B%3DMasked123456",
          status: "REGISTERED"
        })
      },
      env
    );
    expect(badPw.status).toBe(401);

    // Valid callback -> 200 S1000 and never echoes password
    const okRes = await app.request(
      "/api/applink/subscription/notify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: "APP_019181",
          password: secretPw,
          subscriberId: "tel:B%3DMasked123456",
          status: "REGISTERED",
          frequency: "monthly",
          timeStamp: "20261201190000"
        })
      },
      env
    );
    expect(okRes.status).toBe(200);
    const text = await okRes.text();
    expect(text).not.toContain(secretPw);
    expect(JSON.parse(text)).toMatchObject({ statusCode: "S1000" });

    // SMS Delivery Status Report callback -> 200 S1000
    const reportRes = await app.request(
      "/api/applink/sms/report",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: "1120112480205874",
          destinationAddress: "tel:B%3DMasked123456",
          deliveryStatus: "DELIVERED",
          timeStamp: "20261201190100"
        })
      },
      env
    );
    expect(reportRes.status).toBe(200);
    expect(await reportRes.json()).toMatchObject({ statusCode: "S1000" });
  });

  it("validates QR receipt verification codes strictly and rejects malformed codes with 400", async () => {
    const app = createApiApp();
    const env = {};

    const invalid = await app.request("/api/receipts/verify/NOT-A-CODE", { method: "GET" }, env);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ verified: false });

    // Well-formed code reaches service check (503 when Supabase env not supplied in unit test)
    const validFmt = await app.request("/api/receipts/verify/RR-202612-ABCDEF", { method: "GET" }, env);
    expect(validFmt.status).toBe(503);
  });
});
