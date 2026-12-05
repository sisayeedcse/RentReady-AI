import { formatBdt } from "@rentready/shared/money";
import {
  DEFAULT_SUBSCRIPTION_DAYS,
  type EvaluatedSubscription,
  FREE_PLAN_MAX_UNITS,
  PLAN_CATALOG
} from "@rentready/shared/subscription";
import { AlertTriangle, Calendar, CheckCircle2, Crown, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { formatDhakaDate } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";

export function SubscriptionModal({
  open,
  accessToken,
  locale,
  subscription,
  onClose,
  onUpdated
}: {
  open: boolean;
  accessToken: string;
  locale: Locale;
  subscription: EvaluatedSubscription | null;
  onClose: () => void;
  onUpdated: (next: EvaluatedSubscription) => void;
}) {
  const [selectedTier, setSelectedTier] = useState<"pro" | "multi_building">(
    subscription?.plan_tier === "multi_building" ? "multi_building" : "pro"
  );
  const [paymentRef, setPaymentRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activatedMsg, setActivatedMsg] = useState<string | null>(null);

  const sub = subscription;
  const usagePct = sub
    ? Math.min(100, Math.round((sub.unit_count / Math.max(1, sub.unit_limit)) * 100))
    : 0;

  async function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setActivatedMsg(null);
    try {
      const res = await apiFetch<{ subscription: EvaluatedSubscription }>(
        "/api/subscription/activate",
        accessToken,
        {
          method: "POST",
          body: JSON.stringify({
            plan_tier: selectedTier,
            duration_days: DEFAULT_SUBSCRIPTION_DAYS,
            payment_ref: paymentRef.trim() || undefined
          })
        }
      );
      onUpdated(res.subscription);
      setPaymentRef("");
      setActivatedMsg(
        locale === "bn"
          ? `${PLAN_CATALOG[selectedTier].labelBn} ৩০ দিনের জন্য সক্রিয় হয়েছে!`
          : `${PLAN_CATALOG[selectedTier].labelEn} activated for 30 days!`
      );
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="subscription-modal-title"
      maxWidth="max-w-xl"
      closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
      title={
        <span className="inline-flex items-center gap-2">
          <Crown className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
          {locale === "bn"
            ? "সাবস্ক্রিপশন ও ৩০ দিনের প্রো প্ল্যান"
            : "Subscription & 30-Day Pro Plan"}
        </span>
      }
      subtitle={
        locale === "bn"
          ? `ফ্রি প্ল্যানে ১–${FREE_PLAN_MAX_UNITS}টি ফ্ল্যাট বিনামূল্যে। ৩ বা তার বেশি ফ্ল্যাটের জন্য ৩০ দিনের প্রো সাবস্ক্রিপশন চালু করুন।`
          : `Free Plan includes 1–${FREE_PLAN_MAX_UNITS} flats. Upgrade or renew a 30-day Pro package for 3+ flats.`
      }
    >
      <div className="space-y-4">
        {/* Current Status Card */}
        {sub && (
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-rail)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                  {locale === "bn"
                    ? PLAN_CATALOG[sub.plan_tier].labelBn
                    : PLAN_CATALOG[sub.plan_tier].labelEn}
                </p>
                <Badge
                  tone={
                    sub.status === "expired"
                      ? "rose"
                      : sub.status === "expiring_soon"
                        ? "amber"
                        : sub.status === "active"
                          ? "emerald"
                          : "neutral"
                  }
                >
                  {sub.status === "expired"
                    ? locale === "bn"
                      ? "মেয়াদ শেষ"
                      : "Expired"
                    : sub.status === "expiring_soon"
                      ? locale === "bn"
                        ? `${sub.days_remaining} দিন বাকি`
                        : `${sub.days_remaining}d left`
                      : sub.status === "active"
                        ? locale === "bn"
                          ? `সক্রিয় · ${sub.days_remaining ?? 30} দিন বাকি`
                          : `Active · ${sub.days_remaining ?? 30}d left`
                        : locale === "bn"
                          ? "ফ্রি স্টার্টার"
                          : "Free Starter"}
                </Badge>
              </div>
              {sub.subscription_expires_at && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === "bn" ? "মেয়াদ:" : "Renews:"}{" "}
                  {formatDhakaDate(sub.subscription_expires_at, locale)}
                </span>
              )}
            </div>

            <div className="mt-3">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-[var(--ink-secondary)]">
                  {locale === "bn" ? "ফ্ল্যাট কোটা ব্যবহার" : "Flat Quota Usage"}
                </span>
                <span className="tabular-nums text-[var(--ink-primary)]">
                  {sub.unit_count} / {sub.unit_limit >= 999 ? "∞" : sub.unit_limit}{" "}
                  {locale === "bn" ? "ফ্ল্যাট" : "flats"}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className={`h-full rounded-full transition-all ${
                    !sub.can_add_unit
                      ? "bg-amber-600"
                      : "bg-[#046c4e]"
                  }`}
                  style={{ width: `${usagePct}%` }}
                />
              </div>
            </div>

            {sub.status === "expired" && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {locale === "bn"
                    ? "আপনার ৩০ দিনের প্রো সাবস্ক্রিপশনের মেয়াদ শেষ হয়েছে। আপনার সব তথ্য নিরাপদ আছে—নতুন ফ্ল্যাট যুক্ত করতে নিচে রিনিউ করুন।"
                    : "Your 30-day Pro period expired. Your existing ledger is 100% safe—renew below to add new flats."}
                </span>
              </div>
            )}
          </div>
        )}

        {activatedMsg && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-bold text-emerald-950">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#046c4e]" aria-hidden="true" />
            <span>{activatedMsg}</span>
          </div>
        )}

        {error && <AlertBanner tone="error" message={error} />}

        {/* Plan Comparison Cards */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
            <p className="text-xs font-extrabold text-[var(--ink-primary)]">
              {locale === "bn" ? "ফ্রি স্টার্টার" : "Free Starter"}
            </p>
            <p className="tabular-nums mt-1 text-lg font-extrabold text-[var(--ink-primary)]">
              {formatBdt(0, locale)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {locale === "bn"
                ? "১–২টি ফ্ল্যাট · সহজ মোড · QR রসিদ · WhatsApp"
                : "1–2 flats · Easy Mode · QR Receipts · WhatsApp"}
            </p>
          </div>

          {(["pro", "multi_building"] as const).map((tier) => {
            const meta = PLAN_CATALOG[tier];
            const active = selectedTier === tier;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => setSelectedTier(tier)}
                className={`cursor-pointer rounded-xl border-2 p-3.5 text-left transition-all ${
                  active
                    ? "border-[#046c4e] bg-emerald-50/70 dark:bg-emerald-950/40"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[#046c4e]/50"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                    {tier === "pro"
                      ? locale === "bn"
                        ? "ল্যান্ডলর্ড প্রো"
                        : "Landlord Pro"
                      : locale === "bn"
                        ? "মাল্টি-বিল্ডিং"
                        : "Multi-Building"}
                  </p>
                  {tier === "pro" && (
                    <Badge tone="emerald">
                      <Sparkles className="mr-0.5 inline h-2.5 w-2.5" aria-hidden="true" />
                      30d
                    </Badge>
                  )}
                </div>
                <p className="tabular-nums mt-1 text-lg font-extrabold text-[#046c4e]">
                  {formatBdt(meta.pricePaisaPer30Days, locale)}
                  <span className="text-[11px] font-semibold text-[var(--ink-muted)]">
                    /{locale === "bn" ? "৩০ দিন" : "30 days"}
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                  {tier === "pro"
                    ? locale === "bn"
                      ? "সর্বোচ্চ ২৫টি ফ্ল্যাট · AppLink SMS/OTP · বাংলা ভয়েস AI · ট্যাক্স প্যাক"
                      : "Up to 25 flats · AppLink SMS/OTP · Bangla Voice AI · Tax Packs"
                    : locale === "bn"
                      ? "আনলিমিটেড ফ্ল্যাট · বহু-ভবন রিপোর্ট · অগ্রাধিকার সাপোর্ট"
                      : "Unlimited flats · Multi-building reports · Priority support"}
                </p>
              </button>
            );
          })}
        </div>

        {/* 30-Day Activation / Renewal Form */}
        <form onSubmit={handleActivate} className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
          <Field
            id="sub-payment-ref"
            label={
              locale === "bn"
                ? "বিকাশ / নগদ পেমেন্ট রেফারেন্স (ঐচ্ছিক)"
                : "bKash / Nagad Payment Reference (Optional)"
            }
          >
            <Input
              id="sub-payment-ref"
              type="text"
              maxLength={80}
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder={locale === "bn" ? "যেমন: BK-PRO-30D" : "e.g. BK-PRO-30D"}
              className="font-mono text-xs!"
            />
          </Field>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {locale === "bn" ? "বন্ধ করুন" : "Close"}
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {sub?.plan_tier === selectedTier && sub.status !== "free"
                ? locale === "bn"
                  ? "আরও ৩০ দিন রিনিউ করুন"
                  : "Renew +30 Days"
                : locale === "bn"
                  ? `৩০ দিনের ${selectedTier === "pro" ? "প্রো" : "মাল্টি-বিল্ডিং"} চালু করুন`
                  : `Activate 30-Day ${selectedTier === "pro" ? "Pro" : "Multi-Building"}`}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
