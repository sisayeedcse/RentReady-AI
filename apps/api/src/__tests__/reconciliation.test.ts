import { describe, expect, it } from "vitest";
import { createApiApp } from "../app.js";
import {
  buildMonthlyOwnerReport,
  detectPaymentWarnings,
  type ExistingPaymentSnapshot,
  getMonthDateRange
} from "../modules/finance/reconciliation.js";

const NOW_MS = Date.parse("2026-11-29T12:00:00Z");

const SAMPLE_PAYMENTS: ExistingPaymentSnapshot[] = [
  {
    id: "pay-active-1",
    tenancy_id: "ten-1",
    amount_paisa: 800_000,
    paid_at: "2026-11-28T18:00:00Z", // 18 hours ago
    reference_no: "BK9A82C1",
    payment_method: "bkash",
    is_reversal: false,
    reversal_of_payment_id: null
  },
  {
    id: "pay-reversed-orig",
    tenancy_id: "ten-2",
    amount_paisa: 1_000_000,
    paid_at: "2026-11-29T08:00:00Z",
    reference_no: "OLDREF99",
    payment_method: "nagad",
    is_reversal: false,
    reversal_of_payment_id: null
  },
  {
    id: "pay-reversal-row",
    tenancy_id: "ten-2",
    amount_paisa: -1_000_000,
    paid_at: "2026-11-29T09:00:00Z",
    reference_no: null,
    payment_method: "nagad",
    is_reversal: true,
    reversal_of_payment_id: "pay-reversed-orig"
  }
];

describe("Deterministic Payment Reconciliation & Pre-Confirmation Warnings", () => {
  it("flags duplicate reference_no and 48h possible duplicate while ignoring reversed entries", () => {
    const warnings = detectPaymentWarnings({
      tenancyId: "ten-1",
      amountPaisa: 800_000,
      outstandingPaisa: 800_000,
      referenceNo: " bk9a82c1 ",
      existingPayments: SAMPLE_PAYMENTS,
      nowMs: NOW_MS
    });

    const codes = warnings.map((w) => w.code);
    expect(codes).toContain("duplicate_reference");
    expect(codes).toContain("possible_duplicate");

    // Reversed original payment's reference/amount must NOT trigger duplicate warnings
    const cleanAfterReversal = detectPaymentWarnings({
      tenancyId: "ten-2",
      amountPaisa: 1_000_000,
      outstandingPaisa: 1_000_000,
      referenceNo: "OLDREF99",
      existingPayments: SAMPLE_PAYMENTS,
      nowMs: NOW_MS
    });
    expect(cleanAfterReversal).toHaveLength(0);
  });

  it("flags overpayment_mismatch, partial_payment, and no_open_balance in exact integer paisa", () => {
    const over = detectPaymentWarnings({
      tenancyId: "ten-3",
      amountPaisa: 1_500_000,
      outstandingPaisa: 1_200_000,
      existingPayments: [],
      nowMs: NOW_MS
    });
    expect(over).toHaveLength(1);
    expect(over[0]?.code).toBe("overpayment_mismatch");
    expect(over[0]?.diff_paisa).toBe(300_000);

    const partial = detectPaymentWarnings({
      tenancyId: "ten-3",
      amountPaisa: 700_000,
      outstandingPaisa: 1_200_000,
      existingPayments: [],
      nowMs: NOW_MS
    });
    expect(partial[0]?.code).toBe("partial_payment");
    expect(partial[0]?.diff_paisa).toBe(500_000);

    const settled = detectPaymentWarnings({
      tenancyId: "ten-3",
      amountPaisa: 500_000,
      outstandingPaisa: 0,
      existingPayments: [],
      nowMs: NOW_MS
    });
    expect(settled[0]?.code).toBe("no_open_balance");
  });
});

describe("Monthly Owner Report Engine (Integer Paisa)", () => {
  it("computes accurate reporting period dates, occupancy, collections, expenses, and net income", () => {
    expect(getMonthDateRange("2026-11")).toEqual({
      billingMonth: "2026-11-01",
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30"
    });
    expect(getMonthDateRange("2028-02").periodEnd).toBe("2028-02-29");

    const report = buildMonthlyOwnerReport({
      monthYm: "2026-11",
      property: {
        id: "prop-1",
        name: "Shanti Nibash",
        address: "House 12, Road 4, Dhanmondi",
        city: "Dhaka"
      },
      units: [
        { id: "u1", unit_code: "1A", status: "occupied", property_id: "prop-1", property_name: "Shanti Nibash" },
        { id: "u2", unit_code: "2A", status: "occupied", property_id: "prop-1", property_name: "Shanti Nibash" },
        { id: "u3", unit_code: "3A", status: "vacant", property_id: "prop-1", property_name: "Shanti Nibash" }
      ],
      obligations: [
        {
          unit_id: "u1",
          tenant_name: "Rahim Uddin",
          base_rent_paisa: 1_200_000,
          utility_charges_paisa: 100_000,
          amount_due_paisa: 1_300_000,
          allocated_paisa: 1_300_000,
          outstanding_paisa: 0,
          derived_status: "paid"
        },
        {
          unit_id: "u2",
          tenant_name: "Karim Mia",
          base_rent_paisa: 1_000_000,
          utility_charges_paisa: 0,
          amount_due_paisa: 1_000_000,
          allocated_paisa: 600_000,
          outstanding_paisa: 400_000,
          derived_status: "partial"
        }
      ],
      expenses: [
        {
          id: "ex-1",
          incurred_on: "2026-11-10",
          category_name: "Plumbing",
          description: "Water pump repair",
          property_name: "Shanti Nibash",
          amount_paisa: 150_000
        },
        {
          id: "ex-2",
          incurred_on: "2026-11-15",
          category_name: "Plumbing",
          description: "Pipe seal",
          property_name: "Shanti Nibash",
          amount_paisa: 50_000
        }
      ],
      generatedAtIso: "2026-11-29T12:00:00.000Z"
    });

    expect(report.reporting_period).toBe("2026-11");
    expect(report.period_start).toBe("2026-11-01");
    expect(report.period_end).toBe("2026-11-30");
    expect(report.occupancy).toEqual({
      total_units: 3,
      occupied_units: 2,
      vacant_units: 1,
      occupancy_rate_pct: 67
    });
    expect(report.financials).toEqual({
      expected_rent_paisa: 2_300_000,
      collected_rent_paisa: 1_900_000,
      outstanding_paisa: 400_000,
      total_expenses_paisa: 200_000,
      net_income_paisa: 1_700_000,
      collection_rate_pct: 83
    });
    expect(report.expense_by_category).toEqual([
      { category_name: "Plumbing", total_paisa: 200_000, count: 2 }
    ]);
    expect(report.unit_rent_roll).toHaveLength(3);
  });

  it("enforces authentication (401) on new payment check, utility edit, and monthly report routes", async () => {
    const app = createApiApp();
    const endpoints = [
      ["POST", "/api/payments/check"],
      ["PATCH", "/api/obligations/11111111-1111-4111-8111-111111111111/utility"],
      ["GET", "/api/reports/monthly?month=2026-11"]
    ] as const;

    for (const [method, path] of endpoints) {
      const res = await app.request(path, { method });
      expect(res.status).toBe(401);
    }
  });
});
