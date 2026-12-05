import { formatBdt } from "@rentready/shared/money";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { AlertBanner, PageHeader, SkeletonCards } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { formatDhakaDateTime } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";

interface AdminOverviewData {
  admin_role: "super_admin" | "ops_viewer";
  totals: {
    landlords: number;
    properties: number;
    units: number;
    occupied_units: number;
    active_tenancies: number;
    payments_volume_paisa: number;
    closure_requests: number;
  };
  plan_breakdown: {
    free: number;
    pro: number;
    multi_building: number;
  };
  applink_month: {
    sms_total: number;
    sms_s1000: number;
    sms_failed: number;
    otp_month_total: number;
    fixie_monthly_limit: number;
    status_codes: Record<string, number>;
  };
}

interface RelayHealth {
  ok: boolean;
  http_status: number;
  reason: string;
  otp_enabled: boolean;
}

interface LandlordDirectoryItem {
  id: string;
  full_name: string;
  preferred_lang: string;
  plan_tier: "free" | "pro" | "multi_building";
  subscription_started_at?: string | null;
  subscription_expires_at?: string | null;
  nid_status?: string | null;
  account_status: string;
  closure_requested_at: string | null;
  phone_verified_at: string | null;
  created_at: string;
  property_count: number;
  unit_count: number;
  sms_sent_count: number;
}

interface AdminRenewalRequestItem {
  id: string;
  landlord_id: string;
  landlord_name: string;
  current_plan_tier: string;
  plan_tier: "pro" | "multi_building";
  duration_days: number;
  amount_paisa: number;
  payment_method: string;
  reference_no: string;
  status: "pending" | "approved" | "rejected";
  admin_note?: string | null;
  created_at: string;
}

interface AdminBoostRequestItem {
  id: string;
  landlord_id: string;
  landlord_name: string;
  property_name: string;
  area_name?: string | null;
  unit_code: string;
  listing_category: string;
  package_code: string;
  duration_days: number;
  amount_paisa: number;
  payment_method: string;
  reference_no: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

const PLAN_LABELS: Record<"free" | "pro" | "multi_building", { en: string; bn: string; price: string }> = {
  free: { en: "Free Starter", bn: "ফ্রি স্টার্টার", price: "৳0" },
  pro: { en: "Landlord Pro", bn: "ল্যান্ডলর্ড প্রো", price: "৳350/mo" },
  multi_building: { en: "Multi-Building", bn: "মাল্টি-বিল্ডিং", price: "৳1,200/mo" }
};

export function AdminPanelView({
  accessToken,
  locale,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  onToast?: (msg: string) => void;
}) {
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [relayHealth, setRelayHealth] = useState<RelayHealth | null>(null);
  const [landlords, setLandlords] = useState<LandlordDirectoryItem[]>([]);
  const [renewalRequests, setRenewalRequests] = useState<AdminRenewalRequestItem[]>([]);
  const [boostRequests, setBoostRequests] = useState<AdminBoostRequestItem[]>([]);
  const [reviewingReqId, setReviewingReqId] = useState<string | null>(null);
  const [reviewingBoostId, setReviewingBoostId] = useState<string | null>(null);
  const [filterClosureOnly, setFilterClosureOnly] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [ovRes, llRes, rrRes, brRes] = await Promise.all([
        apiFetch<{ data: AdminOverviewData; relay_health: RelayHealth }>(
          "/api/admin/overview",
          accessToken
        ),
        apiFetch<{ data: LandlordDirectoryItem[] }>("/api/admin/landlords", accessToken),
        apiFetch<{ data: AdminRenewalRequestItem[] }>(
          "/api/admin/renewal-requests",
          accessToken
        ).catch(() => ({ data: [] })),
        apiFetch<{ data: AdminBoostRequestItem[] }>(
          "/api/admin/boost-requests",
          accessToken
        ).catch(() => ({ data: [] }))
      ]);
      setOverview(ovRes.data);
      setRelayHealth(ovRes.relay_health);
      setLandlords(llRes.data ?? []);
      setRenewalRequests(rrRes.data ?? []);
      setBoostRequests(brRes.data ?? []);
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handlePlanChange(
    landlordId: string,
    nextPlan: "free" | "pro" | "multi_building"
  ) {
    setUpdatingId(landlordId);
    setError(null);
    try {
      await apiFetch(`/api/admin/landlords/${landlordId}/plan`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({ plan_tier: nextPlan })
      });
      onToast?.(
        locale === "bn"
          ? `প্ল্যান ${PLAN_LABELS[nextPlan].bn}-এ আপডেট হয়েছে!`
          : `Updated plan tier to ${PLAN_LABELS[nextPlan].en}!`
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading) return <SkeletonCards count={4} />;

  const totals = overview?.totals;
  const applink = overview?.applink_month;
  const totalFixieCalls = (applink?.sms_total ?? 0) + (applink?.otp_month_total ?? 0);
  const fixieLimit = applink?.fixie_monthly_limit ?? 500;
  const fixiePct = Math.min(100, Math.round((totalFixieCalls / Math.max(1, fixieLimit)) * 100));
  const smsSuccessPct =
    applink && applink.sms_total > 0
      ? Math.round((applink.sms_s1000 / applink.sms_total) * 100)
      : 100;
  const occPct =
    totals && totals.units > 0 ? Math.round((totals.occupied_units / totals.units) * 100) : 0;

  async function handleReviewRenewal(reqId: string, decision: "approve" | "reject") {
    setReviewingReqId(reqId);
    setError(null);
    try {
      await apiFetch(`/api/admin/renewal-requests/${reqId}/review`, accessToken, {
        method: "POST",
        body: JSON.stringify({ decision })
      });
      onToast?.(
        decision === "approve"
          ? locale === "bn"
            ? "রিনিউয়াল অনুমোদিত হয়েছে (+৩০ দিন যোগ হয়েছে)!"
            : "Renewal approved (+30 days extended)!"
          : locale === "bn"
            ? "রিনিউয়াল আবেদন বাতিল করা হয়েছে।"
            : "Renewal request rejected."
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setReviewingReqId(null);
    }
  }

  async function handleReviewBoost(reqId: string, decision: "approve" | "reject") {
    setReviewingBoostId(reqId);
    setError(null);
    try {
      await apiFetch(`/api/admin/boost-requests/${reqId}/review`, accessToken, {
        method: "POST",
        body: JSON.stringify({ decision })
      });
      onToast?.(
        decision === "approve"
          ? locale === "bn"
            ? "মার্কেটপ্লেস ফিচার্ড বুস্ট চালু হয়েছে!"
            : "Listing featured boost approved & live!"
          : locale === "bn"
            ? "বুস্ট আবেদন বাতিল করা হয়েছে।"
            : "Boost request rejected."
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setReviewingBoostId(null);
    }
  }

  const visibleLandlords = filterClosureOnly
    ? landlords.filter((l) => l.account_status === "closure_requested")
    : landlords;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={locale === "bn" ? "প্ল্যাটফর্ম অপারেশনস (RLS সুরক্ষিত)" : "Platform Operations (RLS-Safe)"}
        title={locale === "bn" ? "অ্যাডমিন কন্ট্রোল প্যানেল" : "Platform Ops Admin Panel"}
        subtitle={
          locale === "bn"
            ? "সিস্টেম KPI, Banglalink AppLink স্বাস্থ্য, Fixie কোটা, প্ল্যান টিয়ার এবং PDPA অনুরোধ পর্যবেক্ষণ (আর্থিক লেজার অপরিবর্তনীয়)।"
            : "Monitor SaaS KPIs, Banglalink AppLink health, Fixie static-IP quota, SaaS plan tiers, and PDPA closure requests. Landlord financial ledgers remain immutable."
        }
        actions={
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === "bn" ? "রিফ্রেশ" : "Refresh"}
          </Button>
        }
      />

      {error && <AlertBanner tone="error" message={error} />}

      {/* Top Platform KPIs */}
      {totals && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-muted)]">
              <span>{locale === "bn" ? "মোট বাড়িওয়ালা" : "Total Landlords"}</span>
              <Users className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            </div>
            <p className="tabular-nums mt-2 text-2xl font-extrabold text-[var(--ink-primary)]">
              {totals.landlords}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              Free: {overview?.plan_breakdown.free ?? 0} · Pro: {overview?.plan_breakdown.pro ?? 0} ·
              Multi: {overview?.plan_breakdown.multi_building ?? 0}
            </p>
          </div>

          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-muted)]">
              <span>{locale === "bn" ? "বাড়ি ও ফ্ল্যাট" : "Buildings & Units"}</span>
              <Building2 className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            </div>
            <p className="tabular-nums mt-2 text-2xl font-extrabold text-[var(--ink-primary)]">
              {totals.units}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {totals.properties} {locale === "bn" ? "টি বাড়ি" : "properties"} · {occPct}%{" "}
              {locale === "bn" ? "ভাড়া দেওয়া" : "occupied"}
            </p>
          </div>

          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-muted)]">
              <span>{locale === "bn" ? "মোট লেনদেন ভলিউম" : "Ledger Volume"}</span>
              <Activity className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            </div>
            <p className="tabular-nums mt-2 text-2xl font-extrabold text-[#046c4e]">
              {formatBdt(totals.payments_volume_paisa, locale)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {totals.active_tenancies} {locale === "bn" ? "সক্রিয় চুক্তি" : "active leases"}
            </p>
          </div>

          <div className="surface-card rounded-xl p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-muted)]">
              <span>{locale === "bn" ? "PDPA বন্ধের অনুরোধ" : "PDPA Closure Queue"}</span>
              <AlertTriangle
                className={`h-4 w-4 ${totals.closure_requests > 0 ? "text-rose-600" : "text-[var(--ink-muted)]"}`}
                aria-hidden="true"
              />
            </div>
            <p className="tabular-nums mt-2 text-2xl font-extrabold text-[var(--ink-primary)]">
              {totals.closure_requests}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {locale === "bn" ? "৩০ দিনের কুলিং-অফ কিউ" : "30-day cooling-off queue"}
            </p>
          </div>
        </div>
      )}

      {/* Banglalink AppLink & Fixie Quota Monitor */}
      {applink && (
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                {locale === "bn"
                  ? "Banglalink AppLink ও Fixie স্ট্যাটিক-IP স্বাস্থ্য"
                  : "Banglalink AppLink & Fixie Static-IP Health"}
              </span>
            }
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={relayHealth?.ok ? "emerald" : "rose"} dot>
                  {relayHealth?.ok ? "Relay Online" : "Relay Unreachable"}
                </Badge>
                <Badge tone={relayHealth?.otp_enabled ? "emerald" : "amber"}>
                  {relayHealth?.otp_enabled ? "AppLink OTP Live" : "OTP Gated"}
                </Badge>
              </div>
            }
          />
          <CardBody className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-rail)] p-3">
                <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                  {locale === "bn" ? "এই মাসে SMS (S1000)" : "Monthly SMS (S1000)"}
                </p>
                <p className="tabular-nums mt-1 text-xl font-extrabold text-[#046c4e]">
                  {applink.sms_s1000} / {applink.sms_total}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  {smsSuccessPct}% {locale === "bn" ? "সফলতার হার" : "delivery acceptance"}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-rail)] p-3">
                <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                  {locale === "bn" ? "ব্যর্থ / প্রত্যাখ্যাত SMS" : "Failed / Rejected SMS"}
                </p>
                <p className="tabular-nums mt-1 text-xl font-extrabold text-rose-700">
                  {applink.sms_failed}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  {locale === "bn" ? "OTP কল:" : "OTP calls:"} {applink.otp_month_total}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-rail)] p-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-muted)]">
                  <span>Fixie Static-IP Quota</span>
                  <span className="tabular-nums font-mono font-bold text-[var(--ink-primary)]">
                    {totalFixieCalls}/{fixieLimit}
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      fixiePct >= 80 ? "bg-rose-600" : fixiePct >= 50 ? "bg-amber-500" : "bg-[#046c4e]"
                    }`}
                    style={{ width: `${fixiePct}%` }}
                  />
                </div>
                <p className="mt-1.5 font-mono text-[10px] text-[var(--ink-muted)]">
                  52.87.82.133 · 52.5.155.132
                </p>
              </div>
            </div>

            {Object.keys(applink.status_codes).length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-semibold text-[var(--ink-muted)]">
                  {locale === "bn" ? "স্ট্যাটাস কোড ব্রেকডাউন:" : "Status code breakdown:"}
                </span>
                {Object.entries(applink.status_codes).map(([code, count]) => (
                  <Badge key={code} tone={code === "S1000" ? "emerald" : "rose"}>
                    {code}: {count}
                  </Badge>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Paid 30-Day Subscription Renewal Payment Verification Queue */}
      {renewalRequests.length > 0 && (
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
                {locale === "bn"
                  ? "পেইড ৩০ দিনের রিনিউয়াল যাচাই তালিকা"
                  : "Paid 30-Day Renewal Verification Queue"}
                <Badge tone={renewalRequests.some((r) => r.status === "pending") ? "amber" : "emerald"}>
                  {renewalRequests.filter((r) => r.status === "pending").length} pending
                </Badge>
              </span>
            }
          />
          <CardBody className="p-0">
            <div className="divide-y divide-[var(--border-subtle)]">
              {renewalRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[var(--ink-primary)]">
                        {req.landlord_name}
                      </p>
                      <Badge
                        tone={
                          req.status === "approved"
                            ? "emerald"
                            : req.status === "rejected"
                              ? "rose"
                              : "amber"
                        }
                      >
                        {req.status}
                      </Badge>
                      <Badge tone="blue">
                        {req.plan_tier === "pro" ? "Pro 30d" : "Multi 30d"} ·{" "}
                        {formatBdt(req.amount_paisa, locale)}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                      {req.payment_method.toUpperCase()} TrxID: <strong>{req.reference_no}</strong> ·{" "}
                      {formatDhakaDateTime(req.created_at, locale)}
                    </p>
                  </div>

                  {req.status === "pending" && overview?.admin_role === "super_admin" && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="primary"
                        size="sm"
                        loading={reviewingReqId === req.id}
                        onClick={() => void handleReviewRenewal(req.id, "approve")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve (+{req.duration_days}d)
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={reviewingReqId === req.id}
                        onClick={() => void handleReviewRenewal(req.id, "reject")}
                      >
                        <XCircle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Marketplace Featured Boost Verification Queue */}
      {boostRequests.length > 0 && (
        <Card>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                {locale === "bn"
                  ? "মার্কেটপ্লেস ফিচার্ড বুস্ট যাচাই তালিকা"
                  : "Marketplace Featured Boost Queue"}
                <Badge tone={boostRequests.some((b) => b.status === "pending") ? "amber" : "emerald"}>
                  {boostRequests.filter((b) => b.status === "pending").length} pending
                </Badge>
              </span>
            }
          />
          <CardBody className="p-0">
            <div className="divide-y divide-[var(--border-subtle)]">
              {boostRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[var(--ink-primary)]">
                        {req.property_name} — Unit {req.unit_code}
                      </p>
                      <Badge
                        tone={
                          req.status === "approved"
                            ? "emerald"
                            : req.status === "rejected"
                              ? "rose"
                              : "amber"
                        }
                      >
                        {req.status}
                      </Badge>
                      <Badge tone="blue">
                        {req.package_code} · {formatBdt(req.amount_paisa, locale)}
                      </Badge>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                      {req.landlord_name} · {req.payment_method.toUpperCase()} TrxID:{" "}
                      <strong>{req.reference_no}</strong> · {formatDhakaDateTime(req.created_at, locale)}
                    </p>
                  </div>

                  {req.status === "pending" && overview?.admin_role === "super_admin" && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="primary"
                        size="sm"
                        loading={reviewingBoostId === req.id}
                        onClick={() => void handleReviewBoost(req.id, "approve")}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Feature (+{req.duration_days}d)
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={reviewingBoostId === req.id}
                        onClick={() => void handleReviewBoost(req.id, "reject")}
                      >
                        <XCircle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Landlord Directory & Plan Tier Management */}
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Crown className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
              {locale === "bn"
                ? "বাড়িওয়ালা তালিকা ও SaaS প্ল্যান পরিচালনা"
                : "Landlord Directory & SaaS Plan Tiers"}
            </span>
          }
          action={
            <Button
              variant={filterClosureOnly ? "primary" : "secondary"}
              size="sm"
              onClick={() => setFilterClosureOnly((v) => !v)}
            >
              {filterClosureOnly
                ? locale === "bn"
                  ? "সবাইকে দেখান"
                  : "Show All"
                : locale === "bn"
                  ? `PDPA অনুরোধ (${totals?.closure_requests ?? 0})`
                  : `PDPA Queue (${totals?.closure_requests ?? 0})`}
            </Button>
          }
        />
        <CardBody className="p-0">
          {visibleLandlords.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs font-semibold text-[var(--ink-muted)]">
              <CheckCircle2 className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
              {filterClosureOnly
                ? locale === "bn"
                  ? "কোনো পেন্ডিং PDPA বন্ধের অনুরোধ নেই।"
                  : "No pending PDPA account closure requests."
                : locale === "bn"
                  ? "কোনো বাড়িওয়ালা পাওয়া যায়নি।"
                  : "No landlords found."}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {visibleLandlords.map((ll) => (
                <div
                  key={ll.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[var(--ink-primary)]">{ll.full_name}</p>
                      <Badge tone={ll.plan_tier === "free" ? "neutral" : "emerald"}>
                        {locale === "bn" ? PLAN_LABELS[ll.plan_tier].bn : PLAN_LABELS[ll.plan_tier].en}{" "}
                        ({PLAN_LABELS[ll.plan_tier].price})
                      </Badge>
                      {ll.phone_verified_at && (
                        <Badge tone="blue">
                          <ShieldCheck className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                          OTP ✓
                        </Badge>
                      )}
                      {ll.nid_status && ll.nid_status !== "unverified" && (
                        <Badge tone="emerald">NID ✓</Badge>
                      )}
                      {ll.plan_tier !== "free" && ll.subscription_expires_at && (() => {
                        const diffDays = Math.ceil(
                          (Date.parse(ll.subscription_expires_at) - Date.now()) /
                            (24 * 60 * 60 * 1000)
                        );
                        return (
                          <Badge tone={diffDays <= 0 ? "rose" : diffDays <= 5 ? "amber" : "neutral"}>
                            {diffDays <= 0 ? "Expired" : `${diffDays}d left`}
                          </Badge>
                        );
                      })()}
                      {ll.account_status === "closure_requested" && (
                        <Badge tone="rose">
                          {locale === "bn" ? "বন্ধের অনুরোধ" : "Closure Requested"}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      {ll.property_count} {locale === "bn" ? "বাড়ি" : "buildings"} · {ll.unit_count}{" "}
                      {locale === "bn" ? "ফ্ল্যাট" : "units"} · {ll.sms_sent_count} SMS ·{" "}
                      {formatDhakaDateTime(ll.created_at, locale)}
                    </p>
                  </div>

                  {overview?.admin_role === "super_admin" && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["free", "pro", "multi_building"] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          disabled={updatingId === ll.id || ll.plan_tier === tier}
                          onClick={() => void handlePlanChange(ll.id, tier)}
                          className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:cursor-default ${
                            ll.plan_tier === tier
                              ? "border-[#046c4e] bg-[#046c4e] text-white"
                              : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[#046c4e] hover:text-[#046c4e]"
                          }`}
                        >
                          {tier === "free" ? "Free" : tier === "pro" ? "Pro ৳350" : "Multi ৳1.2k"}
                        </button>
                      ))}
                      {ll.plan_tier !== "free" && (
                        <button
                          type="button"
                          disabled={updatingId === ll.id}
                          onClick={() => void handlePlanChange(ll.id, ll.plan_tier)}
                          className="cursor-pointer rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-[#046c4e] hover:bg-emerald-100 disabled:opacity-50"
                        >
                          +30d Renew
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
