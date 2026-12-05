import { formatBdt } from "@rentready/shared/money";
import {
  type EvaluatedSubscription,
  FREE_PLAN_MAX_UNITS,
  PLAN_CATALOG
} from "@rentready/shared/subscription";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Gift,
  Send,
  Sparkles
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { formatDhakaDate } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";

interface RenewalRequestItem {
  id: string;
  plan_tier: "pro" | "multi_building";
  duration_days: number;
  amount_paisa: number;
  payment_method: "bkash" | "nagad" | "bank";
  reference_no: string;
  status: "pending" | "approved" | "rejected";
  admin_note?: string | null;
  created_at: string;
}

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
  const [paymentMethod, setPaymentMethod] = useState<"bkash" | "nagad" | "bank">("bkash");
  const [paymentRef, setPaymentRef] = useState("");
  const [requests, setRequests] = useState<RenewalRequestItem[]>([]);
  const [busyTrial, setBusyTrial] = useState(false);
  const [busySubmit, setBusySubmit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: RenewalRequestItem[] }>(
        "/api/subscription/renewal-requests",
        accessToken
      );
      setRequests(res.data ?? []);
    } catch {
      // Ignore quietly if table not loaded yet
    }
  }, [accessToken]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuccessMsg(null);
    void loadRequests();
  }, [open, loadRequests]);

  const sub = subscription;
  const usagePct = sub
    ? Math.min(100, Math.round((sub.unit_count / Math.max(1, sub.unit_limit)) * 100))
    : 0;

  async function handleStartFreeTrial() {
    setBusyTrial(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiFetch<{ subscription: EvaluatedSubscription }>(
        "/api/subscription/trial",
        accessToken,
        { method: "POST" }
      );
      onUpdated(res.subscription);
      setSuccessMsg(
        locale === "bn"
          ? "আপনার ৩০ দিনের ফ্রি প্রো ট্রায়াল সক্রিয় হয়েছে! এখন সর্বোচ্চ ২৫টি ফ্ল্যাট পরিচালনা করতে পারবেন।"
          : "Your 30-day Free Pro Trial is now active! You can now manage up to 25 flats."
      );
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setBusyTrial(false);
    }
  }

  async function handleSubmitRenewalRequest(e: React.FormEvent) {
    e.preventDefault();
    if (paymentRef.trim().length < 4) {
      setError(
        locale === "bn"
          ? "অনুগ্রহ করে কমপক্ষে ৪ অক্ষরের বিকাশ/নগদ/ব্যাংক TrxID দিন।"
          : "Please enter a valid payment TrxID / reference (min 4 characters)."
      );
      return;
    }
    setBusySubmit(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch("/api/subscription/renewal-requests", accessToken, {
        method: "POST",
        body: JSON.stringify({
          plan_tier: selectedTier,
          payment_method: paymentMethod,
          reference_no: paymentRef.trim()
        })
      });
      setPaymentRef("");
      setSuccessMsg(
        locale === "bn"
          ? "আপনার পেমেন্ট TrxID সফলভাবে জমা হয়েছে! অ্যাডমিন যাচাই করলেই +৩০ দিনের প্রো প্ল্যান চালু হয়ে যাবে।"
          : "Renewal TrxID submitted! Once verified in Platform Admin Ops, +30 days will be added immediately."
      );
      await loadRequests();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setBusySubmit(false);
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
          ? `ফ্রি প্ল্যানে ১–${FREE_PLAN_MAX_UNITS}টি ফ্ল্যাট বিনামূল্যে। ৩+ ফ্ল্যাটের জন্য ৩০ দিনের ফ্রি ট্রায়াল বা প্রো রিনিউ করুন।`
          : `Free Plan includes 1–${FREE_PLAN_MAX_UNITS} flats. Start your 1-time 30-day free trial or submit a verified 30-day renewal.`
      }
    >
      <div className="space-y-4">
        {/* Current Plan Status Card */}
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
                    !sub.can_add_unit ? "bg-amber-600" : "bg-[#046c4e]"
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
                    ? "আপনার ৩০ দিনের প্রো মেয়াদ শেষ হয়েছে। আপনার সব তথ্য নিরাপদ আছে—নতুন ফ্ল্যাট যুক্ত করতে নিচে পেমেন্ট TrxID জমা দিন।"
                    : "Your 30-day Pro period expired. All existing records remain safe—submit a renewal TrxID below to add new flats."}
                </span>
              </div>
            )}
          </div>
        )}

        {/* One-Time 30-Day Free Pro Trial Offer (Shown strictly once for Free landlords) */}
        {sub?.trial_eligible && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
            <div className="flex items-start gap-2.5">
              <Gift className="mt-0.5 h-5 w-5 shrink-0 text-[#046c4e]" aria-hidden="true" />
              <div>
                <p className="text-sm font-extrabold">
                  {locale === "bn"
                    ? "৩০ দিনের ফ্রি প্রো ট্রায়াল (একবার বিনামূল্যে)"
                    : "1-Time 30-Day Free Pro Trial (৳0)"}
                </p>
                <p className="mt-0.5 text-xs">
                  {locale === "bn"
                    ? "কোনো পেমেন্ট ছাড়াই ৩০ দিনের জন্য ২৫টি ফ্ল্যাট, বাংলা ভয়েস AI ও AppLink SMS চালু করুন।"
                    : "Unlock up to 25 flats, Bangla Voice AI & AppLink SMS free for 30 days—no card required."}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="primary"
              loading={busyTrial}
              onClick={() => void handleStartFreeTrial()}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "ফ্রি ট্রায়াল চালু করুন" : "Start 30-Day Trial"}
            </Button>
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-bold text-emerald-950">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#046c4e]" aria-hidden="true" />
            <span>{successMsg}</span>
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
                    ? "border-[#046c4e] bg-emerald-50/70"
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
                  <Badge tone="emerald">30d</Badge>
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
                      ? "সর্বোচ্চ ২৫টি ফ্ল্যাট · AppLink SMS/OTP · বাংলা ভয়েস AI"
                      : "Up to 25 flats · AppLink SMS/OTP · Bangla Voice AI"
                    : locale === "bn"
                      ? "আনলিমিটেড ফ্ল্যাট · বহু-ভবন রিপোর্ট · অগ্রাধিকার সাপোর্ট"
                      : "Unlimited flats · Multi-building reports · Priority support"}
                </p>
              </button>
            );
          })}
        </div>

        {/* Paid 30-Day Renewal Submission Form (Verified in Admin Ops) */}
        <form onSubmit={handleSubmitRenewalRequest} className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-rail)] px-3 py-2 text-[11px] text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">
              {locale === "bn" ? "পেইড ৩০ দিনের রিনিউয়াল:" : "Paid 30-Day Renewal:"}
            </strong>{" "}
            {locale === "bn"
              ? `${formatBdt(PLAN_CATALOG[selectedTier].pricePaisaPer30Days, "bn")} বিকাশ/নগদ/ব্যাংকে পাঠিয়ে নিচে TrxID জমা দিন। অ্যাডমিন যাচাই করে সাথে সাথে +৩০ দিন যোগ করবেন।`
              : `Send ${formatBdt(PLAN_CATALOG[selectedTier].pricePaisaPer30Days, "en")} via bKash/Nagad/Bank and submit the TrxID below. Platform Admin verifies & extends +30 days immediately.`}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["bkash", "bKash"],
                ["nagad", "Nagad"],
                ["bank", locale === "bn" ? "ব্যাংক" : "Bank"]
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className={`min-h-9 cursor-pointer rounded-lg border py-1.5 text-xs font-bold transition-colors ${
                  paymentMethod === m
                    ? "border-[#046c4e] bg-emerald-50 text-[#046c4e]"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <Field
            id="sub-payment-ref"
            label={
              locale === "bn"
                ? "পেমেন্ট TrxID / রেফারেন্স নম্বর"
                : "Payment TrxID / Reference Number"
            }
            required
          >
            <Input
              id="sub-payment-ref"
              type="text"
              required
              minLength={4}
              maxLength={80}
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder={locale === "bn" ? "যেমন: BK9A82C1PRO" : "e.g. BK9A82C1PRO"}
              className="font-mono text-xs!"
            />
          </Field>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {locale === "bn" ? "বন্ধ করুন" : "Close"}
            </Button>
            <Button type="submit" variant="primary" loading={busySubmit}>
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn"
                ? `TrxID জমা দিন (${formatBdt(PLAN_CATALOG[selectedTier].pricePaisaPer30Days, "bn")})`
                : `Submit Renewal TrxID (${formatBdt(PLAN_CATALOG[selectedTier].pricePaisaPer30Days, "en")})`}
            </Button>
          </div>
        </form>

        {/* Landlord's Recent Renewal Requests */}
        {requests.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
            <p className="text-[11px] font-bold text-[var(--ink-muted)]">
              {locale === "bn" ? "সাম্প্রতিক রিনিউয়াল আবেদন" : "Recent Renewal Requests"}
            </p>
            <div className="max-h-32 space-y-1.5 overflow-y-auto">
              {requests.slice(0, 5).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-rail)] px-3 py-2 text-xs"
                >
                  <span className="truncate font-mono text-[11px] text-[var(--ink-primary)]">
                    {r.payment_method.toUpperCase()} · {r.reference_no} ·{" "}
                    {formatBdt(r.amount_paisa, locale)}
                  </span>
                  <Badge
                    tone={
                      r.status === "approved"
                        ? "emerald"
                        : r.status === "rejected"
                          ? "rose"
                          : "amber"
                    }
                  >
                    {r.status === "pending" && <Clock className="mr-0.5 inline h-3 w-3" aria-hidden="true" />}
                    {r.status}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
