import { getDhakaDateString } from "@rentready/shared/date";
import { isBanglalinkPrefix, normalizeBdPhone } from "@rentready/shared/phone";
import type { EvaluatedSubscription } from "@rentready/shared/subscription";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Mail,
  Phone,
  Send,
  Settings,
  ShieldCheck,
  User
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input, Textarea } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { formatDhakaDateTime } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";
import { supabase } from "../../lib/supabase";
import { downloadTextFile } from "../finance/receiptExport";

export interface ProfileData {
  full_name: string;
  phone_e164: string | null;
  preferred_lang?: Locale;
  account_role?: "landlord" | "tenant";
  payout_bkash?: string | null;
  payout_nagad?: string | null;
  payout_bank_details?: string | null;
  phone_verified_at?: string | null;
  plan_tier?: "free" | "pro" | "multi_building";
  subscription_started_at?: string | null;
  subscription_expires_at?: string | null;
  subscription?: EvaluatedSubscription | null;
  nid_status?: "unverified" | "verified_hashed" | "verified_ec";
  nid_last4?: string | null;
  nid_verified_at?: string | null;
  closure_requested_at?: string | null;
}

export function ProfileSettingsModal({
  open,
  accessToken,
  locale,
  email,
  initialName,
  initialPhone,
  initialPayoutBkash,
  initialPayoutNagad,
  initialPayoutBank,
  phoneVerifiedAt,
  nidStatus,
  nidLast4,
  nidVerifiedAt,
  closureRequestedAt,
  onClose,
  onSaved,
  onOpenOtpVerify,
  onOpenNidVerify,
  onClosureRequested,
  onToast
}: {
  open: boolean;
  accessToken: string;
  locale: Locale;
  email: string;
  initialName: string;
  initialPhone: string;
  initialPayoutBkash?: string | null;
  initialPayoutNagad?: string | null;
  initialPayoutBank?: string | null;
  phoneVerifiedAt?: string | null;
  nidStatus?: "unverified" | "verified_hashed" | "verified_ec";
  nidLast4?: string | null;
  nidVerifiedAt?: string | null;
  closureRequestedAt?: string | null;
  onClose: () => void;
  onSaved: (profile: ProfileData) => void;
  onOpenOtpVerify?: (phoneToVerify: string) => void;
  onOpenNidVerify?: () => void;
  onClosureRequested?: (requestedAt: string) => void;
  onToast?: (msg: string) => void;
}) {
  const [fullName, setFullName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [payoutBkash, setPayoutBkash] = useState(initialPayoutBkash ?? "");
  const [payoutNagad, setPayoutNagad] = useState(initialPayoutNagad ?? "");
  const [payoutBank, setPayoutBank] = useState(initialPayoutBank ?? "");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showClosureBox, setShowClosureBox] = useState(false);
  const [closurePhrase, setClosurePhrase] = useState("");
  const [closureReason, setClosureReason] = useState("");
  const [submittingClosure, setSubmittingClosure] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFullName(initialName);
    setPhone(initialPhone);
    setPayoutBkash(initialPayoutBkash ?? "");
    setPayoutNagad(initialPayoutNagad ?? "");
    setPayoutBank(initialPayoutBank ?? "");
    setShowClosureBox(false);
    setClosurePhrase("");
    setClosureReason("");
    setError(null);
  }, [open, initialName, initialPhone, initialPayoutBkash, initialPayoutNagad, initialPayoutBank]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedName = fullName.trim();
    if (cleanedName.length < 2) {
      setError(
        locale === "bn"
          ? "বাড়িওয়ালার পূর্ণ নাম কমপক্ষে ২ অক্ষরের হতে হবে।"
          : "Owner full name must be at least 2 characters."
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: ProfileData }>("/api/profile", accessToken, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: cleanedName,
          phone: phone.trim(),
          preferred_lang: locale,
          payout_bkash: payoutBkash.trim(),
          payout_nagad: payoutNagad.trim(),
          payout_bank_details: payoutBank.trim()
        })
      });

      // Keep Supabase Auth JWT metadata in sync with public.profiles
      if (supabase) {
        await supabase.auth.updateUser({ data: { full_name: cleanedName } }).catch(() => {});
      }

      onSaved(res.data);
      onClose();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function handleExportAccountData() {
    setExporting(true);
    setError(null);
    try {
      const payload = await apiFetch<Record<string, unknown>>("/api/account/export", accessToken);
      const filename = `RentReady-Account-Export-${getDhakaDateString()}.json`;
      downloadTextFile(filename, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
      onToast?.(
        locale === "bn"
          ? "আপনার সম্পূর্ণ অ্যাকাউন্ট ডেটা (JSON) ডাউনলোড হয়েছে!"
          : "Your complete account data export (JSON) has been downloaded!"
      );
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setExporting(false);
    }
  }

  async function handleRequestClosure(e: React.FormEvent) {
    e.preventDefault();
    if (closurePhrase.trim() !== "CLOSE MY ACCOUNT") return;
    setSubmittingClosure(true);
    setError(null);
    try {
      const res = await apiFetch<{ closure_requested_at: string }>(
        "/api/account/request-closure",
        accessToken,
        {
          method: "POST",
          body: JSON.stringify({
            confirm_phrase: "CLOSE MY ACCOUNT",
            reason: closureReason.trim() || undefined
          })
        }
      );
      onClosureRequested?.(res.closure_requested_at);
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSubmittingClosure(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="profile-settings-title"
      maxWidth="max-w-md"
      closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
      title={
        <span className="inline-flex items-center gap-2">
          <Settings className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
          {locale === "bn" ? "অ্যাকাউন্ট ও মালিকের সেটিংস" : "Owner Profile & Settings"}
        </span>
      }
      subtitle={
        locale === "bn"
          ? "বাড়ি/ফ্ল্যাট মালিকের নাম এবং যোগাযোগের তথ্য আপডেট করুন"
          : "Update the property/flat owner's display name and contact details"
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field
          id="profile-owner-name"
          label={locale === "bn" ? "বাড়ি/ফ্ল্যাট মালিকের পূর্ণ নাম" : "Flat / Property Owner Name"}
          required
          hint={
            locale === "bn"
              ? "এই নামটি ড্যাশবোর্ড এবং আপনার অ্যাকাউন্টে প্রদর্শিত হবে।"
              : "This name appears on your dashboard greeting and account menu."
          }
        >
          <Input
            id="profile-owner-name"
            type="text"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={locale === "bn" ? "যেমন: মোঃ কামাল হোসেন" : "e.g. Md. Kamal Hossain"}
            leftIcon={<User className="h-4 w-4" />}
          />
        </Field>

        <Field
          id="profile-owner-phone"
          label={locale === "bn" ? "মোবাইল নম্বর (ঐচ্ছিক)" : "Mobile Number (Optional)"}
          hint={
            locale === "bn"
              ? "বাংলাদেশি নম্বর: 01XXXXXXXXX অথবা +8801XXXXXXXXX"
              : "Bangladesh number: 01XXXXXXXXX or +8801XXXXXXXXX"
          }
        >
          <Input
            id="profile-owner-phone"
            type="tel"
            maxLength={20}
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="019XXXXXXXX"
            leftIcon={<Phone className="h-4 w-4" />}
          />
        </Field>

        <Field id="profile-owner-email" label={t(locale, "email")}>
          <Input
            id="profile-owner-email"
            type="email"
            value={email}
            disabled
            leftIcon={<Mail className="h-4 w-4" />}
          />
        </Field>

        {/* Rent Payout Numbers (Shown inside Linked Tenants' Portals for 1-tap Copy) */}
        <div className="space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
              <CreditCard className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
              {locale === "bn"
                ? "ভাড়া গ্রহণের বিকাশ / নগদ / ব্যাংক তথ্য"
                : "Rent Collection Accounts (Visible to Your Tenants)"}
            </p>
            <p className="mt-0.5 text-[11px] text-amber-900/80">
              {locale === "bn"
                ? "আপনার লিংকড ভাড়াটিয়ারা তাদের পোর্টালে এই নম্বর দেখে সহজে ভাড়া পাঠাতে পারবেন।"
                : "Your linked tenants see these numbers in their portal so they can pay you directly and submit TrxID."}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field
              id="profile-payout-bkash"
              label={locale === "bn" ? "বিকাশ নম্বর" : "bKash Number"}
            >
              <Input
                id="profile-payout-bkash"
                type="tel"
                maxLength={30}
                value={payoutBkash}
                onChange={(e) => setPayoutBkash(e.target.value)}
                placeholder="01XXXXXXXXX (Personal)"
              />
            </Field>
            <Field
              id="profile-payout-nagad"
              label={locale === "bn" ? "নগদ নম্বর" : "Nagad Number"}
            >
              <Input
                id="profile-payout-nagad"
                type="tel"
                maxLength={30}
                value={payoutNagad}
                onChange={(e) => setPayoutNagad(e.target.value)}
                placeholder="01XXXXXXXXX"
              />
            </Field>
          </div>
          <Field
            id="profile-payout-bank"
            label={locale === "bn" ? "ব্যাংক অ্যাকাউন্ট (ঐচ্ছিক)" : "Bank Details (Optional)"}
          >
            <Input
              id="profile-payout-bank"
              type="text"
              maxLength={300}
              value={payoutBank}
              onChange={(e) => setPayoutBank(e.target.value)}
              placeholder={
                locale === "bn"
                  ? "যেমন: Dutch-Bangla Bank, A/C 1234567890, Dhanmondi"
                  : "e.g. DBBL, A/C 1234567890, Dhanmondi Branch"
              }
            />
          </Field>
        </div>

        {/* Banglalink AppLink Live OTP Activation Card */}
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold text-emerald-950">
                  {locale === "bn"
                    ? "Banglalink AppLink OTP যাচাইকরণ"
                    : "Banglalink AppLink OTP Status"}
                </p>
                {phoneVerifiedAt && (
                  <Badge tone="emerald">
                    <CheckCircle2 className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                    {locale === "bn" ? "সক্রিয় ✓" : "Verified ✓"}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-emerald-900/85">
                {phoneVerifiedAt
                  ? locale === "bn"
                    ? `আপনার নম্বরটি ${formatDhakaDateTime(phoneVerifiedAt, locale)} তারিখে Banglalink AppLink OTP দ্বারা যাচাইকৃত।`
                    : `Verified via Banglalink AppLink OTP on ${formatDhakaDateTime(phoneVerifiedAt, locale)}.`
                  : locale === "bn"
                    ? "019 বা 014 বাংলালিংক নম্বর দিয়ে OTP যাচাই করে আমাদের SMS তালিকায় যুক্ত হোন।"
                    : "Verify your 019/014 Banglalink number via live AppLink OTP to activate SMS alerts."}
              </p>
            </div>
            {onOpenOtpVerify && !phoneVerifiedAt && (() => {
              let isBl = false;
              let candidate = phone.trim();
              try {
                const e164 = normalizeBdPhone(candidate);
                isBl = isBanglalinkPrefix(e164);
                candidate = e164;
              } catch {
                isBl = false;
              }
              return (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={!isBl}
                  onClick={() => onOpenOtpVerify(candidate)}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === "bn" ? "OTP পাঠান" : "Verify OTP"}
                </Button>
              );
            })()}
          </div>
        </div>

        {/* PDPA-Safe Landlord NID Verification Card */}
        <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-bold text-sky-900">
                  {locale === "bn" ? "মালিকের NID যাচাইকরণ (PDPA)" : "Landlord NID Verification (PDPA)"}
                </p>
                {nidStatus && nidStatus !== "unverified" && (
                  <Badge tone="emerald">
                    <ShieldCheck className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                    NID ✓{nidLast4 ? ` ···${nidLast4}` : ""}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                {nidStatus && nidStatus !== "unverified"
                  ? locale === "bn"
                    ? `আপনার NID (******${nidLast4 ?? ""}) নিরাপদভাবে হ্যাশ ও যাচাইকৃত${nidVerifiedAt ? ` (${formatDhakaDateTime(nidVerifiedAt, locale)})` : ""} — পাবলিক লিস্টিংয়ে ট্রাস্ট ব্যাজ দেখাবে।`
                    : `NID (******${nidLast4 ?? ""}) verified & privacy-hashed${nidVerifiedAt ? ` on ${formatDhakaDateTime(nidVerifiedAt, locale)}` : ""} — shows Trust Badge on /explore listings.`
                  : locale === "bn"
                    ? "কোনো মূল NID ছবি বা নম্বর সংরক্ষণ ছাড়াই (SHA-256 হ্যাশ) মালিক হিসেবে NID যাচাই করুন।"
                    : "Verify your Bangladesh NID (SHA-256 hashed, zero raw NID/photos stored) to unlock the Verified Owner badge."}
              </p>
            </div>
            {onOpenNidVerify && (!nidStatus || nidStatus === "unverified") && (
              <Button type="button" variant="secondary" size="sm" onClick={onOpenNidVerify}>
                <CreditCard className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                {locale === "bn" ? "NID যাচাই" : "Verify NID"}
              </Button>
            )}
          </div>
        </div>

        {error && <AlertBanner tone="error" message={error} />}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t(locale, "cancel")}
          </Button>
          <Button type="submit" loading={saving}>
            {locale === "bn" ? "পরিবর্তন সেভ করুন" : "Save Changes"}
          </Button>
        </div>
      </form>

      <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-rail)] p-3.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#046c4e]" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <p className="text-xs font-bold text-[var(--ink-primary)]">
                {locale === "bn" ? "তথ্য সুরক্ষা ও ডেটা এক্সপোর্ট (PDPA)" : "Data Portability & Privacy (PDPA)"}
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
                {locale === "bn"
                  ? "আপনার সব বাড়ি, ভাড়াটিয়া, বিল, পেমেন্ট, জামানত, খরচ ও অডিট রেকর্ডের সম্পূর্ণ JSON কপি যেকোনো সময় ডাউনলোড করতে পারেন। স্থায়ী অ্যাকাউন্ট বন্ধের অনুরোধের জন্য আমাদের সাপোর্টে যোগাযোগ করুন (আর্থিক অডিট আইন অনুযায়ী লেজার রেকর্ড সংরক্ষিত থাকে)।"
                  : "Download a complete JSON archive of all your properties, tenants, bills, payments, deposits, expenses, and audit records anytime. For permanent account closure requests, contact support (immutable financial audit records are retained per statutory rules)."}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={exporting}
              onClick={() => void handleExportAccountData()}
            >
              {!exporting && <Download className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />}
              {locale === "bn" ? "আমার সব ডেটা এক্সপোর্ট করুন (JSON)" : "Export All My Data (JSON)"}
            </Button>
          </div>
        </div>

        {/* PDPA Self-Service Account Closure Request */}
        <div className="mt-3 rounded-xl border border-rose-200/80 bg-rose-50/50 p-3.5">
          {closureRequestedAt ? (
            <div className="flex items-start gap-2 text-xs text-rose-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {locale === "bn"
                    ? "অ্যাকাউন্ট বন্ধের অনুরোধ প্রক্রিয়াধীন"
                    : "Account Closure Request Pending"}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed">
                  {locale === "bn"
                    ? `অনুরোধের সময়: ${formatDhakaDateTime(closureRequestedAt, locale)} (৩০ দিনের কুলিং-অফ পিরিয়ড)।`
                    : `Requested on ${formatDhakaDateTime(closureRequestedAt, locale)} (30-day PDPA cooling-off window).`}
                </p>
              </div>
            </div>
          ) : !showClosureBox ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <p className="font-bold text-rose-900">
                  {locale === "bn" ? "অ্যাকাউন্ট বন্ধের অনুরোধ" : "Request Account Closure"}
                </p>
                <p className="text-[11px] text-rose-800/80">
                  {locale === "bn"
                    ? "অনুরোধের আগে উপরের JSON ব্যাকআপ ডাউনলোড করে নিন।"
                    : "Export your JSON backup above before requesting closure."}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowClosureBox(true)}
                className="text-rose-700! hover:bg-rose-100!"
              >
                {locale === "bn" ? "বন্ধের অনুরোধ" : "Request Closure"}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleRequestClosure} className="space-y-3">
              <p className="text-xs font-bold text-rose-900">
                {locale === "bn"
                  ? 'নিশ্চিত করতে নিচে ইংরেজিতে "CLOSE MY ACCOUNT" লিখুন'
                  : 'Type "CLOSE MY ACCOUNT" to confirm PDPA closure request'}
              </p>
              <Input
                type="text"
                value={closurePhrase}
                onChange={(e) => setClosurePhrase(e.target.value)}
                placeholder="CLOSE MY ACCOUNT"
                className="font-mono text-xs!"
              />
              <Textarea
                rows={2}
                maxLength={500}
                value={closureReason}
                onChange={(e) => setClosureReason(e.target.value)}
                placeholder={
                  locale === "bn" ? "বন্ধ করার কারণ (ঐচ্ছিক)..." : "Optional reason for closing..."
                }
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowClosureBox(false)}
                >
                  {t(locale, "cancel")}
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  size="sm"
                  loading={submittingClosure}
                  disabled={closurePhrase.trim() !== "CLOSE MY ACCOUNT"}
                >
                  {locale === "bn" ? "অনুরোধ জমা ও লগআউট" : "Submit Closure & Sign Out"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Modal>
  );
}
