import { CheckCircle2, CreditCard, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";

export function NidVerifyModal({
  open,
  accessToken,
  locale,
  target,
  onClose,
  onVerified
}: {
  open: boolean;
  accessToken: string;
  locale: Locale;
  target: { type: "profile"; name: string } | { type: "tenant"; tenantId: string; name: string };
  onClose: () => void;
  onVerified: (result: { nid_status: string; nid_last4: string; nid_verified_at: string }) => void;
}) {
  const [nidNumber, setNidNumber] = useState("");
  const [dob, setDob] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successLast4, setSuccessLast4] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNidNumber("");
    setDob("");
    setError(null);
    setSuccessLast4(null);
  }, [open]);

  const cleanedDigits = nidNumber.replace(/\D/g, "");
  const isValidLength =
    cleanedDigits.length === 10 || cleanedDigits.length === 13 || cleanedDigits.length === 17;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidLength) {
      setError(
        locale === "bn"
          ? "সঠিক ১০, ১৩ অথবা ১৭ সংখ্যার বাংলাদেশ NID নম্বর দিন।"
          : "Enter a valid 10, 13, or 17-digit Bangladesh NID number."
      );
      return;
    }
    if (!dob) {
      setError(
        locale === "bn" ? "জন্ম তারিখ নির্বাচন করুন।" : "Please select a valid Date of Birth."
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const endpoint =
        target.type === "profile"
          ? "/api/profile/verify-nid"
          : `/api/tenants/${target.tenantId}/verify-nid`;

      const res = await apiFetch<{
        ok: boolean;
        nid_status?: string;
        nid_last4?: string;
        nid_verified_at?: string;
        data?: { nid_status: string; nid_last4: string; nid_verified_at: string };
      }>(endpoint, accessToken, {
        method: "POST",
        body: JSON.stringify({
          nid_number: cleanedDigits,
          date_of_birth: dob
        })
      });

      const status = res.nid_status ?? res.data?.nid_status ?? "verified_hashed";
      const last4 = res.nid_last4 ?? res.data?.nid_last4 ?? cleanedDigits.slice(-4);
      const verifiedAt = res.nid_verified_at ?? res.data?.nid_verified_at ?? new Date().toISOString();

      setSuccessLast4(last4);
      setNidNumber(""); // Immediately wipe raw NID from client memory
      onVerified({ nid_status: status, nid_last4: last4, nid_verified_at: verifiedAt });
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
      titleId="pdpa-nid-verify-title"
      maxWidth="max-w-md"
      closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
      title={
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
          {locale === "bn" ? "PDPA সুরক্ষিত NID যাচাইকরণ" : "PDPA-Safe NID Verification"}
        </span>
      }
      subtitle={
        locale === "bn"
          ? `${target.name} — বাংলাদেশ স্মার্ট NID (১০/১৩/১৭ সংখ্যা)`
          : `${target.name} — Bangladesh Smart/Legacy NID (10, 13, or 17 digits)`
      }
    >
      {successLast4 ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#046c4e]" aria-hidden="true" />
            <div>
              <p className="text-sm font-extrabold">
                {locale === "bn" ? "NID সফলভাবে যাচাই ও হ্যাশ হয়েছে!" : "NID Verified & Privacy-Hashed!"}
              </p>
              <p className="mt-1 font-mono text-xs font-bold text-[#046c4e]">
                NID: ******{successLast4}
              </p>
              <p className="mt-1 text-xs">
                {locale === "bn"
                  ? "কোনো মূল NID নম্বর বা ছবি ডাটাবেজে সংরক্ষণ করা হয়নি (শুধুমাত্র SHA-256 হ্যাশ ও শেষ ৪ সংখ্যা)।"
                  : "Zero raw NID numbers or ID photos were stored (salted SHA-256 hash + masked last 4 only)."}
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" onClick={onClose}>
              {locale === "bn" ? "সম্পন্ন" : "Done"}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 text-xs text-emerald-950">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#046c4e]" aria-hidden="true" />
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <span className="font-bold">
                  {locale === "bn" ? "PDPA গোপনীয়তা সুরক্ষা" : "Bangladesh PDPA Privacy Shield"}
                </span>
                <Badge tone="emerald">EC / Porichoy Ready</Badge>
              </div>
              <p className="text-[11px] leading-relaxed">
                {locale === "bn"
                  ? "আমরা কখনোই আপনার আসল NID নম্বর বা কার্ডের ছবি সংরক্ষণ করি না। যাচাইয়ের পর শুধু SHA-256 হ্যাশ ও শেষ ৪ সংখ্যা সংরক্ষিত থাকে।"
                  : "We NEVER store raw NID numbers or ID card photos. Only a salted SHA-256 digest and masked last 4 digits are saved."}
              </p>
            </div>
          </div>

          <Field
            id="nid-number-input"
            label={locale === "bn" ? "জাতীয় পরিচয়পত্র (NID) নম্বর" : "National ID (NID) Number"}
            required
            hint={
              locale === "bn"
                ? "১০ সংখ্যার স্মার্ট NID অথবা ১৩/১৭ সংখ্যার পুরোনো NID"
                : "10-digit Smart NID or 13 / 17-digit Legacy NID"
            }
          >
            <Input
              id="nid-number-input"
              required
              inputMode="numeric"
              maxLength={17}
              value={nidNumber}
              onChange={(e) => setNidNumber(e.target.value.replace(/\D/g, ""))}
              placeholder="1234567890"
              className="tabular-nums font-mono tracking-wider"
              leftIcon={<CreditCard className="h-4 w-4" />}
            />
          </Field>

          <Field
            id="nid-dob-input"
            label={locale === "bn" ? "জন্ম তারিখ (NID অনুযায়ী)" : "Date of Birth (as on NID)"}
            required
          >
            <Input
              id="nid-dob-input"
              type="date"
              required
              value={dob}
              onChange={(e) => setDob(e.target.value)}
            />
          </Field>

          {error && <AlertBanner tone="error" message={error} />}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={onClose}>
              {locale === "bn" ? "বাতিল" : "Cancel"}
            </Button>
            <Button type="submit" variant="primary" loading={busy} disabled={!isValidLength || !dob}>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "NID যাচাই করুন" : "Verify NID"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
