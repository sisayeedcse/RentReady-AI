import { formatBdt } from "@rentready/shared/money";
import { AlertTriangle, ArrowLeft, CheckCircle2, Globe, ShieldCheck, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { formatDhakaDateTime, formatPaymentMethodLabel } from "../../lib/format";
import { type Locale, t } from "../../lib/i18n";

interface VerifiedReceiptPayload {
  verified: boolean;
  receipt_code: string;
  amount_paisa: number;
  payment_method: string;
  paid_at: string;
  reference_no_masked: string | null;
  unit_code: string | null;
  property_name: string | null;
  tenant_masked: string;
  is_reversal: boolean;
  is_reversed: boolean;
}

export function VerifyReceiptView({
  code,
  locale,
  onToggleLocale,
  onBackHome
}: {
  code: string;
  locale: Locale;
  onToggleLocale: () => void;
  onBackHome: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [receipt, setReceipt] = useState<VerifiedReceiptPayload | null>(null);
  const [errorState, setErrorState] = useState<
    { kind: "not_found" | "network"; serverError?: string } | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorState(null);
    fetch(`/api/receipts/verify/${encodeURIComponent(code)}`)
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          verified?: boolean;
          receipt?: VerifiedReceiptPayload;
          error?: string;
        } | null;
        if (cancelled) return;
        if (res.ok && json?.verified && json.receipt) {
          setReceipt(json.receipt);
        } else {
          setErrorState({ kind: "not_found", serverError: json?.error });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorState({ kind: "network" });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const error = errorState
    ? errorState.kind === "network"
      ? locale === "bn"
        ? "যাচাইকরণ সার্ভারে সংযোগ করা যাচ্ছে না।"
        : "Could not connect to verification service."
      : errorState.serverError ??
        (locale === "bn"
          ? "এই রসিদ কোডটি যাচাই করা যায়নি।"
          : "This receipt code could not be verified.")
    : null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Button variant="secondary" size="sm" onClick={onBackHome}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === "bn" ? "RentReady হোম" : "RentReady Home"}
          </Button>
          <Button variant="secondary" size="sm" onClick={onToggleLocale}>
            <Globe className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
            {t(locale, "switchLang")}
          </Button>
        </div>

        <div className="surface-card overflow-hidden rounded-2xl border border-[var(--border-default)] bg-white shadow-sm">
          <div className="bg-[#0c231c] px-5 py-4 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" />
                <span className="text-base font-extrabold tracking-tight">RentReady</span>
              </div>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-100">
                {code.toUpperCase()}
              </span>
            </div>
            <p className="mt-1 text-xs text-emerald-200/90">
              {locale === "bn"
                ? "ডিজিটাল ভাড়া রসিদ যাচাইকরণ (অপরিবর্তনীয় লেজার)"
                : "Digital Rent Receipt Verification (Immutable Ledger)"}
            </p>
          </div>

          <div className="p-5">
            {loading ? (
              <div className="py-10 text-center text-sm font-semibold text-[var(--ink-muted)]">
                {locale === "bn" ? "রসিদ যাচাই হচ্ছে..." : "Verifying receipt..."}
              </div>
            ) : error || !receipt ? (
              <div className="flex flex-col items-center gap-2.5 py-6 text-center">
                <XCircle className="h-10 w-10 text-rose-600" aria-hidden="true" />
                <h1 className="text-base font-extrabold text-[var(--ink-primary)]">
                  {locale === "bn" ? "রসিদ পাওয়া যায়নি" : "Receipt Not Verified"}
                </h1>
                <p className="text-xs text-[var(--ink-muted)]">{error}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  className={`flex items-center gap-3 rounded-xl border p-3.5 ${
                    receipt.is_reversal || receipt.is_reversed
                      ? "border-amber-200 bg-amber-50 text-amber-950"
                      : "border-emerald-200 bg-emerald-50 text-emerald-950"
                  }`}
                >
                  {receipt.is_reversal || receipt.is_reversed ? (
                    <AlertTriangle className="h-6 w-6 shrink-0 text-amber-700" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-[#046c4e]" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold">
                      {receipt.is_reversal
                        ? locale === "bn"
                          ? "সংশোধন (রিভার্সাল) এন্ট্রি"
                          : "Reversal Ledger Entry"
                        : receipt.is_reversed
                          ? locale === "bn"
                            ? "এই পেমেন্টটি পরবর্তীতে সংশোধিত হয়েছে"
                            : "This Payment Was Reversed"
                          : locale === "bn"
                            ? "যাচাইকৃত আসল RentReady রসিদ ✓"
                            : "Verified Authentic RentReady Receipt ✓"}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-85">
                      {locale === "bn"
                        ? "অপরিবর্তনীয় ডিজিটাল লেজারের সাথে ১০০% মিলেছে"
                        : "Matches immutable digital ledger record"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-rail)] px-4 py-3">
                  <span className="text-xs font-semibold text-[var(--ink-muted)]">
                    {locale === "bn" ? "নথিভুক্ত পরিমাণ" : "Recorded Amount"}
                  </span>
                  <span className="tabular-nums text-2xl font-extrabold text-[#046c4e]">
                    {formatBdt(receipt.amount_paisa, locale)}
                  </span>
                </div>

                <dl className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-default)] px-4 text-xs">
                  <div className="flex justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "রসিদ নম্বর" : "Receipt Code"}
                    </dt>
                    <dd className="font-mono font-bold text-[var(--ink-primary)]">
                      {receipt.receipt_code}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "ভাড়াটিয়া (গোপনীয়তা সুরক্ষিত)" : "Tenant (Privacy Masked)"}
                    </dt>
                    <dd className="font-bold text-[var(--ink-primary)]">{receipt.tenant_masked}</dd>
                  </div>
                  {(receipt.property_name || receipt.unit_code) && (
                    <div className="flex justify-between gap-2 py-2.5">
                      <dt className="text-[var(--ink-muted)]">
                        {locale === "bn" ? "বাড়ি / ফ্ল্যাট" : "Property / Unit"}
                      </dt>
                      <dd className="font-semibold text-[var(--ink-primary)]">
                        {[receipt.property_name, receipt.unit_code].filter(Boolean).join(" · ")}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "মাধ্যম" : "Method"}
                    </dt>
                    <dd>
                      <Badge tone="emerald">
                        {formatPaymentMethodLabel(receipt.payment_method, locale)}
                      </Badge>
                    </dd>
                  </div>
                  {receipt.reference_no_masked && (
                    <div className="flex justify-between gap-2 py-2.5">
                      <dt className="text-[var(--ink-muted)]">
                        {locale === "bn" ? "রেফারেন্স" : "Reference"}
                      </dt>
                      <dd className="font-mono font-semibold text-[var(--ink-secondary)]">
                        {receipt.reference_no_masked}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 py-2.5">
                    <dt className="text-[var(--ink-muted)]">
                      {locale === "bn" ? "সময় (ঢাকা)" : "Timestamp (BST)"}
                    </dt>
                    <dd className="tabular-nums font-medium text-[var(--ink-secondary)]">
                      {formatDhakaDateTime(receipt.paid_at, locale)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
