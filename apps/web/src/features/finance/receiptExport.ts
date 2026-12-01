import { bdtToPaisa, formatBdt, paisaToBdtString } from "@rentready/shared/money";
import { renderSVG } from "uqr";
import { formatBillingMonth, formatDhakaDateTime, formatPaymentMethodLabel } from "../../lib/format";
import type { Locale } from "../../lib/i18n";

export interface PaymentWarningItem {
  code:
    | "duplicate_reference"
    | "possible_duplicate"
    | "overpayment_mismatch"
    | "partial_payment"
    | "no_open_balance";
  severity: "high" | "warning" | "info";
  title_en: string;
  title_bn: string;
  detail_en: string;
  detail_bn: string;
  existing_payment_id?: string;
  diff_paisa?: number;
}

export interface PrintableReceiptData {
  id: string;
  amount_paisa: number;
  payment_method: string;
  paid_at: string;
  reference_no?: string | null;
  notes?: string | null;
  is_reversal: boolean;
  is_reversed?: boolean;
  tenant_name: string;
  tenant_phone?: string | null;
  unit_code?: string | null;
  property_name?: string | null;
  property_address?: string | null;
  billing_months?: string[];
  owner_name?: string;
}

export interface MonthlyOwnerReportData {
  reporting_period: string;
  period_start: string;
  period_end: string;
  generated_at_iso: string;
  property: {
    id: string;
    name: string;
    address: string;
    city: string;
  };
  occupancy: {
    total_units: number;
    occupied_units: number;
    vacant_units: number;
    occupancy_rate_pct: number;
  };
  financials: {
    expected_rent_paisa: number;
    collected_rent_paisa: number;
    outstanding_paisa: number;
    total_expenses_paisa: number;
    net_income_paisa: number;
    collection_rate_pct: number;
  };
  expense_by_category: Array<{
    category_name: string;
    total_paisa: number;
    count: number;
  }>;
  unit_rent_roll: Array<{
    unit_id: string;
    unit_code: string;
    property_name: string;
    unit_status: string;
    tenant_name: string | null;
    base_rent_paisa: number;
    utility_charges_paisa: number;
    billed_paisa: number;
    collected_paisa: number;
    outstanding_paisa: number;
    derived_status: string;
  }>;
  expenses: Array<{
    id: string;
    incurred_on: string;
    category_name: string;
    description: string;
    property_name: string;
    amount_paisa: number;
  }>;
}

export interface AnnualTaxReportData {
  reporting_year: string;
  period_start: string;
  period_end: string;
  generated_at_iso: string;
  property: {
    id: string;
    name: string;
    address: string;
    city: string;
  };
  occupancy: {
    total_units: number;
    occupied_units: number;
    vacant_units: number;
    occupancy_rate_pct: number;
  };
  financials: {
    expected_rent_paisa: number;
    collected_rent_paisa: number;
    outstanding_paisa: number;
    total_expenses_paisa: number;
    net_taxable_income_paisa: number;
    collection_rate_pct: number;
  };
  monthly_breakdown: Array<{
    month: string;
    billed_paisa: number;
    collected_paisa: number;
    outstanding_paisa: number;
    expenses_paisa: number;
    net_income_paisa: number;
  }>;
  expense_by_category: Array<{
    category_name: string;
    total_paisa: number;
    count: number;
  }>;
}

export interface ReconcilePaymentInput {
  id: string;
  amount_paisa: number;
  payment_method: string;
  paid_at: string;
  reference_no?: string | null;
  is_reversal: boolean;
  reversal_of_payment_id?: string | null;
  tenant_name: string;
  unit_code?: string | null;
}

export interface ReconciliationResultRow {
  lineNumber: number;
  rawReference: string;
  expectedAmountPaisa: number | null;
  status: "matched" | "amount_mismatch" | "duplicate_ref" | "unrecorded";
  matchedPayments: ReconcilePaymentInput[];
  diffPaisa: number | null;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? "");
  // Prevent spreadsheet formula injection (CSV injection)
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildReceiptNumber(paymentId: string, paidAtIso: string): string {
  const d = new Date(paidAtIso);
  const ym = Number.isNaN(d.getTime())
    ? "000000"
    : `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  const shortId = paymentId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
  return `RR-${ym}-${shortId}`;
}

export function buildReceiptVerifyUrl(receiptNo: string, origin?: string): string {
  const base =
    origin ||
    (typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://rentready-ai.thenerds.workers.dev");
  return `${base.replace(/\/+$/, "")}/verify/${encodeURIComponent(receiptNo)}`;
}

export function buildReceiptQrSvg(verifyUrl: string): string {
  return renderSVG(verifyUrl, { ecc: "M", border: 2 });
}

export function buildWhatsAppShareUrl(phoneE164: string, message: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  const normalized = digits.startsWith("880") ? digits : digits.startsWith("01") ? `88${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function normalizeRef(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, "").toUpperCase();
}

/**
 * Matches landlord-entered bKash/Nagad/Bank reference lines ("TrxID, Amount" or "TrxID")
 * against recorded immutable ledger transactions.
 */
export function reconcileReferenceStatement(
  rawLines: string,
  payments: ReconcilePaymentInput[]
): ReconciliationResultRow[] {
  const reversedOriginals = new Set<string>();
  for (const p of payments) {
    if (p.is_reversal && p.reversal_of_payment_id) {
      reversedOriginals.add(p.reversal_of_payment_id);
    }
  }
  const activePayments = payments.filter((p) => !p.is_reversal && !reversedOriginals.has(p.id));

  const lines = rawLines
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ReconciliationResultRow[] = [];

  lines.forEach((line, idx) => {
    const parts = line.split(/[,\t|]+|\s{2,}/).map((s) => s.trim()).filter(Boolean);
    let rawRef = parts[0] ?? "";
    let rawAmt = parts[1];

    // Also support single-space format like "BK98123A 8000"
    if (parts.length === 1 && /\s/.test(line)) {
      const tokens = line.split(/\s+/);
      if (tokens.length >= 2 && /^[\d,.]+$/.test(tokens[tokens.length - 1] ?? "")) {
        rawAmt = tokens[tokens.length - 1];
        rawRef = tokens.slice(0, -1).join("");
      }
    }

    const norm = normalizeRef(rawRef);
    if (!norm) return;

    let expectedAmountPaisa: number | null = null;
    if (rawAmt) {
      try {
        const parsed = bdtToPaisa(rawAmt.replace(/[৳,]/g, ""));
        if (parsed > 0) expectedAmountPaisa = parsed;
      } catch {
        expectedAmountPaisa = null;
      }
    }

    const matches = activePayments.filter((p) => normalizeRef(p.reference_no) === norm);

    if (matches.length === 0) {
      results.push({
        lineNumber: idx + 1,
        rawReference: rawRef,
        expectedAmountPaisa,
        status: "unrecorded",
        matchedPayments: [],
        diffPaisa: null
      });
      return;
    }

    if (matches.length > 1) {
      results.push({
        lineNumber: idx + 1,
        rawReference: rawRef,
        expectedAmountPaisa,
        status: "duplicate_ref",
        matchedPayments: matches,
        diffPaisa: null
      });
      return;
    }

    const single = matches[0]!;
    if (expectedAmountPaisa !== null && single.amount_paisa !== expectedAmountPaisa) {
      results.push({
        lineNumber: idx + 1,
        rawReference: rawRef,
        expectedAmountPaisa,
        status: "amount_mismatch",
        matchedPayments: matches,
        diffPaisa: single.amount_paisa - expectedAmountPaisa
      });
      return;
    }

    results.push({
      lineNumber: idx + 1,
      rawReference: rawRef,
      expectedAmountPaisa,
      status: "matched",
      matchedPayments: matches,
      diffPaisa: 0
    });
  });

  return results;
}

export function buildPrintableReceiptHtml(receipt: PrintableReceiptData, locale: Locale): string {
  const receiptNo = buildReceiptNumber(receipt.id, receipt.paid_at);
  const amountText = formatBdt(receipt.amount_paisa, locale);
  const methodText = formatPaymentMethodLabel(receipt.payment_method, locale);
  const dateText = formatDhakaDateTime(receipt.paid_at, locale);
  const monthsText =
    receipt.billing_months && receipt.billing_months.length > 0
      ? receipt.billing_months.map((m) => formatBillingMonth(m, locale)).join(", ")
      : locale === "bn"
        ? "ভাড়া হিসাব"
        : "Rent Account";

  const statusLabel = receipt.is_reversal
    ? locale === "bn"
      ? "সংশোধন (রিভার্সাল)"
      : "REVERSAL ENTRY"
    : receipt.is_reversed
      ? locale === "bn"
        ? "সংশোধিত (রিভার্সড)"
        : "REVERSED"
      : locale === "bn"
        ? "পরিশোধিত ও যাচাইকৃত"
        : "VERIFIED RECEIPT";

  const badgeColor = receipt.is_reversal || receipt.is_reversed ? "#be123c" : "#046c4e";
  const verifyUrl = buildReceiptVerifyUrl(receiptNo);
  const qrDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildReceiptQrSvg(verifyUrl))}`;

  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8" />
  <title>RentReady Receipt ${escapeHtml(receiptNo)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 28px; background: #f8fafc; }
    .card { max-width: 640px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; box-shadow: 0 4px 20px rgba(15,23,42,0.06); }
    .header { background: #0c231c; color: #fff; padding: 22px 26px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .sub { font-size: 12px; color: #a7f3d0; margin-top: 3px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: ${badgeColor}; color: #fff; }
    .body { padding: 24px 26px; }
    .amount-box { background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
    .amount-label { font-size: 12px; font-weight: 600; color: #065f46; }
    .amount-val { font-size: 26px; font-weight: 800; color: ${badgeColor}; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 10px 0; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
    td.k { color: #64748b; width: 42%; font-weight: 500; }
    td.v { color: #0f172a; font-weight: 700; text-align: right; }
    .footer { background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 14px 26px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; gap: 12px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    @media print { body { background: #fff; padding: 0; } .card { box-shadow: none; border: 1px solid #cbd5e1; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <div class="brand">RentReady AI</div>
        <div class="sub">${escapeHtml(receipt.property_name || (locale === "bn" ? "ডিজিটাল বাড়িভাড়া রসিদ" : "Digital Rent Payment Receipt"))}</div>
        ${receipt.property_address ? `<div class="sub" style="color:#cbd5e1;">${escapeHtml(receipt.property_address)}</div>` : ""}
      </div>
      <div style="text-align:right;">
        <span class="badge">${escapeHtml(statusLabel)}</span>
        <div class="sub mono" style="margin-top:6px;color:#e2e8f0;">${escapeHtml(receiptNo)}</div>
      </div>
    </div>
    <div class="body">
      <div class="amount-box">
        <div class="amount-label">${locale === "bn" ? "গৃহীত পরিমাণ" : "Amount Recorded"}</div>
        <div class="amount-val">${escapeHtml(amountText)}</div>
      </div>
      <table>
        <tr><td class="k">${locale === "bn" ? "ভাড়াটিয়ার নাম" : "Tenant Name"}</td><td class="v">${escapeHtml(receipt.tenant_name)}</td></tr>
        ${receipt.unit_code ? `<tr><td class="k">${locale === "bn" ? "ফ্ল্যাট / ইউনিট" : "Flat / Unit"}</td><td class="v">${escapeHtml(receipt.unit_code)}</td></tr>` : ""}
        <tr><td class="k">${locale === "bn" ? "বিলের মাস" : "Billing Period"}</td><td class="v">${escapeHtml(monthsText)}</td></tr>
        <tr><td class="k">${locale === "bn" ? "পেমেন্ট মাধ্যম" : "Payment Method"}</td><td class="v">${escapeHtml(methodText)}</td></tr>
        ${receipt.reference_no ? `<tr><td class="k">${locale === "bn" ? "রেফারেন্স / TrxID" : "Reference / TrxID"}</td><td class="v mono">${escapeHtml(receipt.reference_no)}</td></tr>` : ""}
        <tr><td class="k">${locale === "bn" ? "তারিখ ও সময় (ঢাকা)" : "Date & Time (BST)"}</td><td class="v">${escapeHtml(dateText)}</td></tr>
        ${receipt.owner_name ? `<tr><td class="k">${locale === "bn" ? "বাড়ি/ফ্ল্যাট মালিক" : "Landlord / Owner"}</td><td class="v">${escapeHtml(receipt.owner_name)}</td></tr>` : ""}
        ${receipt.notes ? `<tr><td class="k">${locale === "bn" ? "নোট" : "Notes"}</td><td class="v" style="font-weight:500;">${escapeHtml(receipt.notes)}</td></tr>` : ""}
      </table>
    </div>
    <div class="footer" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#475569;">
      <div>
        <div style="font-weight:700;color:#0f172a;">${locale === "bn" ? "অপরিবর্তনীয় ডিজিটাল লেজার রেকর্ড" : "Immutable Digital Ledger Record"}</div>
        <div class="mono" style="margin-top:3px;">${locale === "bn" ? "যাচাই করুন:" : "Verify:"} ${escapeHtml(verifyUrl)}</div>
      </div>
      <img src="${qrDataUri}" alt="QR ${escapeHtml(receiptNo)}" width="72" height="72" style="border:1px solid #cbd5e1;border-radius:8px;background:#fff;padding:3px;" />
    </div>
  </div>
</body>
</html>`;
}

export function openPrintWindow(html: string): boolean {
  const win = window.open("", "_blank", "noopener,noreferrer,width=820,height=920");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    win.print();
  }, 250);
  return true;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildOwnerReportCsv(report: MonthlyOwnerReportData): string {
  const rows: Array<Array<string | number>> = [
    ["RentReady AI — Monthly Owner Report"],
    ["Building / Property", report.property.name],
    ["Address", `${report.property.address}${report.property.city ? `, ${report.property.city}` : ""}`],
    ["Reporting Period", `${report.reporting_period} (${report.period_start} to ${report.period_end})`],
    ["Generated At (UTC)", report.generated_at_iso],
    [],
    ["SUMMARY METRICS", "VALUE"],
    ["Total Units", report.occupancy.total_units],
    ["Occupied Units", report.occupancy.occupied_units],
    ["Vacant Units", report.occupancy.vacant_units],
    ["Occupancy Rate (%)", `${report.occupancy.occupancy_rate_pct}%`],
    ["Expected Rent Billed (BDT)", paisaToBdtString(report.financials.expected_rent_paisa)],
    ["Collected Rent (BDT)", paisaToBdtString(report.financials.collected_rent_paisa)],
    ["Outstanding Balance (BDT)", paisaToBdtString(report.financials.outstanding_paisa)],
    ["Collection Rate (%)", `${report.financials.collection_rate_pct}%`],
    ["Total Expenses (BDT)", paisaToBdtString(report.financials.total_expenses_paisa)],
    ["Net Operating Income (BDT)", paisaToBdtString(report.financials.net_income_paisa)],
    [],
    [
      "UNIT RENT ROLL",
      "Property",
      "Unit",
      "Occupancy",
      "Tenant",
      "Base Rent (BDT)",
      "Utility Charges (BDT)",
      "Total Billed (BDT)",
      "Collected (BDT)",
      "Outstanding (BDT)",
      "Status"
    ],
    ...report.unit_rent_roll.map((u) => [
      "",
      u.property_name,
      u.unit_code,
      u.unit_status,
      u.tenant_name ?? "—",
      paisaToBdtString(u.base_rent_paisa),
      paisaToBdtString(u.utility_charges_paisa),
      paisaToBdtString(u.billed_paisa),
      paisaToBdtString(u.collected_paisa),
      paisaToBdtString(u.outstanding_paisa),
      u.derived_status
    ]),
    [],
    ["EXPENSES", "Date", "Property", "Category", "Description", "Amount (BDT)"],
    ...report.expenses.map((ex) => [
      "",
      ex.incurred_on,
      ex.property_name,
      ex.category_name,
      ex.description,
      paisaToBdtString(ex.amount_paisa)
    ])
  ];

  // UTF-8 BOM ensures Excel opens Bangla characters properly
  return `\uFEFF${rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n")}`;
}

export function buildPrintableOwnerReportHtml(
  report: MonthlyOwnerReportData,
  locale: Locale,
  ownerName?: string
): string {
  const periodLabel = formatBillingMonth(report.reporting_period, locale);
  const netColor = report.financials.net_income_paisa >= 0 ? "#046c4e" : "#be123c";

  const unitRowsHtml =
    report.unit_rent_roll.length === 0
      ? `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:14px;">${locale === "bn" ? "কোনো ইউনিট নেই" : "No units recorded"}</td></tr>`
      : report.unit_rent_roll
          .map(
            (u) => `<tr>
        <td><strong>${escapeHtml(u.unit_code)}</strong>${report.property.id === "all" && u.property_name ? ` <span style="color:#64748b;font-size:11px;">(${escapeHtml(u.property_name)})</span>` : ""}</td>
        <td>${escapeHtml(u.tenant_name ?? (locale === "bn" ? "খালি" : "Vacant"))}</td>
        <td class="num">${escapeHtml(formatBdt(u.billed_paisa, locale))}</td>
        <td class="num" style="color:#046c4e;">${escapeHtml(formatBdt(u.collected_paisa, locale))}</td>
        <td class="num" style="color:${u.outstanding_paisa > 0 ? "#b45309" : "#046c4e"};font-weight:700;">${escapeHtml(formatBdt(u.outstanding_paisa, locale))}</td>
        <td>${escapeHtml(u.derived_status.toUpperCase())}</td>
      </tr>`
          )
          .join("");

  const expenseRowsHtml =
    report.expenses.length === 0
      ? `<tr><td colspan="4" style="text-align:center;color:#64748b;padding:14px;">${locale === "bn" ? "এই মাসে কোনো খরচ নেই" : "No expenses recorded for this period"}</td></tr>`
      : report.expenses
          .map(
            (ex) => `<tr>
        <td class="num">${escapeHtml(ex.incurred_on)}</td>
        <td>${escapeHtml(ex.category_name)}</td>
        <td>${escapeHtml(ex.description)}</td>
        <td class="num" style="color:#be123c;font-weight:700;">${escapeHtml(formatBdt(ex.amount_paisa, locale))}</td>
      </tr>`
          )
          .join("");

  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8" />
  <title>Owner Report — ${escapeHtml(report.property.name)} (${escapeHtml(report.reporting_period)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; }
    .wrap { max-width: 820px; margin: 0 auto; }
    .top { border-bottom: 2px solid #046c4e; padding-bottom: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    h1 { margin: 0; font-size: 20px; color: #0c231c; }
    .meta { font-size: 12px; color: #475569; margin-top: 4px; }
    .period { text-align: right; }
    .period-badge { display: inline-block; background: #ecfdf5; color: #046c4e; border: 1px solid #a7f3d0; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 20px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 16px; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; margin: 20px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; background: #f1f5f9; padding: 8px 10px; font-size: 11px; color: #475569; border-bottom: 1px solid #cbd5e1; }
    td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .foot { margin-top: 24px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @page { size: A4; margin: 14mm; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <h1>RentReady AI — ${locale === "bn" ? "মাসিক মালিকানা রিপোর্ট" : "Monthly Owner Statement"}</h1>
        <div class="meta"><strong>${escapeHtml(report.property.name)}</strong> · ${escapeHtml(report.property.address)}${ownerName ? ` · ${locale === "bn" ? "মালিক" : "Owner"}: ${escapeHtml(ownerName)}` : ""}</div>
      </div>
      <div class="period">
        <div class="period-badge">${escapeHtml(periodLabel)}</div>
        <div class="meta">${escapeHtml(report.period_start)} → ${escapeHtml(report.period_end)}</div>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "আদায়" : "Collections"}</div><div class="kpi-val" style="color:#046c4e;">${escapeHtml(formatBdt(report.financials.collected_rent_paisa, locale))}</div></div>
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "বকেয়া" : "Outstanding"}</div><div class="kpi-val" style="color:#b45309;">${escapeHtml(formatBdt(report.financials.outstanding_paisa, locale))}</div></div>
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "মোট খরচ" : "Expenses"}</div><div class="kpi-val" style="color:#be123c;">${escapeHtml(formatBdt(report.financials.total_expenses_paisa, locale))}</div></div>
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "ভাড়া আছে" : "Occupancy"}</div><div class="kpi-val">${report.occupancy.occupied_units}/${report.occupancy.total_units} (${report.occupancy.occupancy_rate_pct}%)</div></div>
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "নিট আয়" : "Net Income"}</div><div class="kpi-val" style="color:${netColor};">${escapeHtml(formatBdt(report.financials.net_income_paisa, locale))}</div></div>
    </div>

    <h2>${locale === "bn" ? "ফ্ল্যাট অনুযায়ী ভাড়ার হিসাব" : "Unit-by-Unit Rent Roll"}</h2>
    <table>
      <thead>
        <tr>
          <th>${locale === "bn" ? "ফ্ল্যাট" : "Unit"}</th>
          <th>${locale === "bn" ? "ভাড়াটিয়া" : "Tenant"}</th>
          <th class="num">${locale === "bn" ? "মোট বিল" : "Billed"}</th>
          <th class="num">${locale === "bn" ? "আদায়" : "Collected"}</th>
          <th class="num">${locale === "bn" ? "বকেয়া" : "Outstanding"}</th>
          <th>${locale === "bn" ? "অবস্থা" : "Status"}</th>
        </tr>
      </thead>
      <tbody>${unitRowsHtml}</tbody>
    </table>

    <h2>${locale === "bn" ? "মাসিক খরচের বিবরণ" : "Monthly Expense Schedule"}</h2>
    <table>
      <thead>
        <tr>
          <th class="num" style="text-align:left;">${locale === "bn" ? "তারিখ" : "Date"}</th>
          <th>${locale === "bn" ? "খাত" : "Category"}</th>
          <th>${locale === "bn" ? "বিবরণ" : "Description"}</th>
          <th class="num">${locale === "bn" ? "পরিমাণ" : "Amount"}</th>
        </tr>
      </thead>
      <tbody>${expenseRowsHtml}</tbody>
    </table>

    <div class="foot">
      <span>${locale === "bn" ? "RentReady AI অপরিবর্তনীয় লেজার থেকে তৈরি" : "Generated from RentReady AI Immutable Ledger"}</span>
      <span>${escapeHtml(formatDhakaDateTime(report.generated_at_iso, locale))} (BST)</span>
    </div>
  </div>
</body>
</html>`;
}

export function buildAnnualTaxReportCsv(report: AnnualTaxReportData): string {
  const rows: Array<Array<string | number>> = [
    ["RentReady AI — Annual Rental Income & Tax Statement"],
    ["Building / Property", report.property.name],
    ["Address", `${report.property.address}${report.property.city ? `, ${report.property.city}` : ""}`],
    ["Tax Year", `${report.reporting_year} (${report.period_start} to ${report.period_end})`],
    ["Generated At (UTC)", report.generated_at_iso],
    [],
    ["ANNUAL SUMMARY", "VALUE"],
    ["Total Units", report.occupancy.total_units],
    ["Occupied Units", report.occupancy.occupied_units],
    ["Occupancy Rate (%)", `${report.occupancy.occupancy_rate_pct}%`],
    ["Total Rent Billed (BDT)", paisaToBdtString(report.financials.expected_rent_paisa)],
    ["Gross Rent Collected (BDT)", paisaToBdtString(report.financials.collected_rent_paisa)],
    ["Year-End Outstanding Dues (BDT)", paisaToBdtString(report.financials.outstanding_paisa)],
    ["Collection Rate (%)", `${report.financials.collection_rate_pct}%`],
    ["Deductible Operating Expenses (BDT)", paisaToBdtString(report.financials.total_expenses_paisa)],
    ["Net Taxable Rental Income (BDT)", paisaToBdtString(report.financials.net_taxable_income_paisa)],
    [],
    [
      "MONTHLY CASHFLOW",
      "Month",
      "Billed (BDT)",
      "Collected (BDT)",
      "Outstanding (BDT)",
      "Expenses (BDT)",
      "Net Income (BDT)"
    ],
    ...report.monthly_breakdown.map((m) => [
      "",
      m.month,
      paisaToBdtString(m.billed_paisa),
      paisaToBdtString(m.collected_paisa),
      paisaToBdtString(m.outstanding_paisa),
      paisaToBdtString(m.expenses_paisa),
      paisaToBdtString(m.net_income_paisa)
    ]),
    [],
    ["EXPENSE DEDUCTIONS BY CATEGORY", "Category", "Entries", "Total (BDT)"],
    ...report.expense_by_category.map((c) => [
      "",
      c.category_name,
      c.count,
      paisaToBdtString(c.total_paisa)
    ])
  ];

  return `\uFEFF${rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n")}`;
}

export function buildPrintableAnnualTaxReportHtml(
  report: AnnualTaxReportData,
  locale: Locale,
  ownerName?: string
): string {
  const netColor = report.financials.net_taxable_income_paisa >= 0 ? "#046c4e" : "#be123c";

  const monthRowsHtml = report.monthly_breakdown
    .map(
      (m) => `<tr>
      <td><strong>${escapeHtml(formatBillingMonth(m.month, locale))}</strong></td>
      <td class="num">${escapeHtml(formatBdt(m.billed_paisa, locale))}</td>
      <td class="num" style="color:#046c4e;">${escapeHtml(formatBdt(m.collected_paisa, locale))}</td>
      <td class="num" style="color:${m.outstanding_paisa > 0 ? "#b45309" : "#64748b"};">${escapeHtml(formatBdt(m.outstanding_paisa, locale))}</td>
      <td class="num" style="color:#be123c;">${escapeHtml(formatBdt(m.expenses_paisa, locale))}</td>
      <td class="num" style="font-weight:700;color:${m.net_income_paisa >= 0 ? "#046c4e" : "#be123c"};">${escapeHtml(formatBdt(m.net_income_paisa, locale))}</td>
    </tr>`
    )
    .join("");

  const catRowsHtml =
    report.expense_by_category.length === 0
      ? `<tr><td colspan="3" style="text-align:center;color:#64748b;padding:12px;">${locale === "bn" ? "এই বছরে কোনো খরচ নেই" : "No deductible expenses recorded for this year"}</td></tr>`
      : report.expense_by_category
          .map(
            (c) => `<tr>
        <td>${escapeHtml(c.category_name)}</td>
        <td class="num">${c.count}</td>
        <td class="num" style="color:#be123c;font-weight:700;">${escapeHtml(formatBdt(c.total_paisa, locale))}</td>
      </tr>`
          )
          .join("");

  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8" />
  <title>Annual Tax Statement — ${escapeHtml(report.property.name)} (${escapeHtml(report.reporting_year)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; }
    .wrap { max-width: 820px; margin: 0 auto; }
    .top { border-bottom: 2px solid #046c4e; padding-bottom: 14px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    h1 { margin: 0; font-size: 20px; color: #0c231c; }
    .meta { font-size: 12px; color: #475569; margin-top: 4px; }
    .period-badge { display: inline-block; background: #ecfdf5; color: #046c4e; border: 1px solid #a7f3d0; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; background: #f8fafc; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 16px; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; margin: 18px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th { text-align: left; background: #f1f5f9; padding: 7px 9px; font-size: 11px; color: #475569; border-bottom: 1px solid #cbd5e1; }
    td { padding: 7px 9px; border-bottom: 1px solid #f1f5f9; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .foot { margin-top: 20px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @page { size: A4; margin: 14mm; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <h1>RentReady AI — ${locale === "bn" ? "বার্ষিক আয় ও ট্যাক্স বিবরণী" : "Annual Rental Income & Tax Statement"}</h1>
        <div class="meta"><strong>${escapeHtml(report.property.name)}</strong> · ${escapeHtml(report.property.address)}${ownerName ? ` · ${locale === "bn" ? "মালিক" : "Owner"}: ${escapeHtml(ownerName)}` : ""}</div>
      </div>
      <div style="text-align:right;">
        <div class="period-badge">${locale === "bn" ? `বছর ${escapeHtml(report.reporting_year)}` : `Year ${escapeHtml(report.reporting_year)}`}</div>
        <div class="meta">${escapeHtml(report.period_start)} → ${escapeHtml(report.period_end)}</div>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "মোট আদায়" : "Gross Rent Collected"}</div><div class="kpi-val" style="color:#046c4e;">${escapeHtml(formatBdt(report.financials.collected_rent_paisa, locale))}</div></div>
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "বকেয়া" : "Year-End Due"}</div><div class="kpi-val" style="color:#b45309;">${escapeHtml(formatBdt(report.financials.outstanding_paisa, locale))}</div></div>
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "মোট খরচ" : "Deductible Expenses"}</div><div class="kpi-val" style="color:#be123c;">${escapeHtml(formatBdt(report.financials.total_expenses_paisa, locale))}</div></div>
      <div class="kpi"><div class="kpi-label">${locale === "bn" ? "নিট করযোগ্য আয়" : "Net Taxable Income"}</div><div class="kpi-val" style="color:${netColor};">${escapeHtml(formatBdt(report.financials.net_taxable_income_paisa, locale))}</div></div>
    </div>

    <h2>${locale === "bn" ? "১২ মাসের আয়-ব্যয়ের হিসাব" : "12-Month Cashflow Breakdown"}</h2>
    <table>
      <thead>
        <tr>
          <th>${locale === "bn" ? "মাস" : "Month"}</th>
          <th class="num">${locale === "bn" ? "মোট বিল" : "Billed"}</th>
          <th class="num">${locale === "bn" ? "আদায়" : "Collected"}</th>
          <th class="num">${locale === "bn" ? "বকেয়া" : "Due"}</th>
          <th class="num">${locale === "bn" ? "খরচ" : "Expenses"}</th>
          <th class="num">${locale === "bn" ? "নিট আয়" : "Net Income"}</th>
        </tr>
      </thead>
      <tbody>${monthRowsHtml}</tbody>
    </table>

    <h2>${locale === "bn" ? "খাতভিত্তিক বার্ষিক খরচ" : "Annual Expense Deductions by Category"}</h2>
    <table>
      <thead>
        <tr>
          <th>${locale === "bn" ? "খাত" : "Category"}</th>
          <th class="num">${locale === "bn" ? "সংখ্যা" : "Entries"}</th>
          <th class="num">${locale === "bn" ? "মোট পরিমাণ" : "Total"}</th>
        </tr>
      </thead>
      <tbody>${catRowsHtml}</tbody>
    </table>

    <div class="foot">
      <span>${locale === "bn" ? "RentReady AI অপরিবর্তনীয় লেজার থেকে তৈরি (ট্যাক্স ও অডিট রেফারেন্স)" : "Generated from RentReady AI Immutable Ledger (Tax & Owner Statement Reference)"}</span>
      <span>${escapeHtml(formatDhakaDateTime(report.generated_at_iso, locale))} (BST)</span>
    </div>
  </div>
</body>
</html>`;
}
