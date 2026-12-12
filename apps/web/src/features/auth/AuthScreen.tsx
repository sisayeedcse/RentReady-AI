import { isBanglalinkPrefix, normalizeBdPhone } from "@rentready/shared/phone";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Home,
  KeyRound,
  Lock,
  Mail,
  Mic,
  Phone,
  Send,
  ShieldCheck,
  User
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Input";
import { AlertBanner } from "../../components/ui/States";
import { SegmentedTabs } from "../../components/ui/Tabs";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";
import { isSupabaseConfigured, supabase } from "../../lib/supabase";
import type { LegalDocType } from "../legal/LegalPages";

function getPasswordStrength(pw: string): { score: number; labelBn: string; labelEn: string; bar: string } {
  if (!pw) return { score: 0, labelBn: "", labelEn: "", bar: "bg-slate-200" };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { score: 1, labelBn: "দুর্বল", labelEn: "Weak", bar: "bg-rose-500" };
  if (score === 2) return { score: 2, labelBn: "মাঝারি", labelEn: "Fair", bar: "bg-amber-500" };
  if (score === 3) return { score: 3, labelBn: "ভালো", labelEn: "Good", bar: "bg-emerald-500" };
  return { score: 4, labelBn: "শক্তিশালী", labelEn: "Strong", bar: "bg-[#046c4e]" };
}

export function AuthScreen({
  locale,
  onToggleLocale,
  onOpenLegal,
  onOpenExplore,
  initialPortal = "landlord",
  onSelectPortalIntent
}: {
  locale: Locale;
  onToggleLocale: () => void;
  onOpenLegal: (doc: LegalDocType) => void;
  onOpenExplore?: () => void;
  initialPortal?: "landlord" | "tenant" | "admin";
  onSelectPortalIntent?: (portal: "landlord" | "tenant" | "admin") => void;
}) {
  const [role, setRole] = useState<"landlord" | "tenant">(
    initialPortal === "tenant" ? "tenant" : "landlord"
  );
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [signupPhone, setSignupPhone] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  function switchMode(next: "signin" | "signup" | "reset") {
    setMode(next);
    setError(null);
    setNotice(null);
    setShowPassword(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || cooldownSec > 0) return;
    setError(null);
    setNotice(null);

    let normalizedSignupPhone = "";
    if (mode === "signup") {
      try {
        normalizedSignupPhone = normalizeBdPhone(signupPhone.trim());
      } catch {
        setError(
          locale === "bn"
            ? "সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 019XXXXXXXX বা +88019XXXXXXXX)।"
            : "Please enter a valid Bangladesh mobile number (e.g. 019XXXXXXXX or +88019XXXXXXXX)."
        );
        return;
      }
      if (password.length < 8) {
        setError(
          locale === "bn"
            ? "নিরাপত্তার জন্য পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।"
            : "Password must be at least 8 characters long."
        );
        return;
      }
      if (!acceptedTerms) {
        setError(
          locale === "bn"
            ? "অ্যাকাউন্ট তৈরি করতে গোপনীয়তা নীতি ও ব্যবহারের শর্তাবলিতে সম্মতি দিন।"
            : "Please agree to the Privacy Policy and Terms & Conditions to create an account."
        );
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === "reset") {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin
        });
        if (resetErr) throw resetErr;
        // Generic response prevents account enumeration
        setNotice(
          locale === "bn"
            ? "এই ইমেইলে কোনো অ্যাকাউন্ট থাকলে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। অনুগ্রহ করে ইনবক্স ও স্প্যাম ফোল্ডার দেখুন।"
            : "If an account exists for this email, a password reset link has been sent. Please check your inbox."
        );
        return;
      }

      if (mode === "signup") {
        const isBlSignup = isBanglalinkPrefix(normalizedSignupPhone);
        onSelectPortalIntent?.(role);
        try {
          window.sessionStorage.setItem("rentready_portal_intent", role);
        } catch {
          // Ignore storage restrictions
        }
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone_e164: normalizedSignupPhone,
              account_role: role
            },
            emailRedirectTo: window.location.origin
          }
        });
        if (err) throw err;

        // When Supabase "Confirm email" is enabled and the email is already registered,
        // signUp returns a user with an empty identities array instead of an error.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setError(
            locale === "bn"
              ? "এই ইমেইল দিয়ে ইতিমধ্যেই একটি অ্যাকাউন্ট তৈরি করা আছে। অনুগ্রহ করে সাইন ইন করুন অথবা পাসওয়ার্ড রিসেট করুন।"
              : "An account with this email already exists. Please sign in or use Forgot Password."
          );
          return;
        }

        if (isBlSignup) {
          try {
            window.sessionStorage.setItem("rentready_pending_otp_phone", normalizedSignupPhone);
          } catch {
            // Ignore restricted storage
          }
        }

        if (data.session) {
          setNotice(
            isBlSignup
              ? locale === "bn"
                ? "অ্যাকাউন্ট তৈরি হয়েছে! Banglalink AppLink OTP যাচাইয়ের জন্য নিয়ে যাওয়া হচ্ছে..."
                : "Account created! Opening Banglalink AppLink OTP activation..."
              : locale === "bn"
                ? "অ্যাকাউন্ট তৈরি হয়েছে! আপনাকে ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে..."
                : "Account created! Signing you into your dashboard..."
          );
        } else {
          setNotice(
            locale === "bn"
              ? "অ্যাকাউন্ট তৈরি হয়েছে! অনুগ্রহ করে আপনার ইমেইল ইনবক্স (বা স্প্যাম ফোল্ডার) থেকে ভেরিফিকেশন লিংক নিশ্চিত করে লগইন করুন।"
              : "Account created! Please check your email inbox (or spam folder) to verify your account, then sign in."
          );
        }
        setPassword("");
      } else {
        const targetIntent = initialPortal === "admin" ? "admin" : role;
        onSelectPortalIntent?.(targetIntent);
        try {
          window.sessionStorage.setItem("rentready_portal_intent", targetIntent);
        } catch {
          // Ignore storage restrictions
        }
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });
        if (err) {
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          if (nextFails >= 3) {
            setCooldownSec(Math.min(30, (nextFails - 2) * 5));
          }
          throw err;
        }
        setFailedAttempts(0);
      }
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }

  const strength = getPasswordStrength(password);

  const pillars =
    locale === "bn"
      ? [
          {
            icon: <Mic className="h-4 w-4 text-emerald-300" aria-hidden="true" />,
            title: "বাংলা ভয়েস ও টেক্সট এন্ট্রি",
            desc: "মুখে বলেই ভাড়া জমা, খরচ বা বকেয়া যাচাই করুন — আপনার সম্মতি ছাড়া কিছুই সেভ হয় না।"
          },
          {
            icon: <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />,
            title: "নির্ভুল অডিটযোগ্য লেজার",
            desc: "পূর্ণ ও আংশিক ভাড়া, বকেয়া হিসাব এবং নিরাপদ রিভার্সাল এন্ট্রি একদম স্বচ্ছভাবে সংরক্ষিত।"
          },
          {
            icon: <Send className="h-4 w-4 text-emerald-300" aria-hidden="true" />,
            title: "নিশ্চিতকৃত SMS রসিদ ও তাগাদা",
            desc: "ভাড়াটিয়াকে বাংলালিংক AppLink SMS অথবা WhatsApp-এ তাৎক্ষণিক রসিদ পাঠান।"
          }
        ]
      : [
          {
            icon: <Mic className="h-4 w-4 text-emerald-300" aria-hidden="true" />,
            title: "Bangla & English Voice Ledger",
            desc: "Speak naturally to log payments, expenses, or check dues — every write requires your explicit review."
          },
          {
            icon: <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />,
            title: "Exact Integer Financial Accounting",
            desc: "Track full and partial rent payments, derived balances, and immutable reversals with complete audit trails."
          },
          {
            icon: <Send className="h-4 w-4 text-emerald-300" aria-hidden="true" />,
            title: "Confirmed SMS Receipts & Reminders",
            desc: "Review every message before dispatching receipts or rent reminders via Banglalink AppLink or WhatsApp."
          }
        ];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] lg:grid lg:grid-cols-12">
      {/* LEFT ARCHITECTURAL BRAND SHOWCASE (Desktop lg+) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#082f2e] bg-gradient-to-br from-[#082f2e] via-[#0c4a46] to-[#0f766e] p-10 text-white lg:col-span-5 lg:flex xl:p-12">
        <div className="bg-ledger-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/20 ring-1 ring-amber-300/40">
              <Building2 className="h-5 w-5 text-amber-300" aria-hidden="true" />
            </div>
            <div>
              <p className="text-lg font-extrabold tracking-tight text-white">
                {t(locale, "brand")}
              </p>
              <p className="text-xs font-medium text-teal-100/85">{t(locale, "badge")}</p>
            </div>
          </div>

          <div className="mt-12 max-w-md">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-[11px] font-bold text-amber-200 ring-1 ring-amber-300/30">
              {locale === "bn"
                ? "বাড়িওয়ালা • ভাড়াটিয়া • জিরো-ব্রোকার মার্কেটপ্লেস"
                : "Landlord • Tenant Portal • 0% Broker Marketplace"}
            </span>
            <h2 className="mt-3 text-2xl leading-snug font-bold tracking-tight text-white xl:text-[28px]">
              {locale === "bn"
                ? "বাংলাদেশের সবচেয়ে সহজ, স্মার্ট ও নিরাপদ বাড়িভাড়া প্ল্যাটফর্ম।"
                : "Bangladesh's clearest 3-portal rental & verified marketplace platform."}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-teal-50/80">
              {t(locale, "tagline")}
            </p>
          </div>

          <div className="mt-10 space-y-3.5">
            {pillars.map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3.5 rounded-xl border border-white/12 bg-white/[0.06] p-4 backdrop-blur-xs"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-400/15 ring-1 ring-amber-300/25">
                  {item.icon}
                </div>
                <div>
                  <p className="text-sm font-bold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-teal-50/80">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 mt-8 border-t border-white/12 pt-5 text-xs text-teal-100/75">
          {locale === "bn"
            ? "কোনো অডিও বা কাঁচা NID সংরক্ষণ করা হয় না • প্রতিটি অ্যাকাউন্ট ১০০% RLS সুরক্ষিত"
            : "Zero raw audio or raw NID stored • 100% PostgreSQL Row-Level Security isolation"}
        </div>
      </aside>

      {/* RIGHT AUTHENTICATION WORKSPACE */}
      <div className="flex min-h-screen flex-col justify-between bg-[var(--bg-canvas)] lg:col-span-7 lg:bg-[var(--bg-surface)]">
        {/* Top Bar (Mobile Brand + Language Switcher) */}
        <header className="glass-bar sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 sm:px-8 lg:static lg:border-b-0 lg:bg-transparent lg:pt-6">
          <div className="flex items-center gap-2.5 lg:invisible">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#057a58] to-[#046c4e] text-white shadow-sm">
              <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <span className="block text-sm font-extrabold tracking-tight text-[var(--ink-primary)]">
                {t(locale, "brand")}
              </span>
              <span className="block text-[11px] font-semibold text-[var(--ink-muted)]">
                {t(locale, "badge")}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenExplore && (
              <Button variant="subtle" size="sm" onClick={onOpenExplore}>
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{locale === "bn" ? "মার্কেটপ্লেস" : "Marketplace"}</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={onToggleLocale}
              aria-label={
                locale === "bn" ? "Switch language to English" : "ভাষা বাংলায় পরিবর্তন করুন"
              }
            >
              <Globe className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span>{t(locale, "switchLang")}</span>
            </Button>
          </div>
        </header>

        {/* Centered App-Like Form Panel */}
        <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center px-4 py-6 sm:px-6 sm:py-8">
          <div className="animate-fade-up surface-card rounded-3xl p-5 sm:p-7 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
            {onOpenExplore && (
              <button
                type="button"
                onClick={onOpenExplore}
                className="mb-5 flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-teal-200/60 bg-gradient-to-r from-[#0b4f4a] via-[#0f766e] to-[#d97706] p-3.5 text-left text-white shadow-sm transition-transform active:scale-[0.98]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-extrabold">
                    {locale === "bn"
                      ? "ফ্ল্যাট বা ছাত্রাবাস খুঁজছেন? লগইন লাগবে না!"
                      : "Looking for a Flat or Student Dorm? No Login!"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-teal-50/90">
                    {locale === "bn"
                      ? "০% দালাল কমিশন · এনআইডি যাচাইকৃত মার্কেটপ্লেস দেখুন"
                      : "0% Broker Fee · Browse NID-Verified Marketplace"}
                  </p>
                </div>
                <span className="shrink-0 rounded-xl bg-white/20 px-2.5 py-1.5 text-xs font-extrabold">
                  →
                </span>
              </button>
            )}

            {/* Role-First Portal Selector (Landlord vs Tenant — inspired by instant clarity) */}
            {initialPortal === "admin" ? (
              <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-white">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4.5 w-4.5 text-teal-400" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-extrabold">
                      {locale === "bn" ? "প্ল্যাটফর্ম অ্যাডমিন কনসোল" : "Platform Admin Console"}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      {locale === "bn"
                        ? "শুধুমাত্র অনুমোদিত অপারেশনস অ্যাডমিন লগইন"
                        : "Authorized platform operations sign-in only"}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label={locale === "bn" ? "আপনার পোর্টাল বেছে নিন" : "Choose your portal"}
                className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={role === "landlord"}
                  onClick={() => {
                    setRole("landlord");
                    onSelectPortalIntent?.("landlord");
                  }}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition-all ${
                    role === "landlord"
                      ? "bg-[#0f766e] text-white shadow-sm"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]"
                  }`}
                >
                  <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{locale === "bn" ? "বাড়িওয়ালা" : "Landlord"}</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={role === "tenant"}
                  onClick={() => {
                    setRole("tenant");
                    onSelectPortalIntent?.("tenant");
                  }}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition-all ${
                    role === "tenant"
                      ? "bg-[#1d4ed8] text-white shadow-sm"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]"
                  }`}
                >
                  <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{locale === "bn" ? "ভাড়াটিয়া / ইউজার" : "Tenant / User"}</span>
                </button>
              </div>
            )}

            {/* Compact Mobile Value Context */}
            <div className="mb-5">
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)]">
                {mode === "reset"
                  ? locale === "bn"
                    ? "পাসওয়ার্ড রিসেট করুন"
                    : "Reset your password"
                  : mode === "signup"
                    ? role === "tenant"
                      ? locale === "bn"
                        ? "নতুন ভাড়াটিয়া অ্যাকাউন্ট"
                        : "Create Tenant / Renter Account"
                      : locale === "bn"
                        ? "নতুন বাড়িওয়ালা অ্যাকাউন্ট"
                        : "Create Landlord Account"
                    : initialPortal === "admin"
                      ? locale === "bn"
                        ? "অ্যাডমিন সাইন ইন"
                        : "Admin Sign In"
                      : role === "tenant"
                        ? locale === "bn"
                          ? "ভাড়াটিয়া পোর্টালে লগইন"
                          : "Sign in to Tenant Portal"
                        : locale === "bn"
                          ? "বাড়িওয়ালা পোর্টালে লগইন"
                          : "Sign in to Landlord Portal"}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-muted)]">
                {mode === "reset"
                  ? locale === "bn"
                    ? "আপনার নিবন্ধিত ইমেইল লিখুন, আমরা রিসেট লিংক পাঠিয়ে দেব।"
                    : "Enter your account email and we will send a password reset link."
                  : initialPortal === "admin"
                    ? locale === "bn"
                      ? "প্ল্যাটফর্ম টেলিমেট্রি, AppLink কোটা, প্রো রিনিউয়াল কিউ ও লিস্টিং মডারেশন কনসোল।"
                      : "Platform telemetry, AppLink quota monitor, approval queues, and listing moderation."
                    : role === "tenant"
                      ? locale === "bn"
                        ? "নিজের বাসার ভাড়া, বিকাশ/নগদ পেমেন্ট প্রুফ, QR রসিদ ও মেরামত আবেদন দেখুন।"
                        : "View your flat dues, copy landlord bKash/Nagad, submit TrxID & download QR receipts."
                      : locale === "bn"
                        ? "বাংলায় কথা বলে বা লিখে ভাড়া, বকেয়া, ভাড়াটিয়া ও AppLink SMS রসিদ পরিচালনা করুন।"
                        : "Manage properties, voice rent entries, tenant claims, and Banglalink AppLink SMS receipts."}
              </p>
            </div>

            {!isSupabaseConfigured ? (
              <AlertBanner
                tone="warning"
                message={
                  locale === "bn"
                    ? "সার্ভার সংযোগ সেটআপ প্রয়োজন। অনুগ্রহ করে আপনার অ্যাডমিনের সাথে যোগাযোগ করুন।"
                    : "Service connection required. Please configure environment settings before signing in."
                }
              />
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {mode !== "reset" && initialPortal !== "admin" ? (
                  <SegmentedTabs
                    ariaLabel={locale === "bn" ? "লগইন বা নতুন অ্যাকাউন্ট" : "Authentication mode"}
                    fullWidth
                    value={mode}
                    onChange={(next) => switchMode(next)}
                    options={[
                      { id: "signin", label: t(locale, "signIn") },
                      { id: "signup", label: t(locale, "signUp") }
                    ]}
                  />
                ) : mode === "reset" ? (
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                      <KeyRound className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                      {locale === "bn" ? "পাসওয়ার্ড পুনরুদ্ধার" : "Password Recovery"}
                    </span>
                    <button
                      type="button"
                      onClick={() => switchMode("signin")}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[#046c4e] hover:underline"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      {locale === "bn" ? "লগইনে ফিরুন" : "Back to Sign In"}
                    </button>
                  </div>
                ) : null}

                {mode === "signup" && (
                  <>
                    <Field id="auth-full-name" label={t(locale, "fullName")} required>
                      <Input
                        id="auth-full-name"
                        type="text"
                        required
                        autoComplete="name"
                        maxLength={120}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={
                          locale === "bn" ? "যেমন: মোঃ কামাল হোসেন" : "e.g. Md. Kamal Hossain"
                        }
                        leftIcon={<User className="h-4 w-4" />}
                      />
                    </Field>

                    <Field
                      id="auth-signup-phone"
                      label={locale === "bn" ? "মোবাইল নম্বর (বাংলাদেশ)" : "Mobile Number (Bangladesh)"}
                      required
                      hint={(() => {
                        if (!signupPhone.trim()) {
                          return locale === "bn"
                            ? "019 বা 014 বাংলালিংক নম্বরে সরাসরি AppLink OTP দিয়ে SMS সক্রিয় হবে।"
                            : "019 or 014 Banglalink numbers activate instantly via live AppLink OTP.";
                        }
                        try {
                          const e164 = normalizeBdPhone(signupPhone.trim());
                          if (isBanglalinkPrefix(e164)) {
                            return locale === "bn"
                              ? "✓ বাংলালিংক নম্বর শনাক্ত — অ্যাকাউন্ট খোলার সাথে সাথে AppLink OTP পাঠানো যাবে।"
                              : "✓ Banglalink detected — live AppLink OTP activation will trigger after signup.";
                          }
                          return locale === "bn"
                            ? "অন্য অপারেটরের নম্বর — অ্যাকাউন্ট সরাসরি চালু হবে (WhatsApp/কপি প্রস্তুত)।"
                            : "Non-Banglalink number — account activates immediately (WhatsApp/Copy ready).";
                        } catch {
                          return locale === "bn"
                            ? "সঠিক ফরম্যাট: 019XXXXXXXX অথবা +88019XXXXXXXX"
                            : "Expected format: 019XXXXXXXX or +88019XXXXXXXX";
                        }
                      })()}
                    >
                      <Input
                        id="auth-signup-phone"
                        type="tel"
                        required
                        autoComplete="tel"
                        maxLength={20}
                        value={signupPhone}
                        onChange={(e) => setSignupPhone(e.target.value)}
                        placeholder="019XXXXXXXX"
                        className="tabular-nums font-mono"
                        leftIcon={<Phone className="h-4 w-4" />}
                      />
                    </Field>
                  </>
                )}

                <Field id="auth-email" label={t(locale, "email")} required>
                  <Input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    leftIcon={<Mail className="h-4 w-4" />}
                  />
                </Field>

                {mode !== "reset" && (
                  <div>
                    <Field
                      id="auth-password"
                      label={t(locale, "password")}
                      required
                      labelAction={
                        mode === "signin" ? (
                          <button
                            type="button"
                            onClick={() => switchMode("reset")}
                            className="cursor-pointer rounded px-1 py-1 text-xs font-semibold text-[#046c4e] hover:underline"
                          >
                            {locale === "bn" ? "পাসওয়ার্ড ভুলে গেছেন?" : "Forgot password?"}
                          </button>
                        ) : undefined
                      }
                      hint={
                        mode === "signup" && !password
                          ? locale === "bn"
                            ? "কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড ব্যবহার করুন।"
                            : "Use at least 8 characters with a strong, unique password."
                          : undefined
                      }
                    >
                      <Input
                        id="auth-password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={mode === "signup" ? 8 : 6}
                        maxLength={128}
                        autoComplete={mode === "signup" ? "new-password" : "current-password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        aria-describedby={mode === "signup" ? "auth-password-hint" : undefined}
                        leftIcon={<Lock className="h-4 w-4" />}
                        rightSlot={
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={
                              showPassword
                                ? locale === "bn"
                                  ? "পাসওয়ার্ড লুকান"
                                  : "Hide password"
                                : locale === "bn"
                                  ? "পাসওয়ার্ড দেখুন"
                                  : "Show password"
                            }
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        }
                      />
                    </Field>

                    {mode === "signup" && password.length > 0 && (
                      <div id="auth-password-hint" className="mt-2 space-y-1">
                        <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                          {[1, 2, 3, 4].map((step) => (
                            <span
                              key={step}
                              className={`h-1 rounded-full transition-colors ${
                                step <= strength.score ? strength.bar : "bg-slate-200"
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                          {locale === "bn"
                            ? `পাসওয়ার্ডের মান: ${strength.labelBn} (কমপক্ষে ৮ অক্ষর)`
                            : `Strength: ${strength.labelEn} (min 8 characters)`}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {mode === "signup" && (
                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-rail)] p-3.5">
                    <div className="flex items-start gap-3">
                      <input
                        id="auth-consent"
                        type="checkbox"
                        required
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded border-[var(--border-strong)] accent-[#046c4e]"
                      />
                      <div className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                        <label htmlFor="auth-consent" className="cursor-pointer font-medium">
                          {locale === "bn"
                            ? "আমি গোপনীয়তা নীতি ও ব্যবহারের শর্তাবলি পড়েছি এবং সম্মত আছি।"
                            : "I have read and agree to the Privacy Policy and Terms & Conditions."}
                        </label>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() => onOpenLegal("privacy")}
                            className="cursor-pointer text-[#046c4e] underline underline-offset-2 hover:text-[#03543f]"
                          >
                            {locale === "bn" ? "গোপনীয়তা নীতি পড়ুন" : "Read Privacy Policy"}
                          </button>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenLegal("terms")}
                            className="cursor-pointer text-[#046c4e] underline underline-offset-2 hover:text-[#03543f]"
                          >
                            {locale === "bn" ? "শর্তাবলি পড়ুন" : "Read Terms & Conditions"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {error && <AlertBanner tone="error" message={error} />}
                {notice && (
                  <div
                    role="status"
                    className="animate-scale-in flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-900"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#046c4e]" aria-hidden="true" />
                    <span className="leading-relaxed">{notice}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  size="lg"
                  loading={loading}
                  disabled={cooldownSec > 0}
                  className={`w-full ${
                    initialPortal === "admin"
                      ? "!border-slate-900 !bg-slate-900 hover:!bg-slate-800"
                      : role === "tenant"
                        ? "!border-[#1d4ed8] !bg-[#1d4ed8] hover:!bg-[#1e40af]"
                        : ""
                  }`}
                >
                  {cooldownSec > 0
                    ? locale === "bn"
                      ? `${cooldownSec} সেকেন্ড পরে আবার চেষ্টা করুন`
                      : `Wait ${cooldownSec}s before retrying`
                    : mode === "reset"
                      ? locale === "bn"
                        ? "রিসেট লিংক পাঠান"
                        : "Send Reset Link"
                      : mode === "signin"
                        ? t(locale, "signIn")
                        : t(locale, "signUp")}
                </Button>
              </form>
            )}

            {/* Mobile-only compact trust strip */}
            <div className="mt-6 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-5 text-center lg:hidden">
              <div className="rounded-lg bg-[var(--bg-rail)] px-2 py-2">
                <Mic className="mx-auto h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                <p className="mt-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
                  {locale === "bn" ? "বাংলা ভয়েস" : "Bangla Voice"}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--bg-rail)] px-2 py-2">
                <ShieldCheck className="mx-auto h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                <p className="mt-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
                  {locale === "bn" ? "নির্ভুল খাতা" : "Exact Ledger"}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--bg-rail)] px-2 py-2">
                <Send className="mx-auto h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                <p className="mt-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
                  {locale === "bn" ? "SMS রসিদ" : "SMS Receipts"}
                </p>
              </div>
            </div>
          </div>
        </main>

        {/* Footer Legal Links */}
        <footer className="border-t border-[var(--border-subtle)] px-5 py-4 text-center sm:px-8">
          <div className="mx-auto flex max-w-md flex-col items-center justify-between gap-2 sm:flex-row">
            <p className="text-xs text-[var(--ink-muted)]">
              {locale === "bn"
                ? "ডিজিটাল বাড়িভাড়া ও হিসাব পরিচালনা • বাংলাদেশ"
                : "Digital Property Ledger • Bangladesh"}
            </p>
            <nav
              aria-label={locale === "bn" ? "আইনি লিংক" : "Legal links"}
              className="flex flex-wrap items-center justify-center gap-2.5 text-xs font-semibold text-[var(--ink-secondary)]"
            >
              <button
                type="button"
                onClick={() => onOpenLegal("privacy")}
                className="cursor-pointer rounded px-1 py-1.5 underline-offset-2 hover:text-[#046c4e] hover:underline"
              >
                {locale === "bn" ? "গোপনীয়তা" : "Privacy"}
              </button>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <button
                type="button"
                onClick={() => onOpenLegal("terms")}
                className="cursor-pointer rounded px-1 py-1.5 underline-offset-2 hover:text-[#046c4e] hover:underline"
              >
                {locale === "bn" ? "শর্তাবলি" : "Terms"}
              </button>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <button
                type="button"
                onClick={() => onOpenLegal("cookies")}
                className="cursor-pointer rounded px-1 py-1.5 underline-offset-2 hover:text-[#046c4e] hover:underline"
              >
                {locale === "bn" ? "কুকি নীতি" : "Cookies"}
              </button>
            </nav>
          </div>
        </footer>
      </div>
    </div>
  );
}
