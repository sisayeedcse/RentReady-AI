import { formatBdt } from "@rentready/shared/money";
import { isBanglalinkPrefix } from "@rentready/shared/phone";
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  Download,
  LayoutGrid,
  Mic,
  Moon,
  Phone,
  RefreshCw,
  Send,
  Sparkles,
  Sun,
  Type,
  Users,
  Volume2,
  VolumeX,
  Wallet
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { NavigateOptions, TabId } from "../../App";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { AlertBanner, SkeletonCards } from "../../components/ui/States";
import { apiFetch, generateIdempotencyKey } from "../../lib/api";
import { formatBillingMonth, formatPaymentMethodLabel } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import { getCurrentDhakaMonthLabel, type Locale } from "../../lib/i18n";
import {
  buildMonthlyAudioSummary,
  buildQuickPayConfirmationSpeech,
  isTtsSupported,
  speakText,
  stopSpeaking
} from "../../lib/speech";
import type { SmsDraft } from "../notifications/SmsModal";
import { HeroVoiceLauncher } from "../voice/HeroVoiceLauncher";

interface DashboardSummary {
  total_properties: number;
  total_units: number;
  occupied_units: number;
  expected_rent_paisa: number;
  collected_rent_paisa: number;
  total_outstanding_paisa: number;
  monthly_expenses_paisa: number;
  net_operating_result_paisa: number;
  overdue_obligations_count: number;
}

interface ObligationItem {
  obligation_id: string;
  tenancy_id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_phone: string;
  unit_code: string;
  property_name?: string;
  billing_month: string;
  amount_due_paisa: number;
  allocated_paisa: number;
  outstanding_paisa: number;
  derived_status: string;
}

type SimpleSection = "home" | "voice" | "collect" | "remind" | "summary";

const QUICK_METHODS: Array<{ id: "cash" | "bkash" | "nagad" | "bank"; bn: string; en: string }> = [
  { id: "cash", bn: "নগদ", en: "Cash" },
  { id: "bkash", bn: "বিকাশ", en: "bKash" },
  { id: "nagad", bn: "নগদ (MFS)", en: "Nagad" },
  { id: "bank", bn: "ব্যাংক", en: "Bank" }
];

export function SimpleModeView({
  accessToken,
  locale,
  userName,
  canInstallPwa,
  onInstallPwa,
  theme = "light",
  onToggleTheme,
  largeText = false,
  onToggleLargeText,
  onExitSimpleMode,
  onOpenSms,
  onNavigate,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  userName?: string;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
  theme?: "light" | "dark";
  onToggleTheme?: () => void;
  largeText?: boolean;
  onToggleLargeText?: () => void;
  onExitSimpleMode: () => void;
  onOpenSms: (draft: SmsDraft) => void;
  onNavigate: (tab: TabId, opts?: NavigateOptions) => void;
  onToast?: (msg: string) => void;
}) {
  const [section, setSection] = useState<SimpleSection>("home");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [unpaid, setUnpaid] = useState<ObligationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 1-tap quick-collect state
  const [confirmingObl, setConfirmingObl] = useState<ObligationItem | null>(null);
  const [quickMethod, setQuickMethod] = useState<"cash" | "bkash" | "nagad" | "bank">("cash");
  const [sendBlReceiptSms, setSendBlReceiptSms] = useState(true);
  const [paying, setPaying] = useState(false);
  const [lastPaid, setLastPaid] = useState<{
    tenantId: string;
    tenantName: string;
    tenantPhone: string;
    unitCode: string;
    billingMonth: string;
    amountPaisa: number;
    method: string;
    smsSentOk?: boolean;
    smsStatusCode?: string | null;
    smsRequestId?: string | null;
  } | null>(null);

  // TTS speaking indicator
  const [speaking, setSpeaking] = useState(false);
  const ttsAvailable = isTtsSupported();
  const monthLabel = getCurrentDhakaMonthLabel(locale);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [dashRes, oblRes] = await Promise.all([
        apiFetch<{ summary: DashboardSummary | null }>("/api/dashboard", accessToken),
        apiFetch<{ data: ObligationItem[] }>("/api/obligations", accessToken)
      ]);
      setSummary(dashRes.summary);
      setUnpaid((oblRes.data ?? []).filter((o) => Number(o.outstanding_paisa ?? 0) > 0));
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale]);

  useEffect(() => {
    void load();
    return () => stopSpeaking();
  }, [load]);

  function toggleMonthlyAudio() {
    if (!ttsAvailable) return;
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const text = buildMonthlyAudioSummary({
      collectedPaisa: summary?.collected_rent_paisa ?? 0,
      outstandingPaisa: summary?.total_outstanding_paisa ?? 0,
      expensesPaisa: summary?.monthly_expenses_paisa ?? 0,
      netPaisa: summary?.net_operating_result_paisa ?? 0,
      unpaidCount: unpaid.length,
      monthLabel,
      locale
    });
    speakText(text, locale, setSpeaking);
  }

  async function handleConfirmQuickPay() {
    if (!confirmingObl) return;
    setPaying(true);
    setError(null);
    try {
      const isBl = (() => {
        try {
          return isBanglalinkPrefix(confirmingObl.tenant_phone);
        } catch {
          return false;
        }
      })();
      const payRes = await apiFetch<{
        data: unknown;
        receipt_sms?: {
          attempted?: boolean;
          ok?: boolean;
          status_code?: string;
          request_id?: string | null;
        } | null;
      }>("/api/payments", accessToken, {
        method: "POST",
        body: JSON.stringify({
          tenancy_id: confirmingObl.tenancy_id,
          obligation_id: confirmingObl.obligation_id,
          amount_paisa: confirmingObl.outstanding_paisa,
          payment_method: quickMethod,
          idempotency_key: generateIdempotencyKey("quickpay"),
          send_receipt_sms: isBl && sendBlReceiptSms,
          receipt_sms_language: locale
        })
      });

      const smsSentOk = Boolean(payRes.receipt_sms?.attempted && payRes.receipt_sms.ok);
      const paidInfo = {
        tenantId: confirmingObl.tenant_id,
        tenantName: confirmingObl.tenant_name,
        tenantPhone: confirmingObl.tenant_phone,
        unitCode: confirmingObl.unit_code,
        billingMonth: confirmingObl.billing_month,
        amountPaisa: confirmingObl.outstanding_paisa,
        method: quickMethod,
        smsSentOk,
        smsStatusCode: payRes.receipt_sms?.status_code ?? null,
        smsRequestId: payRes.receipt_sms?.request_id ?? null
      };
      setLastPaid(paidInfo);
      setConfirmingObl(null);
      setSendBlReceiptSms(true);

      const spoken = buildQuickPayConfirmationSpeech({
        tenantName: paidInfo.tenantName,
        unitCode: paidInfo.unitCode,
        amountPaisa: paidInfo.amountPaisa,
        method: paidInfo.method,
        locale
      });
      if (ttsAvailable) {
        speakText(spoken, locale, setSpeaking);
      }

      onToast?.(
        smsSentOk
          ? locale === "bn"
            ? `ফ্ল্যাট ${paidInfo.unitCode} এর ${formatBdt(paidInfo.amountPaisa, locale)} জমা ও Banglalink SMS রসিদ পাঠানো হয়েছে! (${paidInfo.smsStatusCode ?? "S1000"})`
            : `Recorded ${formatBdt(paidInfo.amountPaisa, locale)} for Unit ${paidInfo.unitCode} & Banglalink SMS sent (${paidInfo.smsStatusCode ?? "S1000"})!`
          : locale === "bn"
            ? `ফ্ল্যাট ${paidInfo.unitCode} এর ${formatBdt(paidInfo.amountPaisa, locale)} জমা হয়েছে!`
            : `Recorded ${formatBdt(paidInfo.amountPaisa, locale)} for Unit ${paidInfo.unitCode}!`
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setPaying(false);
    }
  }

  function openReminderFor(item: ObligationItem) {
    const dueStr = formatBdt(item.outstanding_paisa, locale);
    const monthStr = formatBillingMonth(item.billing_month, locale);
    const initialMessage =
      locale === "bn"
        ? `আসসালামু আলাইকুম ${item.tenant_name} (ফ্ল্যাট ${item.unit_code}), ${monthStr} মাসের বকেয়া ভাড়া ${dueStr}। অনুগ্রহ করে পরিশোধ করবেন। ধন্যবাদ।`
        : `Dear ${item.tenant_name} (Unit ${item.unit_code}), your outstanding rent for ${monthStr} is ${dueStr}. Please settle at your earliest convenience. Thank you.`;
    onOpenSms({
      tenantId: item.tenant_id,
      tenantName: item.tenant_name,
      phoneE164: item.tenant_phone,
      templateType: "rent_reminder",
      initialMessage
    });
  }

  function openReceiptSmsForLastPaid() {
    if (!lastPaid) return;
    const paidStr = formatBdt(lastPaid.amountPaisa, locale);
    const methodStr = formatPaymentMethodLabel(lastPaid.method, locale);
    const monthStr = formatBillingMonth(lastPaid.billingMonth, locale);
    const initialMessage =
      locale === "bn"
        ? `RentReady রসিদ: ${lastPaid.tenantName} (ফ্ল্যাট ${lastPaid.unitCode}), ${monthStr} এর ভাড়া বাবদ ${paidStr} (${methodStr}) গৃহীত হয়েছে। কোনো বকেয়া নেই। ধন্যবাদ।`
        : `RentReady Receipt: Received ${paidStr} (${methodStr}) from ${lastPaid.tenantName} (Unit ${lastPaid.unitCode}) for ${monthStr}. Balance due: BDT 0. Thank you.`;
    onOpenSms({
      tenantId: lastPaid.tenantId,
      tenantName: lastPaid.tenantName,
      phoneE164: lastPaid.tenantPhone,
      templateType: "payment_receipt",
      initialMessage
    });
  }

  const totalUnits = summary?.total_units ?? 0;
  const collectedPaisa = summary?.collected_rent_paisa ?? 0;
  const outstandingPaisa = summary?.total_outstanding_paisa ?? 0;
  const expensesPaisa = summary?.monthly_expenses_paisa ?? 0;

  if (loading) {
    return <SkeletonCards count={4} />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-6">
      {/* Warm Elder-Friendly Header */}
      <div className="rounded-2xl border-2 border-[#046c4e]/20 bg-gradient-to-br from-[#046c4e] to-[#03543f] p-5 text-white shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-emerald-100">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "সিনিয়র-ফ্রেন্ডলি সহজ মোড" : "Senior-Friendly Easy Mode"}
            </span>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight">
              {locale === "bn"
                ? `আসসালামু আলাইকুম${userName ? `, ${userName}` : ""}`
                : `Welcome${userName ? `, ${userName}` : ""}`}
            </h2>
            <p className="mt-1 text-sm text-emerald-100">
              {monthLabel} ·{" "}
              {locale === "bn"
                ? `${unpaid.length} টি ফ্ল্যাটে ভাড়া বাকি আছে`
                : `${unpaid.length} unpaid flat${unpaid.length === 1 ? "" : "s"} this month`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ttsAvailable && (
              <button
                type="button"
                onClick={toggleMonthlyAudio}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-[#046c4e] shadow-sm transition-transform active:scale-95"
              >
                {speaking ? (
                  <VolumeX className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-5 w-5" aria-hidden="true" />
                )}
                {speaking
                  ? locale === "bn"
                    ? "থামান"
                    : "Stop"
                  : locale === "bn"
                    ? "হিসাব শুনুন"
                    : "Listen"}
              </button>
            )}
            {onToggleLargeText && (
              <button
                type="button"
                onClick={onToggleLargeText}
                aria-pressed={largeText}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  largeText
                    ? "border-amber-200 bg-amber-400 text-[#0c231c]"
                    : "border-white/30 bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                <Type className="h-4 w-4" aria-hidden="true" />
                {locale === "bn" ? (largeText ? "বড় লেখা চালু" : "বড় লেখা") : largeText ? "Large A+" : "Text A+"}
              </button>
            )}
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-200" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
                {theme === "dark"
                  ? locale === "bn"
                    ? "লাইট"
                    : "Light"
                  : locale === "bn"
                    ? "ডার্ক"
                    : "Dark"}
              </button>
            )}
            <button
              type="button"
              onClick={onExitSimpleMode}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20"
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              {locale === "bn" ? "পূর্ণ মোড" : "Full Mode"}
            </button>
          </div>
        </div>

        {/* 3 Giant Easy-Read Totals */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-white/12 p-3 backdrop-blur-xs">
            <p className="text-xs font-semibold text-emerald-100">
              {locale === "bn" ? "পেয়েছি" : "Collected"}
            </p>
            <p className="tabular-nums mt-1 text-lg font-extrabold sm:text-xl">
              {formatBdt(collectedPaisa, locale)}
            </p>
          </div>
          <div className="rounded-xl bg-white/12 p-3 backdrop-blur-xs">
            <p className="text-xs font-semibold text-amber-200">
              {locale === "bn" ? "বাকি আছে" : "Due"}
            </p>
            <p className="tabular-nums mt-1 text-lg font-extrabold text-amber-100 sm:text-xl">
              {formatBdt(outstandingPaisa, locale)}
            </p>
          </div>
          <div className="rounded-xl bg-white/12 p-3 backdrop-blur-xs">
            <p className="text-xs font-semibold text-emerald-100">
              {locale === "bn" ? "খরচ" : "Expenses"}
            </p>
            <p className="tabular-nums mt-1 text-lg font-extrabold sm:text-xl">
              {formatBdt(expensesPaisa, locale)}
            </p>
          </div>
        </div>

        {canInstallPwa && onInstallPwa && (
          <button
            type="button"
            onClick={onInstallPwa}
            className="mt-3 flex w-full min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-200/40 bg-emerald-950/30 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-950/45"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {locale === "bn"
              ? "ফোনের হোম স্ক্রিনে অ্যাপ হিসেবে যোগ করুন"
              : "Install RentReady on Your Home Screen"}
          </button>
        )}
      </div>

      {error && <AlertBanner tone="error" message={error} />}

      {/* First-Time Landlord 3-Step Guided Onboarding */}
      {totalUnits === 0 && (
        <div className="surface-card space-y-3 rounded-2xl border-2 border-emerald-200 p-5">
          <h3 className="text-lg font-extrabold text-[var(--ink-primary)]">
            {locale === "bn" ? "৩টি সহজ ধাপে শুরু করুন" : "Get Started in 3 Easy Steps"}
          </h3>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                onExitSimpleMode();
                onNavigate("properties");
              }}
              className="flex w-full min-h-14 cursor-pointer items-center justify-between rounded-xl border border-[var(--border-default)] bg-white px-4 py-3 text-left transition-colors hover:border-[#046c4e]"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#046c4e] text-sm font-extrabold text-white">
                  1
                </span>
                <span className="text-base font-bold text-[var(--ink-primary)]">
                  {locale === "bn" ? "আপনার বাড়ি ও ফ্ল্যাট যোগ করুন" : "Add Your Building & Flats"}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 text-[#046c4e]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                onExitSimpleMode();
                onNavigate("tenants");
              }}
              className="flex w-full min-h-14 cursor-pointer items-center justify-between rounded-xl border border-[var(--border-default)] bg-white px-4 py-3 text-left transition-colors hover:border-[#046c4e]"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-sm font-extrabold text-[#046c4e]">
                  2
                </span>
                <span className="text-base font-bold text-[var(--ink-primary)]">
                  {locale === "bn" ? "ভাড়াটিয়া যোগ করুন ও ফ্ল্যাট দিন" : "Add Tenants & Assign Units"}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 text-[#046c4e]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setSection("voice")}
              className="flex w-full min-h-14 cursor-pointer items-center justify-between rounded-xl border border-[var(--border-default)] bg-white px-4 py-3 text-left transition-colors hover:border-[#046c4e]"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-sm font-extrabold text-[#046c4e]">
                  3
                </span>
                <span className="text-base font-bold text-[var(--ink-primary)]">
                  {locale === "bn" ? "মুখে বলে প্রথম ভাড়া জমা করুন" : "Speak to Record Your First Rent"}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 text-[#046c4e]" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* 4 Giant TallyKhata-Style Action Buttons */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setSection(section === "voice" ? "home" : "voice")}
          className={`flex min-h-28 cursor-pointer flex-col items-start justify-between rounded-2xl border-2 p-4 text-left shadow-xs transition-all active:scale-[0.98] ${
            section === "voice"
              ? "border-[#046c4e] bg-[#ecfdf5]"
              : "border-[var(--border-default)] bg-white hover:border-[#046c4e]/50"
          }`}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#046c4e] text-white shadow-sm">
            <Mic className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="mt-3">
            <p className="text-base font-extrabold text-[var(--ink-primary)] sm:text-lg">
              {locale === "bn" ? "মুখে বলুন" : "Speak Now"}
            </p>
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              {locale === "bn" ? "বলে ভাড়া বা খরচ লিখুন" : "Record rent by voice"}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSection(section === "collect" ? "home" : "collect")}
          className={`flex min-h-28 cursor-pointer flex-col items-start justify-between rounded-2xl border-2 p-4 text-left shadow-xs transition-all active:scale-[0.98] ${
            section === "collect"
              ? "border-[#046c4e] bg-[#ecfdf5]"
              : "border-[var(--border-default)] bg-white hover:border-[#046c4e]/50"
          }`}
        >
          <div className="flex w-full items-center justify-between">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-[#046c4e]">
              <Wallet className="h-6 w-6" aria-hidden="true" />
            </span>
            {unpaid.length > 0 && (
              <Badge tone="amber">{unpaid.length}</Badge>
            )}
          </div>
          <div className="mt-3">
            <p className="text-base font-extrabold text-[var(--ink-primary)] sm:text-lg">
              {locale === "bn" ? "ভাড়া জমা নিন" : "Collect Rent"}
            </p>
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              {locale === "bn" ? "এক ক্লিকে ভাড়া লিখুন" : "1-tap full payment"}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSection(section === "remind" ? "home" : "remind")}
          className={`flex min-h-28 cursor-pointer flex-col items-start justify-between rounded-2xl border-2 p-4 text-left shadow-xs transition-all active:scale-[0.98] ${
            section === "remind"
              ? "border-[#046c4e] bg-[#ecfdf5]"
              : "border-[var(--border-default)] bg-white hover:border-[#046c4e]/50"
          }`}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
            <Send className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="mt-3">
            <p className="text-base font-extrabold text-[var(--ink-primary)] sm:text-lg">
              {locale === "bn" ? "তাগাদা পাঠান" : "Send Reminder"}
            </p>
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              {locale === "bn" ? "AppLink SMS বা কল" : "AppLink SMS or Call"}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onExitSimpleMode();
            onNavigate("finance", { financeSubTab: "reports" });
          }}
          className="flex min-h-28 cursor-pointer flex-col items-start justify-between rounded-2xl border-2 border-[var(--border-default)] bg-white p-4 text-left shadow-xs transition-all hover:border-[#046c4e]/50 active:scale-[0.98]"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-blue-800">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="mt-3">
            <p className="text-base font-extrabold text-[var(--ink-primary)] sm:text-lg">
              {locale === "bn" ? "মাসের রিপোর্ট" : "Monthly Report"}
            </p>
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              {locale === "bn" ? "PDF রসিদ ও হিসাব" : "PDF report & ledger"}
            </p>
          </div>
        </button>
      </div>

      {/* Inline Voice Panel */}
      {section === "voice" && (
        <div className="animate-fade-up">
          <HeroVoiceLauncher
            accessToken={accessToken}
            locale={locale}
            onActionExecuted={() => void load()}
            onToast={onToast}
          />
        </div>
      )}

      {/* Last Quick-Pay Instant Receipt Banner */}
      {lastPaid && (
        <div className="animate-scale-in rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#046c4e]" aria-hidden="true" />
              <div>
                <p className="text-base font-extrabold text-emerald-950">
                  {locale === "bn"
                    ? `ফ্ল্যাট ${lastPaid.unitCode} — ${formatBdt(lastPaid.amountPaisa, locale)} জমা হয়েছে!`
                    : `Unit ${lastPaid.unitCode} — ${formatBdt(lastPaid.amountPaisa, locale)} recorded!`}
                </p>
                <p className="text-xs font-medium text-emerald-800">
                  {lastPaid.tenantName} · {formatPaymentMethodLabel(lastPaid.method, locale)}
                </p>
                {lastPaid.smsSentOk && (
                  <p className="mt-1 font-mono text-[11px] font-bold text-[#046c4e]">
                    {locale === "bn" ? "Banglalink AppLink SMS রসিদ পাঠানো হয়েছে" : "Banglalink AppLink SMS Sent"}:{" "}
                    {lastPaid.smsStatusCode ?? "S1000"}
                    {lastPaid.smsRequestId ? ` · Ref ${lastPaid.smsRequestId}` : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!lastPaid.smsSentOk && (
                <Button variant="primary" size="md" onClick={openReceiptSmsForLastPaid}>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {locale === "bn" ? "SMS রসিদ পাঠান" : "Send SMS Receipt"}
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setLastPaid(null)}>
                {locale === "bn" ? "ঠিক আছে" : "Done"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 1-Tap Quick-Collect Unpaid Flats List (shown in Collect or Home mode) */}
      {(section === "collect" || section === "home") && (
        <div className="surface-card rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-extrabold text-[var(--ink-primary)]">
                {locale === "bn" ? "বাকি থাকা ফ্ল্যাটসমূহ" : "Unpaid Flats"}
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                {locale === "bn"
                  ? "টাকা পেলে সবুজ বাটনে চাপ দিন — কোনো ফর্ম পূরণ করতে হবে না"
                  : "Tap the green button when paid — no forms needed"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              aria-label={locale === "bn" ? "রিফ্রেশ" : "Refresh"}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {unpaid.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl bg-emerald-50/70 py-8 text-center">
              <CheckCircle2 className="h-9 w-9 text-[#046c4e]" aria-hidden="true" />
              <p className="text-base font-extrabold text-emerald-950">
                {locale === "bn" ? "সব ফ্ল্যাটের ভাড়া আদায় সম্পন্ন!" : "All Flats Paid!"}
              </p>
              <p className="text-xs text-emerald-800">
                {locale === "bn"
                  ? "এই মুহূর্তে কোনো ভাড়া বাকি নেই।"
                  : "There are no unpaid rent bills right now."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {unpaid.map((item) => {
                const isConfirming = confirmingObl?.obligation_id === item.obligation_id;
                return (
                  <div
                    key={item.obligation_id}
                    className={`rounded-2xl border-2 p-4 transition-colors ${
                      isConfirming
                        ? "border-[#046c4e] bg-emerald-50/60"
                        : "border-[var(--border-default)] bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-lg font-extrabold text-[var(--ink-primary)]">
                          {locale === "bn" ? `ফ্ল্যাট ${item.unit_code}` : `Unit ${item.unit_code}`} ·{" "}
                          {item.tenant_name}
                        </p>
                        <p className="text-xs font-medium text-[var(--ink-muted)]">
                          {formatBillingMonth(item.billing_month, locale)} · {item.tenant_phone}
                        </p>
                      </div>
                      <p className="tabular-nums text-xl font-extrabold text-rose-700">
                        {formatBdt(item.outstanding_paisa, locale)}
                      </p>
                    </div>

                    {!isConfirming ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmingObl(item);
                            setQuickMethod("cash");
                            setSendBlReceiptSms(true);
                          }}
                          className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#046c4e] px-4 py-2.5 text-sm font-extrabold text-white shadow-xs transition-transform hover:bg-[#03543f] active:scale-[0.98]"
                        >
                          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                          {locale === "bn"
                            ? `পুরো ${formatBdt(item.outstanding_paisa, locale)} পেয়েছি`
                            : `Paid Full ${formatBdt(item.outstanding_paisa, locale)}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => openReminderFor(item)}
                          className="flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-100"
                        >
                          <Send className="h-4 w-4" aria-hidden="true" />
                          {locale === "bn" ? "তাগাদা" : "Remind"}
                        </button>
                        <a
                          href={`tel:${item.tenant_phone}`}
                          aria-label={`Call ${item.tenant_name}`}
                          className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-default)] bg-white text-[#046c4e]"
                        >
                          <Phone className="h-5 w-5" aria-hidden="true" />
                        </a>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-3 rounded-xl border border-emerald-200 bg-white p-3.5">
                        <p className="text-sm font-bold text-[var(--ink-primary)]">
                          {locale === "bn" ? "কীভাবে টাকা পেয়েছেন?" : "How was it paid?"}
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {QUICK_METHODS.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setQuickMethod(m.id)}
                              className={`min-h-11 cursor-pointer rounded-xl border-2 px-3 py-2 text-sm font-bold transition-colors ${
                                quickMethod === m.id
                                  ? "border-[#046c4e] bg-[#ecfdf5] text-[#046c4e]"
                                  : "border-[var(--border-default)] bg-white text-[var(--ink-secondary)]"
                              }`}
                            >
                              {locale === "bn" ? m.bn : m.en}
                            </button>
                          ))}
                        </div>
                        {(() => {
                          let isBl = false;
                          try {
                            isBl = isBanglalinkPrefix(item.tenant_phone);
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
                                    ? "সাথে সাথে Banglalink AppLink SMS রসিদ পাঠান"
                                    : "Send instant Banglalink AppLink SMS receipt"}
                                </strong>
                                <span className="font-mono text-[11px] text-emerald-900">
                                  {item.tenant_phone}
                                </span>
                              </span>
                            </label>
                          );
                        })()}
                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            variant="primary"
                            size="lg"
                            loading={paying}
                            onClick={() => void handleConfirmQuickPay()}
                            className="flex-1"
                          >
                            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                            {locale === "bn"
                              ? `হ্যাঁ, ${formatBdt(item.outstanding_paisa, locale)} জমা করুন`
                              : `Yes, Record ${formatBdt(item.outstanding_paisa, locale)}`}
                          </Button>
                          <Button
                            variant="secondary"
                            size="lg"
                            disabled={paying}
                            onClick={() => setConfirmingObl(null)}
                          >
                            {locale === "bn" ? "বাতিল" : "Cancel"}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Dedicated Reminder View */}
      {section === "remind" && (
        <div className="surface-card rounded-2xl p-4 sm:p-5">
          <h3 className="mb-3 text-lg font-extrabold text-[var(--ink-primary)]">
            {locale === "bn" ? "তাগাদা পাঠানোর তালিকা" : "Send Rent Reminders"}
          </h3>
          {unpaid.length === 0 ? (
            <p className="py-6 text-center text-sm font-semibold text-emerald-800">
              {locale === "bn" ? "কোনো বকেয়া ভাড়াটিয়া নেই।" : "No overdue tenants right now."}
            </p>
          ) : (
            <div className="space-y-3">
              {unpaid.map((item) => (
                <div
                  key={item.obligation_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-white p-4"
                >
                  <div>
                    <p className="text-base font-extrabold text-[var(--ink-primary)]">
                      {locale === "bn" ? `ফ্ল্যাট ${item.unit_code}` : `Unit ${item.unit_code}`} ·{" "}
                      {item.tenant_name}
                    </p>
                    <p className="tabular-nums text-sm font-bold text-rose-700">
                      {formatBdt(item.outstanding_paisa, locale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="primary" size="md" onClick={() => openReminderFor(item)}>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      {locale === "bn" ? "SMS পাঠান" : "Send SMS"}
                    </Button>
                    <a
                      href={`tel:${item.tenant_phone}`}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-default)] bg-white text-[#046c4e]"
                      aria-label={`Call ${item.tenant_name}`}
                    >
                      <Phone className="h-5 w-5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Footer Shortcuts to Full Mode Sections */}
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs font-semibold text-[var(--ink-muted)]">
        <button
          type="button"
          onClick={() => {
            onExitSimpleMode();
            onNavigate("tenants");
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-white px-3 py-2 hover:text-[#046c4e]"
        >
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          {locale === "bn" ? "ভাড়াটিয়া তালিকা" : "Tenants Directory"}
        </button>
        <button
          type="button"
          onClick={() => {
            onExitSimpleMode();
            onNavigate("finance");
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-white px-3 py-2 hover:text-[#046c4e]"
        >
          <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
          {locale === "bn" ? "সম্পূর্ণ খাতা ও রসিদ" : "Full Ledger & Receipts"}
        </button>
      </div>
    </div>
  );
}
