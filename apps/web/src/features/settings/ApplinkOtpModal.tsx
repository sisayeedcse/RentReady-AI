import { isBanglalinkPrefix, normalizeBdPhone } from "@rentready/shared/phone";
import { CheckCircle2, Phone, Send, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";

export function ApplinkOtpModal({
  open,
  accessToken,
  locale,
  initialPhone,
  isPostSignup = false,
  onClose,
  onVerified
}: {
  open: boolean;
  accessToken: string;
  locale: Locale;
  initialPhone: string;
  isPostSignup?: boolean;
  onClose: () => void;
  onVerified: (result: { phoneE164: string; verifiedAt: string; welcomeSmsStatus?: string | null }) => void;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const [referenceNo, setReferenceNo] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifiedState, setVerifiedState] = useState<{
    statusCode: string;
    welcomeSmsStatus: string | null;
    welcomeSmsRequestId: string | null;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhone(initialPhone);
    setReferenceNo(null);
    setOtpCode("");
    setError(null);
    setVerifiedState(null);
  }, [open, initialPhone]);

  const normalizedCheck = (() => {
    try {
      const e164 = normalizeBdPhone(phone.trim());
      return { valid: true, e164, isBl: isBanglalinkPrefix(e164) };
    } catch {
      return { valid: false, e164: "", isBl: false };
    }
  })();

  async function handleRequestOtp() {
    if (!normalizedCheck.valid || !normalizedCheck.isBl) {
      setError(
        locale === "bn"
          ? "Banglalink AppLink OTP-এর জন্য একটি সঠিক 019 অথবা 014 নম্বর দিন।"
          : "Please enter a valid Banglalink number (019 or 014) for AppLink OTP."
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        reference_no: string | null;
        status_code?: string;
      }>("/api/auth/otp/request", accessToken, {
        method: "POST",
        body: JSON.stringify({ phone: normalizedCheck.e164 })
      });
      if (!res.reference_no) {
        throw new Error("AppLink did not return an OTP reference number.");
      }
      setReferenceNo(res.reference_no);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "";
      if (/E1351|already registered/i.test(rawMsg)) {
        setError(
          locale === "bn"
            ? "এই বাংলালিংক নম্বরটি ইতিমধ্যেই AppLink SMS তালিকায় নিবন্ধিত আছে (E1351)।"
            : "This Banglalink number is already registered on the AppLink SMS list (E1351)."
        );
      } else {
        setError(toFriendlyError(err, locale));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!referenceNo || !/^\d{4,8}$/.test(otpCode.trim())) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        status_code: string;
        phone_verified_at: string;
        welcome_sms_status_code?: string | null;
        welcome_sms_request_id?: string | null;
      }>("/api/auth/otp/verify", accessToken, {
        method: "POST",
        body: JSON.stringify({
          reference_no: referenceNo,
          otp: otpCode.trim(),
          phone: normalizedCheck.e164
        })
      });

      setVerifiedState({
        statusCode: res.status_code ?? "S1000",
        welcomeSmsStatus: res.welcome_sms_status_code ?? null,
        welcomeSmsRequestId: res.welcome_sms_request_id ?? null
      });
      onVerified({
        phoneE164: normalizedCheck.e164,
        verifiedAt: res.phone_verified_at,
        welcomeSmsStatus: res.welcome_sms_status_code
      });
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
      titleId="applink-account-otp-title"
      maxWidth="max-w-md"
      closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
      title={
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
          {locale === "bn"
            ? "Banglalink AppLink OTP যাচাইকরণ"
            : "Banglalink AppLink OTP Activation"}
        </span>
      }
      subtitle={
        isPostSignup
          ? locale === "bn"
            ? "আপনার অ্যাকাউন্ট তৈরি হয়েছে! SMS সুবিধা চালু করতে বাংলালিংক OTP নিশ্চিত করুন।"
            : "Account created! Confirm your Banglalink number via live AppLink OTP to activate SMS."
          : locale === "bn"
            ? "আপনার বাংলালিংক মোবাইল নম্বর যাচাই করে SMS অ্যালার্ট সক্রিয় করুন।"
            : "Verify your Banglalink number to activate your account on our AppLink SMS list."
      }
    >
      {verifiedState ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#046c4e]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-extrabold">
                {locale === "bn"
                  ? "অ্যাকাউন্ট ও Banglalink SMS সক্রিয় হয়েছে!"
                  : "Account & Banglalink SMS Activated!"}
              </p>
              <p className="text-xs text-emerald-900">
                {locale === "bn"
                  ? `${normalizedCheck.e164} সফলভাবে AppLink OTP (${verifiedState.statusCode}) দ্বারা যাচাই হয়েছে।`
                  : `${normalizedCheck.e164} verified via live Banglalink AppLink OTP (${verifiedState.statusCode}).`}
              </p>
              {verifiedState.welcomeSmsStatus === "S1000" && (
                <p className="font-mono text-[11px] font-semibold text-[#046c4e]">
                  Welcome SMS: S1000
                  {verifiedState.welcomeSmsRequestId ? ` · Ref ${verifiedState.welcomeSmsRequestId}` : ""}
                </p>
              )}
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="primary" onClick={onClose}>
              {locale === "bn" ? "ড্যাশবোর্ডে যান" : "Continue to Dashboard"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-emerald-950">
              {locale === "bn" ? "অপারেটর স্ট্যাটাস" : "Operator Status"}
            </span>
            <Badge tone={normalizedCheck.isBl ? "emerald" : "amber"}>
              {normalizedCheck.isBl
                ? locale === "bn"
                  ? "বাংলালিংক (AppLink প্রস্তুত)"
                  : "Banglalink (AppLink Ready)"
                : locale === "bn"
                  ? "019 বা 014 নম্বর দিন"
                  : "Enter 019 or 014 number"}
            </Badge>
          </div>

          <Field
            id="applink-otp-phone"
            label={locale === "bn" ? "বাংলালিংক মোবাইল নম্বর" : "Banglalink Mobile Number"}
            required
          >
            <Input
              id="applink-otp-phone"
              type="tel"
              disabled={Boolean(referenceNo)}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="019XXXXXXXX"
              className="tabular-nums font-mono"
              leftIcon={<Phone className="h-4 w-4" />}
            />
          </Field>

          {error && <AlertBanner tone="error" message={error} />}

          {!referenceNo ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:underline"
              >
                {locale === "bn" ? "পরে সেটিংস থেকে করব" : "Verify later in Settings"}
              </button>
              <Button
                type="button"
                variant="primary"
                loading={busy}
                disabled={!normalizedCheck.isBl}
                onClick={() => void handleRequestOtp()}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === "bn" ? "Banglalink OTP পাঠান" : "Send AppLink OTP"}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-3">
              <AlertBanner
                tone="info"
                message={
                  locale === "bn"
                    ? `${normalizedCheck.e164} নম্বরে Banglalink AppLink থেকে OTP পাঠানো হয়েছে। ৫ মিনিটের মধ্যে কোডটি দিন।`
                    : `Banglalink AppLink sent an OTP SMS to ${normalizedCheck.e164}. Enter the PIN within 5 minutes.`
                }
              />
              <Field
                id="applink-otp-code-input"
                label={locale === "bn" ? "মোবাইলে আসা OTP কোড" : "OTP Code from Handset"}
                required
              >
                <Input
                  id="applink-otp-code-input"
                  required
                  autoFocus
                  inputMode="numeric"
                  pattern="[0-9]{4,8}"
                  maxLength={8}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="12345"
                  className="tabular-nums font-mono text-base font-bold tracking-widest"
                />
              </Field>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setReferenceNo(null);
                    setOtpCode("");
                    setError(null);
                  }}
                >
                  {locale === "bn" ? "নম্বর বদলান / আবার পাঠান" : "Change / Resend"}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={busy}
                  disabled={otpCode.trim().length < 4}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === "bn" ? "যাচাই ও SMS সক্রিয় করুন" : "Verify & Activate SMS"}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}
