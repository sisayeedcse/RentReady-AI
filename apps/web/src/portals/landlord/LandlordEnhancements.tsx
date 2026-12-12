import { formatBdt } from "@rentready/shared/money";
import { isBanglalinkPrefix } from "@rentready/shared/phone";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Megaphone,
  Pin,
  Plus,
  Printer,
  Send,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  XCircle
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Field, Input, Select, Textarea } from "../../components/ui/Input";
import { AlertBanner, EmptyState } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { formatDhakaDateTime } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";

/**
 * 1. Interactive 4-Step Setup Checklist (Beats KRTaker's empty-state UX with warm Padma Teal clarity)
 */
export function OnboardingChecklistCard({
  locale,
  hasProperties,
  hasUnits,
  hasTenants,
  hasPayments,
  onGoProperties,
  onGoTenants,
  onGoVoice
}: {
  locale: Locale;
  hasProperties: boolean;
  hasUnits: boolean;
  hasTenants: boolean;
  hasPayments: boolean;
  onGoProperties: () => void;
  onGoTenants: () => void;
  onGoVoice: () => void;
}) {
  const steps = [
    {
      done: hasProperties,
      title: locale === "bn" ? "১. আপনার প্রথম বাড়ি / ভবন যোগ করুন" : "1. Add your first building / property",
      desc:
        locale === "bn"
          ? "বাড়ির নাম, এলাকা ও কেয়ারটেকারের তথ্য দিন"
          : "Add building name, area, and optional caretaker contact",
      action: onGoProperties,
      cta: locale === "bn" ? "বাড়ি যোগ করুন" : "Add Property"
    },
    {
      done: hasUnits,
      title: locale === "bn" ? "২. ফ্ল্যাট বা ইউনিট তৈরি করুন" : "2. Add your flats or dorm seats",
      desc:
        locale === "bn"
          ? "ফ্ল্যাট কোড, মাসিক ভাড়া ও খালি থাকলে মার্কেটপ্লেসে দিন"
          : "Set unit code, monthly rent, and optionally publish vacant flats",
      action: onGoProperties,
      cta: locale === "bn" ? "ফ্ল্যাট যোগ করুন" : "Add Unit"
    },
    {
      done: hasTenants,
      title: locale === "bn" ? "৩. ভাড়াটিয়া যোগ করুন ও পোর্টাল কোড দিন" : "3. Add a tenant & share 6-char Portal Code",
      desc:
        locale === "bn"
          ? "স্বয়ংক্রিয় ইনভাইট কোড তৈরি হবে — ভাড়াটিয়া নিজের পোর্টালে যুক্ত হতে পারবেন"
          : "An automatic 6-char invite code lets your tenant open their own Tenant Portal",
      action: onGoTenants,
      cta: locale === "bn" ? "ভাড়াটিয়া যোগ করুন" : "Add Tenant"
    },
    {
      done: hasPayments,
      title: locale === "bn" ? "৪. প্রথম ভাড়া রেকর্ড করুন (বাংলা ভয়েস বা ক্লিকে)" : "4. Collect your first rent (Voice or Tap)",
      desc:
        locale === "bn"
          ? "মুখে বলুন বা ট্যাপ করুন এবং নিশ্চিতকৃত Banglalink AppLink SMS রসিদ পাঠান"
          : "Speak in Bangla or record manually and send a verified Banglalink SMS receipt",
      action: onGoVoice,
      cta: locale === "bn" ? "ভয়েস চালু করুন" : "Try Voice AI"
    }
  ];

  const completed = steps.filter((s) => s.done).length;
  if (completed >= 4) return null;

  const pct = Math.round((completed / 4) * 100);

  return (
    <Card className="overflow-hidden border-teal-200/80">
      <div className="bg-gradient-to-r from-[#0b4f4a] via-[#0f766e] to-[#0d6e66] px-5 py-4 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-amber-300 uppercase">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "দ্রুত সেটআপ গাইড" : "Quick Setup Guide"}
            </p>
            <h2 className="mt-0.5 text-base font-extrabold">
              {locale === "bn"
                ? `আপনার ডিজিটাল খাতা চালু করুন (${completed}/৪ সম্পন্ন)`
                : `Launch your digital rent ledger (${completed}/4 complete)`}
            </h2>
          </div>
          <span className="tabular-nums rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold">
            {pct}%
          </span>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-500"
            style={{ width: `${Math.max(8, pct)}%` }}
          />
        </div>
      </div>

      <CardBody className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {steps.map((step) => (
          <div
            key={step.title}
            className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 transition-all ${
              step.done
                ? "border-emerald-200/80 bg-emerald-50/40"
                : "border-[var(--border-default)] bg-[var(--bg-surface)]"
            }`}
          >
            <div className="min-w-0 flex-1">
              <p
                className={`flex items-center gap-1.5 text-xs font-extrabold ${
                  step.done ? "text-emerald-800 line-through" : "text-[var(--ink-primary)]"
                }`}
              >
                {step.done && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                <span>{step.title}</span>
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                {step.desc}
              </p>
            </div>
            {!step.done && (
              <Button size="sm" variant="subtle" onClick={step.action}>
                {step.cta}
              </Button>
            )}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

/**
 * 2. Landlord Verification Queue for Tenant-Submitted Payment Claims (bKash / Nagad TrxID)
 *    Approving executes atomic record_payment_atomic + optional Banglalink AppLink S1000 SMS!
 */
interface LandlordClaimItem {
  id: string;
  tenancy_id: string;
  amount_paisa: number;
  payment_method: string;
  reference_no: string;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  duplicate_trx_warning?: boolean;
  tenants?: { full_name?: string; phone_e164?: string } | null;
  tenancies?: {
    units?: { unit_code?: string; properties?: { name?: string } | null } | null;
  } | null;
}

export function TenantClaimsQueueCard({
  accessToken,
  locale,
  onToast,
  onApproved
}: {
  accessToken: string;
  locale: Locale;
  onToast: (msg: string) => void;
  onApproved?: () => void;
}) {
  const [claims, setClaims] = useState<LandlordClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sendSmsMap, setSendSmsMap] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: LandlordClaimItem[] }>("/api/payment-claims", accessToken);
      setClaims(res.data ?? []);
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale]);

  useEffect(() => {
    void loadClaims();
  }, [loadClaims]);

  const pendingClaims = claims.filter((c) => c.status === "pending");

  async function handleReview(claim: LandlordClaimItem, decision: "approve" | "reject") {
    const tenantPhone = claim.tenants?.phone_e164 ?? "";
    const isBl = Boolean(tenantPhone) && isBanglalinkPrefix(tenantPhone);
    const shouldSendSms =
      decision === "approve" ? (sendSmsMap[claim.id] ?? isBl) : false;

    setBusyId(claim.id);
    try {
      const res = await apiFetch<{
        ok: boolean;
        receipt_sms?: { ok?: boolean; status_code?: string; skipped_reason?: string } | null;
      }>(`/api/payment-claims/${claim.id}/review`, accessToken, {
        method: "POST",
        body: JSON.stringify({
          decision,
          send_receipt_sms: shouldSendSms,
          receipt_sms_language: locale
        })
      });

      if (decision === "approve") {
        const smsNote = res.receipt_sms?.ok
          ? locale === "bn"
            ? " + Banglalink AppLink SMS (S1000) পাঠানো হয়েছে!"
            : " + Banglalink AppLink SMS (S1000) sent!"
          : "";
        onToast(
          (locale === "bn"
            ? "পেমেন্ট অনুমোদিত ও লেজারে যুক্ত হয়েছে!"
            : "Payment verified & recorded in ledger!") + smsNote
        );
        onApproved?.();
      } else {
        onToast(
          locale === "bn" ? "পেমেন্ট প্রুফ বাতিল করা হয়েছে।" : "Payment claim rejected."
        );
      }
      await loadClaims();
    } catch (err) {
      onToast(toFriendlyError(err, locale));
    } finally {
      setBusyId(null);
    }
  }

  if (loading || (pendingClaims.length === 0 && !error)) return null;

  return (
    <Card className="border-amber-300/80 bg-amber-50/35">
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2 text-amber-950">
            <Wallet className="h-4 w-4 text-amber-600" aria-hidden="true" />
            {locale === "bn"
              ? `ভাড়াটিয়ার জমা দেওয়া পেমেন্ট প্রুফ (${pendingClaims.length}টি অপেক্ষমাণ)`
              : `Tenant Payment Proofs Awaiting Verification (${pendingClaims.length})`}
          </span>
        }
        subtitle={
          locale === "bn"
            ? "TrxID মিলিয়ে ১ ক্লিকে অনুমোদন করুন — লেজার আপডেট ও AppLink SMS রসিদ স্বয়ংক্রিয়ভাবে যাবে"
            : "Verify TrxID & approve in 1 tap — updates ledger atomically and sends AppLink SMS receipt"
        }
      />
      <CardBody className="space-y-3">
        {error && <AlertBanner tone="error" message={error} />}
        {pendingClaims.map((claim) => {
          const tenantName = claim.tenants?.full_name ?? "Tenant";
          const tenantPhone = claim.tenants?.phone_e164 ?? "";
          const unitCode = claim.tenancies?.units?.unit_code ?? "-";
          const propName = claim.tenancies?.units?.properties?.name ?? "";
          const isBl = Boolean(tenantPhone) && isBanglalinkPrefix(tenantPhone);
          const smsChecked = sendSmsMap[claim.id] ?? isBl;

          return (
            <div
              key={claim.id}
              className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                      {tenantName} · {unitCode}
                    </p>
                    <Badge tone="blue">{claim.payment_method.toUpperCase()}</Badge>
                    {claim.duplicate_trx_warning && (
                      <Badge tone="rose">
                        <AlertTriangle className="mr-0.5 inline h-3 w-3" />
                        {locale === "bn" ? "ডুপ্লিকেট TrxID সতর্কতা!" : "Duplicate TrxID Alert!"}
                      </Badge>
                    )}
                  </div>
                  <p className="tabular-nums text-xs font-bold text-[#0f766e]">
                    {formatBdt(claim.amount_paisa)} · TrxID: {claim.reference_no}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    {propName ? `${propName} · ` : ""}
                    {formatDhakaDateTime(claim.created_at, locale)}
                    {claim.note ? ` · "${claim.note}"` : ""}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  {isBl && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-[var(--ink-secondary)]">
                      <input
                        type="checkbox"
                        checked={smsChecked}
                        onChange={(e) =>
                          setSendSmsMap((prev) => ({ ...prev, [claim.id]: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 accent-[#0f766e]"
                      />
                      <Send className="h-3 w-3 text-[#0f766e]" aria-hidden="true" />
                      {locale === "bn" ? "AppLink SMS রসিদ পাঠান" : "Send AppLink SMS Receipt"}
                    </label>
                  )}
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === claim.id}
                      onClick={() => void handleReview(claim, "reject")}
                    >
                      <XCircle className="h-3.5 w-3.5 text-rose-600" />
                      {locale === "bn" ? "বাতিল" : "Reject"}
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busyId === claim.id}
                      onClick={() => void handleReview(claim, "approve")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {locale === "bn" ? "অনুমোদন করুন" : "Approve & Record"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </CardBody>
    </Card>
  );
}

/**
 * 3. Building Notice Board Panel (Landlord posts announcements synced live to linked Tenants' Portals)
 */
interface LandlordNoticeItem {
  id: string;
  property_id: string;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
  properties?: { name?: string } | null;
}

export function BuildingNoticesPanel({
  accessToken,
  locale,
  properties,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  properties: Array<{ id: string; name: string }>;
  onToast: (msg: string) => void;
}) {
  const [notices, setNotices] = useState<LandlordNoticeItem[]>([]);
  const [propertyId, setPropertyId] = useState(properties[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!propertyId && properties[0]?.id) {
      setPropertyId(properties[0].id);
    }
  }, [properties, propertyId]);

  const loadNotices = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: LandlordNoticeItem[] }>("/api/notices", accessToken);
      setNotices(res.data ?? []);
    } catch {
      // Ignore if unmigrated
    }
  }, [accessToken]);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  async function handleCreateNotice(e: React.FormEvent) {
    e.preventDefault();
    if (!propertyId || title.trim().length < 2 || body.trim().length < 2) return;
    setSubmitting(true);
    try {
      await apiFetch("/api/notices", accessToken, {
        method: "POST",
        body: JSON.stringify({
          property_id: propertyId,
          title: title.trim(),
          body: body.trim(),
          is_pinned: isPinned
        })
      });
      setTitle("");
      setBody("");
      setIsPinned(false);
      onToast(
        locale === "bn"
          ? "নোটিশ প্রকাশিত হয়েছে — সকল ভাড়াটিয়া তাদের পোর্টালে দেখতে পাবেন!"
          : "Notice posted — visible immediately inside linked Tenant Portals!"
      );
      await loadNotices();
    } catch (err) {
      onToast(toFriendlyError(err, locale));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/notices/${id}`, accessToken, { method: "DELETE" });
      onToast(locale === "bn" ? "নোটিশ মুছে ফেলা হয়েছে।" : "Notice removed.");
      await loadNotices();
    } catch (err) {
      onToast(toFriendlyError(err, locale));
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <Card className="lg:col-span-5">
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-[#0f766e]" aria-hidden="true" />
              {locale === "bn" ? "নতুন ভবন নোটিশ প্রকাশ করুন" : "Post Building Notice"}
            </span>
          }
          subtitle={
            locale === "bn"
              ? "পানির ট্যাংক পরিষ্কার, লিফট মেরামত বা ঈদের নোটিশ সব ভাড়াটিয়াকে জানান"
              : "Broadcast announcements directly to every linked tenant of that building"
          }
        />
        <CardBody>
          {properties.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">
              {locale === "bn"
                ? "নোটিশ দিতে প্রথমে একটি বাড়ি/ভবন যোগ করুন।"
                : "Add a building first before posting notices."}
            </p>
          ) : (
            <form onSubmit={handleCreateNotice} className="space-y-3.5">
              <Field id="notice-prop" label={locale === "bn" ? "ভবন নির্বাচন করুন" : "Building"} required>
                <Select
                  id="notice-prop"
                  value={propertyId}
                  onChange={(e) => setPropertyId(e.target.value)}
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="notice-title" label={locale === "bn" ? "শিরোনাম" : "Title"} required>
                <Input
                  id="notice-title"
                  required
                  minLength={2}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    locale === "bn" ? "যেমন: আগামী শুক্রবার পানির ট্যাংক পরিষ্কার" : "e.g. Water tank cleaning on Friday"
                  }
                />
              </Field>
              <Field id="notice-body" label={locale === "bn" ? "বিস্তারিত বার্তা" : "Message"} required>
                <Textarea
                  id="notice-body"
                  rows={3}
                  required
                  minLength={2}
                  maxLength={1500}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={
                    locale === "bn"
                      ? "সকাল ১০টা থেকে দুপুর ১টা পর্যন্ত পানি সরবরাহ বন্ধ থাকবে..."
                      : "Water supply will pause from 10 AM to 1 PM..."
                  }
                />
              </Field>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-[var(--ink-secondary)]">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="h-4 w-4 accent-[#0f766e]"
                />
                <Pin className="h-3.5 w-3.5 text-amber-600" />
                {locale === "bn" ? "শীর্ষে পিন করে রাখুন (জরুরি)" : "Pin to top of Tenant Home"}
              </label>
              <Button type="submit" variant="primary" loading={submitting} className="w-full">
                <Plus className="h-4 w-4" />
                {locale === "bn" ? "নোটিশ প্রকাশ করুন" : "Publish Notice"}
              </Button>
            </form>
          )}
        </CardBody>
      </Card>

      <Card className="lg:col-span-7">
        <CardHeader
          title={locale === "bn" ? "প্রকাশিত নোটিশসমূহ" : "Published Building Notices"}
        />
        <CardBody className="space-y-3">
          {notices.length === 0 ? (
            <EmptyState
              icon={<Megaphone className="h-6 w-6" />}
              title={locale === "bn" ? "কোনো নোটিশ প্রকাশিত হয়নি" : "No notices published yet"}
              description={
                locale === "bn"
                  ? "বাম পাশের ফর্ম থেকে ভবনের প্রথম নোটিশ প্রকাশ করুন।"
                  : "Post your first building notice from the form on the left."
              }
            />
          ) : (
            notices.map((n) => (
              <div
                key={n.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/40 p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-extrabold text-[var(--ink-primary)]">{n.title}</p>
                    {n.is_pinned && <Badge tone="amber">{locale === "bn" ? "জরুরি" : "Pinned"}</Badge>}
                    {n.properties?.name && (
                      <Badge tone="neutral">
                        <Building2 className="mr-1 inline h-3 w-3" />
                        {n.properties.name}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)] whitespace-pre-line">
                    {n.body}
                  </p>
                  <p className="mt-2 text-[11px] text-[var(--ink-muted)]">
                    {formatDhakaDateTime(n.created_at, locale)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(n.id)}
                  aria-label="Delete notice"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}

/**
 * 4. 1-Click Printable DMP (Dhaka Metropolitan Police) Tenant Information Form (PDPA-Safe: Zero Raw NID Stored!)
 */
export function openDmpThanaFormPrint(params: {
  tenantName: string;
  tenantPhone: string;
  tenantEmail?: string | null;
  nidLast4?: string | null;
  propertyName?: string;
  propertyAddress?: string;
  unitCode?: string;
  monthlyRentPaisa?: number;
  startDate?: string;
  landlordName?: string;
}) {
  const esc = (v?: string | null) =>
    (v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const rentStr = params.monthlyRentPaisa ? formatBdt(params.monthlyRentPaisa) : "________________";

  const html = `<!doctype html>
<html lang="bn">
<head>
<meta charset="utf-8" />
<title>DMP Tenant Information Form — ${esc(params.tenantName)}</title>
<style>
  body { font-family: "Hind Siliguri", Arial, sans-serif; color: #111827; margin: 28px; line-height: 1.5; }
  .box { border: 2px solid #0f766e; border-radius: 8px; padding: 20px 24px; max-width: 760px; margin: 0 auto; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 16px; }
  .photo { width: 105px; height: 125px; border: 1.5px dashed #64748b; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 11px; color: #475569; }
  h1 { margin: 0; font-size: 18px; color: #0f766e; }
  h2 { margin: 2px 0 0; font-size: 13px; font-weight: 600; color: #334155; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
  td { border: 1px solid #cbd5e1; padding: 7px 10px; vertical-align: top; }
  td.lbl { width: 34%; font-weight: 700; background: #f8fafc; }
  .note { margin-top: 14px; font-size: 11px; color: #475569; background: #f0fdfa; border: 1px solid #99f6e4; padding: 8px 10px; border-radius: 6px; }
  .sigs { display: flex; justify-content: space-between; margin-top: 42px; font-size: 12px; }
  .sig-line { border-top: 1px solid #0f172a; padding-top: 4px; width: 210px; text-align: center; }
  @media print { body { margin: 0; } .no-print { display: none; } }
</style>
</head>
<body>
  <div class="box">
    <div class="header">
      <div>
        <h1>ভাড়াটিয়া নিবন্ধন ফরম / DMP Tenant Information Form</h1>
        <h2>ঢাকা মেট্রোপলিটন পুলিশ (থানা জমা দেওয়ার জন্য প্রস্তুতকৃত) · RentReady AI</h2>
      </div>
      <div class="photo">পাসপোর্ট সাইজ ছবি<br/>(Attach Photo)</div>
    </div>
    <table>
      <tr><td class="lbl">১. ভাড়াটিয়ার নাম (Tenant Name)</td><td><strong>${esc(params.tenantName)}</strong></td></tr>
      <tr><td class="lbl">২. মোবাইল নম্বর (Mobile)</td><td>${esc(params.tenantPhone)}</td></tr>
      <tr><td class="lbl">৩. ইমেইল (Email)</td><td>${esc(params.tenantEmail) || "—"}</td></tr>
      <tr><td class="lbl">৪. জাতীয় পরিচয়পত্র নম্বর (NID — হাতে লিখুন)</td><td>${params.nidLast4 ? `****-****-${esc(params.nidLast4)} (সম্পূর্ণ নম্বর কলমে লিখুন: ________________________)` : "____________________________________________"}</td></tr>
      <tr><td class="lbl">৫. পিতা / স্বামীর নাম ও স্থায়ী ঠিকানা</td><td>____________________________________________</td></tr>
      <tr><td class="lbl">৬. পেশা ও কর্মস্থল / শিক্ষা প্রতিষ্ঠান</td><td>____________________________________________</td></tr>
      <tr><td class="lbl">৭. ভবন ও ফ্ল্যাট (Property &amp; Flat)</td><td>${esc(params.propertyName) || "—"} · ফ্ল্যাট ${esc(params.unitCode) || "—"}</td></tr>
      <tr><td class="lbl">৮. বাসার ঠিকানা (Address)</td><td>${esc(params.propertyAddress) || "—"}</td></tr>
      <tr><td class="lbl">৯. মাসিক ভাড়া ও ওঠার তারিখ</td><td>${esc(rentStr)} · তারিখ: ${esc(params.startDate) || "____________"}</td></tr>
      <tr><td class="lbl">১০. বাড়ির মালিকের নাম (Landlord)</td><td>${esc(params.landlordName) || "—"}</td></tr>
      <tr><td class="lbl">১১. জরুরি যোগাযোগ (Emergency Contact)</td><td>নাম: ___________________ · ফোন: ___________________</td></tr>
    </table>
    <div class="note">
      <strong>PDPA গোপনীয়তা নোট:</strong> RentReady AI কখনোই ভাড়াটিয়ার সম্পূর্ণ NID নম্বর বা ছবি সার্ভারে সংরক্ষণ করে না। থানায় জমা দেওয়ার আগে প্রিন্ট করা কপিতে হাতে NID নম্বর ও ছবি সংযুক্ত করুন।
    </div>
    <div class="sigs">
      <div class="sig-line">ভাড়াটিয়ার স্বাক্ষর ও তারিখ</div>
      <div class="sig-line">বাড়িওয়ালার স্বাক্ষর ও তারিখ</div>
    </div>
    <div class="no-print" style="text-align:center;margin-top:18px;">
      <button onclick="window.print()" style="background:#0f766e;color:#fff;border:none;padding:9px 18px;border-radius:8px;font-weight:700;cursor:pointer;">Print / Save as PDF</button>
    </div>
  </div>
</body>
</html>`;

  const w = window.open("", "_blank", "noopener,noreferrer,width=860,height=920");
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export function DmpPrintIcon() {
  return <Printer className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function UsersBadgeIcon() {
  return <Users className="h-3.5 w-3.5" aria-hidden="true" />;
}
