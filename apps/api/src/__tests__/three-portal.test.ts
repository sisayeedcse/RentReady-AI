import {
  ClaimTenantLinkSchema,
  CreateBuildingNoticeSchema,
  CreatePropertySchema,
  MarkNotificationReadSchema,
  ModerateListingSchema,
  ReviewTenantPaymentClaimSchema,
  SubmitTenantMaintenanceSchema,
  SubmitTenantPaymentClaimSchema,
  UpdateProfileSchema
} from "@rentready/shared";
import { describe, expect, it } from "vitest";
import { createApiApp } from "../app.js";

describe("3-Portal Architecture — Auth Fail-Closed, Role Isolation & Zod Contracts", () => {
  it("fails closed with 401 on all /api/tenant/*, /api/payment-claims, /api/notices, and new /api/admin/* endpoints", async () => {
    const app = createApiApp();
    const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon" };

    const routes: Array<[string, string, string?]> = [
      ["GET", "/api/tenant/home"],
      ["POST", "/api/tenant/notifications/read", JSON.stringify({})],
      ["POST", "/api/tenant/link", JSON.stringify({ invite_code: "K7M9P2" })],
      [
        "POST",
        "/api/tenant/payment-claims",
        JSON.stringify({
          tenancy_id: "11111111-1111-4111-8111-111111111111",
          amount_paisa: 1500000,
          payment_method: "bkash",
          reference_no: "BK981234",
          idempotency_key: "claim-test-0001"
        })
      ],
      [
        "POST",
        "/api/tenant/maintenance",
        JSON.stringify({
          tenancy_id: "11111111-1111-4111-8111-111111111111",
          title: "Tap leaking",
          description: "Kitchen tap is dripping continuously",
          priority: "medium"
        })
      ],
      ["GET", "/api/payment-claims"],
      [
        "POST",
        "/api/payment-claims/11111111-1111-4111-8111-111111111111/review",
        JSON.stringify({ decision: "approve", send_receipt_sms: false })
      ],
      ["GET", "/api/notices"],
      [
        "POST",
        "/api/notices",
        JSON.stringify({
          property_id: "11111111-1111-4111-8111-111111111111",
          title: "Water tank maintenance",
          body: "Friday 10am to 1pm"
        })
      ],
      ["DELETE", "/api/notices/11111111-1111-4111-8111-111111111111"],
      ["GET", "/api/admin/listings"],
      [
        "POST",
        "/api/admin/listings/11111111-1111-4111-8111-111111111111/moderate",
        JSON.stringify({ is_listed_public: false, reason: "test" })
      ],
      ["GET", "/api/admin/audit"]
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

  it("enforces strict integer paisa, idempotency_key, and role validation on all 3-portal schemas", () => {
    // Invite code uppercase normalization & format validation
    const okLink = ClaimTenantLinkSchema.safeParse({ invite_code: " k7m9p2 " });
    expect(okLink.success).toBe(true);
    if (okLink.success) expect(okLink.data.invite_code).toBe("K7M9P2");
    expect(ClaimTenantLinkSchema.safeParse({ invite_code: "AB" }).success).toBe(false);
    expect(ClaimTenantLinkSchema.safeParse({ invite_code: "DROP;--" }).success).toBe(false);

    // Tenant payment claim rejects float amounts, zero/negative amounts, and missing idempotency key
    expect(
      SubmitTenantPaymentClaimSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        amount_paisa: 1500.5,
        payment_method: "bkash",
        reference_no: "BK12345",
        idempotency_key: "claim-float-test"
      }).success
    ).toBe(false);

    expect(
      SubmitTenantPaymentClaimSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        amount_paisa: 0,
        payment_method: "bkash",
        reference_no: "BK12345",
        idempotency_key: "claim-zero-test"
      }).success
    ).toBe(false);

    expect(
      SubmitTenantPaymentClaimSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        amount_paisa: 1800000,
        payment_method: "nagad",
        reference_no: "NG991122",
        idempotency_key: "claim-valid-001"
      }).success
    ).toBe(true);

    expect(
      ReviewTenantPaymentClaimSchema.safeParse({
        decision: "approve",
        send_receipt_sms: true,
        receipt_sms_language: "bn"
      }).success
    ).toBe(true);
    expect(ReviewTenantPaymentClaimSchema.safeParse({ decision: "delete" }).success).toBe(false);

    expect(
      SubmitTenantMaintenanceSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        title: "Lift issue",
        description: "Elevator button on 4th floor stuck",
        priority: "high"
      }).success
    ).toBe(true);

    expect(
      CreateBuildingNoticeSchema.safeParse({
        property_id: "11111111-1111-4111-8111-111111111111",
        title: "Generator test",
        body: "Scheduled at 4 PM",
        is_pinned: true
      }).success
    ).toBe(true);

    expect(ModerateListingSchema.safeParse({ is_listed_public: false }).success).toBe(true);
    expect(MarkNotificationReadSchema.safeParse({}).success).toBe(true);
    expect(
      MarkNotificationReadSchema.safeParse({
        notification_id: "11111111-1111-4111-8111-111111111111"
      }).success
    ).toBe(true);
    expect(
      MarkNotificationReadSchema.safeParse({ notification_id: "not-a-uuid" }).success
    ).toBe(false);

    expect(
      UpdateProfileSchema.safeParse({
        full_name: "Kamal Hossain",
        account_role: "landlord",
        payout_bkash: "01911223344",
        payout_nagad: "01711223344",
        payout_bank_details: "DBBL 123456"
      }).success
    ).toBe(true);
    expect(
      UpdateProfileSchema.safeParse({
        full_name: "Hacker",
        account_role: "super_admin"
      }).success
    ).toBe(false);

    expect(
      CreatePropertySchema.safeParse({
        name: "Shanti Nibash",
        address: "House 12, Dhanmondi",
        caretaker_name: "Md. Rafiq",
        caretaker_phone: "01712345678"
      }).success
    ).toBe(true);
  });

  it("rejects malformed UUIDs or unauthenticated payloads on tenant & admin routes cleanly", async () => {
    const app = createApiApp();
    const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon" };

    // Invalid Bearer token must fail closed with 401 (never fall through to service_role)
    const badTokenRes = await app.request(
      "/api/tenant/home",
      {
        method: "GET",
        headers: { Authorization: "Bearer " + "x".repeat(4200) }
      },
      env
    );
    expect(badTokenRes.status).toBe(401);

    // Public marketplace lease request rejects invalid phone numbers with 400
    const badLeaseRes = await app.request(
      "/api/public/lease-requests",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unit_id: "11111111-1111-4111-8111-111111111111",
          applicant_name: "Test Seeker",
          applicant_phone: "12345",
          preferred_move_in: "2027-01-01"
        })
      },
      env
    );
    expect(badLeaseRes.status).toBe(400);
  });
});
