import { bdtToPaisa, formatBdt } from "@rentready/shared/money";
import {
  AlertTriangle,
  Bell,
  Building2,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  CreditCard,
  ExternalLink,
  FileCheck2,
  Globe,
  Home,
  KeyRound,
  LogOut,
  Megaphone,
  Moon,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Type,
  Volume2,
  VolumeX,
  Wallet,
  Wrench
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Field, Input, Select, Textarea } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import { AlertBanner, EmptyState, SkeletonCards } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { formatDhakaDate, formatDhakaDateTime } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";
import { isTtsSupported, speakText, stopSpeaking } from "../../lib/speech";

const ExploreFlatsView = lazy(() =>
  import("../../features/public/ExploreFlatsView").then((m) => ({ default: m.ExploreFlatsView }))
);

interface TenantTenancyItem {
  tenancy_id: string;
  tenant_id: string;
  unit_id: string;
  landlord_id: string;
  start_date: string;
  end_date: string | null;
  monthly_rent_paisa: number;
  rent_due_day: number;
  status: string;
  unit_code: string;
  floor_label: string | null;
  size_sqft: number | null;
  property_id: string;
  property_name: string;
  property_address: string;
  property_city: string;
  area_name: string | null;
  caretaker_name: string | null;
  caretaker_phone: string | null;
  landlord_name: string;
  landlord_nid_verified: boolean;
  landlord_phone_verified: boolean;
  payout_bkash: string | null;
  payout_nagad: string | null;
  payout_bank_details: string | null;
}

interface TenantObligationItem {
  obligation_id: string;
  tenancy_id: string;
  unit_code: string;
  property_name: string;
  billing_month: string;
  base_rent_paisa: number;
  utility_charges_paisa: number;
  amount_due_paisa: number;
  due_date: string;
  allocated_paisa: number;
  outstanding_paisa: number;
  derived_status: string;
}

interface TenantPaymentItem {
  payment_id: string;
  tenancy_id: string;
  amount_paisa: number;
  payment_method: string;
  paid_at: string;
  reference_no: string | null;
  is_reversal: boolean;
  unit_code: string;
  property_name: string;
  receipt_code: string;
}

interface TenantClaimItem {
  id: string;
  tenancy_id: string;
  obligation_id: string | null;
  amount_paisa: number;
  payment_method: string;
  reference_no: string;
  note: string | null;
  status: "pending" | "approved" | "rejected";
  landlord_note: string | null;
  payment_id: string | null;
  created_at: string;
  reviewed_at: string | null;
}

interface TenantNoticeItem {
  id: string;
  property_id: string;
  property_name: string;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
}

interface TenantMaintenanceItem {
  id: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "open" | "in_progress" | "resolved";
  created_at: string;
  unit_code: string | null;
  property_name: string | null;
}

interface TenantApplicationItem {
  id: string;
  unit_id: string;
  unit_code: string;
  default_rent_paisa: number;
  listing_category: string | null;
  property_name: string;
  area_name: string | null;
  city: string;
  preferred_move_in: string;
  message: string | null;
  status: "pending" | "approved" | "declined";
  created_at: string;
  reviewed_at: string | null;
}

interface UserNotificationItem {
  id: string;
  type: "welcome" | "bill_paid" | "claim_submitted" | "claim_rejected" | "system";
  title_en: string;
  title_bn: string;
  body_en: string;
  body_bn: string;
  amount_paisa: number | null;
  payment_method: string | null;
  reference_no: string | null;
  receipt_code: string | null;
  payment_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

interface TenantHomePayload {
  tenancies: TenantTenancyItem[];
  obligations: TenantObligationItem[];
  payments: TenantPaymentItem[];
  claims: TenantClaimItem[];
  notices: TenantNoticeItem[];
  maintenance: TenantMaintenanceItem[];
  applications: TenantApplicationItem[];
  notifications: UserNotificationItem[];
  unread_notifications_count: number;
}

type TenantTab = "home" | "pay" | "requests" | "explore";

export function TenantPortalShell({
  accessToken,
  userName,
  userEmail,
  locale,
  theme,
  largeText,
  onToggleLocale,
  onToggleTheme,
  onToggleLargeText,
  onSwitchToLandlord,
  onOpenVerifyReceipt,
  onSignOut,
  onToast
}: {
  accessToken: string;
  userName: string;
  userEmail: string;
  locale: Locale;
  theme: "light" | "dark";
  largeText: boolean;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onToggleLargeText: () => void;
  onSwitchToLandlord: () => void;
  onOpenVerifyReceipt: (code: string) => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<TenantTab>("home");
  const [data, setData] = useState<TenantHomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);

  // Invite code linking form
  const [inviteCode, setInviteCode] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Submit Payment Proof modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedOblId, setSelectedOblId] = useState<string>("");
  const [payAmountBdt, setPayAmountBdt] = useState("");
  const [payMethod, setPayMethod] = useState<"bkash" | "nagad" | "bank" | "cash">("bkash");
  const [payTrxId, setPayTrxId] = useState("");
  const [payNote, setPayNote] = useState("");
  const [submittingPay, setSubmittingPay] = useState(false);

  // Submit Maintenance Ticket modal
  const [maintModalOpen, setMaintModalOpen] = useState(false);
  const [maintTitle, setMaintTitle] = useState("");
  const [maintDesc, setMaintDesc] = useState("");
  const [maintPriority, setMaintPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");
  const [submittingMaint, setSubmittingMaint] = useState(false);

  // Interactive Notification Center modal
  const [notifOpen, setNotifOpen] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: TenantHomePayload }>("/api/tenant/home", accessToken);
      setData(res.data);
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale]);

  useEffect(() => {
    void loadHome();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadHome();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopSpeaking();
    };
  }, [loadHome]);

  const notifications = useMemo(() => data?.notifications ?? [], [data]);
  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );
  const latestUnreadNotification = useMemo(
    () => notifications.find((n) => !n.is_read) ?? null,
    [notifications]
  );

  async function markNotificationRead(notificationId?: string) {
    setMarkingRead(true);
    // Optimistic UI update for instant snappy response
    setData((prev) => {
      if (!prev) return prev;
      const nowIso = new Date().toISOString();
      const updated = prev.notifications.map((n) =>
        !notificationId || n.id === notificationId ? { ...n, is_read: true, read_at: nowIso } : n
      );
      return {
        ...prev,
        notifications: updated,
        unread_notifications_count: updated.filter((n) => !n.is_read).length
      };
    });
    try {
      await apiFetch("/api/tenant/notifications/read", accessToken, {
        method: "POST",
        body: JSON.stringify(notificationId ? { notification_id: notificationId } : {})
      });
    } catch {
      // Reload authoritative state on failure
      void loadHome();
    } finally {
      setMarkingRead(false);
    }
  }

  const activeTenancy = useMemo(
    () => data?.tenancies.find((t) => t.status === "active") ?? data?.tenancies[0] ?? null,
    [data]
  );

  const totalDuePaisa = useMemo(
    () =>
      (data?.obligations ?? []).reduce(
        (sum, ob) => sum + Math.max(0, Number(ob.outstanding_paisa ?? 0)),
        0
      ),
    [data]
  );

  const openObligations = useMemo(
    () => (data?.obligations ?? []).filter((o) => o.outstanding_paisa > 0),
    [data]
  );

  const pendingClaimsCount = useMemo(
    () => (data?.claims ?? []).filter((c) => c.status === "pending").length,
    [data]
  );

  function copyValue(key: string, value: string) {
    if (!value) return;
    void navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    onToast(locale === "bn" ? "কপি করা হয়েছে!" : "Copied to clipboard!");
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2200);
  }

  function handleSpeakSummary() {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    if (!activeTenancy) return;
    const dueBdt = Math.round(totalDuePaisa / 100);
    const rentBdt = Math.round(activeTenancy.monthly_rent_paisa / 100);
    const text =
      locale === "bn"
        ? `আপনার ফ্ল্যাট ${activeTenancy.unit_code}, ${activeTenancy.property_name}। মাসিক ভাড়া ${rentBdt} টাকা। বর্তমানে মোট বকেয়া ${dueBdt > 0 ? `${dueBdt} টাকা` : "শূন্য টাকা, সব ভাড়া পরিশোধিত"}।`
        : `Your flat is ${activeTenancy.unit_code} at ${activeTenancy.property_name}. Monthly rent is ${rentBdt} taka. Current due balance is ${dueBdt > 0 ? `${dueBdt} taka` : "zero, all paid"}.`;
    setSpeaking(true);
    speakText(text, locale, () => setSpeaking(false));
  }

  async function handleLinkByCode(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = inviteCode.trim().toUpperCase();
    if (cleaned.length < 5) return;
    setLinking(true);
    setLinkError(null);
    try {
      await apiFetch("/api/tenant/link", accessToken, {
        method: "POST",
        body: JSON.stringify({ invite_code: cleaned })
      });
      setInviteCode("");
      onToast(
        locale === "bn"
          ? "আপনার ফ্ল্যাট সফলভাবে যুক্ত হয়েছে!"
          : "Your flat has been linked to your Tenant Portal!"
      );
      await loadHome();
    } catch (err) {
      setLinkError(toFriendlyError(err, locale));
    } finally {
      setLinking(false);
    }
  }

  function openPayClaimSheet(obl?: TenantObligationItem) {
    const target = obl ?? openObligations[0];
    setSelectedOblId(target?.obligation_id ?? "");
    const suggestedPaisa = target?.outstanding_paisa ?? activeTenancy?.monthly_rent_paisa ?? 0;
    setPayAmountBdt(suggestedPaisa > 0 ? String(Math.round(suggestedPaisa / 100)) : "");
    setPayMethod("bkash");
    setPayTrxId("");
    setPayNote("");
    setPayModalOpen(true);
  }

  async function handleSubmitPaymentClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTenancy) return;
    let paisa = 0;
    try {
      paisa = bdtToPaisa(payAmountBdt);
    } catch {
      paisa = 0;
    }
    if (!paisa || paisa <= 0) {
      onToast(locale === "bn" ? "সঠিক টাকার পরিমাণ লিখুন।" : "Enter a valid positive amount.");
      return;
    }
    if (payTrxId.trim().length < 3) {
      onToast(locale === "bn" ? "সঠিক TrxID বা রেফারেন্স লিখুন।" : "Enter a valid TrxID or reference.");
      return;
    }

    setSubmittingPay(true);
    try {
      const idemKey = `tclaim-${activeTenancy.tenancy_id.slice(0, 8)}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await apiFetch("/api/tenant/payment-claims", accessToken, {
        method: "POST",
        body: JSON.stringify({
          tenancy_id: activeTenancy.tenancy_id,
          obligation_id: selectedOblId || undefined,
          amount_paisa: paisa,
          payment_method: payMethod,
          reference_no: payTrxId.trim(),
          note: payNote.trim() || undefined,
          idempotency_key: idemKey
        })
      });
      setPayModalOpen(false);
      onToast(
        locale === "bn"
          ? "পেমেন্ট প্রুফ জমা হয়েছে! বাড়িওয়ালা যাচাই করলেই অফিসিয়াল SMS ও QR রসিদ পাবেন।"
          : "Payment proof submitted! Once your landlord verifies it, your QR receipt & SMS will be issued."
      );
      await loadHome();
    } catch (err) {
      onToast(toFriendlyError(err, locale));
    } finally {
      setSubmittingPay(false);
    }
  }

  async function handleSubmitMaintenance(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTenancy) return;
    setSubmittingMaint(true);
    try {
      await apiFetch("/api/tenant/maintenance", accessToken, {
        method: "POST",
        body: JSON.stringify({
          tenancy_id: activeTenancy.tenancy_id,
          title: maintTitle.trim(),
          description: maintDesc.trim(),
          priority: maintPriority
        })
      });
      setMaintModalOpen(false);
      setMaintTitle("");
      setMaintDesc("");
      setMaintPriority("medium");
      onToast(
        locale === "bn"
          ? "মেরামত অনুরোধ বাড়িওয়ালার কাছে পাঠানো হয়েছে!"
          : "Repair ticket sent to your landlord!"
      );
      await loadHome();
    } catch (err) {
      onToast(toFriendlyError(err, locale));
    } finally {
      setSubmittingMaint(false);
    }
  }

  const navItems: Array<{ id: TenantTab; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: "home",
      label: locale === "bn" ? "আমার বাসা" : "My Home",
      icon: <Home className="h-4.5 w-4.5" aria-hidden="true" />
    },
    {
      id: "pay",
      label: locale === "bn" ? "ভাড়া ও রসিদ" : "Pay & Receipts",
      icon: <Wallet className="h-4.5 w-4.5" aria-hidden="true" />,
      badge: openObligations.length > 0 ? openObligations.length : undefined
    },
    {
      id: "requests",
      label: locale === "bn" ? "নোটিশ ও মেরামত" : "Notices & Repairs",
      icon: <Bell className="h-4.5 w-4.5" aria-hidden="true" />,
      badge: (data?.notices.length ?? 0) > 0 ? data?.notices.length : undefined
    },
    {
      id: "explore",
      label: locale === "bn" ? "বাসা খুঁজুন" : "Explore Flats",
      icon: <Compass className="h-4.5 w-4.5" aria-hidden="true" />
    }
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] pb-24 md:pb-10">
      {/* Top Sticky Portal Header */}
      <header className="glass-bar sticky top-0 z-30 border-b border-[var(--border-default)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1d4ed8] to-[#0f766e] text-white shadow-sm">
              <Home className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-extrabold tracking-tight">RentReady</span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                  {locale === "bn" ? "ভাড়াটিয়া পোর্টাল" : "Tenant Portal"}
                </span>
              </div>
              <p className="max-w-[170px] truncate text-[11px] font-medium text-[var(--ink-muted)] sm:max-w-none">
                {userName || userEmail}
              </p>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav
            aria-label={locale === "bn" ? "ভাড়াটিয়া নেভিগেশন" : "Tenant navigation"}
            className="hidden items-center gap-1 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1 md:flex"
          >
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                    active
                      ? "bg-[var(--bg-surface)] text-[#1d4ed8] shadow-xs"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Utility Controls */}
          <div className="flex items-center gap-1.5">
            {/* Interactive Notification Center Bell */}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={
                locale === "bn"
                  ? `নোটিফিকেশন (${unreadNotifCount}টি অপঠিত)`
                  : `Notifications (${unreadNotifCount} unread)`
              }
              title={locale === "bn" ? "নোটিফিকেশন" : "Notifications"}
              className={`relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-all active:scale-95 ${
                unreadNotifCount > 0
                  ? "border-blue-300 bg-blue-50 text-[#1d4ed8]"
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotifCount > 0 && (
                <span className="tabular-nums absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white ring-2 ring-[var(--bg-surface)]">
                  {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onSwitchToLandlord}
              title={locale === "bn" ? "বাড়িওয়ালা পোর্টালে যান" : "Switch to Landlord Portal"}
              className="hidden cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--ink-secondary)] hover:border-[#0f766e] hover:text-[#0f766e] sm:inline-flex"
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{locale === "bn" ? "বাড়িওয়ালা মোড" : "Landlord Mode"}</span>
            </button>
            <button
              type="button"
              onClick={onToggleLargeText}
              aria-label={locale === "bn" ? "বড় অক্ষর" : "Toggle large text"}
              className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border text-xs font-extrabold ${
                largeText
                  ? "border-blue-500 bg-blue-50 text-blue-700"
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
              }`}
            >
              <Type className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={locale === "bn" ? "থিম পরিবর্তন" : "Toggle theme"}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleLocale}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--ink-primary)]"
            >
              <Globe className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span>{locale === "bn" ? "EN" : "বাংলা"}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label={locale === "bn" ? "লগআউট" : "Sign out"}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-rose-600 hover:bg-rose-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        {error && <AlertBanner tone="error" message={error} />}

        {tab === "explore" ? (
          <div className="space-y-6">
            {/* My Marketplace Lease Applications */}
            {(data?.applications.length ?? 0) > 0 && (
              <Card>
                <CardHeader
                  title={locale === "bn" ? "আমার বাসা ভাড়ার আবেদনসমূহ" : "My Marketplace Applications"}
                  subtitle={
                    locale === "bn"
                      ? "আপনি যে ফ্ল্যাটগুলোর জন্য আবেদন করেছেন তার লাইভ স্ট্যাটাস"
                      : "Live status of flat & dorm lease requests you submitted"
                  }
                />
                <CardBody className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {data?.applications.map((app) => (
                    <div
                      key={app.id}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-[var(--ink-primary)]">
                          {app.property_name} · {app.unit_code}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                          {app.area_name ? `${app.area_name}, ` : ""}
                          {app.city} · {formatBdt(app.default_rent_paisa)}/mo
                        </p>
                        <p className="mt-1 text-[11px] font-semibold text-[var(--ink-secondary)]">
                          {locale === "bn" ? "উঠার তারিখ:" : "Move-in:"}{" "}
                          {formatDhakaDate(app.preferred_move_in, locale)}
                        </p>
                      </div>
                      <Badge
                        tone={
                          app.status === "approved"
                            ? "emerald"
                            : app.status === "declined"
                              ? "rose"
                              : "amber"
                        }
                      >
                        {app.status === "approved"
                          ? locale === "bn"
                            ? "অনুমোদিত ✓"
                            : "Approved"
                          : app.status === "declined"
                            ? locale === "bn"
                              ? "প্রত্যাখ্যাত"
                              : "Declined"
                            : locale === "bn"
                              ? "অপেক্ষমাণ"
                              : "Pending"}
                      </Badge>
                    </div>
                  ))}
                </CardBody>
              </Card>
            )}

            <Suspense fallback={<SkeletonCards count={3} />}>
              <ExploreFlatsView
                locale={locale}
                theme={theme}
                largeText={largeText}
                accessToken={accessToken}
                embedded
                onToggleLocale={onToggleLocale}
                onToggleTheme={onToggleTheme}
                onToggleLargeText={onToggleLargeText}
                onBackHome={() => setTab("home")}
                onRequestSubmitted={() => void loadHome()}
              />
            </Suspense>
          </div>
        ) : loading && !data ? (
          <SkeletonCards count={4} />
        ) : (
          <>
            {/* TAB 1: MY HOME */}
            {tab === "home" && (
              <div className="animate-fade-up space-y-5">
                {/* Interactive Live Notification Highlight Banner (Welcome or Monthly Bill Paid with TrxID) */}
                {latestUnreadNotification && (
                  <div
                    role="status"
                    className={`rounded-2xl border p-4 shadow-xs transition-all ${
                      latestUnreadNotification.type === "bill_paid"
                        ? "border-emerald-300/90 bg-emerald-50/75"
                        : latestUnreadNotification.type === "claim_rejected"
                          ? "border-rose-300/90 bg-rose-50/75"
                          : "border-blue-300/90 bg-blue-50/75"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                            latestUnreadNotification.type === "bill_paid"
                              ? "bg-emerald-600 text-white"
                              : latestUnreadNotification.type === "claim_rejected"
                                ? "bg-rose-600 text-white"
                                : "bg-[#1d4ed8] text-white"
                          }`}
                        >
                          {latestUnreadNotification.type === "bill_paid" ? (
                            <CheckCircle2 className="h-4.5 w-4.5" aria-hidden="true" />
                          ) : latestUnreadNotification.type === "claim_rejected" ? (
                            <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
                          ) : (
                            <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                              {locale === "bn"
                                ? latestUnreadNotification.title_bn
                                : latestUnreadNotification.title_en}
                            </p>
                            <Badge
                              tone={
                                latestUnreadNotification.type === "bill_paid"
                                  ? "emerald"
                                  : latestUnreadNotification.type === "claim_rejected"
                                    ? "rose"
                                    : "blue"
                              }
                            >
                              {locale === "bn" ? "নতুন" : "New"}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                            {locale === "bn"
                              ? latestUnreadNotification.body_bn
                              : latestUnreadNotification.body_en}
                          </p>
                          {(latestUnreadNotification.reference_no ||
                            latestUnreadNotification.receipt_code) && (
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                              {latestUnreadNotification.reference_no && (
                                <span className="tabular-nums rounded-lg bg-white/80 px-2 py-0.5 font-mono font-bold text-[var(--ink-primary)] ring-1 ring-black/10">
                                  TrxID: {latestUnreadNotification.reference_no}
                                </span>
                              )}
                              {latestUnreadNotification.receipt_code && (
                                <span className="tabular-nums rounded-lg bg-white/80 px-2 py-0.5 font-mono font-bold text-emerald-800 ring-1 ring-emerald-200">
                                  {latestUnreadNotification.receipt_code}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {latestUnreadNotification.receipt_code && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              void markNotificationRead(latestUnreadNotification.id);
                              onOpenVerifyReceipt(latestUnreadNotification.receipt_code!);
                            }}
                          >
                            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                            {locale === "bn" ? "QR রসিদ" : "QR Receipt"}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setNotifOpen(true)}
                        >
                          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                          {locale === "bn"
                            ? `সব দেখুন (${notifications.length})`
                            : `All (${notifications.length})`}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void markNotificationRead(latestUnreadNotification.id)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {locale === "bn" ? "পড়া হয়েছে" : "Got it"}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTenancy ? (
                  <>
                    {/* Cobalt-Teal Home Passbook Hero Card */}
                    <section className="tenant-hero relative overflow-hidden rounded-3xl p-5 text-white sm:p-7">
                      <div className="relative z-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/18 px-3 py-1 text-[11px] font-bold backdrop-blur-xs">
                              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {activeTenancy.property_name}
                            </span>
                            {activeTenancy.landlord_nid_verified && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-bold text-emerald-100 ring-1 ring-emerald-300/35">
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                {locale === "bn" ? "মালিক NID যাচাইকৃত" : "NID Verified Owner"}
                              </span>
                            )}
                          </div>

                          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                            {locale === "bn" ? `ফ্ল্যাট ${activeTenancy.unit_code}` : `Flat ${activeTenancy.unit_code}`}
                            {activeTenancy.floor_label ? ` · ${activeTenancy.floor_label}` : ""}
                          </h1>
                          <p className="text-xs text-blue-100/90 sm:text-sm">
                            {activeTenancy.property_address}
                            {activeTenancy.area_name ? `, ${activeTenancy.area_name}` : ""}
                          </p>

                          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-blue-100">
                            <span>
                              {locale === "bn" ? "মাসিক ভাড়া:" : "Monthly Rent:"}{" "}
                              <strong className="tabular-nums text-white">
                                {formatBdt(activeTenancy.monthly_rent_paisa)}
                              </strong>
                            </span>
                            <span>
                              {locale === "bn" ? "মালিক:" : "Owner:"}{" "}
                              <strong className="text-white">{activeTenancy.landlord_name}</strong>
                            </span>
                            <span>
                              {locale === "bn" ? "ভাড়ার তারিখ:" : "Due Day:"}{" "}
                              <strong className="text-white">{activeTenancy.rent_due_day}</strong>
                            </span>
                          </div>
                        </div>

                        {/* Live Due / Paid Status Box */}
                        <div className="flex flex-col items-start gap-2.5 rounded-2xl border border-white/18 bg-white/12 p-4 backdrop-blur-md sm:min-w-[230px] sm:items-end">
                          <span className="text-[11px] font-bold tracking-wide text-blue-100 uppercase">
                            {totalDuePaisa > 0
                              ? locale === "bn"
                                ? "বর্তমান বকেয়া"
                                : "Current Due Balance"
                              : locale === "bn"
                                ? "ভাড়ার অবস্থা"
                                : "Rent Status"}
                          </span>
                          <p className="tabular-nums text-2xl font-extrabold text-white sm:text-3xl">
                            {totalDuePaisa > 0
                              ? formatBdt(totalDuePaisa)
                              : locale === "bn"
                                ? "সব পরিশোধ ✓"
                                : "All Paid ✓"}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              onClick={() => openPayClaimSheet()}
                              className="!border-white/30 !bg-white !text-[#1d4ed8] hover:!bg-blue-50"
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              {locale === "bn" ? "ভাড়া দিয়েছি (TrxID)" : "Submit Payment TrxID"}
                            </Button>
                            {isTtsSupported() && (
                              <button
                                type="button"
                                onClick={handleSpeakSummary}
                                aria-label={locale === "bn" ? "বাংলায় শুনুন" : "Read summary aloud"}
                                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/18 text-white hover:bg-white/25"
                              >
                                {speaking ? (
                                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* 4 Instant Quick-Action Tiles */}
                    <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => openPayClaimSheet()}
                        className="surface-card flex cursor-pointer flex-col items-start gap-2 rounded-2xl p-4 text-left transition-all hover:border-blue-400 active:scale-[0.98]"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                          <Wallet className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                            {locale === "bn" ? "পেমেন্ট প্রুফ দিন" : "Submit Payment"}
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            {locale === "bn" ? "বিকাশ / নগদ TrxID" : "bKash / Nagad TrxID"}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTab("pay")}
                        className="surface-card flex cursor-pointer flex-col items-start gap-2 rounded-2xl p-4 text-left transition-all hover:border-teal-400 active:scale-[0.98]"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                          <QrCode className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                            {locale === "bn" ? "QR রসিদ ভল্ট" : "QR Receipt Vault"}
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            {data?.payments.length ?? 0}{" "}
                            {locale === "bn" ? "টি যাচাইকৃত রসিদ" : "verified receipts"}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMaintModalOpen(true)}
                        className="surface-card flex cursor-pointer flex-col items-start gap-2 rounded-2xl p-4 text-left transition-all hover:border-amber-400 active:scale-[0.98]"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                          <Wrench className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                            {locale === "bn" ? "মেরামত আবেদন" : "Report Repair"}
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            {locale === "bn" ? "পানি, বিদ্যুৎ বা লিফট" : "Plumbing, power, etc."}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTab("requests")}
                        className="surface-card flex cursor-pointer flex-col items-start gap-2 rounded-2xl p-4 text-left transition-all hover:border-indigo-400 active:scale-[0.98]"
                      >
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                          <Megaphone className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                            {locale === "bn" ? "ভবনের নোটিশ" : "Building Notices"}
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            {data?.notices.length ?? 0}{" "}
                            {locale === "bn" ? "টি ঘোষণা" : "announcements"}
                          </p>
                        </div>
                      </button>
                    </section>

                    {/* Landlord Payout Accounts Card (1-Tap Copy bKash / Nagad / Bank!) */}
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                      <Card className="lg:col-span-7">
                        <CardHeader
                          title={
                            <span className="inline-flex items-center gap-2">
                              <CreditCard className="h-4 w-4 text-blue-600" aria-hidden="true" />
                              {locale === "bn"
                                ? "ভাড়া পাঠানোর নম্বর (বাড়িওয়ালা)"
                                : "Where to Send Rent (Landlord Accounts)"}
                            </span>
                          }
                          subtitle={
                            locale === "bn"
                              ? "নম্বর কপি করে বিকাশ/নগদে ভাড়া পাঠান, তারপর TrxID জমা দিন"
                              : "Copy a verified number, send rent via bKash/Nagad, then submit your TrxID"
                          }
                        />
                        <CardBody className="space-y-2.5">
                          {activeTenancy.payout_bkash ||
                          activeTenancy.payout_nagad ||
                          activeTenancy.payout_bank_details ? (
                            <>
                              {activeTenancy.payout_bkash && (
                                <div className="flex items-center justify-between gap-3 rounded-2xl border border-pink-200/80 bg-pink-50/50 px-4 py-3">
                                  <div>
                                    <p className="text-[11px] font-extrabold text-pink-800 uppercase">
                                      bKash
                                    </p>
                                    <p className="tabular-nums text-sm font-extrabold text-[var(--ink-primary)]">
                                      {activeTenancy.payout_bkash}
                                    </p>
                                  </div>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => copyValue("bkash", activeTenancy.payout_bkash!)}
                                  >
                                    {copiedKey === "bkash" ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                    {copiedKey === "bkash"
                                      ? locale === "bn"
                                        ? "কপি হয়েছে"
                                        : "Copied"
                                      : locale === "bn"
                                        ? "কপি"
                                        : "Copy"}
                                  </Button>
                                </div>
                              )}
                              {activeTenancy.payout_nagad && (
                                <div className="flex items-center justify-between gap-3 rounded-2xl border border-orange-200/80 bg-orange-50/50 px-4 py-3">
                                  <div>
                                    <p className="text-[11px] font-extrabold text-orange-800 uppercase">
                                      Nagad
                                    </p>
                                    <p className="tabular-nums text-sm font-extrabold text-[var(--ink-primary)]">
                                      {activeTenancy.payout_nagad}
                                    </p>
                                  </div>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => copyValue("nagad", activeTenancy.payout_nagad!)}
                                  >
                                    {copiedKey === "nagad" ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                    {copiedKey === "nagad"
                                      ? locale === "bn"
                                        ? "কপি হয়েছে"
                                        : "Copied"
                                      : locale === "bn"
                                        ? "কপি"
                                        : "Copy"}
                                  </Button>
                                </div>
                              )}
                              {activeTenancy.payout_bank_details && (
                                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-4 py-3">
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-extrabold text-[var(--ink-muted)] uppercase">
                                      {locale === "bn" ? "ব্যাংক অ্যাকাউন্ট" : "Bank Transfer"}
                                    </p>
                                    <p className="text-xs font-bold text-[var(--ink-primary)]">
                                      {activeTenancy.payout_bank_details}
                                    </p>
                                  </div>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() =>
                                      copyValue("bank", activeTenancy.payout_bank_details!)
                                    }
                                  >
                                    {copiedKey === "bank" ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </Button>
                                </div>
                              )}
                            </>
                          ) : (
                            <p className="rounded-xl bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--ink-muted)]">
                              {locale === "bn"
                                ? "বাড়িওয়ালা এখনো বিকাশ/নগদ নম্বর সেট করেননি। নগদ বা যেকোনো মাধ্যমে ভাড়া দিয়ে সরাসরি TrxID জমা দিতে পারবেন।"
                                : "Your landlord has not added bKash/Nagad numbers yet. You can still pay in cash/mobile wallet and submit your TrxID below."}
                            </p>
                          )}

                          {activeTenancy.caretaker_name && (
                            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-3.5 py-2.5 text-xs">
                              <span className="font-semibold text-[var(--ink-secondary)]">
                                {locale === "bn" ? "কেয়ারটেকার:" : "Building Caretaker:"}{" "}
                                <strong>{activeTenancy.caretaker_name}</strong>
                              </span>
                              {activeTenancy.caretaker_phone && (
                                <a
                                  href={`tel:${activeTenancy.caretaker_phone}`}
                                  className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline"
                                >
                                  <Phone className="h-3.5 w-3.5" />
                                  {activeTenancy.caretaker_phone}
                                </a>
                              )}
                            </div>
                          )}
                        </CardBody>
                      </Card>

                      {/* Pinned Building Notice & Pending Claims Status */}
                      <Card className="lg:col-span-5">
                        <CardHeader
                          title={
                            locale === "bn"
                              ? "সাম্প্রতিক নোটিশ ও স্ট্যাটাস"
                              : "Latest Notices & Status"
                          }
                          action={
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void loadHome()}
                              aria-label="Refresh"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </Button>
                          }
                        />
                        <CardBody className="space-y-3">
                          {pendingClaimsCount > 0 && (
                            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                              <p className="flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                                <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
                                {locale === "bn"
                                  ? `${pendingClaimsCount}টি পেমেন্ট প্রুফ যাচাইয়ের অপেক্ষায়`
                                  : `${pendingClaimsCount} payment claim(s) awaiting landlord check`}
                              </p>
                              <p className="mt-1 text-[11px] text-amber-800">
                                {locale === "bn"
                                  ? "বাড়িওয়ালা অনুমোদন করলেই অফিসিয়াল QR রসিদ ও SMS পাবেন।"
                                  : "Your official QR receipt & SMS unlock as soon as the landlord approves."}
                              </p>
                            </div>
                          )}

                          {(data?.notices.length ?? 0) > 0 ? (
                            data!.notices.slice(0, 2).map((n) => (
                              <div
                                key={n.id}
                                className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                                    {n.title}
                                  </p>
                                  {n.is_pinned && (
                                    <Badge tone="amber">
                                      {locale === "bn" ? "জরুরি" : "Pinned"}
                                    </Badge>
                                  )}
                                </div>
                                <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-[var(--ink-secondary)]">
                                  {n.body}
                                </p>
                                <p className="mt-1.5 text-[10px] font-semibold text-[var(--ink-muted)]">
                                  {formatDhakaDateTime(n.created_at, locale)}
                                </p>
                              </div>
                            ))
                          ) : (
                            <p className="rounded-xl bg-[var(--bg-subtle)] p-4 text-center text-xs text-[var(--ink-muted)]">
                              {locale === "bn"
                                ? "ভবনের কোনো নতুন নোটিশ নেই।"
                                : "No building notices posted yet."}
                            </p>
                          )}
                        </CardBody>
                      </Card>
                    </div>
                  </>
                ) : (
                  /* No Active Tenancy Yet: Friendly Link Flat Card + Marketplace Launcher */
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    <section className="tenant-hero rounded-3xl p-6 text-white lg:col-span-7 sm:p-8">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold">
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        {locale === "bn" ? "ভাড়াটিয়া পোর্টাল সেটআপ" : "Connect Your Home"}
                      </span>
                      <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                        {locale === "bn"
                          ? "বাড়িওয়ালার ৬-অক্ষরের কোড দিয়ে ফ্ল্যাট যুক্ত করুন"
                          : "Link Your Flat with Your Landlord's 6-Char Invite Code"}
                      </h1>
                      <p className="mt-2 text-xs leading-relaxed text-blue-100 sm:text-sm">
                        {locale === "bn"
                          ? "আপনার মোবাইল নম্বর যদি বাড়িওয়ালার খাতায় আগে থেকেই থাকে, তবে স্বয়ংক্রিয়ভাবে যুক্ত হয়ে যাবে। অথবা বাড়িওয়ালার কাছ থেকে ৬-অক্ষরের কোড নিয়ে নিচে লিখুন।"
                          : "If your phone matches your landlord's record, your flat links automatically. Otherwise, enter your landlord's 6-character invite code below."}
                      </p>

                      <form onSubmit={handleLinkByCode} className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                        <input
                          type="text"
                          value={inviteCode}
                          onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                          placeholder={locale === "bn" ? "যেমন: K7M9P2" : "e.g. K7M9P2"}
                          maxLength={16}
                          required
                          className="min-h-12 flex-1 rounded-2xl border border-white/30 bg-white/15 px-4 text-sm font-extrabold tracking-widest text-white uppercase placeholder:text-blue-200/70 focus:bg-white/20 focus:outline-none"
                        />
                        <Button
                          type="submit"
                          loading={linking}
                          size="lg"
                          className="!border-white !bg-white !text-[#1d4ed8] hover:!bg-blue-50"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          {locale === "bn" ? "ফ্ল্যাট যুক্ত করুন" : "Link My Flat"}
                        </Button>
                      </form>
                      {linkError && (
                        <p className="mt-2.5 rounded-xl bg-rose-500/25 px-3 py-2 text-xs font-bold text-rose-100">
                          {linkError}
                        </p>
                      )}
                    </section>

                    <Card className="lg:col-span-5">
                      <CardBody className="flex h-full flex-col justify-between gap-4 p-6">
                        <div>
                          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-[#0f766e]">
                            <Compass className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <h2 className="mt-3 text-lg font-extrabold text-[var(--ink-primary)]">
                            {locale === "bn"
                              ? "এখনো নতুন বাসা বা মেস খুঁজছেন?"
                              : "Still Looking for a Flat or Student Dorm?"}
                          </h2>
                          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                            {locale === "bn"
                              ? "কোনো দালাল কমিশন ছাড়াই NID-যাচাইকৃত ফ্যামিলি ফ্ল্যাট, ছাত্রাবাস, ব্যাচেলর ও সাবলেট খুঁজুন এবং ১ ক্লিকে আবেদন করুন।"
                              : "Browse 0% broker fee NID-verified family flats, student dorms, bachelor rooms & sublets — and track every application live."}
                          </p>
                        </div>
                        <Button
                          variant="primary"
                          size="lg"
                          onClick={() => setTab("explore")}
                          className="w-full"
                        >
                          <Compass className="h-4 w-4" aria-hidden="true" />
                          {locale === "bn"
                            ? "ভেরিফায়েড মার্কেটপ্লেস দেখুন"
                            : "Browse Verified Marketplace"}
                        </Button>
                      </CardBody>
                    </Card>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: PAY & QR RECEIPTS */}
            {tab === "pay" && (
              <div className="animate-fade-up space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight">
                      {locale === "bn" ? "মাসিক ভাড়া, পেমেন্ট প্রুফ ও QR রসিদ" : "Rent Bills, Payment Proofs & QR Receipts"}
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {locale === "bn"
                        ? "বিকাশ/নগদে ভাড়া পাঠিয়ে TrxID জমা দিন এবং যাচাইকৃত রসিদ সংরক্ষণ করুন"
                        : "Submit bKash/Nagad TrxID proofs and download your tamper-proof QR receipts"}
                    </p>
                  </div>
                  {activeTenancy && (
                    <Button variant="primary" onClick={() => openPayClaimSheet()}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      {locale === "bn" ? "নতুন পেমেন্ট প্রুফ" : "Submit Payment Proof"}
                    </Button>
                  )}
                </div>

                {/* Submitted Claims Timeline */}
                {(data?.claims.length ?? 0) > 0 && (
                  <Card>
                    <CardHeader
                      title={locale === "bn" ? "আমার জমা দেওয়া পেমেন্ট প্রুফ" : "Submitted Payment Claims"}
                      subtitle={
                        locale === "bn"
                          ? "লাইভ যাচাইকরণ ধাপ: জমা → বাড়িওয়ালা যাচাই → অফিসিয়াল রসিদ"
                          : "Live verification timeline: Submitted → Landlord Review → Verified Receipt"
                      }
                    />
                    <CardBody className="space-y-3">
                      {data!.claims.map((claim) => (
                        <div
                          key={claim.id}
                          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/45 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="tabular-nums text-sm font-extrabold text-[var(--ink-primary)]">
                                {formatBdt(claim.amount_paisa)}{" "}
                                <span className="text-xs font-semibold text-[var(--ink-muted)] uppercase">
                                  · {claim.payment_method}
                                </span>
                              </p>
                              <p className="tabular-nums text-xs font-semibold text-[var(--ink-secondary)]">
                                TrxID: {claim.reference_no}
                              </p>
                            </div>
                            <Badge
                              tone={
                                claim.status === "approved"
                                  ? "emerald"
                                  : claim.status === "rejected"
                                    ? "rose"
                                    : "amber"
                              }
                            >
                              {claim.status === "approved"
                                ? locale === "bn"
                                  ? "অনুমোদিত ও রসিদ ইস্যু ✓"
                                  : "Verified & Recorded ✓"
                                : claim.status === "rejected"
                                  ? locale === "bn"
                                    ? "বাতিল হয়েছে"
                                    : "Rejected"
                                  : locale === "bn"
                                    ? "বাড়িওয়ালা যাচাই করছেন..."
                                    : "Awaiting Landlord Check"}
                            </Badge>
                          </div>

                          {/* Visual 3-Step Status Bar */}
                          <div className="mt-3 grid grid-cols-3 gap-1.5">
                            <div className="h-1.5 rounded-full bg-emerald-500" />
                            <div
                              className={`h-1.5 rounded-full ${
                                claim.status === "pending"
                                  ? "animate-pulse bg-amber-400"
                                  : claim.status === "approved"
                                    ? "bg-emerald-500"
                                    : "bg-rose-400"
                              }`}
                            />
                            <div
                              className={`h-1.5 rounded-full ${
                                claim.status === "approved"
                                  ? "bg-emerald-500"
                                  : claim.status === "rejected"
                                    ? "bg-rose-400"
                                    : "bg-[var(--border-default)]"
                              }`}
                            />
                          </div>

                          {claim.landlord_note && (
                            <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                              {locale === "bn" ? "মালিকের মন্তব্য:" : "Landlord note:"}{" "}
                              {claim.landlord_note}
                            </p>
                          )}
                        </div>
                      ))}
                    </CardBody>
                  </Card>
                )}

                {/* Monthly Bills + Confirmed QR Receipts Grid */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <Card>
                    <CardHeader
                      title={locale === "bn" ? "মাসিক ভাড়ার বিলসমূহ" : "Monthly Rent Bills"}
                    />
                    <CardBody className="space-y-2.5">
                      {(data?.obligations.length ?? 0) === 0 ? (
                        <EmptyState
                          icon={<FileCheck2 className="h-6 w-6" />}
                          title={locale === "bn" ? "কোনো বিল এখনো তৈরি হয়নি" : "No bills generated yet"}
                          description={
                            locale === "bn"
                              ? "আপনার ফ্ল্যাট যুক্ত হলে মাসিক ভাড়ার বিল এখানে দেখাবে।"
                              : "Monthly rent obligations will appear here once billed by your landlord."
                          }
                        />
                      ) : (
                        data!.obligations.map((ob) => (
                          <div
                            key={ob.obligation_id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5"
                          >
                            <div>
                              <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                                {ob.billing_month.slice(0, 7)} · {ob.unit_code}
                              </p>
                              <p className="tabular-nums text-xs text-[var(--ink-muted)]">
                                {locale === "bn" ? "মোট:" : "Total:"} {formatBdt(ob.amount_due_paisa)}{" "}
                                · {locale === "bn" ? "পরিশোধ:" : "Paid:"}{" "}
                                {formatBdt(ob.allocated_paisa)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge
                                tone={
                                  ob.derived_status === "paid"
                                    ? "emerald"
                                    : ob.derived_status === "partial"
                                      ? "amber"
                                      : "rose"
                                }
                              >
                                {ob.outstanding_paisa > 0
                                  ? `${locale === "bn" ? "বাকি" : "Due"} ${formatBdt(ob.outstanding_paisa)}`
                                  : locale === "bn"
                                    ? "পরিশোধিত ✓"
                                    : "Paid ✓"}
                              </Badge>
                              {ob.outstanding_paisa > 0 && (
                                <Button
                                  size="sm"
                                  variant="subtle"
                                  onClick={() => openPayClaimSheet(ob)}
                                >
                                  {locale === "bn" ? "TrxID দিন" : "Pay"}
                                </Button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </CardBody>
                  </Card>

                  <Card>
                    <CardHeader
                      title={
                        <span className="inline-flex items-center gap-1.5">
                          <QrCode className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                          {locale === "bn" ? "অফিশিয়াল QR রসিদ ভল্ট" : "Official QR Receipt Vault"}
                        </span>
                      }
                    />
                    <CardBody className="space-y-2.5">
                      {(data?.payments.length ?? 0) === 0 ? (
                        <EmptyState
                          icon={<QrCode className="h-6 w-6" />}
                          title={locale === "bn" ? "এখনো কোনো রসিদ নেই" : "No verified receipts yet"}
                          description={
                            locale === "bn"
                              ? "বাড়িওয়ালা আপনার ভাড়া নিশ্চিত করলেই QR রসিদ এখানে জমা হবে।"
                              : "Confirmed payments automatically generate tamper-proof QR receipts here."
                          }
                        />
                      ) : (
                        data!.payments.map((pay) => (
                          <div
                            key={pay.payment_id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5"
                          >
                            <div>
                              <p className="tabular-nums text-sm font-extrabold text-emerald-700">
                                {formatBdt(pay.amount_paisa)}{" "}
                                <span className="text-[11px] font-bold text-[var(--ink-muted)] uppercase">
                                  · {pay.payment_method}
                                </span>
                              </p>
                              <p className="tabular-nums text-[11px] text-[var(--ink-muted)]">
                                {pay.receipt_code} · {formatDhakaDate(pay.paid_at, locale)}
                              </p>
                            </div>
                            {!pay.is_reversal && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => onOpenVerifyReceipt(pay.receipt_code)}
                              >
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                {locale === "bn" ? "QR রসিদ" : "QR Receipt"}
                              </Button>
                            )}
                          </div>
                        ))
                      )}
                    </CardBody>
                  </Card>
                </div>
              </div>
            )}

            {/* TAB 3: NOTICES & MAINTENANCE */}
            {tab === "requests" && (
              <div className="animate-fade-up grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card>
                  <CardHeader
                    title={
                      <span className="inline-flex items-center gap-2">
                        <Megaphone className="h-4 w-4 text-blue-600" aria-hidden="true" />
                        {locale === "bn" ? "ভবনের নোটিশ বোর্ড" : "Building Notice Board"}
                      </span>
                    }
                  />
                  <CardBody className="space-y-3">
                    {(data?.notices.length ?? 0) === 0 ? (
                      <EmptyState
                        icon={<Megaphone className="h-6 w-6" />}
                        title={locale === "bn" ? "কোনো নোটিশ নেই" : "No building notices"}
                        description={
                          locale === "bn"
                            ? "বাড়িওয়ালা কোনো জরুরি ঘোষণা দিলে এখানে সাথে সাথে দেখা যাবে।"
                            : "Announcements posted by your landlord appear here immediately."
                        }
                      />
                    ) : (
                      data!.notices.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-subtle)]/45 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                              {n.title}
                            </p>
                            {n.is_pinned && (
                              <Badge tone="amber">{locale === "bn" ? "পিন্ড" : "Pinned"}</Badge>
                            )}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)] whitespace-pre-line">
                            {n.body}
                          </p>
                          <p className="mt-2 text-[11px] font-semibold text-[var(--ink-muted)]">
                            {n.property_name} · {formatDhakaDateTime(n.created_at, locale)}
                          </p>
                        </div>
                      ))
                    )}
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader
                    title={
                      <span className="inline-flex items-center gap-2">
                        <Wrench className="h-4 w-4 text-amber-600" aria-hidden="true" />
                        {locale === "bn" ? "আমার মেরামত আবেদনসমূহ" : "My Repair & Maintenance Tickets"}
                      </span>
                    }
                    action={
                      activeTenancy && (
                        <Button size="sm" variant="primary" onClick={() => setMaintModalOpen(true)}>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          {locale === "bn" ? "নতুন অভিযোগ" : "Report Issue"}
                        </Button>
                      )
                    }
                  />
                  <CardBody className="space-y-3">
                    {(data?.maintenance.length ?? 0) === 0 ? (
                      <EmptyState
                        icon={<Wrench className="h-6 w-6" />}
                        title={locale === "bn" ? "কোনো মেরামত আবেদন নেই" : "No repair tickets"}
                        description={
                          locale === "bn"
                            ? "ফ্ল্যাটে কোনো সমস্যা হলে এখান থেকে সরাসরি বাড়িওয়ালাকে জানান।"
                            : "Need a plumber, electrician, or appliance fix? Report it here."
                        }
                      />
                    ) : (
                      data!.maintenance.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                              {m.title}
                            </p>
                            <Badge
                              tone={
                                m.status === "resolved"
                                  ? "emerald"
                                  : m.status === "in_progress"
                                    ? "blue"
                                    : "amber"
                              }
                            >
                              {m.status === "resolved"
                                ? locale === "bn"
                                  ? "সমাধান হয়েছে ✓"
                                  : "Resolved"
                                : m.status === "in_progress"
                                  ? locale === "bn"
                                    ? "কাজ চলছে"
                                    : "In Progress"
                                  : locale === "bn"
                                    ? "জমা হয়েছে"
                                    : "Reported"}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs text-[var(--ink-secondary)]">{m.description}</p>
                          <p className="mt-2 text-[11px] font-semibold text-[var(--ink-muted)]">
                            {formatDhakaDateTime(m.created_at, locale)}
                          </p>
                        </div>
                      ))
                    )}
                  </CardBody>
                </Card>
              </div>
            )}
          </>
        )}
      </main>

      {/* Mobile Floating 4-Slot Bottom Navigation */}
      <nav
        aria-label={locale === "bn" ? "মোবাইল ভাড়াটিয়া নেভিগেশন" : "Mobile tenant navigation"}
        className="glass-nav pb-safe fixed right-0 bottom-0 left-0 z-30 border-t border-[var(--border-default)] md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 px-2 pt-1.5 pb-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[10px] font-bold transition-colors ${
                  active ? "text-[#1d4ed8]" : "text-[var(--ink-muted)]"
                }`}
              >
                <span
                  className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? "bg-blue-100 text-[#1d4ed8]" : ""
                  }`}
                >
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="absolute top-1 right-3 h-2 w-2 rounded-full bg-rose-500" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal 1: Submit Payment Proof (bKash / Nagad / Bank TrxID) */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        titleId="tenant-pay-claim-title"
        title={locale === "bn" ? "ভাড়া পরিশোধের প্রমাণ (TrxID) জমা দিন" : "Submit Payment Proof (TrxID)"}
        subtitle={
          locale === "bn"
            ? "বাড়িওয়ালা যাচাই করলেই আপনার বকেয়া আপডেট ও QR রসিদ তৈরি হবে"
            : "Once your landlord approves, your ledger balance & QR receipt update automatically"
        }
      >
        <form onSubmit={handleSubmitPaymentClaim} className="space-y-4">
          {openObligations.length > 0 && (
            <Field
              id="claim-obl-select"
              label={locale === "bn" ? "কোন মাসের ভাড়া?" : "For Billing Month"}
            >
              <Select
                id="claim-obl-select"
                value={selectedOblId}
                onChange={(e) => {
                  setSelectedOblId(e.target.value);
                  const found = openObligations.find((o) => o.obligation_id === e.target.value);
                  if (found) setPayAmountBdt(String(Math.round(found.outstanding_paisa / 100)));
                }}
              >
                {openObligations.map((ob) => (
                  <option key={ob.obligation_id} value={ob.obligation_id}>
                    {ob.billing_month.slice(0, 7)} — {locale === "bn" ? "বাকি" : "Due"}{" "}
                    {formatBdt(ob.outstanding_paisa)}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="claim-amount" label={locale === "bn" ? "পরিমাণ (টাকা)" : "Amount (BDT)"} required>
              <Input
                id="claim-amount"
                type="number"
                min={1}
                step="1"
                required
                value={payAmountBdt}
                onChange={(e) => setPayAmountBdt(e.target.value)}
                placeholder="18000"
              />
            </Field>
            <Field id="claim-method" label={locale === "bn" ? "মাধ্যম" : "Method"} required>
              <Select
                id="claim-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
              >
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="bank">{locale === "bn" ? "ব্যাংক ট্রান্সফার" : "Bank Transfer"}</option>
                <option value="cash">{locale === "bn" ? "নগদ (Cash)" : "Cash"}</option>
              </Select>
            </Field>
          </div>

          <Field
            id="claim-trx"
            label={locale === "bn" ? "TrxID / রেফারেন্স নম্বর" : "Transaction ID (TrxID) / Reference"}
            required
          >
            <Input
              id="claim-trx"
              type="text"
              required
              minLength={3}
              maxLength={80}
              value={payTrxId}
              onChange={(e) => setPayTrxId(e.target.value)}
              placeholder={locale === "bn" ? "যেমন: BK9823410X" : "e.g. BK9823410X"}
            />
          </Field>

          <Field id="claim-note" label={locale === "bn" ? "মন্তব্য (ঐচ্ছিক)" : "Note (Optional)"}>
            <Textarea
              id="claim-note"
              rows={2}
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder={
                locale === "bn" ? "যেমন: ডিসেম্বর মাসের পূর্ণ ভাড়া" : "e.g. Full rent for December"
              }
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setPayModalOpen(false)}>
              {locale === "bn" ? "বাতিল" : "Cancel"}
            </Button>
            <Button type="submit" variant="primary" loading={submittingPay}>
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "যাচাইয়ের জন্য পাঠান" : "Send for Verification"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 2: Report Maintenance Issue */}
      <Modal
        open={maintModalOpen}
        onClose={() => setMaintModalOpen(false)}
        titleId="tenant-maint-title"
        title={locale === "bn" ? "নতুন মেরামত / সমস্যার অভিযোগ" : "Report Maintenance Issue"}
      >
        <form onSubmit={handleSubmitMaintenance} className="space-y-4">
          <Field id="tm-title" label={locale === "bn" ? "সমস্যার শিরোনাম" : "Issue Title"} required>
            <Input
              id="tm-title"
              required
              minLength={2}
              maxLength={160}
              value={maintTitle}
              onChange={(e) => setMaintTitle(e.target.value)}
              placeholder={locale === "bn" ? "যেমন: বাথরুমের কল লিক করছে" : "e.g. Bathroom tap leaking"}
            />
          </Field>

          <Field id="tm-priority" label={locale === "bn" ? "জরুরি মাত্রা" : "Priority"}>
            <Select
              id="tm-priority"
              value={maintPriority}
              onChange={(e) => setMaintPriority(e.target.value as typeof maintPriority)}
            >
              <option value="low">{locale === "bn" ? "কম" : "Low"}</option>
              <option value="medium">{locale === "bn" ? "মাঝারি" : "Medium"}</option>
              <option value="high">{locale === "bn" ? "বেশি" : "High"}</option>
              <option value="urgent">{locale === "bn" ? "অত্যন্ত জরুরি" : "Urgent"}</option>
            </Select>
          </Field>

          <Field id="tm-desc" label={locale === "bn" ? "বিস্তারিত বিবরণ" : "Description"} required>
            <Textarea
              id="tm-desc"
              rows={3}
              required
              minLength={2}
              maxLength={1000}
              value={maintDesc}
              onChange={(e) => setMaintDesc(e.target.value)}
              placeholder={
                locale === "bn"
                  ? "সমস্যাটি কোথায় এবং কখন থেকে হচ্ছে লিখুন..."
                  : "Describe where the issue is and when it started..."
              }
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setMaintModalOpen(false)}>
              {locale === "bn" ? "বাতিল" : "Cancel"}
            </Button>
            <Button type="submit" variant="primary" loading={submittingMaint}>
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "অভিযোগ পাঠান" : "Submit Ticket"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal 3: Interactive User Notification Center (Welcome + Monthly Bill Paid with TrxID & QR Receipt) */}
      <Modal
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        titleId="tenant-notif-center-title"
        maxWidth="max-w-lg"
        title={
          <span className="inline-flex items-center gap-2">
            <Bell className="h-4.5 w-4.5 text-[#1d4ed8]" aria-hidden="true" />
            {locale === "bn" ? "আপনার নোটিফিকেশনসমূহ" : "Your Notifications"}
            {unreadNotifCount > 0 && (
              <Badge tone="blue">
                {unreadNotifCount} {locale === "bn" ? "অপঠিত" : "unread"}
              </Badge>
            )}
          </span>
        }
        subtitle={
          locale === "bn"
            ? "স্বাগতম বার্তা, মাসিক ভাড়া পরিশোধের নিশ্চিতকরণ ও TrxID রসিদ"
            : "Welcome updates, confirmed monthly rent bill payments, and transaction IDs"
        }
      >
        <div className="space-y-3">
          {unreadNotifCount > 0 && (
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="subtle"
                loading={markingRead}
                onClick={() => void markNotificationRead()}
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === "bn" ? "সবগুলো পড়া হয়েছে চিহ্নিত করুন" : "Mark all as read"}
              </Button>
            </div>
          )}

          {notifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-6 w-6" />}
              title={locale === "bn" ? "কোনো নোটিফিকেশন নেই" : "No notifications yet"}
              description={
                locale === "bn"
                  ? "নতুন অ্যাকাউন্ট স্বাগতম ও মাসিক ভাড়া পরিশোধের নোটিফিকেশন এখানে জমা হবে।"
                  : "Account welcome alerts and monthly bill payment confirmations will appear here."
              }
            />
          ) : (
            <div className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
              {notifications.map((n) => {
                const isPaid = n.type === "bill_paid";
                const isWelcome = n.type === "welcome";
                const isRejected = n.type === "claim_rejected";

                return (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.is_read) void markNotificationRead(n.id);
                    }}
                    className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                      !n.is_read
                        ? isPaid
                          ? "border-emerald-300 bg-emerald-50/60"
                          : isRejected
                            ? "border-rose-300 bg-rose-50/60"
                            : "border-blue-300 bg-blue-50/60"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                          isPaid
                            ? "bg-emerald-100 text-emerald-700"
                            : isWelcome
                              ? "bg-blue-100 text-blue-700"
                              : isRejected
                                ? "bg-rose-100 text-rose-700"
                                : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {isPaid ? (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        ) : isWelcome ? (
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                        ) : isRejected ? (
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Clock className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-extrabold text-[var(--ink-primary)]">
                            {locale === "bn" ? n.title_bn : n.title_en}
                          </p>
                          {!n.is_read && (
                            <span
                              className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600"
                              aria-label="Unread"
                            />
                          )}
                        </div>

                        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {locale === "bn" ? n.body_bn : n.body_en}
                        </p>

                        {/* Rich Transaction Chip Row for Bill Paid / Payment Claim Notifications */}
                        {(n.amount_paisa != null || n.reference_no || n.receipt_code) && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {n.amount_paisa != null && (
                              <Badge tone={isPaid ? "emerald" : "blue"}>
                                <span className="tabular-nums">{formatBdt(n.amount_paisa)}</span>
                                {n.payment_method ? ` · ${n.payment_method.toUpperCase()}` : ""}
                              </Badge>
                            )}
                            {n.reference_no && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyValue(`trx-${n.id}`, n.reference_no!);
                                }}
                                className="tabular-nums inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--ink-primary)] hover:border-blue-400"
                              >
                                <span>TrxID: {n.reference_no}</span>
                                {copiedKey === `trx-${n.id}` ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3 text-[var(--ink-muted)]" />
                                )}
                              </button>
                            )}
                            {n.receipt_code && (
                              <Button
                                size="sm"
                                variant="subtle"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setNotifOpen(false);
                                  onOpenVerifyReceipt(n.receipt_code!);
                                }}
                                className="min-h-7! rounded-full! px-2.5! py-0.5! text-[11px]!"
                              >
                                <QrCode className="h-3 w-3" aria-hidden="true" />
                                {n.receipt_code}
                              </Button>
                            )}
                          </div>
                        )}

                        <p className="mt-2 text-[10px] font-semibold text-[var(--ink-muted)]">
                          {formatDhakaDateTime(n.created_at, locale)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
