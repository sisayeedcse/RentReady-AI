import { describe, expect, it } from "vitest";
import { getDhakaBillingMonthString, getDhakaDateString, isValidIsoCalendarDate } from "../date.js";
import {
  BOOST_CATALOG,
  computeDistanceKmFromE6,
  degreesToE6,
  DHAKA_LANDMARK_PRESETS
} from "../marketplace.js";
import {
  addPaisa,
  bdtToPaisa,
  deriveObligationStatus,
  formatBdt,
  paisaToBdtString,
  subtractPaisa
} from "../money.js";
import { isBanglalinkPrefix, normalizeBdPhone, toApplinkAddress } from "../phone.js";
import { requiresConfirmation, VoiceActionPayloadSchema } from "../schemas/actions.js";
import {
  ActivateSubscriptionSchema,
  AddMaintenanceNoteSchema,
  CheckPaymentWarningsSchema,
  CreateDepositSchema,
  CreateExpenseRequestSchema,
  EndTenancySchema,
  GenerateObligationsSchema,
  MAX_SAFE_AMOUNT_PAISA,
  RecordPaymentRequestSchema,
  RequestAccountClosureSchema,
  RequestOtpSchema,
  ReviewBoostRequestSchema,
  ReviewSubscriptionRequestSchema,
  SubmitBoostRequestSchema,
  SubmitPublicLeaseRequestSchema,
  SubmitSubscriptionRenewalSchema,
  UpdateDepositSchema,
  UpdateObligationUtilitySchema,
  UpdateProfileSchema,
  UpdatePropertySchema,
  UpdateTenantSchema,
  UpdateUnitSchema,
  VerifyNidSchema,
  VerifyOtpSchema
} from "../schemas/domain.js";
import { evaluateSubscriptionStatus, FREE_PLAN_MAX_UNITS } from "../subscription.js";

describe("money helpers (exact integer paisa)", () => {
  it("converts BDT strings and numbers to exact paisa with zero float drift", () => {
    expect(bdtToPaisa("12000")).toBe(1_200_000);
    expect(bdtToPaisa("12,500.50")).toBe(1_250_050);
    expect(bdtToPaisa("0.1")).toBe(10);
    expect(bdtToPaisa(19.99)).toBe(1_999);
    expect(bdtToPaisa("-500.25")).toBe(-50_025);
  });

  it("rejects >2 decimals or invalid amounts", () => {
    expect(() => bdtToPaisa("100.123")).toThrow(RangeError);
    expect(() => bdtToPaisa(100.123)).toThrow(RangeError);
    expect(() => bdtToPaisa(Number.NaN)).toThrow(RangeError);
    expect(() => bdtToPaisa("abc")).toThrow(RangeError);
  });

  it("adds, subtracts, formats, and derives obligation status deterministically", () => {
    const due = bdtToPaisa(12000);
    const partial = bdtToPaisa(7500);
    const remaining = subtractPaisa(due, partial);
    expect(remaining).toBe(450_000);
    expect(addPaisa(partial, remaining)).toBe(due);
    expect(paisaToBdtString(remaining)).toBe("4500.00");
    expect(formatBdt(1_200_000, "en")).toBe("৳12,000");
    expect(deriveObligationStatus(due, 0)).toBe("unpaid");
    expect(deriveObligationStatus(due, partial)).toBe("partial");
    expect(deriveObligationStatus(due, due)).toBe("paid");
    expect(deriveObligationStatus(due, addPaisa(due, 100))).toBe("overpaid");
  });
});

describe("BD phone & AppLink helpers", () => {
  it("normalizes local and international BD numbers", () => {
    expect(normalizeBdPhone("01959979376")).toBe("+8801959979376");
    expect(normalizeBdPhone("8801400112233")).toBe("+8801400112233");
    expect(normalizeBdPhone("+880 1711-000111")).toBe("+8801711000111");
    expect(toApplinkAddress("01959979376")).toBe("tel:+8801959979376");
  });

  it("detects Banglalink prefixes accurately", () => {
    expect(isBanglalinkPrefix("01959979376")).toBe(true);
    expect(isBanglalinkPrefix("+8801400112233")).toBe(true);
    expect(isBanglalinkPrefix("01711000111")).toBe(false);
  });

  it("rejects invalid phone numbers", () => {
    expect(() => normalizeBdPhone("01212345678")).toThrow(RangeError);
    expect(() => normalizeBdPhone("12345")).toThrow(RangeError);
  });
});

describe("AI Voice Action Contracts", () => {
  it("validates record_rent_payment and enforces confirmation", () => {
    const parsed = VoiceActionPayloadSchema.parse({
      intent: "record_rent_payment",
      amount_bdt: 8000,
      tenant_name_query: "Rahim",
      unit_code_query: "3B",
      payment_method: "bkash"
    });
    expect(parsed.intent).toBe("record_rent_payment");
    expect(requiresConfirmation(parsed.intent)).toBe(true);
  });

  it("rejects record_rent_payment missing both tenant and unit", () => {
    const result = VoiceActionPayloadSchema.safeParse({
      intent: "record_rent_payment",
      amount_bdt: 8000
    });
    expect(result.success).toBe(false);
  });

  it("accepts record_rent_payment with use_full_due when amount_bdt is omitted, and rejects missing both", () => {
    const fullDue = VoiceActionPayloadSchema.safeParse({
      intent: "record_rent_payment",
      use_full_due: true,
      unit_code_query: "1A",
      payment_method: "cash"
    });
    expect(fullDue.success).toBe(true);

    const missingBoth = VoiceActionPayloadSchema.safeParse({
      intent: "record_rent_payment",
      unit_code_query: "1A"
    });
    expect(missingBoth.success).toBe(false);
  });

  it("validates UpdateProfileSchema, CheckPaymentWarningsSchema, and UpdateObligationUtilitySchema", () => {
    expect(UpdateProfileSchema.safeParse({ full_name: "Md. Kamal Hossain", phone: "01924112064" }).success).toBe(true);
    expect(UpdateProfileSchema.safeParse({ full_name: "A" }).success).toBe(false);

    expect(
      CheckPaymentWarningsSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        amount_paisa: 800_000,
        reference_no: "BK9A82C1"
      }).success
    ).toBe(true);

    expect(UpdateObligationUtilitySchema.safeParse({ utility_charges_paisa: 0 }).success).toBe(true);
    expect(UpdateObligationUtilitySchema.safeParse({ utility_charges_paisa: 150_000 }).success).toBe(true);
    expect(UpdateObligationUtilitySchema.safeParse({ utility_charges_paisa: -100 }).success).toBe(false);
    expect(UpdateObligationUtilitySchema.safeParse({ utility_charges_paisa: 10.5 }).success).toBe(false);
  });

  it("marks read-only queries as not requiring confirmation", () => {
    expect(requiresConfirmation("get_outstanding_rent")).toBe(false);
    expect(requiresConfirmation("get_monthly_collection")).toBe(false);
    expect(requiresConfirmation("prepare_rent_reminder")).toBe(true);
  });
});

describe("Asia/Dhaka date helpers & strict domain schema bounds", () => {
  it("computes Asia/Dhaka date correctly across UTC midnight boundary", () => {
    // 2026-11-30T19:30:00Z is 2026-12-01T01:30:00+06:00 in Asia/Dhaka
    const utcLateEvening = new Date("2026-11-30T19:30:00Z");
    expect(getDhakaDateString(utcLateEvening)).toBe("2026-12-01");
    expect(getDhakaBillingMonthString(utcLateEvening)).toBe("2026-12-01");
  });

  it("rejects impossible calendar dates, excessive paisa values, and malformed billing months", () => {
    expect(isValidIsoCalendarDate("2026-02-28")).toBe(true);
    expect(isValidIsoCalendarDate("2026-02-30")).toBe(false);
    expect(isValidIsoCalendarDate("2026-13-01")).toBe(false);

    expect(
      CreateExpenseRequestSchema.safeParse({
        property_id: "11111111-1111-4111-8111-111111111111",
        category_name: "Repair",
        amount_paisa: 1000,
        incurred_on: "2026-02-31",
        description: "Test",
        idempotency_key: "exp-key-12345"
      }).success
    ).toBe(false);

    expect(
      RecordPaymentRequestSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        amount_paisa: MAX_SAFE_AMOUNT_PAISA + 1,
        payment_method: "bkash",
        idempotency_key: "pay-key-12345"
      }).success
    ).toBe(false);

    expect(GenerateObligationsSchema.safeParse({ billing_month: "2026-11" }).success).toBe(true);
    expect(GenerateObligationsSchema.safeParse({ billing_month: "invalid" }).success).toBe(false);
  });

  it("validates entity edit, move-out, deposits, and maintenance note schemas", () => {
    expect(UpdatePropertySchema.safeParse({ name: "Green View", is_archived: false }).success).toBe(true);
    expect(UpdatePropertySchema.safeParse({}).success).toBe(false);

    expect(
      UpdateUnitSchema.safeParse({
        unit_code: "3B",
        size_sqft: 1250,
        default_rent_paisa: 1_500_000,
        status: "maintenance"
      }).success
    ).toBe(true);
    expect(UpdateUnitSchema.safeParse({ default_rent_paisa: 1250.5 }).success).toBe(false);
    expect(UpdateUnitSchema.safeParse({}).success).toBe(false);

    expect(
      UpdateTenantSchema.safeParse({
        full_name: "Rahim Uddin",
        email: "rahim@example.com",
        notes: "Updated contact"
      }).success
    ).toBe(true);
    expect(UpdateTenantSchema.safeParse({}).success).toBe(false);

    expect(EndTenancySchema.safeParse({ end_date: "2026-11-30" }).success).toBe(true);
    expect(EndTenancySchema.safeParse({ end_date: "2026-02-30" }).success).toBe(false);

    expect(
      CreateDepositSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        amount_paisa: 2_400_000,
        notes: "2 months advance"
      }).success
    ).toBe(true);
    expect(
      CreateDepositSchema.safeParse({
        tenancy_id: "11111111-1111-4111-8111-111111111111",
        amount_paisa: 0
      }).success
    ).toBe(false);

    expect(
      UpdateDepositSchema.safeParse({
        held_paisa: 0,
        status: "refunded",
        notes: "Refunded on move-out"
      }).success
    ).toBe(true);
    expect(
      UpdateDepositSchema.safeParse({
        held_paisa: -100,
        status: "held"
      }).success
    ).toBe(false);

    expect(AddMaintenanceNoteSchema.safeParse({ note: "Plumber scheduled for 4 PM" }).success).toBe(true);
    expect(AddMaintenanceNoteSchema.safeParse({ note: "x" }).success).toBe(false);

    expect(
      CreateExpenseRequestSchema.safeParse({
        property_id: "11111111-1111-4111-8111-111111111111",
        maintenance_request_id: "22222222-2222-4222-8222-222222222222",
        category_name: "Plumbing Repair",
        amount_paisa: 150_000,
        incurred_on: "2026-11-29",
        description: "Replaced kitchen tap",
        idempotency_key: "mexp-key-12345"
      }).success
    ).toBe(true);

    expect(
      RequestAccountClosureSchema.safeParse({
        confirm_phrase: "CLOSE MY ACCOUNT",
        reason: "Sold property"
      }).success
    ).toBe(true);
    expect(RequestAccountClosureSchema.safeParse({ confirm_phrase: "delete" }).success).toBe(false);

    expect(RequestOtpSchema.safeParse({ phone: "01959979376" }).success).toBe(true);
    expect(VerifyOtpSchema.safeParse({ reference_no: "REF12345", otp: "123456" }).success).toBe(true);
    expect(VerifyOtpSchema.safeParse({ reference_no: "REF12345", otp: "123456", phone: "01924112064" }).success).toBe(true);
    expect(VerifyOtpSchema.safeParse({ reference_no: "REF12345", otp: "123456", phone: "123" }).success).toBe(false);
    expect(VerifyOtpSchema.safeParse({ reference_no: "REF12345", otp: "abc" }).success).toBe(false);
  });

  it("enforces Free Plan 2-flat limit and 30-day Pro subscription expiry & renewal rules", () => {
    const now = new Date("2026-12-05T12:00:00Z");

    const freeUnder = evaluateSubscriptionStatus({ planTier: "free", unitCount: 1, now });
    expect(freeUnder.unit_limit).toBe(FREE_PLAN_MAX_UNITS);
    expect(freeUnder.can_add_unit).toBe(true);

    const freeAtCap = evaluateSubscriptionStatus({ planTier: "free", unitCount: 2, now });
    expect(freeAtCap.can_add_unit).toBe(false);

    const proActive = evaluateSubscriptionStatus({
      planTier: "pro",
      subscriptionExpiresAt: "2027-01-04T12:00:00Z",
      unitCount: 8,
      now
    });
    expect(proActive.status).toBe("active");
    expect(proActive.days_remaining).toBe(30);
    expect(proActive.can_add_unit).toBe(true);
    expect(proActive.needs_renewal).toBe(false);

    const proExpiring = evaluateSubscriptionStatus({
      planTier: "pro",
      subscriptionExpiresAt: "2026-12-08T12:00:00Z",
      unitCount: 5,
      now
    });
    expect(proExpiring.status).toBe("expiring_soon");
    expect(proExpiring.days_remaining).toBe(3);
    expect(proExpiring.needs_renewal).toBe(true);

    const proExpired = evaluateSubscriptionStatus({
      planTier: "pro",
      subscriptionExpiresAt: "2026-12-01T12:00:00Z",
      unitCount: 4,
      now
    });
    expect(proExpired.status).toBe("expired");
    expect(proExpired.effective_tier).toBe("free");
    expect(proExpired.can_add_unit).toBe(false);
    expect(proExpired.needs_renewal).toBe(true);

    // One-time 30-day free trial eligibility
    const trialAvailable = evaluateSubscriptionStatus({
      planTier: "free",
      trialUsedAt: null,
      unitCount: 2,
      now
    });
    expect(trialAvailable.trial_used).toBe(false);
    expect(trialAvailable.trial_eligible).toBe(true);

    const trialAlreadyUsed = evaluateSubscriptionStatus({
      planTier: "free",
      trialUsedAt: "2026-10-01T00:00:00Z",
      unitCount: 2,
      now
    });
    expect(trialAlreadyUsed.trial_used).toBe(true);
    expect(trialAlreadyUsed.trial_eligible).toBe(false);

    expect(ActivateSubscriptionSchema.safeParse({ plan_tier: "pro", duration_days: 30 }).success).toBe(true);
    expect(
      SubmitSubscriptionRenewalSchema.safeParse({
        plan_tier: "pro",
        payment_method: "bkash",
        reference_no: "BK99887766"
      }).success
    ).toBe(true);
    expect(
      SubmitSubscriptionRenewalSchema.safeParse({
        plan_tier: "pro",
        payment_method: "bkash",
        reference_no: "ab"
      }).success
    ).toBe(false);
    expect(ReviewSubscriptionRequestSchema.safeParse({ decision: "approve" }).success).toBe(true);
    expect(
      ReviewSubscriptionRequestSchema.safeParse({
        decision: "reject",
        admin_note: "TrxID not found"
      }).success
    ).toBe(true);
    expect(VerifyNidSchema.safeParse({ nid_number: "1234567890", date_of_birth: "1990-05-15" }).success).toBe(true);
    expect(VerifyNidSchema.safeParse({ nid_number: "12345", date_of_birth: "1990-05-15" }).success).toBe(false);
    expect(
      SubmitPublicLeaseRequestSchema.safeParse({
        unit_id: "11111111-1111-4111-8111-111111111111",
        applicant_name: "Tanvir Ahmed",
        applicant_phone: "01924112064",
        preferred_move_in: "2027-01-01"
      }).success
    ).toBe(true);
  });

  it("validates Marketplace boost schemas, server-priced catalog, and zero-float GPS distance math", () => {
    expect(BOOST_CATALOG.featured_7d.amount_paisa).toBe(19_900);
    expect(BOOST_CATALOG.featured_30d.amount_paisa).toBe(49_900);
    expect(BOOST_CATALOG.promo_pack_30d.amount_paisa).toBe(99_900);
    expect(DHAKA_LANDMARK_PRESETS.length).toBeGreaterThanOrEqual(7);

    expect(degreesToE6(23.8151)).toBe(23_815_100);
    // Distance from Bashundhara to Dhanmondi is ~9.1 km
    const km = computeDistanceKmFromE6(23_815_100, 90_425_500, 23_746_500, 90_376_000);
    expect(km).toBeGreaterThan(7);
    expect(km).toBeLessThan(12);
    expect(computeDistanceKmFromE6(23_815_100, 90_425_500, 23_815_100, 90_425_500)).toBe(0);

    expect(
      SubmitBoostRequestSchema.safeParse({
        unit_id: "11111111-1111-4111-8111-111111111111",
        package_code: "featured_7d",
        payment_method: "bkash",
        reference_no: "BKBOOST123"
      }).success
    ).toBe(true);
    expect(
      SubmitBoostRequestSchema.safeParse({
        unit_id: "11111111-1111-4111-8111-111111111111",
        package_code: "featured_7d",
        payment_method: "bkash",
        reference_no: "x"
      }).success
    ).toBe(false);
    expect(ReviewBoostRequestSchema.safeParse({ decision: "approve" }).success).toBe(true);
    expect(
      ReviewBoostRequestSchema.safeParse({ decision: "reject", admin_note: "Invalid TrxID" }).success
    ).toBe(true);
  });
});
