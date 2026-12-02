import { bdtToPaisa, formatBdt } from "@rentready/shared/money";
import { isBanglalinkPrefix } from "@rentready/shared/phone";
import {
  AlertTriangle,
  Building2,
  Check,
  Receipt,
  Send,
  ShieldCheck,
  Wallet,
  Wrench,
  X
} from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Textarea } from "../../components/ui/Input";
import { formatPaymentMethodLabel } from "../../lib/format";
import { type Locale, t } from "../../lib/i18n";

export interface VoiceActionResult {
  action_id?: string;
  status: "proposed" | "needs_clarification" | "answered" | "unknown";
  intent: string;
  reason?: string;
  data?: unknown;
  extracted_payload?: Record<string, unknown>;
  resolved_entities?: {
    tenancy?: {
      tenancy_id: string;
      tenant_name: string;
      unit_code: string;
      tenant_phone: string;
    };
    property?: { property_id: string; name: string };
    total_outstanding_paisa?: number;
    effective_amount_paisa?: number | null;
    amount_source?: "explicit" | "full_outstanding" | "monthly_rent" | null;
    warnings?: Array<{
      code: string;
      severity: "high" | "warning" | "info";
      title_en: string;
      title_bn: string;
      detail_en: string;
      detail_bn: string;
    }>;
    is_banglalink?: boolean;
    zero_balance?: boolean;
    sms_preview?: string | null;
    resolution?: {
      status: string;
      reason?: "multiple_matches" | "close_match";
      candidates?: Array<{
        tenancy_id?: string;
        property_id?: string;
        tenant_name?: string;
        unit_code?: string;
        name?: string;
        total_outstanding_paisa?: number;
        effective_amount_paisa?: number;
        amount_source?: "explicit" | "full_outstanding" | "monthly_rent";
        zero_balance?: boolean;
        is_banglalink?: boolean;
        sms_preview?: string | null;
      }>;
    };
  };
}

function getFriendlyIntentMeta(
  intent: string,
  locale: Locale
): {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
} {
  switch (intent) {
    case "record_rent_payment":
      return {
        title: locale === "bn" ? "ভাড়ার পেমেন্ট যুক্ত করুন" : "Record Rent Payment",
        subtitle:
          locale === "bn"
            ? "নিশ্চিত করলে এটি ভাড়ার লেজারে সেভ হবে"
            : "Confirming will post this payment to your rent ledger",
        icon: <Wallet className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
      };
    case "record_expense":
      return {
        title: locale === "bn" ? "বাড়ির খরচ যুক্ত করুন" : "Record Property Expense",
        subtitle:
          locale === "bn"
            ? "নিশ্চিত করলে এই খরচটি মাসিক হিসাবে যুক্ত হবে"
            : "Confirming will add this expense to your monthly accounts",
        icon: <Receipt className="h-4 w-4 text-rose-700" aria-hidden="true" />
      };
    case "create_maintenance_request":
      return {
        title: locale === "bn" ? "মেরামতের অনুরোধ তৈরি করুন" : "Create Maintenance Request",
        subtitle:
          locale === "bn"
            ? "নিশ্চিত করলে এটি মেরামতের তালিকায় যুক্ত হবে"
            : "Confirming will log this issue in your maintenance queue",
        icon: <Wrench className="h-4 w-4 text-amber-700" aria-hidden="true" />
      };
    case "prepare_rent_reminder":
      return {
        title: locale === "bn" ? "ভাড়ার SMS রিমাইন্ডার পাঠান" : "Send Rent Reminder SMS",
        subtitle:
          locale === "bn"
            ? "নিশ্চিত করলে Banglalink AppLink দিয়ে SMS পাঠানো হবে"
            : "Confirming will dispatch this SMS via Banglalink AppLink",
        icon: <Send className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
      };
    case "get_payment_history":
      return {
        title: locale === "bn" ? "ভাড়াটিয়ার পেমেন্ট ইতিহাস দেখুন" : "View Tenant Payment History",
        subtitle:
          locale === "bn"
            ? "সঠিক ভাড়াটিয়া বেছে নিয়ে ইতিহাস দেখুন"
            : "Select the exact tenant to load payment history",
        icon: <Receipt className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
      };
    default:
      return {
        title: t(locale, "confirmationRequired"),
        subtitle: "",
        icon: <ShieldCheck className="h-4 w-4 text-amber-700" aria-hidden="true" />
      };
  }
}

function formatPriority(priority: string, locale: Locale): string {
  const p = priority.toLowerCase();
  if (locale === "bn") {
    if (p === "urgent") return "অত্যন্ত জরুরি";
    if (p === "high") return "জরুরি";
    if (p === "medium") return "মাঝারি";
    return "সাধারণ";
  }
  return p.charAt(0).toUpperCase() + p.slice(1);
}

export function VoiceConfirmationCard({
  result,
  locale,
  selectedTenancyId,
  selectedPropertyId,
  editedSms,
  sendReceiptSms = true,
  confirming,
  onSelectTenancy,
  onSelectProperty,
  onChangeSms,
  onToggleSendReceiptSms,
  onConfirm,
  onReject
}: {
  result: VoiceActionResult;
  locale: Locale;
  selectedTenancyId: string;
  selectedPropertyId: string;
  editedSms: string;
  sendReceiptSms?: boolean;
  confirming: boolean;
  onSelectTenancy: (id: string) => void;
  onSelectProperty: (id: string) => void;
  onChangeSms: (text: string) => void;
  onToggleSendReceiptSms?: (next: boolean) => void;
  onConfirm: () => void;
  onReject: () => void;
}) {
  const meta = getFriendlyIntentMeta(result.intent, locale);
  const payload = result.extracted_payload ?? {};
  const resolved = result.resolved_entities ?? {};
  const candidates = resolved.resolution?.candidates ?? [];
  const isNotFound = result.status === "needs_clarification" && candidates.length === 0;
  const isAmbiguous = result.status === "needs_clarification" && candidates.length > 0;
  const isCloseMatch = resolved.resolution?.reason === "close_match";
  const selectedCandidate = isAmbiguous
    ? candidates.find((c) => c.tenancy_id && c.tenancy_id === selectedTenancyId)
    : undefined;

  const amountBdt = typeof payload.amount_bdt === "number" ? payload.amount_bdt : null;
  const amountPaisa = (() => {
    if (amountBdt !== null) {
      try {
        return bdtToPaisa(amountBdt);
      } catch {
        return null;
      }
    }
    if (typeof resolved.effective_amount_paisa === "number") {
      return resolved.effective_amount_paisa;
    }
    if (typeof selectedCandidate?.effective_amount_paisa === "number") {
      return selectedCandidate.effective_amount_paisa;
    }
    return null;
  })();
  const amountSource = resolved.amount_source ?? selectedCandidate?.amount_source ?? null;
  const currentDue =
    typeof resolved.total_outstanding_paisa === "number"
      ? resolved.total_outstanding_paisa
      : typeof selectedCandidate?.total_outstanding_paisa === "number"
        ? selectedCandidate.total_outstanding_paisa
        : null;
  const remainingAfter =
    currentDue !== null && amountPaisa !== null ? Math.max(0, currentDue - amountPaisa) : null;

  return (
    <div className="animate-scale-in mt-4 overflow-hidden rounded-xl border border-[var(--border-default)] border-l-4 border-l-amber-500 bg-white text-left text-[var(--ink-primary)] shadow-lg">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 ring-1 ring-amber-200/80">
            {meta.icon}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-[var(--ink-primary)]">{meta.title}</p>
              <Badge tone="amber" dot>
                {locale === "bn" ? "এখনো সেভ হয়নি" : "Pending confirmation"}
              </Badge>
            </div>
            {meta.subtitle && (
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{meta.subtitle}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onReject}
          aria-label={locale === "bn" ? "বাতিল ও বন্ধ করুন" : "Cancel and close"}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-3.5 p-4">
        {/* Case 1: Entity Not Found */}
        {isNotFound && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
            <p className="font-bold">
              {locale === "bn"
                ? "সঠিক ফ্ল্যাট বা ভাড়াটিয়া খুঁজে পাওয়া যায়নি"
                : "Could not find a matching unit, tenant, or property"}
            </p>
            <p className="mt-1 leading-relaxed">
              {locale === "bn"
                ? "অনুগ্রহ করে আগে বাড়ি/ফ্ল্যাট ও ভাড়াটিয়া যোগ করুন অথবা ফ্ল্যাট নম্বরটি (যেমন: 3B) পরিষ্কার করে আবার বলুন।"
                : "Please check that the property, unit, and active tenant exist, or repeat with the exact unit code (e.g. Unit 3B)."}
            </p>
          </div>
        )}

        {/* Case 2: Ambiguous Entity Picker */}
        {isAmbiguous && (
          <fieldset className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5">
            <legend className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isCloseMatch
                ? locale === "bn"
                  ? "নিকটতম ফ্ল্যাট/ভাড়াটিয়া মিল পাওয়া গেছে — সঠিকটি নিশ্চিত করুন"
                  : "Close unit match found — please confirm the right tenant"
                : t(locale, "disambiguationTitle")}
            </legend>
            <div className="mt-2.5 space-y-1.5">
              {candidates.map((cand) => {
                const id = cand.tenancy_id ?? cand.property_id ?? "";
                const isTenancy = Boolean(cand.tenancy_id);
                const checked = isTenancy ? selectedTenancyId === id : selectedPropertyId === id;
                return (
                  <label
                    key={id}
                    className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      checked
                        ? "border-[#046c4e] bg-emerald-50 text-emerald-950"
                        : "border-amber-200/80 bg-white text-[var(--ink-primary)] hover:bg-amber-50/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="voice-clarify-option"
                      value={id}
                      checked={checked}
                      onChange={() =>
                        isTenancy ? onSelectTenancy(id) : onSelectProperty(id)
                      }
                      className="h-4 w-4 accent-[#046c4e]"
                    />
                    <span>
                      {isTenancy
                        ? locale === "bn"
                          ? `${cand.tenant_name} — ফ্ল্যাট ${cand.unit_code}`
                          : `${cand.tenant_name} — Unit ${cand.unit_code}`
                        : cand.name}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {/* Case 3: Structured Financial / Operational Draft */}
        {!isNotFound && (
          <dl className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-rail)] px-3.5 text-xs">
            {result.intent === "record_rent_payment" && (
              <>
                {resolved.tenancy && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "ভাড়াটিয়া ও ফ্ল্যাট" : "Tenant & Unit"}
                    </dt>
                    <dd className="font-bold text-[var(--ink-primary)]">
                      {resolved.tenancy.tenant_name} ({resolved.tenancy.unit_code})
                    </dd>
                  </div>
                )}
                {amountPaisa !== null && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="flex items-center gap-1.5 text-[var(--ink-muted)]">
                      <span>{locale === "bn" ? "জমার পরিমাণ" : "Payment Amount"}</span>
                      {amountSource === "full_outstanding" && (
                        <Badge tone="emerald">
                          {locale === "bn" ? "পূর্ণ বকেয়া" : "Full Due"}
                        </Badge>
                      )}
                      {amountSource === "monthly_rent" && (
                        <Badge tone="neutral">
                          {locale === "bn" ? "মাসিক ভাড়া" : "Monthly Rent"}
                        </Badge>
                      )}
                    </dt>
                    <dd className="tabular-nums text-base font-extrabold text-[#046c4e]">
                      {formatBdt(amountPaisa, locale)}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-[var(--ink-muted)]">
                    {locale === "bn" ? "মাধ্যম" : "Payment Method"}
                  </dt>
                  <dd className="font-semibold text-[var(--ink-primary)]">
                    {formatPaymentMethodLabel(String(payload.payment_method ?? "cash"), locale)}
                  </dd>
                </div>
                {remainingAfter !== null && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "জমার পর বাকি থাকবে" : "Remaining Due After Payment"}
                    </dt>
                    <dd
                      className={`tabular-nums font-bold ${
                        remainingAfter > 0 ? "text-amber-800" : "text-[#046c4e]"
                      }`}
                    >
                      {formatBdt(remainingAfter, locale)}
                    </dd>
                  </div>
                )}
              </>
            )}

            {result.intent === "record_expense" && (
              <>
                {resolved.property && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {locale === "bn" ? "বাড়ি" : "Property"}
                    </dt>
                    <dd className="font-bold text-[var(--ink-primary)]">
                      {resolved.property.name}
                    </dd>
                  </div>
                )}
                {amountPaisa !== null && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "খরচের পরিমাণ" : "Expense Amount"}
                    </dt>
                    <dd className="tabular-nums text-base font-extrabold text-rose-700">
                      {formatBdt(amountPaisa, locale)}
                    </dd>
                  </div>
                )}
                {typeof payload.category_query === "string" && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "খাত / ক্যাটাগরি" : "Category"}
                    </dt>
                    <dd className="font-semibold text-[var(--ink-primary)]">
                      {payload.category_query}
                    </dd>
                  </div>
                )}
                {typeof payload.description === "string" && (
                  <div className="py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "বিবরণ" : "Description"}
                    </dt>
                    <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                      {payload.description}
                    </dd>
                  </div>
                )}
              </>
            )}

            {result.intent === "create_maintenance_request" && (
              <>
                {resolved.property && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "বাড়ি" : "Property"}
                    </dt>
                    <dd className="font-bold text-[var(--ink-primary)]">
                      {resolved.property.name}
                    </dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-[var(--ink-muted)]">
                    {locale === "bn" ? "সমস্যা" : "Issue"}
                  </dt>
                  <dd className="font-bold text-[var(--ink-primary)]">
                    {String(payload.title ?? "")}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-[var(--ink-muted)]">
                    {locale === "bn" ? "অগ্রাধিকার" : "Priority"}
                  </dt>
                  <dd>
                    <Badge tone="amber">
                      {formatPriority(String(payload.priority ?? "medium"), locale)}
                    </Badge>
                  </dd>
                </div>
                {typeof payload.description === "string" && (
                  <div className="py-2.5">
                    <dd className="text-[var(--ink-secondary)]">{payload.description}</dd>
                  </div>
                )}
              </>
            )}

            {result.intent === "prepare_rent_reminder" && (
              <>
                {resolved.tenancy && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "প্রাপক" : "Recipient"}
                    </dt>
                    <dd className="tabular-nums font-bold text-[var(--ink-primary)]">
                      {resolved.tenancy.tenant_name} ({resolved.tenancy.tenant_phone})
                    </dd>
                  </div>
                )}
                {currentDue !== null && (
                  <div className="flex items-center justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "বর্তমান বকেয়া" : "Current Due"}
                    </dt>
                    <dd
                      className={`tabular-nums font-bold ${
                        currentDue > 0 ? "text-amber-800" : "text-[#046c4e]"
                      }`}
                    >
                      {formatBdt(currentDue, locale)}
                    </dd>
                  </div>
                )}
                {(resolved.zero_balance || selectedCandidate?.zero_balance || currentDue === 0) && (
                  <div className="py-2.5">
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {locale === "bn"
                          ? "এই ভাড়াটিয়ার বর্তমানে কোনো বকেয়া ভাড়া নেই (৳0)। SMS পাঠানোর আগে বার্তাটি যাচাই করুন।"
                          : "This tenant currently has ৳0 outstanding balance. Verify the message before sending an SMS reminder."}
                      </span>
                    </div>
                  </div>
                )}
                <div className="py-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="voice-sms-preview"
                      className="text-[11px] font-semibold text-[var(--ink-secondary)]"
                    >
                      {locale === "bn"
                        ? "SMS বার্তা (প্রয়োজনে বদলে নিন)"
                        : "SMS Preview (Editable)"}
                    </label>
                    <span className="tabular-nums text-[11px] text-[var(--ink-muted)]">
                      {editedSms.length}/480
                    </span>
                  </div>
                  <Textarea
                    id="voice-sms-preview"
                    rows={3}
                    maxLength={480}
                    value={editedSms}
                    onChange={(e) => onChangeSms(e.target.value)}
                    className="text-xs!"
                  />
                </div>
              </>
            )}
          </dl>
        )}

        {/* Pre-Confirmation Duplicate & Mismatch Warnings */}
        {!isNotFound && Array.isArray(resolved.warnings) && resolved.warnings.length > 0 && (
          <div className="space-y-2">
            {resolved.warnings.map((w) => (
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

        {/* Banglalink Auto-SMS Receipt Opt-In for Confirmed Rent Payments */}
        {!isNotFound &&
          result.intent === "record_rent_payment" &&
          onToggleSendReceiptSms &&
          (() => {
            const tenantPhone = resolved.tenancy?.tenant_phone ?? "";
            const isBl =
              selectedCandidate?.is_banglalink === true ||
              resolved.is_banglalink === true ||
              (() => {
                try {
                  return tenantPhone ? isBanglalinkPrefix(tenantPhone) : false;
                } catch {
                  return false;
                }
              })();
            if (!isBl) return null;
            return (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
                <input
                  type="checkbox"
                  checked={sendReceiptSms}
                  onChange={(e) => onToggleSendReceiptSms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#046c4e]"
                />
                <span className="leading-relaxed">
                  <strong className="block font-bold">
                    {locale === "bn"
                      ? "নিশ্চিত করলেই Banglalink AppLink SMS রসিদ পাঠান"
                      : "Send instant Banglalink AppLink SMS receipt on confirmation"}
                  </strong>
                  {tenantPhone && (
                    <span className="font-mono text-[11px] text-emerald-900">{tenantPhone}</span>
                  )}
                </span>
              </label>
            );
          })()}

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="secondary" size="sm" onClick={onReject}>
            {t(locale, "cancel")}
          </Button>
          {!isNotFound && (
            <Button
              variant="primary"
              size="sm"
              loading={confirming}
              disabled={isAmbiguous && !selectedTenancyId && !selectedPropertyId}
              onClick={onConfirm}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {result.intent === "get_payment_history"
                ? locale === "bn"
                  ? "ইতিহাস দেখুন"
                  : "View History"
                : t(locale, "confirmAction")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
