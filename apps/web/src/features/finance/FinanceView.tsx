import { getDhakaDateString } from "@rentready/shared/date";
import {
  addPaisa,
  bdtToPaisa,
  formatBdt,
  paisaToBdtString
} from "@rentready/shared/money";
import { isBanglalinkPrefix } from "@rentready/shared/phone";
import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  BellRing,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  FileSearch,
  FileText,
  Landmark,
  MessageCircle,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Wallet,
  Wrench
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Field, Input, Select, Textarea } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import {
  AlertBanner,
  EmptyState,
  PageHeader,
  SearchInput,
  SkeletonRows
} from "../../components/ui/States";
import { FilterPills, SegmentedTabs } from "../../components/ui/Tabs";
import { apiFetch, generateIdempotencyKey } from "../../lib/api";
import {
  formatBillingMonth,
  formatDhakaDateTime,
  formatPaymentMethodLabel
} from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";
import type { SmsDraft } from "../notifications/SmsModal";
import { OwnerReportView } from "./OwnerReportView";
import { ReceiptModal } from "./ReceiptModal";
import { TenantClaimsQueueCard } from "../../portals/landlord/LandlordEnhancements";
import {
  buildWhatsAppShareUrl,
  type PaymentWarningItem,
  type PrintableReceiptData,
  type ReconcilePaymentInput
} from "./receiptExport";
import { ReconciliationModal } from "./ReconciliationModal";

export type FinanceSubTab = "bills" | "payments" | "expenses" | "deposits" | "reports";

interface ObligationRow {
  obligation_id: string;
  tenancy_id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_phone: string;
  unit_code: string;
  billing_month: string;
  due_date?: string;
  base_rent_paisa?: number;
  utility_charges_paisa?: number;
  amount_due_paisa: number;
  allocated_paisa: number;
  outstanding_paisa: number;
  derived_status: string;
}

interface PaymentRow {
  id: string;
  amount_paisa: number;
  payment_method: string;
  paid_at: string;
  is_reversal: boolean;
  reversal_of_payment_id?: string | null;
  reference_no?: string | null;
  notes: string | null;
  tenant_id: string;
  tenants: { full_name: string; phone_e164: string } | null;
  tenancies: {
    units: {
      unit_code: string;
      properties?: { name: string; address?: string } | null;
    } | null;
  } | null;
  payment_allocations?: Array<{
    amount_paisa: number;
    rent_obligations?: { billing_month: string } | null;
  }>;
}

interface ExpenseRow {
  id: string;
  category_name: string;
  amount_paisa: number;
  incurred_on: string;
  description: string;
  maintenance_request_id?: string | null;
  properties: { name: string } | null;
  maintenance_requests?: { title: string } | null;
}

interface DepositRow {
  id: string;
  tenancy_id: string;
  tenant_id: string;
  amount_paisa: number;
  held_paisa: number;
  status: "held" | "partially_refunded" | "refunded" | "forfeited";
  received_at: string;
  notes: string | null;
  tenants: { full_name: string; phone_e164: string } | null;
  tenancies: {
    status?: string;
    units: { unit_code: string; properties?: { name: string } | null } | null;
  } | null;
}

interface TenancyOptionRow {
  id: string;
  status: string;
  tenants: { full_name: string } | null;
  units: { unit_code: string; properties?: { name: string } | null } | null;
}

interface MaintenanceOptionRow {
  id: string;
  property_id: string;
  title: string;
  status: string;
}

interface ReminderQueueRow {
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
  draft_bn: string;
  draft_en: string;
}

const EXPENSE_PRESETS = {
  bn: [
    "প্লাম্বিং ও ইলেকট্রিক্যাল মেরামত",
    "বিদ্যুৎ ও গ্যাস বিল",
    "কেয়ারটেকার ও নিরাপত্তা",
    "পরিষ্কার-পরিচ্ছন্নতা"
  ],
  en: [
    "Plumbing & Electrical Repair",
    "Utilities & Generator",
    "Caretaker & Security",
    "Cleaning & Upkeep"
  ]
} as const;

export function FinanceView({
  accessToken,
  locale,
  ownerName,
  initialSubTab = "bills",
  onOpenSms,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  ownerName?: string;
  initialSubTab?: FinanceSubTab;
  onOpenSms: (draft: SmsDraft) => void;
  onToast?: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<FinanceSubTab>(initialSubTab);
  const [billFilter, setBillFilter] = useState<"all" | "unpaid" | "partial" | "paid">("all");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [billSearch, setBillSearch] = useState("");
  const [billSort, setBillSort] = useState<"due_desc" | "unit_asc" | "month_desc">("due_desc");
  const [payMethodFilter, setPayMethodFilter] = useState<string>("all");
  const [paySearch, setPaySearch] = useState("");
  const [expSearch, setExpSearch] = useState("");
  const [, startTransition] = useTransition();

  const [obligations, setObligations] = useState<ObligationRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [deposits, setDeposits] = useState<DepositRow[]>([]);
  const [tenancyOptions, setTenancyOptions] = useState<TenancyOptionRow[]>([]);
  const [maintenanceOptions, setMaintenanceOptions] = useState<MaintenanceOptionRow[]>([]);
  const [reminderQueue, setReminderQueue] = useState<ReminderQueueRow[]>([]);
  const [showReminderQueue, setShowReminderQueue] = useState(false);
  const [properties, setProperties] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generatingBills, setGeneratingBills] = useState(false);

  // Payment Modal state
  const [selectedObl, setSelectedObl] = useState<ObligationRow | null>(null);
  const [payAmountBdt, setPayAmountBdt] = useState("");
  const [payRefNo, setPayRefNo] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payMethod, setPayMethod] = useState<"cash" | "bkash" | "nagad" | "bank" | "other">("bkash");
  const [payWarnings, setPayWarnings] = useState<PaymentWarningItem[]>([]);
  const [checkingWarnings, setCheckingWarnings] = useState(false);
  const [sendBlReceiptSms, setSendBlReceiptSms] = useState(true);
  const [submittingPay, setSubmittingPay] = useState(false);

  // Digital Receipt & Reference Reconciliation Modals
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);
  const [reconcileOpen, setReconcileOpen] = useState(false);

  // Utility Charge Adjustment Modal
  const [utilityObl, setUtilityObl] = useState<ObligationRow | null>(null);
  const [utilityAmountBdt, setUtilityAmountBdt] = useState("");
  const [savingUtility, setSavingUtility] = useState(false);

  // Reversal Modal state
  const [reversingPayment, setReversingPayment] = useState<PaymentRow | null>(null);
  const [reversalReason, setReversalReason] = useState("");
  const [submittingRev, setSubmittingRev] = useState(false);

  // Expense Form + Void Modal state
  const [expPropId, setExpPropId] = useState("");
  const [expCategory, setExpCategory] = useState<string>(EXPENSE_PRESETS[locale][0]);
  const [expAmountBdt, setExpAmountBdt] = useState("");
  const [expDate, setExpDate] = useState(() => getDhakaDateString());
  const [expMaintId, setExpMaintId] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [savingExp, setSavingExp] = useState(false);
  const [voidingExpense, setVoidingExpense] = useState<ExpenseRow | null>(null);
  const [submittingVoid, setSubmittingVoid] = useState(false);

  // Security Deposits state
  const [depTenancyId, setDepTenancyId] = useState("");
  const [depAmountBdt, setDepAmountBdt] = useState("");
  const [depNotes, setDepNotes] = useState("");
  const [savingDep, setSavingDep] = useState(false);
  const [editingDeposit, setEditingDeposit] = useState<DepositRow | null>(null);
  const [editDepStatus, setEditDepStatus] = useState<DepositRow["status"]>("held");
  const [editDepHeldBdt, setEditDepHeldBdt] = useState("");
  const [editDepNotes, setEditDepNotes] = useState("");
  const [updatingDep, setUpdatingDep] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (isManual = false) => {
      try {
        if (isManual) setRefreshing(true);
        setError(null);
        const [oRes, pRes, eRes, propRes, dRes, tnRes, mRes, rqRes] = await Promise.all([
          apiFetch<{ data: ObligationRow[] }>("/api/obligations", accessToken),
          apiFetch<{ data: PaymentRow[] }>("/api/payments", accessToken),
          apiFetch<{ data: ExpenseRow[] }>("/api/expenses", accessToken),
          apiFetch<{ data: Array<{ id: string; name: string }> }>("/api/properties", accessToken),
          apiFetch<{ data: DepositRow[] }>("/api/deposits", accessToken),
          apiFetch<{ data: TenancyOptionRow[] }>("/api/tenancies", accessToken),
          apiFetch<{ data: MaintenanceOptionRow[] }>("/api/maintenance", accessToken),
          apiFetch<{ data: ReminderQueueRow[] }>("/api/notifications/reminder-queue", accessToken)
        ]);
        setObligations(oRes.data);
        setPayments(pRes.data);
        setExpenses(eRes.data);
        setProperties(propRes.data);
        setDeposits(dRes.data);
        setTenancyOptions(tnRes.data);
        setMaintenanceOptions(mRes.data);
        setReminderQueue(rqRes.data);
        const firstPropId = propRes.data[0]?.id ?? "";
        if (firstPropId) {
          setExpPropId((prev) => prev || firstPropId);
        }
        const firstActiveTenancy =
          tnRes.data.find((tn) => tn.status === "active")?.id ?? tnRes.data[0]?.id ?? "";
        if (firstActiveTenancy) {
          setDepTenancyId((prev) => prev || firstActiveTenancy);
        }
      } catch (err) {
        setError(toFriendlyError(err, locale));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [accessToken, locale]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Debounced pre-confirmation duplicate & amount mismatch check inside Collect Rent Modal
  useEffect(() => {
    if (!selectedObl || !payAmountBdt.trim()) {
      setPayWarnings([]);
      return;
    }
    let amountPaisa = 0;
    try {
      amountPaisa = bdtToPaisa(payAmountBdt);
    } catch {
      setPayWarnings([]);
      return;
    }
    if (amountPaisa <= 0) {
      setPayWarnings([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCheckingWarnings(true);
      try {
        const res = await apiFetch<{ warnings: PaymentWarningItem[] }>(
          "/api/payments/check",
          accessToken,
          {
            method: "POST",
            body: JSON.stringify({
              tenancy_id: selectedObl.tenancy_id,
              obligation_id: selectedObl.obligation_id,
              amount_paisa: amountPaisa,
              reference_no: payRefNo.trim() || undefined
            })
          }
        );
        if (!cancelled) {
          setPayWarnings(res.warnings ?? []);
        }
      } catch {
        if (!cancelled) setPayWarnings([]);
      } finally {
        if (!cancelled) setCheckingWarnings(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [accessToken, selectedObl, payAmountBdt, payRefNo]);

  async function saveUtilityCharge(e: React.FormEvent) {
    e.preventDefault();
    if (!utilityObl) return;
    setSavingUtility(true);
    setError(null);
    try {
      const cleaned = utilityAmountBdt.trim() === "" ? "0" : utilityAmountBdt.trim();
      const utilityPaisa = bdtToPaisa(cleaned);
      if (utilityPaisa < 0) throw new Error("Utility charge cannot be negative");
      await apiFetch(`/api/obligations/${utilityObl.obligation_id}/utility`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({ utility_charges_paisa: utilityPaisa })
      });
      setUtilityObl(null);
      setUtilityAmountBdt("");
      onToast?.(
        locale === "bn"
          ? "ইউটিলিটি / সার্ভিস চার্জ আপডেট হয়েছে!"
          : "Utility / service charge updated!"
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSavingUtility(false);
    }
  }

  async function generateBills() {
    setGeneratingBills(true);
    setError(null);
    try {
      const res = await apiFetch<{ billing_month: string; generated_count: number }>(
        "/api/obligations/generate",
        accessToken,
        { method: "POST", body: JSON.stringify({}) }
      );
      onToast?.(
        locale === "bn"
          ? `${res.generated_count}টি নতুন মাসের বিল তৈরি হয়েছে।`
          : `Generated ${res.generated_count} monthly rent bill(s).`
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setGeneratingBills(false);
    }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedObl) return;
    setSubmittingPay(true);
    setError(null);
    try {
      const amountPaisa = bdtToPaisa(payAmountBdt);
      const isSelectedBl = (() => {
        try {
          return isBanglalinkPrefix(selectedObl.tenant_phone);
        } catch {
          return false;
        }
      })();
      const wantsAutoSms = isSelectedBl && sendBlReceiptSms;
      const payRes = await apiFetch<{
        data: unknown;
        receipt_sms?: {
          attempted?: boolean;
          ok?: boolean;
          status_code?: string;
          request_id?: string | null;
          receipt_code?: string | null;
        } | null;
      }>("/api/payments", accessToken, {
        method: "POST",
        body: JSON.stringify({
          tenancy_id: selectedObl.tenancy_id,
          obligation_id: selectedObl.obligation_id,
          amount_paisa: amountPaisa,
          payment_method: payMethod,
          reference_no: payRefNo.trim() || undefined,
          notes: payNotes.trim() || undefined,
          idempotency_key: generateIdempotencyKey("pay"),
          send_receipt_sms: wantsAutoSms,
          receipt_sms_language: locale
        })
      });
      const remainingAfter = Math.max(0, selectedObl.outstanding_paisa - amountPaisa);
      const oblSnap = selectedObl;
      const refSnap = payRefNo.trim();
      setSelectedObl(null);
      setPayAmountBdt("");
      setPayRefNo("");
      setPayNotes("");
      setPayWarnings([]);
      setSendBlReceiptSms(true);

      const smsSentOk = Boolean(payRes.receipt_sms?.attempted && payRes.receipt_sms.ok);
      if (smsSentOk) {
        const refPart = payRes.receipt_sms?.request_id
          ? ` · Ref ${payRes.receipt_sms.request_id}`
          : "";
        onToast?.(
          locale === "bn"
            ? `ভাড়া গৃহীত ও Banglalink AppLink SMS রসিদ পাঠানো হয়েছে! (${payRes.receipt_sms?.status_code ?? "S1000"}${refPart})`
            : `Payment accepted & Banglalink AppLink SMS receipt sent! (${payRes.receipt_sms?.status_code ?? "S1000"}${refPart})`
        );
      } else {
        onToast?.(
          payRes.receipt_sms?.attempted
            ? locale === "bn"
              ? `ভাড়া জমা হয়েছে, তবে AppLink SMS পাঠানো যায়নি (${payRes.receipt_sms.status_code ?? "ERROR"}) — নিচে থেকে আবার চেষ্টা করুন।`
              : `Payment recorded, but AppLink SMS failed (${payRes.receipt_sms.status_code ?? "ERROR"}) — retry or share via WhatsApp.`
            : locale === "bn"
              ? "ভাড়া সফলভাবে জমা হয়েছে!"
              : "Rent payment recorded!"
        );
      }
      await load();

      if (!smsSentOk) {
        onOpenSms({
          tenantId: oblSnap.tenant_id,
          tenantName: oblSnap.tenant_name,
          phoneE164: oblSnap.tenant_phone,
          templateType: "payment_receipt",
          initialMessage:
            locale === "bn"
              ? `RentReady রসিদ: ${oblSnap.tenant_name} (ফ্ল্যাট ${oblSnap.unit_code}), ${oblSnap.billing_month.slice(0, 7)} এর ভাড়া বাবদ ${formatBdt(amountPaisa, "bn")} (${payMethod}${refSnap ? `, Ref: ${refSnap}` : ""}) গৃহীত হয়েছে। বকেয়া: ${formatBdt(remainingAfter, "bn")}। ধন্যবাদ।`
              : `RentReady Receipt: ${formatBdt(amountPaisa, "en")} (${payMethod}${refSnap ? `, Ref: ${refSnap}` : ""}) received from ${oblSnap.tenant_name} (Unit ${oblSnap.unit_code}) for ${oblSnap.billing_month.slice(0, 7)}. Remaining due: ${formatBdt(remainingAfter, "en")}.`
        });
      }
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSubmittingPay(false);
    }
  }

  async function submitReversal(e: React.FormEvent) {
    e.preventDefault();
    if (!reversingPayment || reversalReason.trim().length < 3) return;
    setSubmittingRev(true);
    setError(null);
    try {
      await apiFetch(`/api/payments/${reversingPayment.id}/reverse`, accessToken, {
        method: "POST",
        body: JSON.stringify({
          reason: reversalReason.trim(),
          idempotency_key: generateIdempotencyKey("rev")
        })
      });
      setReversingPayment(null);
      setReversalReason("");
      onToast?.(
        locale === "bn"
          ? "পেমেন্ট সংশোধন (রিভার্স) হয়েছে এবং বকেয়া আপডেট হয়েছে।"
          : "Payment reversed and balance restored."
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSubmittingRev(false);
    }
  }

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    setSavingExp(true);
    setError(null);
    try {
      await apiFetch("/api/expenses", accessToken, {
        method: "POST",
        body: JSON.stringify({
          property_id: expPropId,
          maintenance_request_id: expMaintId || undefined,
          category_name: expCategory,
          amount_paisa: bdtToPaisa(expAmountBdt),
          incurred_on: expDate || getDhakaDateString(),
          description: expDesc,
          idempotency_key: generateIdempotencyKey("exp")
        })
      });
      setExpAmountBdt("");
      setExpDesc("");
      setExpMaintId("");
      setExpDate(getDhakaDateString());
      onToast?.(locale === "bn" ? "খরচ খাতায় যুক্ত হয়েছে!" : "Expense saved!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSavingExp(false);
    }
  }

  async function confirmVoidExpense() {
    if (!voidingExpense) return;
    setSubmittingVoid(true);
    setError(null);
    try {
      await apiFetch(`/api/expenses/${voidingExpense.id}/void`, accessToken, {
        method: "PATCH"
      });
      setVoidingExpense(null);
      onToast?.(
        locale === "bn"
          ? "খরচটি স্থায়ীভাবে বাতিল (ভয়েড) করা হয়েছে।"
          : "Expense soft-voided and removed from active totals."
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSubmittingVoid(false);
    }
  }

  async function addDeposit(e: React.FormEvent) {
    e.preventDefault();
    setSavingDep(true);
    setError(null);
    try {
      await apiFetch("/api/deposits", accessToken, {
        method: "POST",
        body: JSON.stringify({
          tenancy_id: depTenancyId,
          amount_paisa: bdtToPaisa(depAmountBdt),
          notes: depNotes.trim() || undefined
        })
      });
      setDepAmountBdt("");
      setDepNotes("");
      onToast?.(
        locale === "bn" ? "নিরাপত্তা জামানত খাতায় যুক্ত হয়েছে!" : "Security deposit recorded!"
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSavingDep(false);
    }
  }

  async function submitDepositUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDeposit) return;
    setUpdatingDep(true);
    setError(null);
    try {
      const cleaned = editDepHeldBdt.trim() === "" ? "0" : editDepHeldBdt.trim();
      const heldPaisa = bdtToPaisa(cleaned);
      if (heldPaisa > editingDeposit.amount_paisa) {
        throw new Error(
          locale === "bn"
            ? "সংরক্ষিত পরিমাণ মূল জামানতের চেয়ে বেশি হতে পারে না।"
            : "Held amount cannot exceed original deposit amount."
        );
      }
      await apiFetch(`/api/deposits/${editingDeposit.id}`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({
          status: editDepStatus,
          held_paisa: heldPaisa,
          notes: editDepNotes.trim()
        })
      });
      setEditingDeposit(null);
      onToast?.(
        locale === "bn" ? "জামানতের অবস্থা আপডেট হয়েছে!" : "Security deposit updated!"
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setUpdatingDep(false);
    }
  }

  const availableMonths = useMemo(() => {
    const unique = Array.from(new Set(obligations.map((o) => o.billing_month.slice(0, 7))));
    return unique.sort((a, b) => b.localeCompare(a));
  }, [obligations]);

  const billCounts = useMemo(
    () => ({
      all: obligations.length,
      unpaid: obligations.filter((o) => o.derived_status === "unpaid").length,
      partial: obligations.filter((o) => o.derived_status === "partial").length,
      paid: obligations.filter((o) => o.derived_status === "paid").length
    }),
    [obligations]
  );

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    const list = obligations.filter((o) => {
      if (billFilter !== "all" && o.derived_status !== billFilter) return false;
      if (monthFilter !== "all" && !o.billing_month.startsWith(monthFilter)) return false;
      if (!q) return true;
      return (
        o.tenant_name.toLowerCase().includes(q) ||
        o.unit_code.toLowerCase().includes(q) ||
        o.billing_month.includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (billSort === "unit_asc") return a.unit_code.localeCompare(b.unit_code);
      if (billSort === "month_desc") return b.billing_month.localeCompare(a.billing_month);
      return b.outstanding_paisa - a.outstanding_paisa;
    });
  }, [obligations, billFilter, monthFilter, billSearch, billSort]);

  const billTotals = useMemo(() => {
    let due = 0;
    let collected = 0;
    let outstanding = 0;
    for (const o of filteredBills) {
      due = addPaisa(due, o.amount_due_paisa);
      collected = addPaisa(collected, o.allocated_paisa);
      outstanding = addPaisa(outstanding, o.outstanding_paisa);
    }
    return { due, collected, outstanding };
  }, [filteredBills]);

  const reversedPaymentIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of payments) {
      if (p.is_reversal && p.reversal_of_payment_id) {
        set.add(p.reversal_of_payment_id);
      }
    }
    return set;
  }, [payments]);

  const reconcileInputs: ReconcilePaymentInput[] = useMemo(
    () =>
      payments.map((p) => ({
        id: p.id,
        amount_paisa: p.amount_paisa,
        payment_method: p.payment_method,
        paid_at: p.paid_at,
        reference_no: p.reference_no ?? null,
        is_reversal: p.is_reversal,
        reversal_of_payment_id: p.reversal_of_payment_id ?? null,
        tenant_name: p.tenants?.full_name ?? "—",
        unit_code: p.tenancies?.units?.unit_code ?? null
      })),
    [payments]
  );

  function toReceiptData(p: PaymentRow): PrintableReceiptData {
    const months = Array.from(
      new Set(
        (p.payment_allocations ?? [])
          .map((a) => a.rent_obligations?.billing_month)
          .filter((m): m is string => Boolean(m))
      )
    );
    return {
      id: p.id,
      amount_paisa: p.amount_paisa,
      payment_method: p.payment_method,
      paid_at: p.paid_at,
      reference_no: p.reference_no ?? null,
      notes: p.notes,
      is_reversal: p.is_reversal,
      is_reversed: reversedPaymentIds.has(p.id),
      tenant_name: p.tenants?.full_name ?? "—",
      tenant_phone: p.tenants?.phone_e164 ?? null,
      unit_code: p.tenancies?.units?.unit_code ?? null,
      property_name: p.tenancies?.units?.properties?.name ?? null,
      property_address: p.tenancies?.units?.properties?.address ?? null,
      billing_months: months,
      owner_name: ownerName
    };
  }

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (payMethodFilter !== "all" && p.payment_method !== payMethodFilter) return false;
      if (!q) return true;
      return (
        (p.tenants?.full_name ?? "").toLowerCase().includes(q) ||
        (p.tenancies?.units?.unit_code ?? "").toLowerCase().includes(q) ||
        (p.reference_no ?? "").toLowerCase().includes(q) ||
        (p.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [payments, payMethodFilter, paySearch]);

  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return expenses.filter((ex) => {
      if (!q) return true;
      return (
        ex.description.toLowerCase().includes(q) ||
        ex.category_name.toLowerCase().includes(q) ||
        (ex.properties?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [expenses, expSearch]);

  const totalExpensesPaisa = useMemo(() => {
    let total = 0;
    for (const ex of filteredExpenses) {
      total = addPaisa(total, ex.amount_paisa);
    }
    return total;
  }, [filteredExpenses]);

  const depositTotals = useMemo(() => {
    let received = 0;
    let held = 0;
    for (const d of deposits) {
      received = addPaisa(received, d.amount_paisa);
      held = addPaisa(held, d.held_paisa);
    }
    return { received, held, settled: Math.max(0, received - held) };
  }, [deposits]);

  const propertyMaintOptions = useMemo(
    () =>
      expPropId
        ? maintenanceOptions.filter((m) => m.property_id === expPropId)
        : maintenanceOptions,
    [maintenanceOptions, expPropId]
  );

  const depositStatusMeta = (
    status: DepositRow["status"]
  ): { tone: "emerald" | "amber" | "neutral" | "rose"; label: string } => {
    if (status === "held") {
      return { tone: "emerald", label: locale === "bn" ? "সংরক্ষিত" : "Held" };
    }
    if (status === "partially_refunded") {
      return { tone: "amber", label: locale === "bn" ? "আংশিক ফেরত" : "Partial Refund" };
    }
    if (status === "forfeited") {
      return { tone: "rose", label: locale === "bn" ? "সমন্বিত / বাজেয়াপ্ত" : "Forfeited" };
    }
    return { tone: "neutral", label: locale === "bn" ? "ফেরত সম্পন্ন" : "Refunded" };
  };

  const statusMeta = (status: string): { tone: "emerald" | "amber" | "rose"; label: string } => {
    if (status === "paid") return { tone: "emerald", label: t(locale, "paid") };
    if (status === "partial") return { tone: "amber", label: t(locale, "partial") };
    return { tone: "rose", label: t(locale, "unpaid") };
  };

  // Exact integer live remaining calculation inside Payment modal
  const liveRemainingAfterPay = useMemo(() => {
    if (!selectedObl || !payAmountBdt.trim()) return null;
    try {
      const enteredPaisa = bdtToPaisa(payAmountBdt);
      if (enteredPaisa <= 0) return null;
      return Math.max(0, selectedObl.outstanding_paisa - enteredPaisa);
    } catch {
      return null;
    }
  }, [selectedObl, payAmountBdt]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={locale === "bn" ? "ভাড়া ও খরচের খাতা" : "Rent Ledger & Expenses"}
        subtitle={
          locale === "bn"
            ? "মাসিক বিল, অপরিবর্তনীয় পেমেন্ট লেজার এবং সম্পত্তির খরচ পরিচালনা করুন"
            : "Track monthly bills, immutable payment allocations, reversals, and expenses"
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              loading={refreshing}
              onClick={() => void load(true)}
            >
              {!refreshing && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              <span className="hidden sm:inline">{locale === "bn" ? "রিফ্রেশ" : "Refresh"}</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={generatingBills}
              onClick={() => void generateBills()}
            >
              {!generatingBills && <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
              {t(locale, "generateBills")}
            </Button>
          </>
        }
      />

      {/* Primary Segmented Sub-Navigation */}
      <SegmentedTabs
        ariaLabel={locale === "bn" ? "আর্থিক বিভাগ" : "Finance sections"}
        value={subTab}
        onChange={(next) => startTransition(() => setSubTab(next))}
        options={[
          {
            id: "bills",
            label: locale === "bn" ? "ভাড়ার বিল" : "Rent Bills",
            count: obligations.length
          },
          {
            id: "payments",
            label: locale === "bn" ? "পেমেন্ট খাতা" : "Payments",
            count: payments.length
          },
          {
            id: "expenses",
            label: locale === "bn" ? "বাড়ির খরচ" : "Expenses",
            count: expenses.length
          },
          {
            id: "deposits",
            label: locale === "bn" ? "জামানত" : "Deposits",
            count: deposits.length
          },
          {
            id: "reports",
            label: locale === "bn" ? "মালিকের রিপোর্ট" : "Owner Report"
          }
        ]}
      />

      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onRetry={() => void load(true)}
          onDismiss={() => setError(null)}
        />
      )}

      {loading ? (
        <SkeletonRows count={5} />
      ) : (
        <>
          {/* SUB-TAB 1: MONTHLY RENT BILLS */}
          {subTab === "bills" && (
            <div className="space-y-4">
              {/* Tenant-Submitted bKash/Nagad Payment Claims Queue */}
              <TenantClaimsQueueCard
                accessToken={accessToken}
                locale={locale}
                onToast={(msg) => onToast?.(msg)}
                onApproved={() => void load()}
              />

              {/* Filtered Ledger Totals Strip */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                <div className="surface-card rounded-xl px-3.5 py-3">
                  <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    {t(locale, "expectedRent")}
                  </p>
                  <p className="tabular-nums mt-1 text-base font-bold text-[var(--ink-primary)] sm:text-lg">
                    {formatBdt(billTotals.due, locale)}
                  </p>
                </div>
                <div className="surface-card rounded-xl px-3.5 py-3">
                  <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    {t(locale, "collectedRent")}
                  </p>
                  <p className="tabular-nums mt-1 text-base font-bold text-[#046c4e] sm:text-lg">
                    {formatBdt(billTotals.collected, locale)}
                  </p>
                </div>
                <div className="surface-card rounded-xl px-3.5 py-3">
                  <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    {t(locale, "outstandingRent")}
                  </p>
                  <p
                    className={`tabular-nums mt-1 text-base font-bold sm:text-lg ${
                      billTotals.outstanding > 0 ? "text-amber-800" : "text-[#046c4e]"
                    }`}
                  >
                    {formatBdt(billTotals.outstanding, locale)}
                  </p>
                </div>
              </div>

              {/* Safe Opt-In Overdue Reminder Review Queue (Explicit Confirmation Required) */}
              {reminderQueue.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-amber-200 bg-amber-50/70">
                  <button
                    type="button"
                    onClick={() => setShowReminderQueue((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-amber-50"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                        <BellRing className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-xs font-bold text-amber-950">
                          {locale === "bn"
                            ? `মেয়াদোত্তীর্ণ বকেয়া তাগাদা কিউ (${reminderQueue.length} জন — নিশ্চিত করে পাঠান)`
                            : `Overdue Reminder Review Queue (${reminderQueue.length} tenant(s) — confirm before sending)`}
                        </p>
                        <p className="text-[11px] text-amber-900/80">
                          {locale === "bn"
                            ? "স্বয়ংক্রিয়ভাবে কোনো SMS যায় না — প্রতিটি বার্তা দেখে নিশ্চিত করে পাঠান"
                            : "No SMS sends automatically — review and explicitly confirm each draft"}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900">
                      {showReminderQueue
                        ? locale === "bn"
                          ? "লুকান"
                          : "Hide"
                        : locale === "bn"
                          ? "দেখুন"
                          : "Review"}
                      {showReminderQueue ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {showReminderQueue && (
                    <div className="divide-y divide-amber-200/70 border-t border-amber-200 bg-white">
                      {reminderQueue.map((item) => {
                        const draftMsg = locale === "bn" ? item.draft_bn : item.draft_en;
                        return (
                          <div
                            key={item.tenancy_id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-[var(--ink-primary)]">
                                  {item.tenant_name}
                                </span>
                                <Badge tone="neutral">{item.unit_code}</Badge>
                                <Badge tone={item.is_banglalink ? "emerald" : "neutral"}>
                                  {item.is_banglalink
                                    ? locale === "bn"
                                      ? "বাংলালিংক SMS"
                                      : "BL SMS"
                                    : locale === "bn"
                                      ? "WhatsApp"
                                      : "Non-BL"}
                                </Badge>
                                {item.reminded_recently && (
                                  <Badge tone="amber">
                                    {locale === "bn" ? "৭২ ঘণ্টার মধ্যে পাঠানো" : "Sent <72h ago"}
                                  </Badge>
                                )}
                              </div>
                              <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                                {locale === "bn" ? "বকেয়া: " : "Due: "}
                                <strong className="text-amber-800">
                                  {formatBdt(item.total_outstanding_paisa, locale)}
                                </strong>
                                {` · ${item.overdue_months.join(", ")} · ${item.tenant_phone}`}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {item.tenant_phone && (
                                <a
                                  href={buildWhatsAppShareUrl(item.tenant_phone, draftMsg)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={locale === "bn" ? "WhatsApp তাগাদা" : "Send via WhatsApp"}
                                  aria-label={`WhatsApp — ${item.tenant_name}`}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                              )}
                              <Button
                                variant="subtle"
                                size="sm"
                                onClick={() =>
                                  onOpenSms({
                                    tenantId: item.tenant_id,
                                    tenantName: item.tenant_name,
                                    phoneE164: item.tenant_phone,
                                    templateType: "rent_reminder",
                                    initialMessage: draftMsg
                                  })
                                }
                              >
                                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{locale === "bn" ? "যাচাই ও SMS" : "Review SMS"}</span>
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Filters & Search Toolbar */}
              <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                <FilterPills
                  ariaLabel={locale === "bn" ? "বিলের অবস্থা ফিল্টার" : "Filter bills by status"}
                  value={billFilter}
                  onChange={(next) => startTransition(() => setBillFilter(next))}
                  options={[
                    { id: "all", label: t(locale, "all"), count: billCounts.all },
                    { id: "unpaid", label: t(locale, "unpaid"), count: billCounts.unpaid },
                    { id: "partial", label: t(locale, "partial"), count: billCounts.partial },
                    { id: "paid", label: t(locale, "paid"), count: billCounts.paid }
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <SearchInput
                    value={billSearch}
                    onChange={(v) => startTransition(() => setBillSearch(v))}
                    placeholder={
                      locale === "bn" ? "নাম বা ফ্ল্যাট খুঁজুন..." : "Search tenant or unit..."
                    }
                    ariaLabel={locale === "bn" ? "ভাড়ার বিল খুঁজুন" : "Search rent bills"}
                    className="min-w-[180px] flex-1 sm:w-52 sm:flex-initial"
                  />
                  {availableMonths.length > 1 && (
                    <Select
                      aria-label={locale === "bn" ? "মাস বাছাই করুন" : "Filter by billing month"}
                      value={monthFilter}
                      onChange={(e) => setMonthFilter(e.target.value)}
                      className="min-h-9! w-auto! text-xs!"
                    >
                      <option value="all">{locale === "bn" ? "সব মাস" : "All months"}</option>
                      {availableMonths.map((m) => (
                        <option key={m} value={m}>
                          {formatBillingMonth(m, locale)}
                        </option>
                      ))}
                    </Select>
                  )}
                  <Select
                    aria-label={locale === "bn" ? "সাজান" : "Sort bills"}
                    value={billSort}
                    onChange={(e) => setBillSort(e.target.value as typeof billSort)}
                    className="min-h-9! w-auto! text-xs!"
                  >
                    <option value="due_desc">
                      {locale === "bn" ? "সর্বোচ্চ বকেয়া আগে" : "Highest due first"}
                    </option>
                    <option value="unit_asc">
                      {locale === "bn" ? "ফ্ল্যাট নম্বর (A–Z)" : "Unit code (A–Z)"}
                    </option>
                    <option value="month_desc">
                      {locale === "bn" ? "সাম্প্রতিক মাস আগে" : "Newest month"}
                    </option>
                  </Select>
                </div>
              </div>

              {filteredBills.length === 0 ? (
                <EmptyState
                  icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
                  title={t(locale, "noData")}
                  description={
                    obligations.length === 0
                      ? locale === "bn"
                        ? "সক্রিয় ভাড়াটিয়াদের জন্য মাসের বিল তৈরি করতে উপরের বোতামে ক্লিক করুন।"
                        : "Click Generate Monthly Bills above to create obligations for active leases."
                      : locale === "bn"
                        ? "আপনার ফিল্টার বা অনুসন্ধানের সাথে মিলে এমন কোনো বিল নেই।"
                        : "No rent bills match your active filters."
                  }
                />
              ) : (
                <>
                  {/* DESKTOP DATA TABLE (md+) */}
                  <div className="surface-card hidden overflow-hidden rounded-xl md:block">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--ink-secondary)] uppercase">
                            <th className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => setBillSort("unit_asc")}
                                className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--ink-primary)]"
                              >
                                {locale === "bn" ? "ভাড়াটিয়া ও ফ্ল্যাট" : "Tenant & Unit"}
                                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                            <th className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => setBillSort("month_desc")}
                                className="inline-flex cursor-pointer items-center gap-1 hover:text-[var(--ink-primary)]"
                              >
                                {locale === "bn" ? "মাস" : "Month"}
                                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                            <th className="px-4 py-3 text-right">
                              {locale === "bn" ? "মোট বিল" : "Billed"}
                            </th>
                            <th className="px-4 py-3">
                              {locale === "bn" ? "পরিশোধ অগ্রগতি" : "Collection"}
                            </th>
                            <th className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setBillSort("due_desc")}
                                className="ml-auto inline-flex cursor-pointer items-center gap-1 hover:text-[var(--ink-primary)]"
                              >
                                {locale === "bn" ? "বকেয়া" : "Remaining"}
                                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                            <th className="px-4 py-3">{locale === "bn" ? "অবস্থা" : "Status"}</th>
                            <th className="px-4 py-3 text-right">
                              {locale === "bn" ? "কার্যক্রম" : "Action"}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)] bg-white">
                          {filteredBills.map((o) => {
                            const badge = statusMeta(o.derived_status);
                            const pct =
                              o.amount_due_paisa > 0
                                ? Math.min(
                                    100,
                                    Math.round((o.allocated_paisa / o.amount_due_paisa) * 100)
                                  )
                                : 0;
                            return (
                              <tr
                                key={o.obligation_id}
                                className="transition-colors hover:bg-[var(--bg-hover)]"
                              >
                                <td className="px-4 py-3.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-[var(--ink-primary)]">
                                      {o.tenant_name}
                                    </span>
                                    <Badge tone="neutral">{o.unit_code}</Badge>
                                  </div>
                                </td>
                                <td className="tabular-nums px-4 py-3.5 text-[var(--ink-secondary)]">
                                  {formatBillingMonth(o.billing_month, locale)}
                                </td>
                                <td className="tabular-nums px-4 py-3.5 text-right font-semibold text-[var(--ink-primary)]">
                                  <div>{formatBdt(o.amount_due_paisa, locale)}</div>
                                  {(o.utility_charges_paisa ?? 0) > 0 && (
                                    <div className="text-[10px] font-medium text-[var(--ink-muted)]">
                                      +{formatBdt(o.utility_charges_paisa ?? 0, locale)}{" "}
                                      {locale === "bn" ? "ইউটিলিটি" : "util"}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3.5">
                                  <div className="flex w-32 items-center gap-2">
                                    <div
                                      role="progressbar"
                                      aria-valuenow={pct}
                                      aria-valuemin={0}
                                      aria-valuemax={100}
                                      aria-label={`${o.tenant_name} ${pct}%`}
                                      className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]"
                                    >
                                      <div
                                        className="h-full rounded-full bg-[#046c4e]"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <span className="tabular-nums w-8 text-right text-[11px] font-semibold text-[var(--ink-muted)]">
                                      {pct}%
                                    </span>
                                  </div>
                                </td>
                                <td
                                  className={`tabular-nums px-4 py-3.5 text-right text-[13px] font-bold ${
                                    o.outstanding_paisa > 0 ? "text-amber-800" : "text-[#046c4e]"
                                  }`}
                                >
                                  {formatBdt(o.outstanding_paisa, locale)}
                                </td>
                                <td className="px-4 py-3.5">
                                  <Badge tone={badge.tone} dot>
                                    {badge.label}
                                  </Badge>
                                </td>
                                <td className="px-4 py-3.5 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      title={
                                        locale === "bn"
                                          ? "ইউটিলিটি / সার্ভিস চার্জ যোগ বা পরিবর্তন করুন"
                                          : "Edit utility / service charge"
                                      }
                                      aria-label={
                                        locale === "bn"
                                          ? `ইউটিলিটি চার্জ — ${o.tenant_name}`
                                          : `Edit utility charge — ${o.tenant_name}`
                                      }
                                      onClick={() => {
                                        setUtilityObl(o);
                                        setUtilityAmountBdt(
                                          paisaToBdtString(o.utility_charges_paisa ?? 0)
                                        );
                                      }}
                                    >
                                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                    {o.outstanding_paisa > 0 && o.tenant_phone && (
                                      <a
                                        href={buildWhatsAppShareUrl(
                                          o.tenant_phone,
                                          locale === "bn"
                                            ? `আসসালামু আলাইকুম ${o.tenant_name}, ফ্ল্যাট ${o.unit_code} এর ${formatBillingMonth(o.billing_month, "bn")} মাসের বকেয়া ভাড়া ${formatBdt(o.outstanding_paisa, "bn")} পরিশোধের অনুরোধ রইলো। ধন্যবাদ — RentReady`
                                            : `Hello ${o.tenant_name}, friendly reminder that your rent due for Unit ${o.unit_code} (${formatBillingMonth(o.billing_month, "en")}) is ${formatBdt(o.outstanding_paisa, "en")}. Thank you — RentReady`
                                        )}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={
                                          locale === "bn" ? "WhatsApp তাগাদা পাঠান" : "Send WhatsApp reminder"
                                        }
                                        aria-label={`WhatsApp — ${o.tenant_name}`}
                                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition-colors hover:bg-emerald-100"
                                      >
                                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                      </a>
                                    )}
                                    {o.outstanding_paisa > 0 ? (
                                      <Button
                                        variant="primary"
                                        size="sm"
                                        onClick={() => {
                                          setSelectedObl(o);
                                          setPayAmountBdt(paisaToBdtString(o.outstanding_paisa));
                                          setPayRefNo("");
                                          setPayNotes("");
                                          setPayWarnings([]);
                                        }}
                                      >
                                        {t(locale, "recordPayment")}
                                      </Button>
                                    ) : (
                                      <span className="text-[11px] font-semibold text-[#046c4e]">
                                        {locale === "bn" ? "সম্পন্ন" : "Settled"}
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* MOBILE CARDS (< md) */}
                  <div className="grid gap-3 md:hidden">
                    {filteredBills.map((o) => {
                      const badge = statusMeta(o.derived_status);
                      const pct =
                        o.amount_due_paisa > 0
                          ? Math.min(
                              100,
                              Math.round((o.allocated_paisa / o.amount_due_paisa) * 100)
                            )
                          : 0;
                      return (
                        <div key={o.obligation_id} className="surface-card rounded-xl p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="truncate text-sm font-bold text-[var(--ink-primary)]">
                                  {o.tenant_name}
                                </p>
                                <Badge tone="neutral">
                                  {locale === "bn" ? `ফ্ল্যাট ${o.unit_code}` : `Unit ${o.unit_code}`}
                                </Badge>
                              </div>
                              <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                                {formatBillingMonth(o.billing_month, locale)} ·{" "}
                                {locale === "bn" ? "মোট বিল" : "Total"}:{" "}
                                {formatBdt(o.amount_due_paisa, locale)}
                              </p>
                            </div>
                            <Badge tone={badge.tone} dot>
                              {badge.label}
                            </Badge>
                          </div>

                          <div
                            role="progressbar"
                            aria-valuenow={pct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={
                              locale === "bn"
                                ? `${o.tenant_name} ভাড়া পরিশোধ ${pct}%`
                                : `${o.tenant_name} rent paid ${pct}%`
                            }
                            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]"
                          >
                            <div
                              className="h-full rounded-full bg-[#046c4e] transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2">
                            <div className="text-xs">
                              <span className="text-[var(--ink-muted)]">
                                {locale === "bn" ? "বাকি আছে: " : "Due: "}
                              </span>
                              <span
                                className={`tabular-nums text-sm font-bold ${
                                  o.outstanding_paisa > 0 ? "text-amber-800" : "text-[#046c4e]"
                                }`}
                              >
                                {formatBdt(o.outstanding_paisa, locale)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setUtilityObl(o);
                                  setUtilityAmountBdt(
                                    paisaToBdtString(o.utility_charges_paisa ?? 0)
                                  );
                                }}
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                {locale === "bn" ? "ইউটিলিটি" : "Utility"}
                              </Button>
                              {o.outstanding_paisa > 0 && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedObl(o);
                                    setPayAmountBdt(paisaToBdtString(o.outstanding_paisa));
                                    setPayRefNo("");
                                    setPayNotes("");
                                    setPayWarnings([]);
                                  }}
                                >
                                  {t(locale, "recordPayment")}
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* SUB-TAB 2: IMMUTABLE PAYMENT LEDGER */}
          {subTab === "payments" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <FilterPills
                  ariaLabel={locale === "bn" ? "মাধ্যম ফিল্টার" : "Filter by payment method"}
                  value={payMethodFilter}
                  onChange={(v) => startTransition(() => setPayMethodFilter(v))}
                  options={[
                    { id: "all", label: t(locale, "all") },
                    { id: "bkash", label: "bKash" },
                    { id: "cash", label: locale === "bn" ? "নগদ" : "Cash" },
                    { id: "nagad", label: "Nagad" },
                    { id: "bank", label: locale === "bn" ? "ব্যাংক" : "Bank" }
                  ]}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <SearchInput
                    value={paySearch}
                    onChange={(v) => startTransition(() => setPaySearch(v))}
                    placeholder={
                      locale === "bn"
                        ? "ভাড়াটিয়া, TrxID বা নোট..."
                        : "Search tenant, unit, TrxID..."
                    }
                    ariaLabel={locale === "bn" ? "পেমেন্ট খুঁজুন" : "Search payments"}
                    className="min-w-[180px] flex-1 sm:w-56 sm:flex-initial"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setReconcileOpen(true)}
                  >
                    <FileSearch className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                    <span>{locale === "bn" ? "TrxID মিলান" : "Reconcile Refs"}</span>
                  </Button>
                </div>
              </div>

              {filteredPayments.length === 0 ? (
                <EmptyState
                  icon={<Receipt className="h-5 w-5" aria-hidden="true" />}
                  title={t(locale, "noData")}
                />
              ) : (
                <Card className="overflow-hidden">
                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--ink-secondary)] uppercase">
                          <th className="px-4 py-3">{locale === "bn" ? "ভাড়াটিয়া" : "Tenant"}</th>
                          <th className="px-4 py-3">{locale === "bn" ? "মাধ্যম" : "Method"}</th>
                          <th className="px-4 py-3">{locale === "bn" ? "তারিখ ও বিবরণ" : "Date & Notes"}</th>
                          <th className="px-4 py-3 text-right">{locale === "bn" ? "পরিমাণ" : "Amount"}</th>
                          <th className="px-4 py-3 text-right">{locale === "bn" ? "কার্যক্রম" : "Actions"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] bg-white">
                        {filteredPayments.map((p) => (
                          <tr key={p.id} className="transition-colors hover:bg-[var(--bg-hover)]">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-[var(--ink-primary)]">
                                  {p.tenants?.full_name ?? "—"}
                                </span>
                                {p.tenancies?.units?.unit_code && (
                                  <Badge tone="neutral">{p.tenancies.units.unit_code}</Badge>
                                )}
                                {p.is_reversal && (
                                  <Badge tone="rose">
                                    {locale === "bn" ? "সংশোধন" : "Reversal"}
                                  </Badge>
                                )}
                                {!p.is_reversal && reversedPaymentIds.has(p.id) && (
                                  <Badge tone="amber">
                                    {locale === "bn" ? "রিভার্সড" : "Reversed"}
                                  </Badge>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex flex-col items-start gap-1">
                                <Badge tone="neutral">
                                  {formatPaymentMethodLabel(p.payment_method, locale)}
                                </Badge>
                                {p.reference_no && (
                                  <span className="font-mono text-[10px] font-semibold text-[#046c4e]">
                                    Ref: {p.reference_no}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-[var(--ink-muted)]">
                              <p className="tabular-nums font-medium text-[var(--ink-secondary)]">
                                {formatDhakaDateTime(p.paid_at, locale)}
                              </p>
                              {p.notes && (
                                <p className="mt-0.5 max-w-xs truncate text-[11px]">{p.notes}</p>
                              )}
                            </td>
                            <td
                              className={`tabular-nums px-4 py-3.5 text-right text-[13px] font-bold ${
                                p.is_reversal ? "text-rose-700" : "text-[#046c4e]"
                              }`}
                            >
                              {formatBdt(p.amount_paisa, locale)}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  title={
                                    locale === "bn"
                                      ? "ডিজিটাল রসিদ দেখুন ও ডাউনলোড করুন"
                                      : "View & download digital receipt"
                                  }
                                  onClick={() => setActiveReceipt(toReceiptData(p))}
                                >
                                  <FileText className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                                  <span>{locale === "bn" ? "রসিদ" : "Receipt"}</span>
                                </Button>
                                {!p.is_reversal && p.tenants?.phone_e164 && (
                                  <Button
                                    variant="subtle"
                                    size="icon"
                                    title={t(locale, "sendReceipt")}
                                    aria-label={`${t(locale, "sendReceipt")} — ${p.tenants.full_name}`}
                                    onClick={() =>
                                      onOpenSms({
                                        tenantId: p.tenant_id,
                                        tenantName: p.tenants!.full_name,
                                        phoneE164: p.tenants!.phone_e164,
                                        templateType: "payment_receipt",
                                        initialMessage:
                                          locale === "bn"
                                            ? `RentReady রসিদ: ${p.tenants!.full_name}, আপনার ${formatBdt(p.amount_paisa, "bn")} (${p.payment_method}${p.reference_no ? `, Ref: ${p.reference_no}` : ""}) ভাড়া গৃহীত হয়েছে। ধন্যবাদ।`
                                            : `RentReady Receipt: ${formatBdt(p.amount_paisa, "en")} (${p.payment_method}${p.reference_no ? `, Ref: ${p.reference_no}` : ""}) received from ${p.tenants!.full_name}. Thank you.`
                                      })
                                    }
                                  >
                                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                  </Button>
                                )}
                                {!p.is_reversal && !reversedPaymentIds.has(p.id) && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title={t(locale, "reversePayment")}
                                    aria-label={`${t(locale, "reversePayment")} — ${p.tenants?.full_name ?? ""}`}
                                    onClick={() => {
                                      setReversingPayment(p);
                                      setReversalReason("");
                                    }}
                                    className="text-rose-700! hover:bg-rose-50!"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Rows */}
                  <div className="divide-y divide-[var(--border-subtle)] md:hidden">
                    {filteredPayments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2 px-4 py-3.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-[var(--ink-primary)]">
                              {p.tenants?.full_name}
                            </p>
                            <Badge tone="neutral">
                              {formatPaymentMethodLabel(p.payment_method, locale)}
                            </Badge>
                            {p.is_reversal && (
                              <Badge tone="rose">{locale === "bn" ? "সংশোধন" : "Reversal"}</Badge>
                            )}
                          </div>
                          <p className="tabular-nums mt-0.5 truncate text-[11px] text-[var(--ink-muted)]">
                            {p.reference_no ? `Ref: ${p.reference_no} · ` : ""}
                            {p.notes || formatDhakaDateTime(p.paid_at, locale)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`tabular-nums text-sm font-bold ${
                              p.is_reversal ? "text-rose-700" : "text-[#046c4e]"
                            }`}
                          >
                            {formatBdt(p.amount_paisa, locale)}
                          </span>
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label={locale === "bn" ? "ডিজিটাল রসিদ" : "Digital receipt"}
                            onClick={() => setActiveReceipt(toReceiptData(p))}
                          >
                            <FileText className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                          </Button>
                          {!p.is_reversal && !reversedPaymentIds.has(p.id) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`${t(locale, "reversePayment")} — ${p.tenants?.full_name ?? ""}`}
                              onClick={() => {
                                setReversingPayment(p);
                                setReversalReason("");
                              }}
                              className="bg-rose-50! text-rose-700!"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* SUB-TAB 3: PROPERTY EXPENSES */}
          {subTab === "expenses" && (
            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="h-fit lg:col-span-5">
                <CardHeader
                  title={locale === "bn" ? "নতুন খরচ লিখুন" : "Log New Expense"}
                  subtitle={
                    locale === "bn"
                      ? "খরচটি নিট আয়ের হিসাবে স্বয়ংক্রিয়ভাবে সমন্বয় হবে"
                      : "Automatically deducted from monthly net operating income"
                  }
                />
                <CardBody>
                  <form onSubmit={addExpense} className="space-y-3.5">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        id="exp-property"
                        label={locale === "bn" ? "বাড়ি নির্বাচন করুন" : "Property"}
                        required
                      >
                        <Select
                          id="exp-property"
                          required
                          value={expPropId}
                          onChange={(e) => {
                            setExpPropId(e.target.value);
                            setExpMaintId("");
                          }}
                        >
                          {properties.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </Select>
                      </Field>

                      <Field
                        id="exp-amount"
                        label={locale === "bn" ? "পরিমাণ (টাকা)" : "Amount (BDT)"}
                        required
                      >
                        <Input
                          id="exp-amount"
                          required
                          type="number"
                          min="1"
                          step="0.01"
                          value={expAmountBdt}
                          onChange={(e) => setExpAmountBdt(e.target.value)}
                          placeholder="1500"
                          className="tabular-nums font-semibold"
                        />
                      </Field>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        id="exp-date"
                        label={locale === "bn" ? "খরচের তারিখ" : "Date Incurred"}
                        required
                      >
                        <Input
                          id="exp-date"
                          required
                          type="date"
                          value={expDate}
                          onChange={(e) => setExpDate(e.target.value)}
                          className="tabular-nums"
                        />
                      </Field>

                      <Field
                        id="exp-maint"
                        label={locale === "bn" ? "মেরামত টিকেট (ঐচ্ছিক)" : "Linked Ticket (Optional)"}
                      >
                        <Select
                          id="exp-maint"
                          value={expMaintId}
                          onChange={(e) => setExpMaintId(e.target.value)}
                        >
                          <option value="">
                            {locale === "bn" ? "সংযুক্ত নেই" : "None"}
                          </option>
                          {propertyMaintOptions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.title}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>

                    <Field
                      id="exp-category"
                      label={locale === "bn" ? "খরচের খাত" : "Category"}
                      required
                    >
                      <Input
                        id="exp-category"
                        required
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value)}
                        placeholder={locale === "bn" ? "খরচের খাত" : "Category"}
                      />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {EXPENSE_PRESETS[locale].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setExpCategory(preset)}
                            className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                              expCategory === preset
                                ? "border-[#a7f3d0] bg-[#ecfdf5] text-[#046c4e]"
                                : "border-[var(--border-default)] bg-white text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </Field>

                    <Field
                      id="exp-desc"
                      label={locale === "bn" ? "খরচের বিবরণ" : "Description"}
                      required
                    >
                      <Input
                        id="exp-desc"
                        required
                        value={expDesc}
                        onChange={(e) => setExpDesc(e.target.value)}
                        placeholder={
                          locale === "bn"
                            ? "যেমন: পানির পাম্প মেরামত"
                            : "e.g. Water pump motor repair"
                        }
                      />
                    </Field>

                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      loading={savingExp}
                      disabled={!expPropId}
                      className="w-full"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {locale === "bn" ? "খরচ সেভ করুন" : "Save Expense"}
                    </Button>
                  </form>
                </CardBody>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader
                  title={locale === "bn" ? "খরচের তালিকা" : "Recorded Expenses"}
                  badge={
                    <Badge tone="rose">
                      <span className="tabular-nums">{formatBdt(totalExpensesPaisa, locale)}</span>
                    </Badge>
                  }
                  action={
                    <SearchInput
                      value={expSearch}
                      onChange={(v) => startTransition(() => setExpSearch(v))}
                      placeholder={locale === "bn" ? "খরচ খুঁজুন..." : "Search expenses..."}
                      ariaLabel={locale === "bn" ? "খরচ খুঁজুন" : "Search expenses"}
                      className="w-44 sm:w-52"
                    />
                  }
                />
                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredExpenses.length === 0 ? (
                    <div className="p-5">
                      <EmptyState
                        icon={<Receipt className="h-5 w-5" aria-hidden="true" />}
                        title={t(locale, "noData")}
                      />
                    </div>
                  ) : (
                    filteredExpenses.map((ex) => (
                      <div
                        key={ex.id}
                        className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-hover)] sm:px-5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-[var(--ink-primary)] sm:text-[13px]">
                              {ex.description}
                            </p>
                            {ex.maintenance_requests?.title && (
                              <Badge tone="amber">
                                <Wrench className="h-3 w-3" aria-hidden="true" />
                                <span className="max-w-[140px] truncate">
                                  {ex.maintenance_requests.title}
                                </span>
                              </Badge>
                            )}
                          </div>
                          <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                            {ex.category_name}
                            {ex.properties?.name ? ` · ${ex.properties.name}` : ""} ·{" "}
                            {ex.incurred_on}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tabular-nums text-sm font-bold text-rose-700">
                            {formatBdt(ex.amount_paisa, locale)}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            title={locale === "bn" ? "খরচ বাতিল (ভয়েড) করুন" : "Void erroneous expense"}
                            aria-label={
                              locale === "bn"
                                ? `${ex.description} বাতিল করুন`
                                : `Void expense ${ex.description}`
                            }
                            onClick={() => setVoidingExpense(ex)}
                            className="text-rose-700! hover:bg-rose-50!"
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          )}

          {/* SUB-TAB 4: SECURITY DEPOSITS */}
          {subTab === "deposits" && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                <div className="surface-card rounded-xl px-3.5 py-3">
                  <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    {locale === "bn" ? "মোট গৃহীত জামানত" : "Total Received"}
                  </p>
                  <p className="tabular-nums mt-1 text-base font-bold text-[var(--ink-primary)] sm:text-lg">
                    {formatBdt(depositTotals.received, locale)}
                  </p>
                </div>
                <div className="surface-card rounded-xl px-3.5 py-3">
                  <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    {locale === "bn" ? "বর্তমানে সংরক্ষিত" : "Currently Held"}
                  </p>
                  <p className="tabular-nums mt-1 text-base font-bold text-[#046c4e] sm:text-lg">
                    {formatBdt(depositTotals.held, locale)}
                  </p>
                </div>
                <div className="surface-card rounded-xl px-3.5 py-3">
                  <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    {locale === "bn" ? "ফেরত / সমন্বিত" : "Refunded / Settled"}
                  </p>
                  <p className="tabular-nums mt-1 text-base font-bold text-amber-800 sm:text-lg">
                    {formatBdt(depositTotals.settled, locale)}
                  </p>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                <Card className="h-fit lg:col-span-5">
                  <CardHeader
                    title={locale === "bn" ? "নতুন জামানত (Deposit) লিখুন" : "Record Security Deposit"}
                    subtitle={
                      locale === "bn"
                        ? "ভাড়াটিয়ার অগ্রিম/জামানত অডিট রেকর্ডসহ সংরক্ষণ করুন"
                        : "Track tenant advance & security deposits with full audit history"
                    }
                  />
                  <CardBody>
                    <form onSubmit={addDeposit} className="space-y-3.5">
                      <Field
                        id="dep-tenancy"
                        label={locale === "bn" ? "ভাড়া চুক্তি (ভাড়াটিয়া ও ফ্ল্যাট)" : "Lease (Tenant & Unit)"}
                        required
                      >
                        <Select
                          id="dep-tenancy"
                          required
                          value={depTenancyId}
                          onChange={(e) => setDepTenancyId(e.target.value)}
                        >
                          <option value="">
                            {locale === "bn" ? "ভাড়া চুক্তি বাছাই করুন" : "Select Lease"}
                          </option>
                          {tenancyOptions.map((tn) => (
                            <option key={tn.id} value={tn.id}>
                              {tn.tenants?.full_name ?? "—"} — {tn.units?.unit_code ?? "—"}
                              {tn.status === "ended"
                                ? locale === "bn"
                                  ? " (সমাপ্ত)"
                                  : " (Ended)"
                                : ""}
                            </option>
                          ))}
                        </Select>
                      </Field>

                      <Field
                        id="dep-amount"
                        label={locale === "bn" ? "জামানতের পরিমাণ (টাকা)" : "Deposit Amount (BDT)"}
                        required
                      >
                        <Input
                          id="dep-amount"
                          required
                          type="number"
                          min="1"
                          step="0.01"
                          value={depAmountBdt}
                          onChange={(e) => setDepAmountBdt(e.target.value)}
                          placeholder="24000"
                          className="tabular-nums font-semibold"
                        />
                      </Field>

                      <Field
                        id="dep-notes"
                        label={locale === "bn" ? "নোট (ঐচ্ছিক)" : "Notes (Optional)"}
                      >
                        <Textarea
                          id="dep-notes"
                          rows={2}
                          maxLength={500}
                          value={depNotes}
                          onChange={(e) => setDepNotes(e.target.value)}
                          placeholder={
                            locale === "bn"
                              ? "যেমন: ২ মাসের ভাড়া অগ্রিম জমা"
                              : "e.g. 2 months advance security deposit"
                          }
                        />
                      </Field>

                      <Button
                        type="submit"
                        variant="primary"
                        size="md"
                        loading={savingDep}
                        disabled={!depTenancyId}
                        className="w-full"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        {locale === "bn" ? "জামানত সেভ করুন" : "Save Security Deposit"}
                      </Button>
                    </form>
                  </CardBody>
                </Card>

                <Card className="lg:col-span-7">
                  <CardHeader
                    title={locale === "bn" ? "জামানতের তালিকা" : "Security Deposits Ledger"}
                    badge={
                      <Badge tone="emerald">
                        <span className="tabular-nums">
                          {formatBdt(depositTotals.held, locale)}
                        </span>
                      </Badge>
                    }
                  />
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {deposits.length === 0 ? (
                      <div className="p-5">
                        <EmptyState
                          icon={<Landmark className="h-5 w-5" aria-hidden="true" />}
                          title={t(locale, "noData")}
                        />
                      </div>
                    ) : (
                      deposits.map((d) => {
                        const badge = depositStatusMeta(d.status);
                        return (
                          <div
                            key={d.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--bg-hover)] sm:px-5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-[var(--ink-primary)] sm:text-[13px]">
                                  {d.tenants?.full_name ?? "—"}
                                </span>
                                {d.tenancies?.units?.unit_code && (
                                  <Badge tone="neutral">{d.tenancies.units.unit_code}</Badge>
                                )}
                                <Badge tone={badge.tone} dot>
                                  {badge.label}
                                </Badge>
                              </div>
                              <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                                {locale === "bn" ? "মূল জমা: " : "Original: "}
                                {formatBdt(d.amount_paisa, locale)} ·{" "}
                                {locale === "bn" ? "সংরক্ষিত: " : "Held: "}
                                <strong className="text-[var(--ink-primary)]">
                                  {formatBdt(d.held_paisa, locale)}
                                </strong>
                                {d.tenancies?.units?.properties?.name
                                  ? ` · ${d.tenancies.units.properties.name}`
                                  : ""}
                              </p>
                              {d.notes && (
                                <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                                  {d.notes}
                                </p>
                              )}
                            </div>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setEditingDeposit(d);
                                setEditDepStatus(d.status);
                                setEditDepHeldBdt(paisaToBdtString(d.held_paisa));
                                setEditDepNotes(d.notes ?? "");
                              }}
                            >
                              {locale === "bn" ? "ফেরত / আপডেট" : "Refund / Update"}
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </Card>
              </div>
            </div>
          )}
          {/* SUB-TAB 4: MONTHLY OWNER REPORT & ARREARS AGING */}
          {subTab === "reports" && (
            <div className="space-y-5">
              {(() => {
                const todayMs = Date.now();
                let currentPaisa = 0;
                let days1To30Paisa = 0;
                let days31To60Paisa = 0;
                let days60PlusPaisa = 0;
                for (const ob of obligations) {
                  if (ob.outstanding_paisa <= 0) continue;
                  const refDate = ob.due_date || ob.billing_month;
                  const dueMs = Date.parse(`${refDate}T00:00:00Z`);
                  const daysLate = Number.isNaN(dueMs)
                    ? 0
                    : Math.floor((todayMs - dueMs) / (1000 * 60 * 60 * 24));
                  if (daysLate <= 0) currentPaisa += ob.outstanding_paisa;
                  else if (daysLate <= 30) days1To30Paisa += ob.outstanding_paisa;
                  else if (daysLate <= 60) days31To60Paisa += ob.outstanding_paisa;
                  else days60PlusPaisa += ob.outstanding_paisa;
                }
                return (
                  <Card>
                    <CardHeader
                      title={
                        locale === "bn"
                          ? "বকেয়া ভাড়ার মেয়াদ বিশ্লেষণ (Arrears Aging)"
                          : "Rent Arrears Aging Breakdown"
                      }
                      subtitle={
                        locale === "bn"
                          ? "কোন ভাড়া কতদিন ধরে বকেয়া আছে তার তাৎক্ষণিক চিত্র"
                          : "Instant aging visibility of unpaid balances across all units"
                      }
                    />
                    <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3.5">
                        <p className="text-[11px] font-bold text-[var(--ink-muted)]">
                          {locale === "bn" ? "চলতি মেয়াদ" : "Current"}
                        </p>
                        <p className="tabular-nums mt-1 text-base font-extrabold text-[#0f766e]">
                          {formatBdt(currentPaisa, locale)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3.5">
                        <p className="text-[11px] font-bold text-amber-900">
                          {locale === "bn" ? "১–৩০ দিন বকেয়া" : "1–30 Days Late"}
                        </p>
                        <p className="tabular-nums mt-1 text-base font-extrabold text-amber-800">
                          {formatBdt(days1To30Paisa, locale)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-orange-200/80 bg-orange-50/50 p-3.5">
                        <p className="text-[11px] font-bold text-orange-900">
                          {locale === "bn" ? "৩১–৬০ দিন বকেয়া" : "31–60 Days Late"}
                        </p>
                        <p className="tabular-nums mt-1 text-base font-extrabold text-orange-800">
                          {formatBdt(days31To60Paisa, locale)}
                        </p>
                      </div>
                      <div className="rounded-2xl border border-rose-200/80 bg-rose-50/50 p-3.5">
                        <p className="text-[11px] font-bold text-rose-900">
                          {locale === "bn" ? "৬০+ দিন ঝুঁকিপূর্ণ" : "60+ Days Critical"}
                        </p>
                        <p className="tabular-nums mt-1 text-base font-extrabold text-rose-700">
                          {formatBdt(days60PlusPaisa, locale)}
                        </p>
                      </div>
                    </CardBody>
                  </Card>
                );
              })()}
              <OwnerReportView
                accessToken={accessToken}
                locale={locale}
                properties={properties}
                ownerName={ownerName}
                onToast={onToast}
              />
            </div>
          )}
        </>
      )}

      {/* COLLECT RENT MODAL */}
      <Modal
        open={Boolean(selectedObl)}
        onClose={() => setSelectedObl(null)}
        titleId="payment-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={t(locale, "recordPayment")}
        subtitle={
          selectedObl ? (
            <>
              {selectedObl.tenant_name} ·{" "}
              {locale === "bn"
                ? `ফ্ল্যাট ${selectedObl.unit_code}`
                : `Unit ${selectedObl.unit_code}`}{" "}
              · {locale === "bn" ? "বকেয়া" : "Due"}:{" "}
              <strong className="tabular-nums text-amber-800">
                {formatBdt(selectedObl.outstanding_paisa, locale)}
              </strong>
            </>
          ) : undefined
        }
      >
        {selectedObl && (
          <form onSubmit={submitPayment} className="space-y-4">
            <Field
              id="payment-amount-input"
              label={
                locale === "bn"
                  ? "জমার পরিমাণ (পূর্ণ বা আংশিক টাকা)"
                  : "Amount Received (BDT — Full or Partial)"
              }
              required
              labelAction={
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setPayAmountBdt(paisaToBdtString(selectedObl.outstanding_paisa))
                    }
                    className="cursor-pointer rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[#ecfdf5] hover:text-[#046c4e]"
                  >
                    {locale === "bn" ? "সম্পূর্ণ" : "Full"}
                  </button>
                  {selectedObl.outstanding_paisa >= 200 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPayAmountBdt(
                          paisaToBdtString(Math.floor(selectedObl.outstanding_paisa / 2))
                        )
                      }
                      className="cursor-pointer rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[#ecfdf5] hover:text-[#046c4e]"
                    >
                      50%
                    </button>
                  )}
                </div>
              }
            >
              <Input
                id="payment-amount-input"
                required
                type="number"
                min="1"
                step="0.01"
                value={payAmountBdt}
                onChange={(e) => setPayAmountBdt(e.target.value)}
                className="tabular-nums text-base! font-bold text-[#046c4e]!"
              />
            </Field>

            {liveRemainingAfterPay !== null && (
              <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-rail)] px-3 py-2 text-xs">
                <span className="text-[var(--ink-muted)]">
                  {locale === "bn" ? "জমার পর বাকি থাকবে" : "Remaining balance after payment"}
                </span>
                <span
                  className={`tabular-nums font-bold ${
                    liveRemainingAfterPay > 0 ? "text-amber-800" : "text-[#046c4e]"
                  }`}
                >
                  {formatBdt(liveRemainingAfterPay, locale)}
                </span>
              </div>
            )}

            <div>
              <p className="mb-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
                {locale === "bn" ? "পেমেন্ট মাধ্যম" : "Payment Method"}
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ["bkash", "bKash"],
                    ["cash", locale === "bn" ? "নগদ" : "Cash"],
                    ["nagad", "Nagad"],
                    ["bank", locale === "bn" ? "ব্যাংক" : "Bank"]
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={payMethod === m}
                    onClick={() => setPayMethod(m)}
                    className={`min-h-9 cursor-pointer rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      payMethod === m
                        ? "border-[#046c4e] bg-[#ecfdf5] text-[#046c4e]"
                        : "border-[var(--border-default)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <Field
              id="payment-ref-input"
              label={
                locale === "bn"
                  ? "রেফারেন্স নম্বর / TrxID (ঐচ্ছিক)"
                  : "Payment Reference / TrxID (Optional)"
              }
              hint={
                locale === "bn"
                  ? "ডুপ্লিকেট এন্ট্রি এড়াতে এবং স্টেটমেন্ট মিলাতে বিকাশ/নগদ TrxID লিখুন।"
                  : "Enter bKash/Nagad/Bank TrxID to prevent duplicates and enable reconciliation."
              }
            >
              <Input
                id="payment-ref-input"
                type="text"
                maxLength={80}
                value={payRefNo}
                onChange={(e) => setPayRefNo(e.target.value)}
                placeholder={locale === "bn" ? "যেমন: BK9A82C1" : "e.g. BK9A82C1"}
                className="font-mono text-xs!"
              />
            </Field>

            <Field
              id="payment-notes-input"
              label={locale === "bn" ? "নোট (ঐচ্ছিক)" : "Notes (Optional)"}
            >
              <Input
                id="payment-notes-input"
                type="text"
                maxLength={500}
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder={
                  locale === "bn"
                    ? "যেমন: আংশিক পেমেন্ট — বাকি টাকা ১৫ তারিখে দেবে"
                    : "e.g. Partial payment — balance due on 15th"
                }
              />
            </Field>

            {checkingWarnings && (
              <p className="text-[11px] text-[var(--ink-muted)]">
                {locale === "bn"
                  ? "ডুপ্লিকেট ও বকেয়া যাচাই করা হচ্ছে..."
                  : "Checking for duplicates and mismatches..."}
              </p>
            )}

            {payWarnings.length > 0 && (
              <div className="space-y-2">
                {payWarnings.map((w) => (
                  <div
                    key={w.code}
                    role="alert"
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                      w.severity === "high"
                        ? "border-rose-200 bg-rose-50 text-rose-900"
                        : w.severity === "warning"
                          ? "border-amber-200 bg-amber-50 text-amber-900"
                          : "border-sky-200 bg-sky-50 text-sky-900"
                    }`}
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-bold">{locale === "bn" ? w.title_bn : w.title_en}</p>
                      <p className="mt-0.5 leading-relaxed">
                        {locale === "bn" ? w.detail_bn : w.detail_en}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(() => {
              let isBl = false;
              try {
                isBl = isBanglalinkPrefix(selectedObl.tenant_phone);
              } catch {
                isBl = false;
              }
              if (!isBl) return null;
              return (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                  <input
                    type="checkbox"
                    checked={sendBlReceiptSms}
                    onChange={(e) => setSendBlReceiptSms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#046c4e]"
                  />
                  <span className="leading-relaxed">
                    <strong className="block font-bold">
                      {locale === "bn"
                        ? "পেমেন্ট গ্রহণ করলেই Banglalink AppLink SMS রসিদ পাঠান"
                        : "Send instant Banglalink AppLink SMS receipt on acceptance"}
                    </strong>
                    <span className="font-mono text-[11px] text-emerald-900">
                      {selectedObl.tenant_phone}
                    </span>
                  </span>
                </label>
              );
            })()}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setSelectedObl(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={submittingPay}>
                {(() => {
                  let isBl = false;
                  try {
                    isBl = isBanglalinkPrefix(selectedObl.tenant_phone);
                  } catch {
                    isBl = false;
                  }
                  if (isBl && sendBlReceiptSms) {
                    return locale === "bn" ? "পেমেন্ট গ্রহণ ও SMS পাঠান" : "Accept & Send SMS";
                  }
                  return locale === "bn" ? "সেভ ও রসিদ অপশন" : "Save & Receipt Options";
                })()}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* UTILITY / SERVICE CHARGE MODAL */}
      <Modal
        open={Boolean(utilityObl)}
        onClose={() => setUtilityObl(null)}
        titleId="utility-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={locale === "bn" ? "ইউটিলিটি ও সার্ভিস চার্জ" : "Utility & Service Charge"}
        subtitle={
          utilityObl
            ? `${utilityObl.tenant_name} · ${utilityObl.unit_code} · ${formatBillingMonth(utilityObl.billing_month, locale)}`
            : undefined
        }
      >
        {utilityObl && (
          <form onSubmit={saveUtilityCharge} className="space-y-4">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-rail)] px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--ink-muted)]">
                  {locale === "bn" ? "মূল ভাড়া" : "Base Monthly Rent"}
                </span>
                <strong className="tabular-nums text-[var(--ink-primary)]">
                  {formatBdt(
                    utilityObl.base_rent_paisa ??
                      utilityObl.amount_due_paisa - (utilityObl.utility_charges_paisa ?? 0),
                    locale
                  )}
                </strong>
              </div>
            </div>

            <Field
              id="utility-charge-input"
              label={
                locale === "bn"
                  ? "গ্যাস / পানি / সার্ভিস চার্জ (টাকা)"
                  : "Gas / Water / Service Charge (BDT)"
              }
              hint={
                locale === "bn"
                  ? "মোট বিল এবং বকেয়া স্বয়ংক্রিয়ভাবে পুনরায় হিসাব হবে।"
                  : "Total bill and remaining balance recalculate automatically in the ledger."
              }
            >
              <Input
                id="utility-charge-input"
                type="number"
                min="0"
                step="0.01"
                value={utilityAmountBdt}
                onChange={(e) => setUtilityAmountBdt(e.target.value)}
                placeholder="0"
                className="tabular-nums font-bold"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setUtilityObl(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={savingUtility}>
                {locale === "bn" ? "চার্জ আপডেট করুন" : "Update Charge"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* DIGITAL RECEIPT PREVIEW & DOWNLOAD MODAL */}
      <ReceiptModal
        receipt={activeReceipt}
        locale={locale}
        onClose={() => setActiveReceipt(null)}
        onToast={onToast}
        onSendSms={(rec) => {
          const match = payments.find((p) => p.id === rec.id);
          setActiveReceipt(null);
          if (match && match.tenants?.phone_e164) {
            onOpenSms({
              tenantId: match.tenant_id,
              tenantName: match.tenants.full_name,
              phoneE164: match.tenants.phone_e164,
              templateType: "payment_receipt",
              initialMessage:
                locale === "bn"
                  ? `RentReady রসিদ: ${match.tenants.full_name}, আপনার ${formatBdt(match.amount_paisa, "bn")} (${match.payment_method}${match.reference_no ? `, Ref: ${match.reference_no}` : ""}) ভাড়া গৃহীত হয়েছে। ধন্যবাদ।`
                  : `RentReady Receipt: ${formatBdt(match.amount_paisa, "en")} (${match.payment_method}${match.reference_no ? `, Ref: ${match.reference_no}` : ""}) received from ${match.tenants.full_name}. Thank you.`
            });
          }
        }}
      />

      {/* PAYMENT REFERENCE RECONCILIATION MODAL */}
      <ReconciliationModal
        open={reconcileOpen}
        locale={locale}
        payments={reconcileInputs}
        onClose={() => setReconcileOpen(false)}
      />

      {/* IMMUTABLE REVERSAL MODAL */}
      <Modal
        open={Boolean(reversingPayment)}
        onClose={() => setReversingPayment(null)}
        titleId="reversal-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="text-rose-800">
            {locale === "bn" ? "পেমেন্ট সংশোধন (রিভার্স)" : "Reverse Payment Entry"}
          </span>
        }
        subtitle={
          reversingPayment ? (
            <>
              {reversingPayment.tenants?.full_name} ·{" "}
              <strong className="tabular-nums">
                {formatBdt(reversingPayment.amount_paisa, locale)}
              </strong>
            </>
          ) : undefined
        }
      >
        {reversingPayment && (
          <form onSubmit={submitReversal} className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p className="leading-relaxed">
                {locale === "bn"
                  ? "আর্থিক স্বচ্ছতার জন্য মূল পেমেন্ট মুছে ফেলা হয় না — এর বিপরীতে একটি স্থায়ী সংশোধন (রিভার্সাল) এন্ট্রি যুক্ত হয় এবং বকেয়া পুনরায় সমন্বয় হয়।"
                  : "For audit integrity, confirmed payments are never deleted. This posts an immutable offsetting reversal row and restores the tenant's balance."}
              </p>
            </div>

            <Field
              id="reversal-reason-input"
              label={locale === "bn" ? "সংশোধনের কারণ" : "Reversal Reason"}
              required
              labelAction={
                <span className="tabular-nums text-[11px] text-[var(--ink-muted)]">
                  {reversalReason.trim().length}/300
                </span>
              }
            >
              <Textarea
                id="reversal-reason-input"
                required
                minLength={3}
                maxLength={300}
                rows={3}
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                placeholder={
                  locale === "bn"
                    ? "সংশোধন করার কারণ লিখুন (যেমন: ভুল অঙ্ক লেখা হয়েছিল)..."
                    : "Reason for reversal (e.g. entered wrong amount)..."
                }
              />
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setReversingPayment(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button
                type="submit"
                variant="danger"
                loading={submittingRev}
                disabled={reversalReason.trim().length < 3}
              >
                {t(locale, "reversePayment")}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* SOFT-VOID EXPENSE MODAL */}
      <Modal
        open={Boolean(voidingExpense)}
        onClose={() => setVoidingExpense(null)}
        titleId="void-expense-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2 text-rose-800">
            <Ban className="h-4 w-4" aria-hidden="true" />
            {locale === "bn" ? "খরচ বাতিল (ভয়েড) করুন" : "Void Expense Entry"}
          </span>
        }
        subtitle={
          voidingExpense
            ? `${voidingExpense.description} · ${formatBdt(voidingExpense.amount_paisa, locale)}`
            : undefined
        }
      >
        {voidingExpense && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              <p className="leading-relaxed">
                {locale === "bn"
                  ? "আর্থিক অডিটের জন্য খরচের রেকর্ড মুছে ফেলা হয় না — এটি স্থায়ীভাবে 'বাতিল (Void)' হিসেবে চিহ্নিত হবে এবং মাসিক খরচের হিসাব থেকে বাদ পড়বে।"
                  : "For audit integrity, expense rows are never deleted. Voiding marks this entry permanently void and excludes it from active totals and owner reports."}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setVoidingExpense(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={submittingVoid}
                onClick={() => void confirmVoidExpense()}
              >
                {locale === "bn" ? "হ্যাঁ, খরচ ভয়েড করুন" : "Confirm Void Expense"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* UPDATE / REFUND SECURITY DEPOSIT MODAL */}
      <Modal
        open={Boolean(editingDeposit)}
        onClose={() => setEditingDeposit(null)}
        titleId="edit-deposit-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Landmark className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "জামানত ফেরত / সমন্বয় করুন" : "Update / Refund Security Deposit"}
          </span>
        }
        subtitle={
          editingDeposit
            ? `${editingDeposit.tenants?.full_name ?? ""} · ${locale === "bn" ? "মূল জমা" : "Original"}: ${formatBdt(editingDeposit.amount_paisa, locale)}`
            : undefined
        }
      >
        {editingDeposit && (
          <form onSubmit={submitDepositUpdate} className="space-y-4">
            <Field
              id="edit-dep-status"
              label={locale === "bn" ? "জামানতের অবস্থা" : "Deposit Status"}
              required
            >
              <Select
                id="edit-dep-status"
                value={editDepStatus}
                onChange={(e) => {
                  const nextStatus = e.target.value as DepositRow["status"];
                  setEditDepStatus(nextStatus);
                  if (nextStatus === "refunded" || nextStatus === "forfeited") {
                    setEditDepHeldBdt("0");
                  } else if (nextStatus === "held") {
                    setEditDepHeldBdt(paisaToBdtString(editingDeposit.amount_paisa));
                  }
                }}
              >
                <option value="held">{locale === "bn" ? "সংরক্ষিত (Held)" : "Held"}</option>
                <option value="partially_refunded">
                  {locale === "bn" ? "আংশিক ফেরত (Partially Refunded)" : "Partially Refunded"}
                </option>
                <option value="refunded">
                  {locale === "bn" ? "সম্পূর্ণ ফেরত (Refunded)" : "Fully Refunded"}
                </option>
                <option value="forfeited">
                  {locale === "bn" ? "বকেয়া/ক্ষতিপূরণে সমন্বিত (Forfeited)" : "Forfeited / Applied to Dues"}
                </option>
              </Select>
            </Field>

            <Field
              id="edit-dep-held"
              label={locale === "bn" ? "অবশিষ্ট সংরক্ষিত পরিমাণ (টাকা)" : "Remaining Held Amount (BDT)"}
              required
              hint={
                locale === "bn"
                  ? "সম্পূর্ণ ফেরত বা সমন্বিত হলে 0 লিখুন। আংশিক ফেরত হলে হাতে থাকা বাকি অঙ্ক লিখুন।"
                  : "Set to 0 when fully refunded or forfeited, or enter remaining held balance for partial refund."
              }
            >
              <Input
                id="edit-dep-held"
                type="number"
                required
                min="0"
                step="0.01"
                value={editDepHeldBdt}
                onChange={(e) => setEditDepHeldBdt(e.target.value)}
                className="tabular-nums font-bold"
              />
            </Field>

            <Field
              id="edit-dep-notes"
              label={locale === "bn" ? "সমন্বয় / ফেরতের বিবরণ" : "Settlement / Refund Notes"}
            >
              <Textarea
                id="edit-dep-notes"
                rows={2}
                maxLength={500}
                value={editDepNotes}
                onChange={(e) => setEditDepNotes(e.target.value)}
                placeholder={
                  locale === "bn"
                    ? "যেমন: বকেয়া বিদ্যুৎ বিল কেটে বাকি টাকা ফেরত দেওয়া হয়েছে"
                    : "e.g. Refunded via bKash after deducting final utility bill"
                }
              />
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setEditingDeposit(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={updatingDep}>
                {locale === "bn" ? "আপডেট সেভ করুন" : "Save Deposit Update"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
