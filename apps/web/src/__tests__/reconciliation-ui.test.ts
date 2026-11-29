import { describe, expect, it } from "vitest";
import {
  buildOwnerReportCsv,
  buildPrintableReceiptHtml,
  buildReceiptNumber,
  buildWhatsAppShareUrl,
  type MonthlyOwnerReportData,
  type ReconcilePaymentInput,
  reconcileReferenceStatement
} from "../features/finance/receiptExport";

const SAMPLE_PAYMENTS: ReconcilePaymentInput[] = [
  {
    id: "abcdef12-3456-7890-abcd-ef1234567890",
    amount_paisa: 800_000,
    payment_method: "bkash",
    paid_at: "2026-11-28T10:00:00Z",
    reference_no: "BK9A82C1",
    is_reversal: false,
    reversal_of_payment_id: null,
    tenant_name: "Rahim Uddin",
    unit_code: "3B"
  },
  {
    id: "11111111-2222-3333-4444-555555555555",
    amount_paisa: 1_200_000,
    payment_method: "nagad",
    paid_at: "2026-11-28T11:00:00Z",
    reference_no: "DUPREF1",
    is_reversal: false,
    reversal_of_payment_id: null,
    tenant_name: "Karim",
    unit_code: "4A"
  },
  {
    id: "22222222-2222-3333-4444-555555555555",
    amount_paisa: 1_200_000,
    payment_method: "nagad",
    paid_at: "2026-11-28T12:00:00Z",
    reference_no: "DUPREF1",
    is_reversal: false,
    reversal_of_payment_id: null,
    tenant_name: "Karim",
    unit_code: "4A"
  }
];

describe("Digital Receipts, Reconciliation & Owner Report Export", () => {
  it("reconciles statement lines into matched, amount_mismatch, duplicate_ref, and unrecorded", () => {
    const input = [
      "bk9a82c1, 8000",
      "BK9A82C1, 7500",
      "DUPREF1, 12000",
      "MISSING99, 4000"
    ].join("\n");

    const rows = reconcileReferenceStatement(input, SAMPLE_PAYMENTS);
    expect(rows.map((r) => r.status)).toEqual([
      "matched",
      "amount_mismatch",
      "duplicate_ref",
      "unrecorded"
    ]);
    expect(rows[1]?.diffPaisa).toBe(50_000); // 8000 recorded - 7500 statement = +500 BDT
  });

  it("builds deterministic receipt numbers, WhatsApp share links, and XSS-safe printable HTML", () => {
    expect(buildReceiptNumber("abcdef12-3456", "2026-11-28T10:00:00Z")).toBe("RR-202611-ABCDEF");
    expect(buildWhatsAppShareUrl("+8801924112064", "Hello Receipt")).toBe(
      "https://wa.me/8801924112064?text=Hello%20Receipt"
    );

    const html = buildPrintableReceiptHtml(
      {
        id: "abcdef12-3456",
        amount_paisa: 800_000,
        payment_method: "bkash",
        paid_at: "2026-11-28T10:00:00Z",
        reference_no: "BK9A82C1",
        notes: '<script>alert("xss")</script>',
        is_reversal: false,
        tenant_name: "Rahim <Owner>",
        unit_code: "3B"
      },
      "en"
    );
    expect(html).toContain("RR-202611-ABCDEF");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("exports Monthly Owner Report CSV with spreadsheet formula-injection neutralization", () => {
    const report: MonthlyOwnerReportData = {
      reporting_period: "2026-11",
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      generated_at_iso: "2026-11-29T12:00:00Z",
      property: { id: "p1", name: "Shanti Nibash", address: "Dhaka", city: "Dhaka" },
      occupancy: { total_units: 2, occupied_units: 2, vacant_units: 0, occupancy_rate_pct: 100 },
      financials: {
        expected_rent_paisa: 2_000_000,
        collected_rent_paisa: 1_500_000,
        outstanding_paisa: 500_000,
        total_expenses_paisa: 200_000,
        net_income_paisa: 1_300_000,
        collection_rate_pct: 75
      },
      expense_by_category: [{ category_name: "Repair", total_paisa: 200_000, count: 1 }],
      unit_rent_roll: [],
      expenses: [
        {
          id: "e1",
          incurred_on: "2026-11-10",
          category_name: "Repair",
          description: "=HYPERLINK(\"http://evil\")",
          property_name: "Shanti Nibash",
          amount_paisa: 200_000
        }
      ]
    };

    const csv = buildOwnerReportCsv(report);
    expect(csv).toContain("2026-11 (2026-11-01 to 2026-11-30)");
    expect(csv).toContain("Net Operating Income (BDT),13000.00");
    // Formula cell MUST be neutralized with leading apostrophe
    expect(csv).toContain("'=HYPERLINK");
  });
});
