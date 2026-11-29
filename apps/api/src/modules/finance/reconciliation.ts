/**
 * Deterministic Financial Reconciliation & Monthly Owner Report Engine.
 * Strict invariants:
 * - Integer minor units (*_paisa) ONLY — zero floating-point money math.
 * - Read-only calculations over RLS-scoped database records.
 */

export type PaymentWarningCode =
  | "duplicate_reference"
  | "possible_duplicate"
  | "overpayment_mismatch"
  | "partial_payment"
  | "no_open_balance";

export interface PaymentWarning {
  code: PaymentWarningCode;
  severity: "high" | "warning" | "info";
  title_en: string;
  title_bn: string;
  detail_en: string;
  detail_bn: string;
  existing_payment_id?: string;
  diff_paisa?: number;
}

export interface ExistingPaymentSnapshot {
  id: string;
  tenancy_id: string;
  amount_paisa: number;
  paid_at: string;
  reference_no: string | null;
  payment_method: string;
  is_reversal: boolean;
  reversal_of_payment_id?: string | null;
}

const DUPLICATE_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 hours

export function normalizeReferenceNo(ref: string | null | undefined): string {
  return (ref ?? "").trim().replace(/\s+/g, "").toUpperCase();
}

/**
 * Flags duplicate references, recent identical payments (within 48h), and amount mismatches
 * BEFORE a landlord confirms a rent payment.
 */
export function detectPaymentWarnings(params: {
  tenancyId: string;
  amountPaisa: number;
  outstandingPaisa: number;
  referenceNo?: string | null;
  existingPayments: ExistingPaymentSnapshot[];
  nowMs?: number;
}): PaymentWarning[] {
  const {
    tenancyId,
    amountPaisa,
    outstandingPaisa,
    referenceNo,
    existingPayments,
    nowMs = Date.now()
  } = params;

  const warnings: PaymentWarning[] = [];

  // Identify payments that were already reversed so they don't trigger false duplicate alarms
  const reversedOriginals = new Set<string>();
  for (const p of existingPayments) {
    if (p.is_reversal && p.reversal_of_payment_id) {
      reversedOriginals.add(p.reversal_of_payment_id);
    }
  }
  const activePayments = existingPayments.filter(
    (p) => !p.is_reversal && !reversedOriginals.has(p.id)
  );

  // 1. Duplicate payment reference / TrxID check (across all active landlord payments)
  const normRef = normalizeReferenceNo(referenceNo);
  if (normRef.length > 0) {
    const refMatch = activePayments.find(
      (p) => normalizeReferenceNo(p.reference_no) === normRef
    );
    if (refMatch) {
      warnings.push({
        code: "duplicate_reference",
        severity: "high",
        title_en: "Duplicate payment reference detected",
        title_bn: "এই রেফারেন্স নম্বর (TrxID) আগেই ব্যবহৃত হয়েছে",
        detail_en: `Reference "${referenceNo?.trim()}" already matches a recorded ${refMatch.payment_method} transaction.`,
        detail_bn: `রেফারেন্স "${referenceNo?.trim()}" ইতিমধ্যেই একটি ${refMatch.payment_method} পেমেন্টে যুক্ত আছে।`,
        existing_payment_id: refMatch.id
      });
    }
  }

  // 2. Recent identical amount for same tenancy within 48 hours
  const dupMatch = activePayments.find((p) => {
    if (p.tenancy_id !== tenancyId || p.amount_paisa !== amountPaisa) return false;
    const paidMs = Date.parse(p.paid_at);
    return Number.isFinite(paidMs) && Math.abs(nowMs - paidMs) <= DUPLICATE_WINDOW_MS;
  });
  if (dupMatch) {
    warnings.push({
      code: "possible_duplicate",
      severity: "high",
      title_en: "Possible duplicate payment (last 48 hours)",
      title_bn: "সম্ভাব্য ডুপ্লিকেট পেমেন্ট (গত ৪৮ ঘণ্টার মধ্যে)",
      detail_en: "An identical amount was already recorded for this unit within the past 48 hours. Verify before confirming.",
      detail_bn: "গত ৪৮ ঘণ্টার মধ্যে এই ফ্ল্যাটের জন্য একই পরিমাণ টাকা আগেই জমা হয়েছে। নিশ্চিত করার আগে যাচাই করুন।",
      existing_payment_id: dupMatch.id
    });
  }

  // 3. Amount mismatch checks against exact DB outstanding balance
  if (outstandingPaisa === 0) {
    warnings.push({
      code: "no_open_balance",
      severity: "warning",
      title_en: "No open rent due on this unit",
      title_bn: "এই ফ্ল্যাটে বর্তমানে কোনো বকেয়া বিল নেই",
      detail_en: "All open rent bills for this unit are currently settled. Confirm only if recording an advance payment.",
      detail_bn: "এই ফ্ল্যাটের সব খোলা বিল পরিশোধিত। অগ্রিম ভাড়া নিতে চাইলে তবেই নিশ্চিত করুন।"
    });
  } else if (amountPaisa > outstandingPaisa) {
    const excessPaisa = amountPaisa - outstandingPaisa;
    warnings.push({
      code: "overpayment_mismatch",
      severity: "warning",
      title_en: "Amount exceeds current due balance",
      title_bn: "জমার পরিমাণ বর্তমান বকেয়ার চেয়ে বেশি",
      detail_en: `Entered amount is higher than the current due by ৳${(excessPaisa / 100).toLocaleString("en-US")}. Please double-check the digits.`,
      detail_bn: `জমার পরিমাণ বর্তমান বকেয়ার চেয়ে ৳${(excessPaisa / 100).toLocaleString("en-US")} বেশি। সংখ্যাটি আরেকবার যাচাই করুন।`,
      diff_paisa: excessPaisa
    });
  } else if (amountPaisa < outstandingPaisa) {
    const shortPaisa = outstandingPaisa - amountPaisa;
    warnings.push({
      code: "partial_payment",
      severity: "info",
      title_en: "Partial payment (remaining due stays open)",
      title_bn: "আংশিক ভাড়া জমা (বাকি টাকা বকেয়া থাকবে)",
      detail_en: `৳${(shortPaisa / 100).toLocaleString("en-US")} will remain outstanding after this payment.`,
      detail_bn: `এই জমার পর ৳${(shortPaisa / 100).toLocaleString("en-US")} বকেয়া হিসেবে থেকে যাবে।`,
      diff_paisa: shortPaisa
    });
  }

  return warnings;
}

export function getMonthDateRange(monthYm: string): {
  billingMonth: string;
  periodStart: string;
  periodEnd: string;
} {
  const [yStr, mStr] = monthYm.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  const dd = String(lastDay).padStart(2, "0");
  return {
    billingMonth: `${year}-${mm}-01`,
    periodStart: `${year}-${mm}-01`,
    periodEnd: `${year}-${mm}-${dd}`
  };
}

export interface MonthlyOwnerReport {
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

export function buildMonthlyOwnerReport(params: {
  monthYm: string;
  property: { id: string; name: string; address: string; city: string };
  units: Array<{
    id: string;
    unit_code: string;
    status: string;
    property_id: string;
    property_name: string;
  }>;
  obligations: Array<{
    unit_id: string;
    tenant_name: string;
    base_rent_paisa: number;
    utility_charges_paisa: number;
    amount_due_paisa: number;
    allocated_paisa: number;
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
  generatedAtIso?: string;
}): MonthlyOwnerReport {
  const { periodStart, periodEnd } = getMonthDateRange(params.monthYm);

  const totalUnits = params.units.length;
  const occupiedUnits = params.units.filter((u) => u.status === "occupied").length;
  const vacantUnits = Math.max(0, totalUnits - occupiedUnits);
  const occupancyRatePct = totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0;

  const oblByUnit = new Map<string, (typeof params.obligations)[number]>();
  for (const ob of params.obligations) {
    oblByUnit.set(ob.unit_id, ob);
  }

  let expectedRentPaisa = 0;
  let collectedRentPaisa = 0;
  let outstandingPaisa = 0;

  const unitRentRoll = params.units
    .map((u) => {
      const ob = oblByUnit.get(u.id);
      const basePaisa = Number(ob?.base_rent_paisa ?? 0);
      const utilPaisa = Number(ob?.utility_charges_paisa ?? 0);
      const billedPaisa = Number(ob?.amount_due_paisa ?? 0);
      const collectedPaisa = Number(ob?.allocated_paisa ?? 0);
      const outPaisa = Number(ob?.outstanding_paisa ?? 0);

      expectedRentPaisa += billedPaisa;
      collectedRentPaisa += collectedPaisa;
      outstandingPaisa += outPaisa;

      return {
        unit_id: u.id,
        unit_code: u.unit_code,
        property_name: u.property_name,
        unit_status: u.status,
        tenant_name: ob?.tenant_name ?? null,
        base_rent_paisa: basePaisa,
        utility_charges_paisa: utilPaisa,
        billed_paisa: billedPaisa,
        collected_paisa: collectedPaisa,
        outstanding_paisa: outPaisa,
        derived_status: ob?.derived_status ?? (u.status === "occupied" ? "unbilled" : "vacant")
      };
    })
    .sort((a, b) => a.unit_code.localeCompare(b.unit_code));

  let totalExpensesPaisa = 0;
  const catMap = new Map<string, { total_paisa: number; count: number }>();
  for (const ex of params.expenses) {
    const amt = Number(ex.amount_paisa ?? 0);
    totalExpensesPaisa += amt;
    const prev = catMap.get(ex.category_name) ?? { total_paisa: 0, count: 0 };
    catMap.set(ex.category_name, {
      total_paisa: prev.total_paisa + amt,
      count: prev.count + 1
    });
  }

  const expenseByCategory = Array.from(catMap.entries())
    .map(([category_name, stats]) => ({
      category_name,
      total_paisa: stats.total_paisa,
      count: stats.count
    }))
    .sort((a, b) => b.total_paisa - a.total_paisa);

  const netIncomePaisa = collectedRentPaisa - totalExpensesPaisa;
  const collectionRatePct =
    expectedRentPaisa > 0 ? Math.min(100, Math.round((collectedRentPaisa / expectedRentPaisa) * 100)) : 0;

  return {
    reporting_period: params.monthYm,
    period_start: periodStart,
    period_end: periodEnd,
    generated_at_iso: params.generatedAtIso ?? new Date().toISOString(),
    property: params.property,
    occupancy: {
      total_units: totalUnits,
      occupied_units: occupiedUnits,
      vacant_units: vacantUnits,
      occupancy_rate_pct: occupancyRatePct
    },
    financials: {
      expected_rent_paisa: expectedRentPaisa,
      collected_rent_paisa: collectedRentPaisa,
      outstanding_paisa: outstandingPaisa,
      total_expenses_paisa: totalExpensesPaisa,
      net_income_paisa: netIncomePaisa,
      collection_rate_pct: collectionRatePct
    },
    expense_by_category: expenseByCategory,
    unit_rent_roll: unitRentRoll,
    expenses: params.expenses
  };
}

export interface AnnualTaxReport {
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

export function buildAnnualTaxReport(params: {
  year: string;
  property: { id: string; name: string; address: string; city: string };
  units: Array<{ id: string; status: string }>;
  obligations: Array<{
    billing_month: string;
    amount_due_paisa: number;
    allocated_paisa: number;
    outstanding_paisa: number;
  }>;
  expenses: Array<{
    incurred_on: string;
    category_name: string;
    amount_paisa: number;
  }>;
  generatedAtIso?: string;
}): AnnualTaxReport {
  const totalUnits = params.units.length;
  const occupiedUnits = params.units.filter((u) => u.status === "occupied").length;
  const vacantUnits = Math.max(0, totalUnits - occupiedUnits);
  const occupancyRatePct = totalUnits > 0 ? Math.round((occupiedUnits / totalUnits) * 100) : 0;

  const months = Array.from({ length: 12 }, (_, idx) => {
    const mm = String(idx + 1).padStart(2, "0");
    return `${params.year}-${mm}`;
  });

  const monthMap = new Map(
    months.map((m) => [
      m,
      {
        month: m,
        billed_paisa: 0,
        collected_paisa: 0,
        outstanding_paisa: 0,
        expenses_paisa: 0,
        net_income_paisa: 0
      }
    ])
  );

  let expectedRentPaisa = 0;
  let collectedRentPaisa = 0;
  let outstandingPaisa = 0;

  for (const ob of params.obligations) {
    const ym = ob.billing_month.slice(0, 7);
    const billed = Number(ob.amount_due_paisa ?? 0);
    const collected = Number(ob.allocated_paisa ?? 0);
    const out = Number(ob.outstanding_paisa ?? 0);
    expectedRentPaisa += billed;
    collectedRentPaisa += collected;
    outstandingPaisa += out;

    const row = monthMap.get(ym);
    if (row) {
      row.billed_paisa += billed;
      row.collected_paisa += collected;
      row.outstanding_paisa += out;
    }
  }

  let totalExpensesPaisa = 0;
  const catMap = new Map<string, { total_paisa: number; count: number }>();
  for (const ex of params.expenses) {
    const ym = ex.incurred_on.slice(0, 7);
    const amt = Number(ex.amount_paisa ?? 0);
    totalExpensesPaisa += amt;

    const row = monthMap.get(ym);
    if (row) {
      row.expenses_paisa += amt;
    }

    const prev = catMap.get(ex.category_name) ?? { total_paisa: 0, count: 0 };
    catMap.set(ex.category_name, {
      total_paisa: prev.total_paisa + amt,
      count: prev.count + 1
    });
  }

  const monthlyBreakdown = months.map((m) => {
    const row = monthMap.get(m)!;
    return {
      ...row,
      net_income_paisa: row.collected_paisa - row.expenses_paisa
    };
  });

  const expenseByCategory = Array.from(catMap.entries())
    .map(([category_name, stats]) => ({
      category_name,
      total_paisa: stats.total_paisa,
      count: stats.count
    }))
    .sort((a, b) => b.total_paisa - a.total_paisa);

  const netTaxableIncomePaisa = collectedRentPaisa - totalExpensesPaisa;
  const collectionRatePct =
    expectedRentPaisa > 0 ? Math.min(100, Math.round((collectedRentPaisa / expectedRentPaisa) * 100)) : 0;

  return {
    reporting_year: params.year,
    period_start: `${params.year}-01-01`,
    period_end: `${params.year}-12-31`,
    generated_at_iso: params.generatedAtIso ?? new Date().toISOString(),
    property: params.property,
    occupancy: {
      total_units: totalUnits,
      occupied_units: occupiedUnits,
      vacant_units: vacantUnits,
      occupancy_rate_pct: occupancyRatePct
    },
    financials: {
      expected_rent_paisa: expectedRentPaisa,
      collected_rent_paisa: collectedRentPaisa,
      outstanding_paisa: outstandingPaisa,
      total_expenses_paisa: totalExpensesPaisa,
      net_taxable_income_paisa: netTaxableIncomePaisa,
      collection_rate_pct: collectionRatePct
    },
    monthly_breakdown: monthlyBreakdown,
    expense_by_category: expenseByCategory
  };
}

export interface OverdueReminderDraftItem {
  tenancy_id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_phone: string;
  unit_code: string;
  property_name: string;
  overdue_months: string[];
  oldest_due_date: string;
  total_outstanding_paisa: number;
  is_banglalink: boolean;
  reminded_recently: boolean;
  last_reminded_at: string | null;
  draft_bn: string;
  draft_en: string;
}

export function buildOverdueReminderQueue(params: {
  obligations: Array<{
    tenancy_id: string;
    tenant_id: string;
    tenant_name: string;
    tenant_phone: string;
    unit_code: string;
    property_name?: string;
    billing_month: string;
    due_date: string;
    outstanding_paisa: number;
  }>;
  recentNotifications: Array<{
    tenant_id: string;
    created_at: string;
    template_type?: string;
    status?: string;
  }>;
  isBanglalinkFn: (phone: string) => boolean;
  buildDraftFn: (p: {
    tenantName: string;
    unitCode: string;
    outstandingPaisa: number;
    billingMonth: string;
    language: "bn" | "en";
  }) => string;
  nowMs?: number;
  cooldownHours?: number;
}): OverdueReminderDraftItem[] {
  const nowMs = params.nowMs ?? Date.now();
  const cooldownMs = (params.cooldownHours ?? 72) * 60 * 60 * 1000;

  const lastRemindedByTenant = new Map<string, string>();
  for (const n of params.recentNotifications) {
    if (n.status && n.status !== "sent") continue;
    if (n.template_type && n.template_type !== "rent_reminder") continue;
    const prev = lastRemindedByTenant.get(n.tenant_id);
    if (!prev || n.created_at > prev) {
      lastRemindedByTenant.set(n.tenant_id, n.created_at);
    }
  }

  const grouped = new Map<
    string,
    {
      tenancy_id: string;
      tenant_id: string;
      tenant_name: string;
      tenant_phone: string;
      unit_code: string;
      property_name: string;
      overdue_months: Set<string>;
      oldest_due_date: string;
      total_outstanding_paisa: number;
    }
  >();

  for (const ob of params.obligations) {
    const out = Number(ob.outstanding_paisa ?? 0);
    if (out <= 0) continue;
    const existing = grouped.get(ob.tenancy_id);
    const ym = ob.billing_month.slice(0, 7);
    if (!existing) {
      grouped.set(ob.tenancy_id, {
        tenancy_id: ob.tenancy_id,
        tenant_id: ob.tenant_id,
        tenant_name: ob.tenant_name,
        tenant_phone: ob.tenant_phone,
        unit_code: ob.unit_code,
        property_name: ob.property_name ?? "",
        overdue_months: new Set([ym]),
        oldest_due_date: ob.due_date,
        total_outstanding_paisa: out
      });
    } else {
      existing.overdue_months.add(ym);
      if (ob.due_date < existing.oldest_due_date) {
        existing.oldest_due_date = ob.due_date;
      }
      existing.total_outstanding_paisa += out;
    }
  }

  return Array.from(grouped.values())
    .map((g) => {
      const sortedMonths = Array.from(g.overdue_months).sort();
      const periodLabel = sortedMonths.join(", ");
      const lastRem = lastRemindedByTenant.get(g.tenant_id) ?? null;
      const lastMs = lastRem ? Date.parse(lastRem) : Number.NaN;
      const remindedRecently = Number.isFinite(lastMs) && nowMs - lastMs <= cooldownMs;

      return {
        tenancy_id: g.tenancy_id,
        tenant_id: g.tenant_id,
        tenant_name: g.tenant_name,
        tenant_phone: g.tenant_phone,
        unit_code: g.unit_code,
        property_name: g.property_name,
        overdue_months: sortedMonths,
        oldest_due_date: g.oldest_due_date,
        total_outstanding_paisa: g.total_outstanding_paisa,
        is_banglalink: params.isBanglalinkFn(g.tenant_phone),
        reminded_recently: remindedRecently,
        last_reminded_at: lastRem,
        draft_bn: params.buildDraftFn({
          tenantName: g.tenant_name,
          unitCode: g.unit_code,
          outstandingPaisa: g.total_outstanding_paisa,
          billingMonth: periodLabel,
          language: "bn"
        }),
        draft_en: params.buildDraftFn({
          tenantName: g.tenant_name,
          unitCode: g.unit_code,
          outstandingPaisa: g.total_outstanding_paisa,
          billingMonth: periodLabel,
          language: "en"
        })
      };
    })
    .sort((a, b) => b.total_outstanding_paisa - a.total_outstanding_paisa);
}
