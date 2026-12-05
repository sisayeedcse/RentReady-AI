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
      ],
      ["GET", "/api/admin/renewal-requests"],
      [
        "POST",
        "/api/admin/renewal-requests/11111111-1111-4111-8111-111111111111/review",
        JSON.stringify({ decision: "approve" })
      ],
      ["GET", "/api/admin/boost-requests"],
      [
        "POST",
        "/api/admin/boost-requests/11111111-1111-4111-8111-111111111111/review",
        JSON.stringify({ decision: "approve" })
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

  it("validates public lease requests strictly and rejects malformed payloads/phones with 400", async () => {
    const app = createApiApp();
    const badPhone = await app.request("/api/public/lease-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        unit_id: "11111111-1111-4111-8111-111111111111",
        applicant_name: "Tanvir Ahmed",
        applicant_phone: "12345",
        preferred_move_in: "2027-01-01"
      })
    });
    expect(badPhone.status).toBe(400);

    const validNoDb = await app.request("/api/public/lease-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        unit_id: "11111111-1111-4111-8111-111111111111",
        applicant_name: "Tanvir Ahmed",
        applicant_phone: "01924112064",
        preferred_move_in: "2027-01-01"
      })
    });
    expect(validNoDb.status).toBe(503);
  });

  it("fails closed with 401 on subscription activation, PDPA NID verification, and lease-request inbox routes", async () => {
    const app = createApiApp();
    const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon" };
    const routes: Array<[string, string, string?]> = [
      ["POST", "/api/subscription/activate", JSON.stringify({ plan_tier: "pro", duration_days: 30 })],
      ["POST", "/api/subscription/trial"],
      ["GET", "/api/subscription/renewal-requests"],
      [
        "POST",
        "/api/subscription/renewal-requests",
        JSON.stringify({ plan_tier: "pro", payment_method: "bkash", reference_no: "BK99887766" })
      ],
      ["POST", "/api/profile/verify-nid", JSON.stringify({ nid_number: "1234567890", date_of_birth: "1990-05-15" })],
      [
        "POST",
        "/api/tenants/11111111-1111-4111-8111-111111111111/verify-nid",
        JSON.stringify({ nid_number: "1234567890", date_of_birth: "1990-05-15" })
      ],
      ["GET", "/api/lease-requests"],
      [
        "POST",
        "/api/lease-requests/11111111-1111-4111-8111-111111111111/decision",
        JSON.stringify({ action: "approve" })
      ],
      ["GET", "/api/marketplace/boost-requests"],
      [
        "POST",
        "/api/marketplace/boost-requests",
        JSON.stringify({
          unit_id: "11111111-1111-4111-8111-111111111111",
          package_code: "featured_7d",
          payment_method: "bkash",
          reference_no: "BKBOOST123"
        })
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
});
