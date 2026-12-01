import { describe, expect, it } from "vitest";
import { buildReceiptQrSvg, buildReceiptVerifyUrl } from "../features/finance/receiptExport";
import { buildMonthlyAudioSummary, buildQuickPayConfirmationSpeech } from "../lib/speech";

describe("Simple Landlord Mode — Bangla/English Audio Helpers", () => {
  it("builds warm Bangla and English monthly spoken summaries in exact BDT", () => {
    const bn = buildMonthlyAudioSummary({
      collectedPaisa: 2_400_000,
      outstandingPaisa: 1_200_000,
      expensesPaisa: 300_000,
      netPaisa: 2_100_000,
      unpaidCount: 1,
      monthLabel: "ডিসেম্বর ২০২৬",
      locale: "bn"
    });
    expect(bn).toContain("ডিসেম্বর ২০২৬");
    expect(bn).toContain("1 টি ফ্ল্যাটে");
    expect(bn).toContain("নিট আয়");

    const enClear = buildMonthlyAudioSummary({
      collectedPaisa: 3_600_000,
      outstandingPaisa: 0,
      expensesPaisa: 200_000,
      netPaisa: 3_400_000,
      unpaidCount: 0,
      monthLabel: "December 2026",
      locale: "en"
    });
    expect(enClear).toContain("no outstanding rent");
    expect(enClear).toContain("December 2026");
  });

  it("builds Bangla and English spoken payment confirmations after 1-tap quick-pay", () => {
    const bn = buildQuickPayConfirmationSpeech({
      tenantName: "Shahin Alam",
      unitCode: "4C",
      amountPaisa: 1_200_000,
      method: "bkash",
      locale: "bn"
    });
    expect(bn).toContain("ফ্ল্যাট 4C");
    expect(bn).toContain("Shahin Alam");
    expect(bn).toContain("সফলভাবে জমা হয়েছে");

    const en = buildQuickPayConfirmationSpeech({
      tenantName: "Shahin Alam",
      unitCode: "4C",
      amountPaisa: 1_200_000,
      method: "cash",
      locale: "en"
    });
    expect(en).toContain("Unit 4C");
    expect(en).toContain("Shahin Alam");
  });

  it("generates scannable SVG QR codes and clean receipt verification URLs", () => {
    const url = buildReceiptVerifyUrl("RR-202612-ABCDEF", "https://rentready-ai.thenerds.workers.dev");
    expect(url).toBe("https://rentready-ai.thenerds.workers.dev/verify/RR-202612-ABCDEF");
    const svg = buildReceiptQrSvg(url);
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");
    expect(svg).not.toContain("<script");
  });
});
