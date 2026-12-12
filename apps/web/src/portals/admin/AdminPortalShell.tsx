import { formatBdt } from "@rentready/shared/money";
import {
  Activity,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Globe,
  LogOut,
  Moon,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Users
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { AlertBanner, EmptyState, SkeletonCards } from "../../components/ui/States";
import { AdminPanelView } from "../../features/admin/AdminPanelView";
import { apiFetch } from "../../lib/api";
import { formatDhakaDateTime } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";

interface AdminListingItem {
  unit_id: string;
  unit_code: string;
  status: string;
  is_listed_public: boolean;
  is_featured: boolean;
  featured_until: string | null;
  listing_category: string;
  default_rent_paisa: number;
  property_name: string;
  area_name: string | null;
  city: string;
  landlord_name: string;
  landlord_nid_verified: boolean;
}

interface AdminAuditItem {
  id: string;
  entity_type: string;
  action: string;
  source: string;
  created_at: string;
  landlord_name: string | null;
}

type AdminSection = "ops" | "listings" | "audit";

export function AdminPortalShell({
  accessToken,
  isPlatformAdmin,
  adminChecking,
  userEmail,
  locale,
  theme,
  onToggleLocale,
  onToggleTheme,
  onOpenLandlordPortal,
  onSignOut,
  onToast
}: {
  accessToken: string;
  isPlatformAdmin: boolean;
  adminChecking: boolean;
  userEmail: string;
  locale: Locale;
  theme: "light" | "dark";
  onToggleLocale: () => void;
  onToggleTheme: () => void;
  onOpenLandlordPortal: () => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}) {
  const [section, setSection] = useState<AdminSection>("ops");
  const [listings, setListings] = useState<AdminListingItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditItem[]>([]);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [moderatingId, setModeratingId] = useState<string | null>(null);
  const [extraError, setExtraError] = useState<string | null>(null);

  const loadSectionData = useCallback(async () => {
    if (!isPlatformAdmin) return;
    if (section === "ops") return;
    setLoadingExtra(true);
    setExtraError(null);
    try {
      if (section === "listings") {
        const res = await apiFetch<{ data: AdminListingItem[] }>("/api/admin/listings", accessToken);
        setListings(res.data ?? []);
      } else if (section === "audit") {
        const res = await apiFetch<{ data: AdminAuditItem[] }>(
          "/api/admin/audit?limit=60",
          accessToken
        );
        setAuditLogs(res.data ?? []);
      }
    } catch (err) {
      setExtraError(toFriendlyError(err, locale));
    } finally {
      setLoadingExtra(false);
    }
  }, [accessToken, isPlatformAdmin, locale, section]);

  useEffect(() => {
    void loadSectionData();
  }, [loadSectionData]);

  async function handleModerateListing(unitId: string, nextListed: boolean) {
    setModeratingId(unitId);
    try {
      await apiFetch(`/api/admin/listings/${unitId}/moderate`, accessToken, {
        method: "POST",
        body: JSON.stringify({
          is_listed_public: nextListed,
          reason: nextListed ? "Approved by admin" : "Hidden by platform moderation"
        })
      });
      onToast(
        nextListed
          ? locale === "bn"
            ? "লিস্টিং মার্কেটপ্লেসে পুনরায় প্রকাশ হয়েছে।"
            : "Listing restored to marketplace."
          : locale === "bn"
            ? "লিস্টিং মার্কেটপ্লেস থেকে গোপন করা হয়েছে।"
            : "Listing hidden from public marketplace."
      );
      await loadSectionData();
    } catch (err) {
      onToast(toFriendlyError(err, locale));
    } finally {
      setModeratingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Dedicated Carbon-Slate Ops Command Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b1120] text-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/35">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold tracking-tight">RentReady Ops</span>
                <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-extrabold text-teal-300 ring-1 ring-teal-400/30">
                  ADMIN CONSOLE
                </span>
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">{userEmail}</p>
            </div>
          </div>

          {isPlatformAdmin && (
            <nav
              aria-label="Admin sections"
              className="hidden items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1 md:flex"
            >
              <button
                type="button"
                onClick={() => setSection("ops")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  section === "ops"
                    ? "bg-teal-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === "bn" ? "কমান্ড ও কিউ" : "Overview & Queues"}
              </button>
              <button
                type="button"
                onClick={() => setSection("listings")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  section === "listings"
                    ? "bg-teal-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === "bn" ? "মার্কেটপ্লেস মডারেশন" : "Marketplace Moderation"}
              </button>
              <button
                type="button"
                onClick={() => setSection("audit")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  section === "audit"
                    ? "bg-teal-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === "bn" ? "অডিট স্ট্রিম" : "Global Audit Stream"}
              </button>
            </nav>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenLandlordPortal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-teal-400 hover:text-teal-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {locale === "bn" ? "বাড়িওয়ালা পোর্টাল" : "Landlord Portal"}
              </span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleLocale}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-xs font-bold text-slate-200"
            >
              <Globe className="h-3.5 w-3.5 text-slate-400" />
              {locale === "bn" ? "EN" : "বাংলা"}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Section Switcher */}
        {isPlatformAdmin && (
          <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-800 px-4 py-2 md:hidden">
            {(
              [
                ["ops", locale === "bn" ? "কমান্ড ও কিউ" : "Ops & Queues"],
                ["listings", locale === "bn" ? "মডারেশন" : "Listings"],
                ["audit", locale === "bn" ? "অডিট" : "Audit"]
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  section === id ? "bg-teal-500 text-slate-950" : "bg-slate-900 text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {adminChecking ? (
          <SkeletonCards count={4} />
        ) : !isPlatformAdmin ? (
          <div className="mx-auto max-w-lg py-12">
            <Card>
              <CardBody className="space-y-4 p-7 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                  <ShieldAlert className="h-7 w-7" aria-hidden="true" />
                </div>
                <h1 className="text-xl font-extrabold text-[var(--ink-primary)]">
                  {locale === "bn"
                    ? "অ্যাডমিন অনুমোদন প্রয়োজন"
                    : "Platform Admin Access Required"}
                </h1>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {locale === "bn"
                    ? "এই রুটটি (/admin) শুধুমাত্র যাচাইকৃত প্ল্যাটফর্ম অপারেশনস অ্যাডমিনদের জন্য সংরক্ষিত। আপনার অ্যাকাউন্টটি সাধারণ বাড়িওয়ালা বা ভাড়াটিয়া হিসেবে নিবন্ধিত।"
                    : "This route (/admin) is strictly restricted to verified platform_admins accounts enforced at the PostgreSQL RLS layer."}
                </p>
                <div className="flex justify-center gap-2 pt-2">
                  <Button variant="primary" onClick={onOpenLandlordPortal}>
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    {locale === "bn" ? "মূল পোর্টালে ফিরে যান" : "Return to Main Portal"}
                  </Button>
                </div>
              </CardBody>
            </Card>
          </div>
        ) : section === "ops" ? (
          <AdminPanelView accessToken={accessToken} locale={locale} onToast={onToast} />
        ) : section === "listings" ? (
          <div className="animate-fade-up space-y-5">
            <div className="admin-hero flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5 text-white">
              <div>
                <p className="text-xs font-bold tracking-wider text-teal-300 uppercase">
                  Marketplace Quality & Safety
                </p>
                <h1 className="mt-1 text-xl font-extrabold">
                  {locale === "bn"
                    ? "পাবলিক মার্কেটপ্লেস লিস্টিং মডারেশন"
                    : "Public Marketplace Listing Moderation"}
                </h1>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadSectionData()}
                className="!border-slate-700 !bg-slate-800 !text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {locale === "bn" ? "রিফ্রেশ" : "Refresh"}
              </Button>
            </div>

            {extraError && <AlertBanner tone="error" message={extraError} />}

            {loadingExtra ? (
              <SkeletonCards count={3} />
            ) : listings.length === 0 ? (
              <EmptyState
                icon={<Building2 className="h-6 w-6" />}
                title={locale === "bn" ? "কোনো পাবলিক লিস্টিং নেই" : "No public listings found"}
                description={
                  locale === "bn"
                    ? "মার্কেটপ্লেসে প্রকাশিত ফ্ল্যাটগুলো এখানে দেখাবে।"
                    : "Published units on /explore will appear here for moderation."
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {listings.map((item) => (
                  <Card key={item.unit_id}>
                    <CardBody className="flex flex-wrap items-start justify-between gap-3 p-4">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-extrabold text-[var(--ink-primary)]">
                            {item.property_name} · {item.unit_code}
                          </p>
                          {item.is_featured && <Badge tone="amber">Featured</Badge>}
                          <Badge tone={item.is_listed_public ? "emerald" : "neutral"}>
                            {item.is_listed_public ? "Public" : "Hidden"}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {item.area_name ? `${item.area_name}, ` : ""}
                          {item.city} · {item.listing_category} ·{" "}
                          <strong className="tabular-nums text-[var(--ink-primary)]">
                            {formatBdt(item.default_rent_paisa)}/mo
                          </strong>
                        </p>
                        <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          {item.landlord_name}
                          {item.landlord_nid_verified && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={item.is_listed_public ? "danger" : "primary"}
                        loading={moderatingId === item.unit_id}
                        onClick={() =>
                          void handleModerateListing(item.unit_id, !item.is_listed_public)
                        }
                      >
                        {item.is_listed_public ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            {locale === "bn" ? "লুকান" : "Hide"}
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            {locale === "bn" ? "প্রকাশ করুন" : "Restore"}
                          </>
                        )}
                      </Button>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* GLOBAL AUDIT STREAM */
          <div className="animate-fade-up space-y-5">
            <div className="admin-hero flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5 text-white">
              <div>
                <p className="text-xs font-bold tracking-wider text-teal-300 uppercase">
                  Immutable Compliance Stream
                </p>
                <h1 className="mt-1 text-xl font-extrabold">
                  {locale === "bn" ? "গ্লোবাল প্ল্যাটফর্ম অডিট লগ" : "Global Platform Audit Stream"}
                </h1>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadSectionData()}
                className="!border-slate-700 !bg-slate-800 !text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {locale === "bn" ? "রিফ্রেশ" : "Refresh"}
              </Button>
            </div>

            {extraError && <AlertBanner tone="error" message={extraError} />}

            {loadingExtra ? (
              <SkeletonCards count={3} />
            ) : (
              <Card>
                <CardHeader
                  title={locale === "bn" ? "সর্বশেষ ৬০টি সিস্টেম অ্যাকশন" : "Latest 60 System Events"}
                  subtitle={
                    locale === "bn"
                      ? "কোনো ব্যক্তিগত ভাড়াটিয়া তথ্য (PII) ছাড়াই স্যানিটাইজড অডিট ট্রেইল"
                      : "Sanitized cross-platform audit trail (zero raw tenant PII exposed)"
                  }
                />
                <CardBody className="divide-y divide-[var(--border-subtle)] p-0">
                  {auditLogs.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <Radio className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                        <span className="font-extrabold text-[var(--ink-primary)]">
                          {ev.action}
                        </span>
                        <Badge tone="neutral">{ev.entity_type}</Badge>
                        <Badge tone={ev.source === "voice" ? "amber" : "blue"}>{ev.source}</Badge>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                        <span>{ev.landlord_name || "System"}</span>
                        <span className="tabular-nums">
                          {formatDhakaDateTime(ev.created_at, locale)}
                        </span>
                      </div>
                    </div>
                  ))}
                  {auditLogs.length === 0 && (
                    <p className="p-6 text-center text-xs text-[var(--ink-muted)]">
                      {locale === "bn" ? "কোনো অডিট ইভেন্ট পাওয়া যায়নি।" : "No audit events recorded yet."}
                    </p>
                  )}
                </CardBody>
              </Card>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
