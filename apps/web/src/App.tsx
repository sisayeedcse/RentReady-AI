import type { EvaluatedSubscription } from "@rentready/shared/subscription";
import type { Session } from "@supabase/supabase-js";
import {
  Building2,
  Calendar,
  Crown,
  Eye,
  EyeOff,
  FileText,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Type,
  Users,
  Wallet,
  WifiOff,
  Wrench,
  X
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState, useTransition } from "react";
import { Toast } from "./components/Toast";
import { Button } from "./components/ui/Button";
import { Field, Input } from "./components/ui/Input";
import { Modal } from "./components/ui/Modal";
import { AlertBanner, SkeletonCards } from "./components/ui/States";
import { AuthScreen } from "./features/auth/AuthScreen";
import type { FinanceSubTab } from "./features/finance/FinanceView";
import type { LegalDocType } from "./features/legal/LegalPages";
import type { SmsDraft } from "./features/notifications/SmsModal";
import type { ProfileData } from "./features/settings/ProfileSettingsModal";
import { apiFetch } from "./lib/api";
import { toFriendlyError } from "./lib/friendlyError";
import { getCurrentDhakaMonthLabel, type Locale, t } from "./lib/i18n";
import { supabase } from "./lib/supabase";

const DashboardView = lazy(() =>
  import("./features/dashboard/DashboardView").then((m) => ({ default: m.DashboardView }))
);
const SimpleModeView = lazy(() =>
  import("./features/dashboard/SimpleModeView").then((m) => ({ default: m.SimpleModeView }))
);
const FinanceView = lazy(() =>
  import("./features/finance/FinanceView").then((m) => ({ default: m.FinanceView }))
);
const MaintenanceView = lazy(() =>
  import("./features/maintenance/MaintenanceView").then((m) => ({ default: m.MaintenanceView }))
);
const LogsView = lazy(() =>
  import("./features/notifications/LogsView").then((m) => ({ default: m.LogsView }))
);
const PropertiesView = lazy(() =>
  import("./features/properties/PropertiesView").then((m) => ({ default: m.PropertiesView }))
);
const TenantsView = lazy(() =>
  import("./features/tenants/TenantsView").then((m) => ({ default: m.TenantsView }))
);
const VoiceCopilotView = lazy(() =>
  import("./features/voice/VoiceCopilotView").then((m) => ({ default: m.VoiceCopilotView }))
);
const LegalModal = lazy(() =>
  import("./features/legal/LegalPages").then((m) => ({ default: m.LegalModal }))
);
const SmsModal = lazy(() =>
  import("./features/notifications/SmsModal").then((m) => ({ default: m.SmsModal }))
);
const ProfileSettingsModal = lazy(() =>
  import("./features/settings/ProfileSettingsModal").then((m) => ({
    default: m.ProfileSettingsModal
  }))
);
const ApplinkOtpModal = lazy(() =>
  import("./features/settings/ApplinkOtpModal").then((m) => ({
    default: m.ApplinkOtpModal
  }))
);
const SubscriptionModal = lazy(() =>
  import("./features/settings/SubscriptionModal").then((m) => ({
    default: m.SubscriptionModal
  }))
);
const NidVerifyModal = lazy(() =>
  import("./features/settings/NidVerifyModal").then((m) => ({
    default: m.NidVerifyModal
  }))
);
const VerifyReceiptView = lazy(() =>
  import("./features/finance/VerifyReceiptView").then((m) => ({
    default: m.VerifyReceiptView
  }))
);
const ExploreFlatsView = lazy(() =>
  import("./features/public/ExploreFlatsView").then((m) => ({
    default: m.ExploreFlatsView
  }))
);
const TenantPortalShell = lazy(() =>
  import("./portals/tenant/TenantPortalShell").then((m) => ({
    default: m.TenantPortalShell
  }))
);
const AdminPortalShell = lazy(() =>
  import("./portals/admin/AdminPortalShell").then((m) => ({
    default: m.AdminPortalShell
  }))
);

export type PortalId = "landlord" | "tenant" | "admin";

export type TabId =
  | "dashboard"
  | "voice"
  | "properties"
  | "tenants"
  | "finance"
  | "maintenance"
  | "logs";

export interface NavigateOptions {
  financeSubTab?: FinanceSubTab;
}

function getInitialPortalFromPath(): PortalId | null {
  const path = window.location.pathname.toLowerCase();
  if (path === "/admin" || path.startsWith("/admin/")) return "admin";
  if (path === "/tenant" || path.startsWith("/tenant/") || path === "/user" || path.startsWith("/user/")) {
    return "tenant";
  }
  if (path === "/landlord" || path.startsWith("/landlord/")) return "landlord";
  return null;
}

function getInitialLegalDoc(): LegalDocType | null {
  const path = window.location.pathname.toLowerCase();
  if (path === "/privacy") return "privacy";
  if (path === "/terms") return "terms";
  if (path === "/cookies") return "cookies";
  return null;
}

function getInitialVerifyReceiptCode(): string | null {
  const match = window.location.pathname.match(/^\/verify\/(RR-\d{6}-[A-Za-z0-9]{6})\/?$/i);
  return match?.[1] ? match[1].toUpperCase() : null;
}

function getInitialExploreMode(): boolean {
  const path = window.location.pathname.toLowerCase();
  return (
    path === "/explore" ||
    path === "/explore/" ||
    path === "/marketplace" ||
    path === "/marketplace/" ||
    path === "/flats" ||
    path === "/flats/"
  );
}

function getInitials(name: string, email?: string): string {
  const cleaned = name.trim();
  if (cleaned) {
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
  }
  return (email?.[0] ?? "R").toUpperCase();
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const SIMPLE_MODE_KEY = "rentready_simple_mode";
const THEME_KEY = "rentready_theme";
const FONT_SCALE_KEY = "rentready_font_scale";

function readInitialSimpleMode(): boolean {
  try {
    return window.localStorage.getItem(SIMPLE_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

function readInitialTheme(): "light" | "dark" {
  try {
    return window.localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function readInitialLargeText(): boolean {
  try {
    return window.localStorage.getItem(FONT_SCALE_KEY) === "large";
  } catch {
    return false;
  }
}

export function App() {
  const [locale, setLocale] = useState<Locale>("bn");
  const [theme, setTheme] = useState<"light" | "dark">(readInitialTheme);
  const [largeText, setLargeText] = useState<boolean>(readInitialLargeText);
  const [simpleMode, setSimpleMode] = useState<boolean>(readInitialSimpleMode);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(Boolean(supabase));
  const [tab, setTab] = useState<TabId>("dashboard");
  const [financeInitialTab, setFinanceInitialTab] = useState<FinanceSubTab>("bills");
  const [financeNavKey, setFinanceNavKey] = useState(0);
  const [smsDraft, setSmsDraft] = useState<SmsDraft | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(getInitialLegalDoc);
  const [verifyCode, setVerifyCode] = useState<string | null>(getInitialVerifyReceiptCode);
  const [exploreMode, setExploreMode] = useState<boolean>(getInitialExploreMode);
  const [activePortal, setActivePortal] = useState<PortalId>(() => getInitialPortalFromPath() ?? "landlord");
  const [explicitPortalChosen, setExplicitPortalChosen] = useState<boolean>(() => getInitialPortalFromPath() !== null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [adminChecking, setAdminChecking] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [nidModalOpen, setNidModalOpen] = useState(false);
  const [subscription, setSubscription] = useState<EvaluatedSubscription | null>(null);
  const [nidStatus, setNidStatus] = useState<"unverified" | "verified_hashed" | "verified_ec">("unverified");
  const [nidLast4, setNidLast4] = useState<string | null>(null);
  const [nidVerifiedAt, setNidVerifiedAt] = useState<string | null>(null);
  const [profileName, setProfileName] = useState<string | null>(null);
  const [profilePhone, setProfilePhone] = useState<string>("");
  const [payoutBkash, setPayoutBkash] = useState<string | null>(null);
  const [payoutNagad, setPayoutNagad] = useState<string | null>(null);
  const [payoutBank, setPayoutBank] = useState<string | null>(null);
  const [phoneVerifiedAt, setPhoneVerifiedAt] = useState<string | null>(null);
  const [otpModalState, setOtpModalState] = useState<{
    open: boolean;
    phone: string;
    isPostSignup: boolean;
  }>({ open: false, phone: "", isPostSignup: false });
  const [closureRequestedAt, setClosureRequestedAt] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Supabase PASSWORD_RECOVERY flow state
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showRecoveryPw, setShowRecoveryPw] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title =
      locale === "bn"
        ? "RentReady — ডিজিটাল বাড়িভাড়া খাতা ও হিসাবরক্ষক"
        : "RentReady — Smart Rental Property Ledger";
  }, [locale]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage restrictions
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.fontScale = largeText ? "large" : "normal";
    try {
      window.localStorage.setItem(FONT_SCALE_KEY, largeText ? "large" : "normal");
    } catch {
      // Ignore storage restrictions
    }
  }, [largeText]);

  // Role-coded portal visual theme attribute (public | landlord | tenant | admin)
  useEffect(() => {
    const portalAttr = exploreMode || !session ? "public" : activePortal;
    document.documentElement.dataset.portal = portalAttr;
  }, [activePortal, exploreMode, session]);

  // Browser back/forward synchronization across /explore, /landlord, /tenant, /admin
  useEffect(() => {
    const onPopState = () => {
      setExploreMode(getInitialExploreMode());
      setVerifyCode(getInitialVerifyReceiptCode());
      const p = getInitialPortalFromPath();
      if (p) {
        setActivePortal(p);
        setExplicitPortalChosen(true);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const switchPortal = useCallback((next: PortalId) => {
    setExploreMode(false);
    setActivePortal(next);
    setExplicitPortalChosen(true);
    setMobileMenuOpen(false);
    const targetPath = next === "admin" ? "/admin" : next === "tenant" ? "/tenant" : "/landlord";
    try {
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, "", targetPath);
      }
    } catch {
      // Ignore history restrictions
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const toggleLargeText = useCallback(() => {
    setLargeText((prev) => !prev);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  const toggleSimpleMode = useCallback((next?: boolean) => {
    setSimpleMode((prev) => {
      const target = typeof next === "boolean" ? next : !prev;
      try {
        window.localStorage.setItem(SIMPLE_MODE_KEY, target ? "1" : "0");
      } catch {
        // Ignore storage restrictions
      }
      return target;
    });
  }, []);

  const triggerPwaInstall = useCallback(async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      // Ignore user dismissal
    } finally {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setCheckingAuth(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === "PASSWORD_RECOVERY") {
        setRecoveryMode(true);
      }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const refreshProfile = useCallback(
    async (tokenOverride?: string) => {
      const tok = tokenOverride ?? session?.access_token;
      if (!tok) return;
      try {
        const res = await apiFetch<{ data: ProfileData }>("/api/profile", tok);
        if (res.data?.subscription) {
          setSubscription(res.data.subscription);
        }
      } catch {
        // Ignore background refresh error
      }
    },
    [session?.access_token]
  );

  useEffect(() => {
    const token = session?.access_token;
    if (!token) {
      setProfileName(null);
      setProfilePhone("");
      setPayoutBkash(null);
      setPayoutNagad(null);
      setPayoutBank(null);
      setPhoneVerifiedAt(null);
      setSubscription(null);
      setIsPlatformAdmin(false);
      setAdminChecking(false);
      return;
    }
    let cancelled = false;
    setAdminChecking(true);
    apiFetch<{ data: ProfileData }>("/api/profile", token)
      .then((res) => {
        if (cancelled) return;
        const metaPhone = (session?.user.user_metadata?.phone_e164 as string | undefined) ?? "";
        const metaName = (session?.user.user_metadata?.full_name as string | undefined) ?? "";
        const metaRole = session?.user.user_metadata?.account_role as "landlord" | "tenant" | undefined;
        const resolvedName = res.data?.full_name || metaName;
        const resolvedPhone = res.data?.phone_e164 || metaPhone;

        if (resolvedName) {
          setProfileName(resolvedName);
        }
        setProfilePhone(resolvedPhone);
        setPayoutBkash(res.data?.payout_bkash ?? null);
        setPayoutNagad(res.data?.payout_nagad ?? null);
        setPayoutBank(res.data?.payout_bank_details ?? null);
        setPhoneVerifiedAt(res.data?.phone_verified_at ?? null);
        setSubscription(res.data?.subscription ?? null);
        setNidStatus(res.data?.nid_status ?? "unverified");
        setNidLast4(res.data?.nid_last4 ?? null);
        setNidVerifiedAt(res.data?.nid_verified_at ?? null);
        setClosureRequestedAt(res.data?.closure_requested_at ?? null);
        if (res.data?.preferred_lang === "bn" || res.data?.preferred_lang === "en") {
          setLocale(res.data.preferred_lang);
        }

        let savedIntent: string | null = null;
        try {
          savedIntent = window.sessionStorage.getItem("rentready_portal_intent");
          if (savedIntent) window.sessionStorage.removeItem("rentready_portal_intent");
        } catch {
          // Ignore storage restrictions
        }
        const resolvedRole = res.data?.account_role ?? metaRole ?? "landlord";
        if (savedIntent === "admin" || savedIntent === "tenant" || savedIntent === "landlord") {
          setActivePortal(savedIntent);
          setExplicitPortalChosen(true);
        } else if (!explicitPortalChosen) {
          setActivePortal(resolvedRole === "tenant" ? "tenant" : "landlord");
        }

        // Persist signup mobile number into public.profiles automatically if missing
        if (!res.data?.phone_e164 && metaPhone && resolvedName.length >= 2) {
          void apiFetch("/api/profile", token, {
            method: "PATCH",
            body: JSON.stringify({ full_name: resolvedName, phone: metaPhone })
          }).catch(() => {});
        }

        // Auto-open live Banglalink AppLink OTP activation modal immediately after a Banglalink signup
        try {
          const pendingOtpPhone = window.sessionStorage.getItem("rentready_pending_otp_phone");
          if (pendingOtpPhone) {
            window.sessionStorage.removeItem("rentready_pending_otp_phone");
            if (!res.data?.phone_verified_at) {
              setOtpModalState({ open: true, phone: pendingOtpPhone, isPostSignup: true });
            }
          }
        } catch {
          // Ignore storage restrictions
        }
      })
      .catch(() => {
        // Fallback silently to session.user.user_metadata.full_name
      });
    apiFetch<{ is_admin: boolean }>("/api/admin/me", token)
      .then((res) => {
        if (!cancelled) {
          setIsPlatformAdmin(Boolean(res.is_admin));
          setAdminChecking(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsPlatformAdmin(false);
          setAdminChecking(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session?.access_token]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const selectTab = useCallback((next: TabId, opts?: NavigateOptions) => {
    startTransition(() => {
      if (next === "finance" && opts?.financeSubTab) {
        setFinanceInitialTab(opts.financeSubTab);
        setFinanceNavKey((k) => k + 1);
      }
      setTab(next);
    });
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  async function handleSignOut() {
    setSmsDraft(null);
    setMobileMenuOpen(false);
    setTab("dashboard");
    await supabase?.auth.signOut().catch(() => {});
  }

  async function handlePasswordRecoverySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setRecoveryError(null);
    if (newPassword.length < 8) {
      setRecoveryError(
        locale === "bn"
          ? "নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।"
          : "New password must be at least 8 characters long."
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setRecoveryError(
        locale === "bn" ? "দুটি পাসওয়ার্ড মেলেনি।" : "Passwords do not match."
      );
      return;
    }
    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setRecoveryMode(false);
      setNewPassword("");
      setConfirmPassword("");
      showToast(
        locale === "bn"
          ? "পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!"
          : "Password updated successfully!"
      );
    } catch (err) {
      setRecoveryError(toFriendlyError(err, locale));
    } finally {
      setUpdatingPassword(false);
    }
  }

  const toggleLocale = () => {
    const nextLocale: Locale = locale === "bn" ? "en" : "bn";
    setLocale(nextLocale);
    const activeToken = session?.access_token;
    const candidateName = (
      profileName ??
      ((session?.user.user_metadata?.full_name as string | undefined) ?? "")
    )
      .replace(/\s*\(demo.*?\)\s*/gi, "")
      .trim();
    if (activeToken && candidateName.length >= 2) {
      void apiFetch("/api/profile", activeToken, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: candidateName,
          preferred_lang: nextLocale
        })
      }).catch(() => {});
    }
  };

  if (verifyCode) {
    return (
      <Suspense fallback={<ViewSkeleton />}>
        <VerifyReceiptView
          code={verifyCode}
          locale={locale}
          onToggleLocale={toggleLocale}
          onBackHome={() => {
            setVerifyCode(null);
            window.history.replaceState({}, "", "/");
          }}
        />
      </Suspense>
    );
  }

  if (checkingAuth) {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)]"
        role="status"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#046c4e] text-white shadow-sm">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
          <span>{t(locale, "brand")}</span>
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#046c4e]" />
        </div>
      </div>
    );
  }

  // Public Vacant Flat Discovery & Lease Request page (/explore) — zero login needed!
  if (exploreMode) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm font-semibold text-[var(--ink-muted)]">
            {locale === "bn" ? "খালি ফ্ল্যাট লোড হচ্ছে..." : "Loading available flats..."}
          </div>
        }
      >
        <ExploreFlatsView
          locale={locale}
          theme={theme}
          largeText={largeText}
          onToggleLocale={toggleLocale}
          onToggleTheme={toggleTheme}
          onToggleLargeText={toggleLargeText}
          onBackHome={() => {
            setExploreMode(false);
            try {
              window.history.replaceState({}, "", "/");
            } catch {
              // Ignore history errors
            }
          }}
        />
      </Suspense>
    );
  }

  if (!session) {
    return (
      <>
        <AuthScreen
          locale={locale}
          initialPortal={activePortal}
          onSelectPortalIntent={(intent) => {
            setActivePortal(intent);
            setExplicitPortalChosen(true);
          }}
          onToggleLocale={toggleLocale}
          onOpenLegal={setLegalDoc}
          onOpenExplore={() => {
            setExploreMode(true);
            try {
              window.history.pushState({}, "", "/explore");
            } catch {
              // Ignore history errors
            }
          }}
        />
        {legalDoc && (
          <Suspense fallback={null}>
            <LegalModal
              doc={legalDoc}
              locale={locale}
              onChangeDoc={setLegalDoc}
              onClose={() => setLegalDoc(null)}
            />
          </Suspense>
        )}
      </>
    );
  }

  const rawFullName =
    profileName ?? ((session.user.user_metadata?.full_name as string | undefined) ?? "");
  const cleanUserName = rawFullName.replace(/\s*\(demo.*?\)\s*/gi, "").trim();
  const userEmail = session.user.email ?? "";
  const userInitials = getInitials(cleanUserName, userEmail);
  const monthLabel = getCurrentDhakaMonthLabel(locale);
  const token = session.access_token;

  // PORTAL 2: ISOLATED TENANT / RENTER PORTAL (/tenant)
  if (activePortal === "tenant") {
    return (
      <>
        <Toast message={toastMsg} onClose={() => setToastMsg(null)} />
        <Suspense fallback={<ViewSkeleton />}>
          <TenantPortalShell
            accessToken={token}
            userName={cleanUserName}
            userEmail={userEmail}
            locale={locale}
            theme={theme}
            largeText={largeText}
            onToggleLocale={toggleLocale}
            onToggleTheme={toggleTheme}
            onToggleLargeText={toggleLargeText}
            onSwitchToLandlord={() => switchPortal("landlord")}
            onOpenVerifyReceipt={(code) => {
              setVerifyCode(code);
              try {
                window.history.pushState({}, "", `/verify/${code}`);
              } catch {
                // Ignore history errors
              }
            }}
            onSignOut={() => void handleSignOut()}
            onToast={showToast}
          />
        </Suspense>
      </>
    );
  }

  // PORTAL 3: ISOLATED PLATFORM ADMIN COMMAND CENTER (/admin)
  if (activePortal === "admin") {
    return (
      <>
        <Toast message={toastMsg} onClose={() => setToastMsg(null)} />
        <Suspense fallback={<ViewSkeleton />}>
          <AdminPortalShell
            accessToken={token}
            isPlatformAdmin={isPlatformAdmin}
            adminChecking={adminChecking}
            userEmail={userEmail}
            locale={locale}
            theme={theme}
            onToggleLocale={toggleLocale}
            onToggleTheme={toggleTheme}
            onOpenLandlordPortal={() => switchPortal("landlord")}
            onSignOut={() => void handleSignOut()}
            onToast={showToast}
          />
        </Suspense>
      </>
    );
  }

  const navGroups: Array<{
    label: string;
    items: Array<{ id: TabId; label: string; icon: React.ReactNode }>;
  }> = [
    {
      label: locale === "bn" ? "মূল প্যানেল" : "Overview",
      items: [
        {
          id: "dashboard",
          label: t(locale, "navDashboard"),
          icon: <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
        },
        {
          id: "voice",
          label: t(locale, "navVoice"),
          icon: <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
        }
      ]
    },
    {
      label: locale === "bn" ? "পরিচালনা ও হিসাব" : "Operations",
      items: [
        {
          id: "finance",
          label: t(locale, "navFinance"),
          icon: <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
        },
        {
          id: "properties",
          label: t(locale, "navProperties"),
          icon: <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        },
        {
          id: "tenants",
          label: t(locale, "navTenants"),
          icon: <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
        },
        {
          id: "maintenance",
          label: t(locale, "navMaintenance"),
          icon: <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
        }
      ]
    },
    {
      label: locale === "bn" ? "রেকর্ড ও অডিট" : "Records",
      items: [
        {
          id: "logs",
          label: t(locale, "navLogs"),
          icon: <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
        }
      ]
    }
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const activeNav = allNavItems.find((item) => item.id === tab);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] md:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#046c4e] focus:px-4 py-2 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        {locale === "bn" ? "মূল অংশে যান" : "Skip to main content"}
      </a>

      <Toast message={toastMsg} onClose={() => setToastMsg(null)} />

      {/* DESKTOP PERSISTENT SIDEBAR RAIL */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-default)] md:bg-[var(--bg-rail)]">
        {/* Brand Masthead */}
        <div className="flex h-14 items-center gap-2.5 border-b border-[var(--border-subtle)] px-4">
          <button
            type="button"
            onClick={() => selectTab("dashboard")}
            className="flex cursor-pointer items-center gap-2.5 text-left transition-opacity hover:opacity-90"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#046c4e] text-white shadow-xs">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-extrabold tracking-tight text-[var(--ink-primary)]">
                {t(locale, "brand")}
              </p>
              <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                {t(locale, "badge")}
              </p>
            </div>
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav
          aria-label={locale === "bn" ? "প্রধান নেভিগেশন" : "Primary navigation"}
          className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        >
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => selectTab(item.id)}
                      className={`group relative flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors duration-150 ${
                        active
                          ? "bg-[#ecfdf5] text-[#046c4e]"
                          : "text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {active && (
                        <span
                          className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r-full bg-[#046c4e]"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={
                          active
                            ? "text-[#046c4e]"
                            : "text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)]"
                        }
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: Account + Legal + Sign Out */}
        <div className="border-t border-[var(--border-subtle)] p-3 space-y-2.5">
          {subscription && (
            <button
              type="button"
              onClick={() => setSubscriptionOpen(true)}
              className={`mb-2 flex w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors ${
                subscription.status === "expired" || !subscription.can_add_unit
                  ? "border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100"
                  : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:border-[#046c4e] hover:text-[#046c4e]"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Crown className="h-3.5 w-3.5 shrink-0 text-[#046c4e]" aria-hidden="true" />
                <span className="truncate">
                  {subscription.plan_tier === "free"
                    ? locale === "bn"
                      ? `ফ্রি (${subscription.unit_count}/${subscription.unit_limit} ফ্ল্যাট)`
                      : `Free (${subscription.unit_count}/${subscription.unit_limit} flats)`
                    : subscription.status === "expired"
                      ? locale === "bn"
                        ? "প্রো মেয়াদ শেষ"
                        : "Pro Expired"
                      : locale === "bn"
                        ? `প্রো · ${subscription.days_remaining ?? 30} দিন`
                        : `Pro · ${subscription.days_remaining ?? 30}d left`}
                </span>
              </span>
              <span className="shrink-0 font-bold text-[#046c4e]">
                {subscription.plan_tier === "free"
                  ? locale === "bn"
                    ? "আপগ্রেড"
                    : "Upgrade"
                  : locale === "bn"
                    ? "রিনিউ"
                    : "Renew"}
              </span>
            </button>
          )}

          <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={locale === "bn" ? "মালিকের নাম ও সেটিংস" : "Owner Name & Settings"}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md text-left transition-colors hover:opacity-85"
            >
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#ecfdf5] text-xs font-bold text-[#046c4e]"
                aria-hidden="true"
              >
                {userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[var(--ink-primary)]">
                  {cleanUserName || (locale === "bn" ? "বাড়িওয়ালা" : "Landlord")}
                </p>
                {userEmail && (
                  <p className="truncate text-[11px] text-[var(--ink-muted)]">{userEmail}</p>
                )}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={t(locale, "settings")}
              aria-label={locale === "bn" ? "মালিকের নাম ও সেটিংস" : "Owner Name & Settings"}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[#046c4e]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={t(locale, "signOut")}
              aria-label={t(locale, "signOut")}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px] font-medium text-[var(--ink-muted)]">
            <ShieldCheck className="h-3 w-3 shrink-0 text-[#046c4e]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setLegalDoc("privacy")}
              className="cursor-pointer hover:text-[#046c4e] hover:underline"
            >
              {locale === "bn" ? "গোপনীয়তা" : "Privacy"}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setLegalDoc("terms")}
              className="cursor-pointer hover:text-[#046c4e] hover:underline"
            >
              {locale === "bn" ? "শর্তাবলি" : "Terms"}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setLegalDoc("cookies")}
              className="cursor-pointer hover:text-[#046c4e] hover:underline"
            >
              {locale === "bn" ? "কুকি" : "Cookies"}
            </button>
          </div>
        </div>
      </aside>

      {/* RIGHT WORKSPACE COLUMN */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden pb-28 md:pb-0">
        {/* Top Workspace Frosted Native App Bar */}
        <header className="glass-bar sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 sm:gap-3 sm:px-6">
          {/* Mobile Brand + Active View */}
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => selectTab("dashboard")}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-[#057a58] to-[#046c4e] text-white shadow-[0_2px_8px_rgba(4,108,78,0.3)] active:scale-95 md:hidden"
              aria-label={t(locale, "brand")}
            >
              <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[15px] font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-base">
                {simpleMode
                  ? locale === "bn"
                    ? "সহজ মোড"
                    : "Easy Mode"
                  : (activeNav?.label ?? t(locale, "brand"))}
              </h1>
              <p className="hidden items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)] sm:flex">
                <Calendar className="h-3 w-3 text-[#046c4e]" aria-hidden="true" />
                <span>{monthLabel}</span>
                <span aria-hidden="true">•</span>
                <span>{locale === "bn" ? "ঢাকা সময় (BST)" : "Asia/Dhaka"}</span>
              </p>
            </div>
          </div>

          {/* Right Utilities */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="hidden lg:inline-flex"
              onClick={() => switchPortal("tenant")}
              title={locale === "bn" ? "ভাড়াটিয়া পোর্টাল দেখুন (/tenant)" : "Open Tenant Portal (/tenant)"}
            >
              <Users className="h-3.5 w-3.5 text-[#1d4ed8]" aria-hidden="true" />
              <span>{locale === "bn" ? "ভাড়াটিয়া পোর্টাল" : "Tenant Portal"}</span>
            </Button>
            {isPlatformAdmin && (
              <Button
                variant="secondary"
                size="sm"
                className="hidden border-slate-700! bg-slate-900! text-teal-300! hover:bg-slate-800! md:inline-flex"
                onClick={() => switchPortal("admin")}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
                <span>Admin Console</span>
              </Button>
            )}
            <Button
              variant={simpleMode ? "primary" : "subtle"}
              size="sm"
              className="px-2.5 sm:px-3"
              onClick={() => toggleSimpleMode()}
              aria-pressed={simpleMode}
              title={
                simpleMode
                  ? locale === "bn"
                    ? "পূর্ণ মোডে ফিরে যান"
                    : "Switch to Full Mode"
                  : locale === "bn"
                    ? "সিনিয়র-ফ্রেন্ডলি সহজ মোড চালু করুন"
                    : "Switch to Senior-Friendly Easy Mode"
              }
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {simpleMode
                  ? locale === "bn"
                    ? "পূর্ণ মোড"
                    : "Full"
                  : locale === "bn"
                    ? "সহজ মোড"
                    : "Easy Mode"}
              </span>
            </Button>
            {!simpleMode && tab !== "voice" && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() => selectTab("voice")}
                className="hidden lg:inline-flex"
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                {t(locale, "navVoice")}
              </Button>
            )}
            <Button
              variant={largeText ? "primary" : "secondary"}
              size="sm"
              className="hidden sm:inline-flex"
              onClick={toggleLargeText}
              aria-pressed={largeText}
              title={locale === "bn" ? "বড় লেখা (সহজ পঠন)" : "Toggle Large Text Accessibility"}
              aria-label={locale === "bn" ? "বড় লেখা টগল করুন" : "Toggle large text"}
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">{largeText ? "A+" : "A"}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={toggleTheme}
              title={theme === "dark" ? "Light Mode" : "Dark Mode"}
              aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              )}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => setSettingsOpen(true)}
              aria-label={locale === "bn" ? "অ্যাকাউন্ট ও মালিকের সেটিংস" : "Owner Profile & Settings"}
            >
              <Settings className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span className="hidden lg:inline">{t(locale, "settings")}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="px-2.5 sm:px-3"
              onClick={toggleLocale}
              aria-label={
                locale === "bn" ? "Switch language to English" : "ভাষা বাংলায় পরিবর্তন করুন"
              }
            >
              <Globe className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span>{t(locale, "switchLang")}</span>
            </Button>
          </div>
        </header>

        {/* Offline Network Banner */}
        {isOffline && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {locale === "bn"
                ? "ইন্টারনেট সংযোগ বিচ্ছিন্ন। নতুন তথ্য সেভ করতে ইন্টারনেট চালু করুন।"
                : "You are currently offline. Reconnect to save new payments or send SMS."}
            </span>
          </div>
        )}

        {/* Subscription Renewal Banner (Expiring Soon or Expired 30-Day Pro) */}
        {subscription?.needs_renewal && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-950 sm:px-6"
          >
            <span className="inline-flex items-center gap-2">
              <Crown className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              {subscription.status === "expired"
                ? locale === "bn"
                  ? "আপনার ৩০ দিনের প্রো সাবস্ক্রিপশনের মেয়াদ শেষ হয়েছে। নতুন ফ্ল্যাট যুক্ত করতে রিনিউ করুন।"
                  : "Your 30-day Pro subscription has expired. Renew now to keep adding 3+ flats."
                : locale === "bn"
                  ? `আপনার প্রো সাবস্ক্রিপশনের ${subscription.days_remaining} দিন বাকি আছে।`
                  : `Your 30-day Pro subscription expires in ${subscription.days_remaining} day(s).`}
            </span>
            <Button variant="primary" size="sm" onClick={() => setSubscriptionOpen(true)}>
              {locale === "bn" ? "৩০ দিন রিনিউ করুন" : "Renew +30 Days"}
            </Button>
          </div>
        )}

        {/* Main Stable Content Landmark */}
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 focus:outline-none sm:px-6 sm:py-6"
        >
          <div key={simpleMode ? "simple" : tab} className="animate-fade-up">
            <Suspense fallback={<ViewSkeleton />}>
              {simpleMode ? (
                <SimpleModeView
                  accessToken={token}
                  locale={locale}
                  userName={cleanUserName || undefined}
                  canInstallPwa={Boolean(installPrompt)}
                  onInstallPwa={() => void triggerPwaInstall()}
                  theme={theme}
                  onToggleTheme={toggleTheme}
                  largeText={largeText}
                  onToggleLargeText={toggleLargeText}
                  onExitSimpleMode={() => toggleSimpleMode(false)}
                  onOpenSms={setSmsDraft}
                  onNavigate={selectTab}
                  onToast={showToast}
                />
              ) : (
                <>
                  {tab === "dashboard" && (
                    <DashboardView
                      accessToken={token}
                      locale={locale}
                      userName={cleanUserName || undefined}
                      onOpenSms={setSmsDraft}
                      onNavigate={selectTab}
                      onToast={showToast}
                    />
                  )}
                  {tab === "voice" && (
                    <VoiceCopilotView
                      accessToken={token}
                      locale={locale}
                      onToast={showToast}
                    />
                  )}
                  {tab === "properties" && (
                    <PropertiesView
                      accessToken={token}
                      locale={locale}
                      subscription={subscription}
                      onOpenSubscription={() => setSubscriptionOpen(true)}
                      onSubscriptionRefresh={() => void refreshProfile()}
                      onToast={showToast}
                    />
                  )}
                  {tab === "tenants" && (
                    <TenantsView
                      accessToken={token}
                      locale={locale}
                      onOpenSms={setSmsDraft}
                      onToast={showToast}
                    />
                  )}
                  {tab === "finance" && (
                    <FinanceView
                      key={financeNavKey}
                      accessToken={token}
                      locale={locale}
                      ownerName={cleanUserName || undefined}
                      initialSubTab={financeInitialTab}
                      onOpenSms={setSmsDraft}
                      onToast={showToast}
                    />
                  )}
                  {tab === "maintenance" && (
                    <MaintenanceView
                      accessToken={token}
                      locale={locale}
                      onToast={showToast}
                    />
                  )}
                  {tab === "logs" && <LogsView accessToken={token} locale={locale} />}
                </>
              )}
            </Suspense>
          </div>
        </main>
      </div>

      {/* NATIVE MOBILE FLOATING BOTTOM NAVIGATION BAR */}
      <nav
        aria-label={locale === "bn" ? "মোবাইল নেভিগেশন" : "Mobile navigation"}
        className="glass-nav pb-safe fixed inset-x-0 bottom-0 z-40 rounded-t-3xl border-t border-[var(--border-default)] md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end px-2 pt-2 pb-1">
          <MobileTabButton
            active={!simpleMode && tab === "dashboard"}
            icon={<LayoutDashboard className="h-5 w-5" aria-hidden="true" />}
            label={locale === "bn" ? "হোম" : "Home"}
            onClick={() => {
              toggleSimpleMode(false);
              selectTab("dashboard");
            }}
          />
          <MobileTabButton
            active={!simpleMode && tab === "finance"}
            icon={<Wallet className="h-5 w-5" aria-hidden="true" />}
            label={locale === "bn" ? "খাতা" : "Ledger"}
            onClick={() => {
              toggleSimpleMode(false);
              selectTab("finance");
            }}
          />

          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => {
                toggleSimpleMode(false);
                selectTab("voice");
              }}
              aria-label={t(locale, "navVoice")}
              aria-current={!simpleMode && tab === "voice" ? "page" : undefined}
              className={`relative -mt-6 flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-gradient-to-br from-[#0f766e] via-[#0d9488] to-[#d97706] text-white shadow-[0_8px_22px_-4px_rgba(15,118,110,0.58)] ring-4 ring-[var(--bg-surface)] transition-all duration-150 active:scale-95 ${
                !simpleMode && tab === "voice" ? "scale-105 ring-amber-200" : "hover:brightness-105"
              }`}
            >
              <Mic className="h-6 w-6" aria-hidden="true" />
            </button>
            <span className="mt-1 text-[10px] font-extrabold text-[#046c4e]">
              {locale === "bn" ? "বলুন" : "Speak"}
            </span>
          </div>

          <MobileTabButton
            active={!simpleMode && tab === "properties"}
            icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
            label={locale === "bn" ? "ফ্ল্যাট" : "Units"}
            onClick={() => {
              toggleSimpleMode(false);
              selectTab("properties");
            }}
          />
          <MobileTabButton
            active={
              mobileMenuOpen ||
              tab === "tenants" ||
              tab === "maintenance" ||
              tab === "logs"
            }
            icon={<Menu className="h-5 w-5" aria-hidden="true" />}
            label={locale === "bn" ? "আরও" : "More"}
            onClick={() => setMobileMenuOpen((v) => !v)}
          />
        </div>
      </nav>

      {/* NATIVE MOBILE "MORE" BOTTOM SHEET */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-[#09110e]/60 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-title"
            className="animate-sheet-up max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border-t border-[var(--border-default)] bg-[var(--bg-surface)] p-5 pb-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 h-1.5 w-11 rounded-full bg-[var(--border-strong)]/80" aria-hidden="true" />
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#ecfdf5] text-sm font-extrabold text-[#046c4e]">
                  {userInitials}
                </div>
                <div>
                  <p id="mobile-more-title" className="text-sm font-extrabold text-[var(--ink-primary)]">
                    {cleanUserName || (locale === "bn" ? "বাড়িওয়ালা" : "Landlord")}
                  </p>
                  <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                    {locale === "bn" ? "সব বিভাগ ও সেটিংস" : "All sections & settings"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={locale === "bn" ? "মেনু বন্ধ করুন" : "Close menu"}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-secondary)] active:scale-95"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Live Marketplace Quick-Jump Card */}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setExploreMode(true);
                try {
                  window.history.pushState({}, "", "/explore");
                } catch {
                  // Ignore history errors
                }
              }}
              className="mb-3 flex min-h-12 w-full cursor-pointer items-center justify-between rounded-2xl border border-emerald-200 bg-gradient-to-r from-[#064e3b] to-[#046c4e] px-4 py-3 text-left text-xs font-bold text-white shadow-sm active:scale-[0.98]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Building2 className="h-4 w-4 text-emerald-200" aria-hidden="true" />
                <span>
                  {locale === "bn"
                    ? "রেন্টরেডি মার্কেটপ্লেস দেখুন (/explore)"
                    : "Open Live Marketplace (/explore)"}
                </span>
              </span>
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold">
                LIVE →
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              {allNavItems.map((item) => {
                const active = !simpleMode && tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      toggleSimpleMode(false);
                      selectTab(item.id);
                    }}
                    className={`flex min-h-12 cursor-pointer items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-bold transition-all active:scale-[0.97] ${
                      active
                        ? "border-[#a7f3d0] bg-[#ecfdf5] text-[#046c4e]"
                        : "border-[var(--border-default)] bg-[var(--bg-rail)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => switchPortal("tenant")}
                className="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs font-bold text-blue-900 transition-all active:scale-[0.97]"
              >
                <Users className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <span className="truncate">{locale === "bn" ? "ভাড়াটিয়া পোর্টাল" : "Tenant Portal"}</span>
              </button>
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => switchPortal("admin")}
                  className="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-teal-300 transition-all active:scale-[0.97]"
                >
                  <ShieldCheck className="h-4 w-4 text-teal-400" aria-hidden="true" />
                  <span className="truncate">Admin Console</span>
                </button>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-rail)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)]"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                )}
                {theme === "dark"
                  ? locale === "bn"
                    ? "লাইট মোড"
                    : "Light Mode"
                  : locale === "bn"
                    ? "ডার্ক মোড"
                    : "Dark Mode"}
              </button>
              <button
                type="button"
                onClick={toggleLargeText}
                aria-pressed={largeText}
                className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  largeText
                    ? "border-[#046c4e] bg-[#ecfdf5] text-[#046c4e]"
                    : "border-[var(--border-default)] bg-[var(--bg-rail)] text-[var(--ink-primary)]"
                }`}
              >
                <Type className="h-4 w-4" aria-hidden="true" />
                {locale === "bn" ? (largeText ? "বড় লেখা ✓" : "বড় লেখা A+") : largeText ? "Large Text ✓" : "Large Text A+"}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setSubscriptionOpen(true);
              }}
              className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-semibold text-emerald-950"
            >
              <span className="inline-flex items-center gap-2.5">
                <Crown className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                {locale === "bn" ? "প্ল্যান ও ৩০ দিনের প্রো সাবস্ক্রিপশন" : "Plan & 30-Day Pro Subscription"}
              </span>
              <span className="font-bold text-[#046c4e]">
                {subscription?.plan_tier === "pro"
                  ? `${subscription.days_remaining ?? 30}d`
                  : subscription?.plan_tier === "multi_building"
                    ? "Multi"
                    : "Free"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setSettingsOpen(true);
              }}
              className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-rail)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[#ecfdf5] hover:text-[#046c4e]"
            >
              <span className="inline-flex items-center gap-2.5">
                <Settings className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
                {locale === "bn" ? "মালিকের নাম ও প্রোফাইল সেটিংস" : "Owner Name & Profile Settings"}
              </span>
              <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                {locale === "bn" ? "সম্পাদনা" : "Edit"}
              </span>
            </button>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3.5 text-xs">
              <div className="flex items-center gap-2.5 font-medium text-[var(--ink-muted)]">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLegalDoc("privacy");
                  }}
                  className="cursor-pointer hover:text-[#046c4e] hover:underline"
                >
                  {locale === "bn" ? "গোপনীয়তা" : "Privacy"}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLegalDoc("terms");
                  }}
                  className="cursor-pointer hover:text-[#046c4e] hover:underline"
                >
                  {locale === "bn" ? "শর্তাবলি" : "Terms"}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setLegalDoc("cookies");
                  }}
                  className="cursor-pointer hover:text-[#046c4e] hover:underline"
                >
                  {locale === "bn" ? "কুকি" : "Cookies"}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-rose-700 hover:underline"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {t(locale, "signOut")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PASSWORD RECOVERY MODAL */}
      <Modal
        open={recoveryMode}
        onClose={() => setRecoveryMode(false)}
        titleId="recovery-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
        title={
          <span className="inline-flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "নতুন পাসওয়ার্ড সেট করুন" : "Set New Password"}
          </span>
        }
      >
        <form onSubmit={handlePasswordRecoverySubmit} className="space-y-4">
          <Field
            id="recovery-new-pw"
            label={
              locale === "bn"
                ? "নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)"
                : "New Password (min 8 characters)"
            }
            required
          >
            <Input
              id="recovery-new-pw"
              type={showRecoveryPw ? "text" : "password"}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShowRecoveryPw((v) => !v)}
                  aria-label={
                    showRecoveryPw
                      ? locale === "bn"
                        ? "পাসওয়ার্ড লুকান"
                        : "Hide password"
                      : locale === "bn"
                        ? "পাসওয়ার্ড দেখুন"
                        : "Show password"
                  }
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
                >
                  {showRecoveryPw ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
            />
          </Field>

          <Field
            id="recovery-confirm-pw"
            label={locale === "bn" ? "পাসওয়ার্ড নিশ্চিত করুন" : "Confirm New Password"}
            required
          >
            <Input
              id="recovery-confirm-pw"
              type={showRecoveryPw ? "text" : "password"}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </Field>

          {recoveryError && <AlertBanner tone="error" message={recoveryError} />}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setRecoveryMode(false)}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" loading={updatingPassword}>
              {locale === "bn" ? "পাসওয়ার্ড আপডেট করুন" : "Update Password"}
            </Button>
          </div>
        </form>
      </Modal>

      {settingsOpen && (
        <Suspense fallback={null}>
          <ProfileSettingsModal
            open={settingsOpen}
            accessToken={token}
            locale={locale}
            email={userEmail}
            initialName={cleanUserName}
            initialPhone={profilePhone}
            initialPayoutBkash={payoutBkash}
            initialPayoutNagad={payoutNagad}
            initialPayoutBank={payoutBank}
            phoneVerifiedAt={phoneVerifiedAt}
            nidStatus={nidStatus}
            nidLast4={nidLast4}
            nidVerifiedAt={nidVerifiedAt}
            closureRequestedAt={closureRequestedAt}
            onClose={() => setSettingsOpen(false)}
            onToast={showToast}
            onOpenOtpVerify={(phoneToVerify) => {
              setSettingsOpen(false);
              setOtpModalState({ open: true, phone: phoneToVerify, isPostSignup: false });
            }}
            onOpenNidVerify={() => {
              setSettingsOpen(false);
              setNidModalOpen(true);
            }}
            onClosureRequested={(ts) => {
              setClosureRequestedAt(ts);
              setSettingsOpen(false);
              showToast(
                locale === "bn"
                  ? "অ্যাকাউন্ট বন্ধের অনুরোধ (PDPA) সফলভাবে নথিভুক্ত হয়েছে।"
                  : "Account closure request recorded (30-day PDPA cooling-off)."
              );
              void handleSignOut();
            }}
            onSaved={(updated) => {
              setProfileName(updated.full_name);
              setProfilePhone(updated.phone_e164 ?? "");
              if (updated.payout_bkash !== undefined) setPayoutBkash(updated.payout_bkash);
              if (updated.payout_nagad !== undefined) setPayoutNagad(updated.payout_nagad);
              if (updated.payout_bank_details !== undefined) setPayoutBank(updated.payout_bank_details);
              if (updated.phone_verified_at !== undefined) {
                setPhoneVerifiedAt(updated.phone_verified_at);
              }
              showToast(
                locale === "bn"
                  ? "মালিকের নাম ও প্রোফাইল আপডেট হয়েছে!"
                  : "Owner name and profile updated!"
              );
            }}
          />
        </Suspense>
      )}

      {otpModalState.open && (
        <Suspense fallback={null}>
          <ApplinkOtpModal
            open={otpModalState.open}
            accessToken={token}
            locale={locale}
            initialPhone={otpModalState.phone || profilePhone}
            isPostSignup={otpModalState.isPostSignup}
            onClose={() => setOtpModalState((s) => ({ ...s, open: false }))}
            onVerified={({ phoneE164, verifiedAt }) => {
              setProfilePhone(phoneE164);
              setPhoneVerifiedAt(verifiedAt);
              showToast(
                locale === "bn"
                  ? "Banglalink AppLink OTP যাচাই ও SMS সক্রিয় হয়েছে!"
                  : "Banglalink AppLink OTP verified & SMS activated!"
              );
            }}
          />
        </Suspense>
      )}

      {smsDraft && (
        <Suspense fallback={null}>
          <SmsModal
            draft={smsDraft}
            accessToken={token}
            locale={locale}
            onClose={() => setSmsDraft(null)}
            onSent={showToast}
          />
        </Suspense>
      )}

      {nidModalOpen && (
        <Suspense fallback={null}>
          <NidVerifyModal
            open={nidModalOpen}
            accessToken={token}
            locale={locale}
            target={{
              type: "profile",
              name: cleanUserName || (locale === "bn" ? "বাড়িওয়ালা" : "Landlord")
            }}
            onClose={() => setNidModalOpen(false)}
            onVerified={({ nid_status, nid_last4, nid_verified_at }) => {
              setNidStatus(
                nid_status === "verified_ec" ? "verified_ec" : "verified_hashed"
              );
              setNidLast4(nid_last4);
              setNidVerifiedAt(nid_verified_at);
              showToast(
                locale === "bn"
                  ? `NID (******${nid_last4}) PDPA সুরক্ষিতভাবে যাচাই হয়েছে!`
                  : `NID (******${nid_last4}) verified & privacy-hashed!`
              );
            }}
          />
        </Suspense>
      )}

      {subscriptionOpen && (
        <Suspense fallback={null}>
          <SubscriptionModal
            open={subscriptionOpen}
            accessToken={token}
            locale={locale}
            subscription={subscription}
            onClose={() => setSubscriptionOpen(false)}
            onUpdated={(nextSub) => {
              setSubscription(nextSub);
              showToast(
                locale === "bn"
                  ? "৩০ দিনের সাবস্ক্রিপশন সফলভাবে সক্রিয় হয়েছে!"
                  : "30-day subscription activated successfully!"
              );
            }}
          />
        </Suspense>
      )}

      {legalDoc && (
        <Suspense fallback={null}>
          <LegalModal
            doc={legalDoc}
            locale={locale}
            onChangeDoc={setLegalDoc}
            onClose={() => setLegalDoc(null)}
          />
        </Suspense>
      )}
    </div>
  );
}

function MobileTabButton({
  active,
  icon,
  label,
  onClick
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={`flex min-h-12 cursor-pointer flex-col items-center justify-center gap-0.5 py-1 transition-all active:scale-95 ${
        active ? "text-[#046c4e]" : "text-[var(--ink-muted)]"
      }`}
    >
      <span
        className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
          active ? "bg-[#ecfdf5] text-[#046c4e]" : ""
        }`}
      >
        {icon}
      </span>
      <span className="text-[10px] font-extrabold">{label}</span>
    </button>
  );
}

function ViewSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-8 w-52 animate-pulse rounded-lg bg-slate-200/80" />
      <SkeletonCards count={4} cols="sm:grid-cols-2 lg:grid-cols-4" />
    </div>
  );
}
