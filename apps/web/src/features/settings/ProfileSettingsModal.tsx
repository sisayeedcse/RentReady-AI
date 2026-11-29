import { getDhakaDateString } from "@rentready/shared/date";
import { Download, Mail, Phone, Settings, ShieldCheck, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";
import { supabase } from "../../lib/supabase";
import { downloadTextFile } from "../finance/receiptExport";

export interface ProfileData {
  full_name: string;
  phone_e164: string | null;
  preferred_lang?: Locale;
}

export function ProfileSettingsModal({
  open,
  accessToken,
  locale,
  email,
  initialName,
  initialPhone,
  onClose,
  onSaved,
  onToast
}: {
  open: boolean;
  accessToken: string;
  locale: Locale;
  email: string;
  initialName: string;
  initialPhone: string;
  onClose: () => void;
  onSaved: (profile: ProfileData) => void;
  onToast?: (msg: string) => void;
}) {
  const [fullName, setFullName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFullName(initialName);
    setPhone(initialPhone);
    setError(null);
  }, [open, initialName, initialPhone]);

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
          preferred_lang: locale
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
      </div>
    </Modal>
  );
}
