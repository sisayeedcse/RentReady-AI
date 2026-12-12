import { getDhakaDateString } from "@rentready/shared/date";
import { bdtToPaisa, formatBdt, paisaToBdtString } from "@rentready/shared/money";
import {
  CheckCircle2,
  Copy,
  CreditCard,
  DoorOpen,
  Inbox,
  KeyRound,
  Pencil,
  Phone,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  XCircle
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Field, Input, Select, Textarea } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import {
  AlertBanner,
  EmptyState,
  PageHeader,
  SearchInput,
  SkeletonRows
} from "../../components/ui/States";
import { FilterPills, SegmentedTabs } from "../../components/ui/Tabs";
import { apiFetch } from "../../lib/api";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";
import type { SmsDraft } from "../notifications/SmsModal";
import { NidVerifyModal } from "../settings/NidVerifyModal";
import {
  BuildingNoticesPanel,
  openDmpThanaFormPrint
} from "../../portals/landlord/LandlordEnhancements";

interface PropertyBrief {
  id: string;
  name: string;
  address?: string;
}

interface TenantRow {
  id: string;
  full_name: string;
  phone_e164: string;
  email?: string | null;
  notes?: string | null;
  is_banglalink: boolean;
  applink_subscriber_id?: string | null;
  applink_verified_at?: string | null;
  nid_status?: "unverified" | "verified_hashed" | "verified_ec";
  nid_last4?: string | null;
  nid_verified_at?: string | null;
  tenant_user_id?: string | null;
  portal_invite_code?: string | null;
}

interface LeaseRequestRow {
  id: string;
  unit_id: string;
  applicant_name: string;
  applicant_phone_e164: string;
  preferred_move_in: string;
  message?: string | null;
  status: "pending" | "approved" | "declined";
  created_at: string;
  is_banglalink?: boolean;
  units?: { id: string; unit_code: string; default_rent_paisa: number; status: string } | null;
  properties?: { id: string; name: string; address: string; city: string } | null;
}

interface UnitRow {
  id: string;
  unit_code: string;
  default_rent_paisa: number;
  status: string;
}

interface TenancyRow {
  id: string;
  tenant_id: string;
  monthly_rent_paisa: number;
  start_date: string;
  end_date?: string | null;
  rent_due_day?: number;
  status: string;
  tenants: { full_name: string; phone_e164: string } | null;
  units: { unit_code: string; properties: { name: string } | null } | null;
}

export function TenantsView({
  accessToken,
  locale,
  onOpenSms,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  onOpenSms?: (draft: SmsDraft) => void;
  onToast?: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<"leases" | "directory" | "requests" | "notices">("leases");
  const [leaseFilter, setLeaseFilter] = useState<"active" | "ended" | "all">("active");
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [tenancies, setTenancies] = useState<TenancyRow[]>([]);
  const [properties, setProperties] = useState<PropertyBrief[]>([]);
  const [leaseRequests, setLeaseRequests] = useState<LeaseRequestRow[]>([]);
  const [decidingReqId, setDecidingReqId] = useState<string | null>(null);
  const [nidTenant, setNidTenant] = useState<TenantRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [, startTransition] = useTransition();

  const [openModal, setOpenModal] = useState<"none" | "tenant" | "assign">("none");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [tenantEmail, setTenantEmail] = useState("");
  const [tenantNotes, setTenantNotes] = useState("");
  const [unitId, setUnitId] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [monthlyRentBdt, setMonthlyRentBdt] = useState("12000");
  const [leaseStartDate, setLeaseStartDate] = useState(() => getDhakaDateString());
  const [rentDueDay, setRentDueDay] = useState("5");

  // Edit Tenant modal
  const [editingTenant, setEditingTenant] = useState<TenantRow | null>(null);
  const [editTenantName, setEditTenantName] = useState("");
  const [editTenantPhone, setEditTenantPhone] = useState("");
  const [editTenantEmail, setEditTenantEmail] = useState("");
  const [editTenantNotes, setEditTenantNotes] = useState("");
  const [editTenantSubscriberId, setEditTenantSubscriberId] = useState("");

  // Link Banglalink AppLink OTP modal
  const [otpTenant, setOtpTenant] = useState<TenantRow | null>(null);
  const [otpRefNo, setOtpRefNo] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  // End Lease / Move-Out modal
  const [endingLease, setEndingLease] = useState<TenancyRow | null>(null);
  const [moveOutDate, setMoveOutDate] = useState(() => getDhakaDateString());

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [tRes, uRes, tnRes, lrRes, pRes] = await Promise.all([
        apiFetch<{ data: TenantRow[] }>("/api/tenants", accessToken),
        apiFetch<{ data: UnitRow[] }>("/api/units", accessToken),
        apiFetch<{ data: TenancyRow[] }>("/api/tenancies", accessToken),
        apiFetch<{ data: LeaseRequestRow[] }>("/api/lease-requests", accessToken).catch(() => ({
          data: []
        })),
        apiFetch<{ data: PropertyBrief[] }>("/api/properties", accessToken).catch(() => ({
          data: []
        }))
      ]);
      setTenants(tRes.data);
      setUnits(uRes.data);
      setTenancies(tnRes.data);
      setLeaseRequests(lrRes.data ?? []);
      setProperties(pRes.data ?? []);
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale]);

  async function decideLeaseRequest(req: LeaseRequestRow, action: "approve" | "decline") {
    setDecidingReqId(req.id);
    setError(null);
    try {
      const res = await apiFetch<{ ok: boolean; tenant_id?: string }>(
        `/api/lease-requests/${req.id}/decision`,
        accessToken,
        {
          method: "POST",
          body: JSON.stringify({ action })
        }
      );
      onToast?.(
        action === "approve"
          ? locale === "bn"
            ? `${req.applicant_name}-এর আবেদন অনুমোদিত হয়েছে ও ভাড়া চুক্তি তৈরি হয়েছে!`
            : `Approved ${req.applicant_name}'s lease request & created active tenancy!`
          : locale === "bn"
            ? "ভাড়ার আবেদন বাতিল করা হয়েছে।"
            : "Lease request declined."
      );
      await load();
      if (action === "approve" && onOpenSms && res.tenant_id) {
        onOpenSms({
          tenantId: res.tenant_id,
          tenantName: req.applicant_name,
          phoneE164: req.applicant_phone_e164,
          templateType: "rent_reminder",
          initialMessage:
            locale === "bn"
              ? `RentReady: অভিনন্দন ${req.applicant_name}! ফ্ল্যাট ${req.units?.unit_code ?? ""}-এর জন্য আপনার ভাড়ার আবেদন অনুমোদিত হয়েছে। ওঠার তারিখ: ${req.preferred_move_in}।`
              : `RentReady: Welcome ${req.applicant_name}! Your lease request for Unit ${req.units?.unit_code ?? ""} has been approved. Move-in date: ${req.preferred_move_in}.`
        });
      }
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setDecidingReqId(null);
    }
  }

  useEffect(() => {
    void load();
  }, [load]);

  async function addTenant(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/tenants", accessToken, {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          phone,
          email: tenantEmail.trim() || undefined,
          notes: tenantNotes.trim() || undefined
        })
      });
      setFullName("");
      setPhone("");
      setTenantEmail("");
      setTenantNotes("");
      setOpenModal("none");
      onToast?.(locale === "bn" ? "নতুন ভাড়াটিয়া যুক্ত হয়েছে!" : "Tenant added!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function saveTenantEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTenant) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/tenants/${editingTenant.id}`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editTenantName,
          phone: editTenantPhone,
          email: editTenantEmail.trim(),
          notes: editTenantNotes.trim() || null,
          applink_subscriber_id: editTenantSubscriberId.trim() || null
        })
      });
      setEditingTenant(null);
      onToast?.(locale === "bn" ? "ভাড়াটিয়ার তথ্য আপডেট হয়েছে!" : "Tenant updated!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function requestTenantOtp() {
    if (!otpTenant) return;
    setOtpBusy(true);
    setOtpError(null);
    try {
      const res = await apiFetch<{ reference_no: string | null }>(
        "/api/auth/otp/request",
        accessToken,
        {
          method: "POST",
          body: JSON.stringify({ phone: otpTenant.phone_e164 })
        }
      );
      if (!res.reference_no) {
        throw new Error("AppLink did not return an OTP reference number");
      }
      setOtpRefNo(res.reference_no);
      onToast?.(
        locale === "bn"
          ? `${otpTenant.phone_e164} নম্বরে Banglalink OTP পাঠানো হয়েছে!`
          : `Banglalink OTP sent to ${otpTenant.phone_e164}!`
      );
    } catch (err) {
      setOtpError(toFriendlyError(err, locale));
    } finally {
      setOtpBusy(false);
    }
  }

  async function verifyTenantOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!otpTenant || !otpRefNo || !/^\d{4,8}$/.test(otpCode.trim())) return;
    setOtpBusy(true);
    setOtpError(null);
    try {
      await apiFetch("/api/auth/otp/verify", accessToken, {
        method: "POST",
        body: JSON.stringify({
          reference_no: otpRefNo,
          otp: otpCode.trim(),
          tenant_id: otpTenant.id
        })
      });
      setOtpTenant(null);
      setOtpRefNo(null);
      setOtpCode("");
      onToast?.(
        locale === "bn"
          ? "Banglalink AppLink SMS সফলভাবে লিঙ্ক হয়েছে!"
          : "Banglalink AppLink SMS linked successfully!"
      );
      await load();
    } catch (err) {
      setOtpError(toFriendlyError(err, locale));
    } finally {
      setOtpBusy(false);
    }
  }

  async function assignTenancy(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const dueDay = Math.min(28, Math.max(1, Number.parseInt(rentDueDay, 10) || 5));
      await apiFetch("/api/tenancies", accessToken, {
        method: "POST",
        body: JSON.stringify({
          unit_id: unitId,
          tenant_id: tenantId,
          start_date: leaseStartDate || getDhakaDateString(),
          monthly_rent_paisa: bdtToPaisa(monthlyRentBdt),
          rent_due_day: dueDay
        })
      });
      setUnitId("");
      setTenantId("");
      setLeaseStartDate(getDhakaDateString());
      setRentDueDay("5");
      setOpenModal("none");
      onToast?.(locale === "bn" ? "ফ্ল্যাটে ভাড়াটিয়া বরাদ্দ হয়েছে!" : "Tenant assigned to unit!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function confirmEndTenancy(e: React.FormEvent) {
    e.preventDefault();
    if (!endingLease) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/tenancies/${endingLease.id}/end`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({ end_date: moveOutDate || getDhakaDateString() })
      });
      setEndingLease(null);
      onToast?.(
        locale === "bn"
          ? "চুক্তি সমাপ্ত হয়েছে এবং ফ্ল্যাটটি খালি হিসেবে চিহ্নিত হয়েছে।"
          : "Lease ended and unit marked vacant."
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  const vacantUnits = useMemo(() => units.filter((u) => u.status === "vacant"), [units]);
  const activeTenanciesCount = useMemo(
    () => tenancies.filter((row) => row.status === "active").length,
    [tenancies]
  );
  const endedTenanciesCount = useMemo(
    () => tenancies.filter((row) => row.status === "ended").length,
    [tenancies]
  );

  const activeLeaseByTenant = useMemo(() => {
    const map = new Map<string, TenancyRow>();
    for (const row of tenancies) {
      if (row.status === "active") map.set(row.tenant_id, row);
    }
    return map;
  }, [tenancies]);

  const filteredTenancies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenancies.filter((row) => {
      if (leaseFilter !== "all" && row.status !== leaseFilter) return false;
      if (!q) return true;
      return (
        (row.tenants?.full_name ?? "").toLowerCase().includes(q) ||
        (row.tenants?.phone_e164 ?? "").includes(q) ||
        (row.units?.unit_code ?? "").toLowerCase().includes(q) ||
        (row.units?.properties?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [tenancies, leaseFilter, search]);

  const filteredDirectory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((tn) => {
      if (!q) return true;
      return tn.full_name.toLowerCase().includes(q) || tn.phone_e164.includes(q);
    });
  }, [tenants, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={locale === "bn" ? "ভাড়াটিয়া ব্যবস্থাপনা" : "Tenants & Leases"}
        subtitle={
          locale === "bn"
            ? `মোট ${tenants.length} জন ভাড়াটিয়া · ${activeTenanciesCount}টি সক্রিয় ফ্ল্যাট বরাদ্দ`
            : `${tenants.length} total tenants · ${activeTenanciesCount} active leases`
        }
        actions={
          <>
            <Button variant="primary" size="sm" onClick={() => setOpenModal("tenant")}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "নতুন ভাড়াটিয়া" : "Add Tenant"}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setOpenModal("assign")}>
              <UserCheck className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
              {locale === "bn" ? "ফ্ল্যাট বরাদ্দ" : "Assign Unit"}
            </Button>
          </>
        }
      />

      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onRetry={() => void load()}
          onDismiss={() => setError(null)}
        />
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedTabs
          ariaLabel={locale === "bn" ? "ভাড়াটিয়া ভিউ" : "Tenant views"}
          value={subTab}
          onChange={(next) => startTransition(() => setSubTab(next))}
          options={[
            {
              id: "leases",
              label: locale === "bn" ? "ভাড়া চুক্তি" : "Leases",
              count: activeTenanciesCount
            },
            {
              id: "directory",
              label: locale === "bn" ? "সকল ভাড়াটিয়া" : "All Tenants",
              count: tenants.length
            },
            {
              id: "requests",
              label: locale === "bn" ? "ভাড়ার আবেদন" : "Lease Requests",
              count: leaseRequests.filter((r) => r.status === "pending").length
            },
            {
              id: "notices",
              label: locale === "bn" ? "ভবন নোটিশ" : "Notices"
            }
          ]}
        />

        <SearchInput
          value={search}
          onChange={(v) => startTransition(() => setSearch(v))}
          placeholder={
            locale === "bn"
              ? "নাম, ফ্ল্যাট নম্বর বা মোবাইল..."
              : "Search name, unit, or phone..."
          }
          ariaLabel={locale === "bn" ? "ভাড়াটিয়া খুঁজুন" : "Search tenants"}
          className="sm:w-72"
        />
      </div>

      {subTab === "leases" && (
        <FilterPills
          ariaLabel={locale === "bn" ? "চুক্তির অবস্থা ফিল্টার" : "Filter leases by status"}
          value={leaseFilter}
          onChange={(next) => startTransition(() => setLeaseFilter(next))}
          options={[
            { id: "active", label: locale === "bn" ? "সক্রিয়" : "Active", count: activeTenanciesCount },
            { id: "ended", label: locale === "bn" ? "সমাপ্ত" : "Ended", count: endedTenanciesCount },
            { id: "all", label: t(locale, "all"), count: tenancies.length }
          ]}
        />
      )}

      {loading ? (
        <SkeletonRows count={5} />
      ) : subTab === "notices" ? (
        <BuildingNoticesPanel
          accessToken={accessToken}
          locale={locale}
          properties={properties}
          onToast={(msg) => onToast?.(msg)}
        />
      ) : subTab === "leases" ? (
        filteredTenancies.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title={t(locale, "noData")}
            description={
              tenancies.length === 0
                ? locale === "bn"
                  ? "খালি ফ্ল্যাটে ভাড়াটিয়া বরাদ্দ করতে উপরের 'ফ্ল্যাট বরাদ্দ' বোতামে ক্লিক করুন।"
                  : "Assign a tenant to a vacant unit to start tracking monthly rent obligations."
                : undefined
            }
          />
        ) : (
          <Card className="overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--ink-secondary)] uppercase">
                    <th className="px-4 py-3">{locale === "bn" ? "ভাড়াটিয়া" : "Tenant"}</th>
                    <th className="px-4 py-3">{locale === "bn" ? "ফ্ল্যাট ও বাড়ি" : "Unit & Property"}</th>
                    <th className="px-4 py-3">{locale === "bn" ? "মোবাইল" : "Phone"}</th>
                    <th className="px-4 py-3 text-right">{locale === "bn" ? "মাসিক ভাড়া" : "Monthly Rent"}</th>
                    <th className="px-4 py-3 text-right">{locale === "bn" ? "যোগাযোগ" : "Contact"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] bg-white">
                  {filteredTenancies.map((row) => (
                    <tr key={row.id} className="transition-colors hover:bg-[var(--bg-hover)]">
                      <td className="px-4 py-3.5 font-bold text-[var(--ink-primary)]">
                        {row.tenants?.full_name}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <Badge tone={row.status === "active" ? "emerald" : "neutral"}>
                            {locale === "bn"
                              ? `ফ্ল্যাট ${row.units?.unit_code}`
                              : `Unit ${row.units?.unit_code}`}
                          </Badge>
                          {row.status === "ended" && (
                            <Badge tone="amber">
                              {locale === "bn" ? "সমাপ্ত" : "Ended"}
                              {row.end_date ? ` (${row.end_date})` : ""}
                            </Badge>
                          )}
                          <span className="text-[var(--ink-muted)]">
                            {row.units?.properties?.name}
                          </span>
                        </div>
                      </td>
                      <td className="tabular-nums px-4 py-3.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                        {row.tenants?.phone_e164}
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-right text-[13px] font-bold text-[#046c4e]">
                        {formatBdt(row.monthly_rent_paisa, locale)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {row.tenants?.phone_e164 && (
                            <a
                              href={`tel:${row.tenants.phone_e164}`}
                              aria-label={
                                locale === "bn"
                                  ? `${row.tenants.full_name}-কে কল করুন`
                                  : `Call ${row.tenants.full_name}`
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                            >
                              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          )}
                          {onOpenSms && row.tenants?.phone_e164 && row.status === "active" && (
                            <Button
                              variant="subtle"
                              size="sm"
                              onClick={() =>
                                onOpenSms({
                                  tenantId: row.tenant_id,
                                  tenantName: row.tenants!.full_name,
                                  phoneE164: row.tenants!.phone_e164,
                                  templateType: "rent_reminder",
                                  initialMessage:
                                    locale === "bn"
                                      ? `আসসালামু আলাইকুম ${row.tenants!.full_name} (ফ্ল্যাট ${row.units?.unit_code ?? ""}), আপনার মাসিক ভাড়া ${formatBdt(row.monthly_rent_paisa, "bn")} সম্পর্কে স্মরণ করিয়ে দেওয়া হচ্ছে। ধন্যবাদ।`
                                      : `Hello ${row.tenants!.full_name} (Unit ${row.units?.unit_code ?? ""}), a friendly reminder regarding your monthly rent of ${formatBdt(row.monthly_rent_paisa, "en")}. Thank you.`
                                })
                              }
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>SMS</span>
                            </Button>
                          )}
                          {row.status === "active" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEndingLease(row);
                                setMoveOutDate(getDhakaDateString());
                              }}
                              className="text-rose-700! hover:bg-rose-50!"
                            >
                              <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{locale === "bn" ? "বাসা ত্যাগ" : "End Lease"}</span>
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-[var(--border-subtle)] md:hidden">
              {filteredTenancies.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-[var(--ink-primary)]">
                        {row.tenants?.full_name}
                      </span>
                      <Badge tone="emerald">
                        {locale === "bn"
                          ? `ফ্ল্যাট ${row.units?.unit_code}`
                          : `Unit ${row.units?.unit_code}`}
                      </Badge>
                    </div>
                    <p className="tabular-nums mt-0.5 text-xs text-[var(--ink-muted)]">
                      {row.units?.properties?.name} · {row.tenants?.phone_e164}
                    </p>
                    <p className="tabular-nums mt-1 text-sm font-bold text-[#046c4e]">
                      {formatBdt(row.monthly_rent_paisa, locale)}
                      <span className="text-[11px] font-normal text-[var(--ink-muted)]">
                        {locale === "bn" ? " / মাস" : " / month"}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {row.status === "active" && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={
                          locale === "bn"
                            ? `${row.tenants?.full_name ?? ""} চুক্তি শেষ করুন`
                            : `End lease for ${row.tenants?.full_name ?? ""}`
                        }
                        onClick={() => {
                          setEndingLease(row);
                          setMoveOutDate(getDhakaDateString());
                        }}
                        className="bg-rose-50! text-rose-700!"
                      >
                        <DoorOpen className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                    {row.tenants?.phone_e164 && (
                      <a
                        href={`tel:${row.tenants.phone_e164}`}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-[#046c4e]"
                        aria-label={`Call ${row.tenants.full_name}`}
                      >
                        <Phone className="h-4 w-4" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )
      ) : subTab === "requests" ? (
        leaseRequests.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-5 w-5" aria-hidden="true" />}
            title={locale === "bn" ? "কোনো ভাড়ার আবেদন নেই" : "No incoming lease requests yet"}
            description={
              locale === "bn"
                ? "প্রপার্টি ট্যাবে খালি ফ্ল্যাট পাবলিক তালিকায় (/explore) যুক্ত করলে আগ্রহী ভাড়াটিয়াদের আবেদন এখানে আসবে।"
                : "Mark any vacant flat as publicly listed on /explore in Properties to receive tenant lease requests here."
            }
          />
        ) : (
          <div className="space-y-3">
            {leaseRequests.map((req) => (
              <div
                key={req.id}
                className="surface-card flex flex-wrap items-start justify-between gap-3 rounded-xl p-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-[var(--ink-primary)]">
                      {req.applicant_name}
                    </p>
                    <Badge
                      tone={
                        req.status === "approved"
                          ? "emerald"
                          : req.status === "declined"
                            ? "rose"
                            : "amber"
                      }
                    >
                      {req.status === "approved"
                        ? locale === "bn"
                          ? "অনুমোদিত"
                          : "Approved"
                        : req.status === "declined"
                          ? locale === "bn"
                            ? "বাতিল"
                            : "Declined"
                          : locale === "bn"
                            ? "অপেক্ষমান"
                            : "Pending"}
                    </Badge>
                    {req.is_banglalink && <Badge tone="emerald">Banglalink</Badge>}
                  </div>
                  <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                    {req.properties?.name} ·{" "}
                    {locale === "bn"
                      ? `ফ্ল্যাট ${req.units?.unit_code ?? ""}`
                      : `Unit ${req.units?.unit_code ?? ""}`}{" "}
                    {req.units?.default_rent_paisa
                      ? `(${formatBdt(req.units.default_rent_paisa, locale)}/mo)`
                      : ""}
                  </p>
                  <p className="tabular-nums text-xs text-[var(--ink-muted)]">
                    {req.applicant_phone_e164} ·{" "}
                    {locale === "bn" ? "ওঠার তারিখ:" : "Move-in:"} {req.preferred_move_in}
                  </p>
                  {req.message && (
                    <p className="rounded-lg bg-[var(--bg-rail)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                      "{req.message}"
                    </p>
                  )}
                </div>

                {req.status === "pending" && (
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={decidingReqId === req.id}
                      onClick={() => void decideLeaseRequest(req, "approve")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {locale === "bn" ? "অনুমোদন ও চুক্তি" : "Approve & Lease"}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={decidingReqId === req.id}
                      onClick={() => void decideLeaseRequest(req, "decline")}
                    >
                      <XCircle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                      {locale === "bn" ? "বাতিল" : "Decline"}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : filteredDirectory.length === 0 ? (
        <EmptyState icon={<Users className="h-5 w-5" aria-hidden="true" />} title={t(locale, "noData")} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredDirectory.map((tn) => {
            const lease = activeLeaseByTenant.get(tn.id);
            return (
              <div
                key={tn.id}
                className="surface-card flex flex-col justify-between gap-3 rounded-xl p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--ink-primary)]">
                      {tn.full_name}
                    </p>
                    <p className="tabular-nums mt-0.5 font-mono text-xs text-[var(--ink-muted)]">
                      {tn.phone_e164}
                    </p>
                    {tn.email && (
                      <p className="mt-0.5 truncate text-[11px] text-[var(--ink-muted)]">
                        {tn.email}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {tn.is_banglalink && (
                      <Badge tone="emerald">
                        {tn.applink_verified_at
                          ? locale === "bn"
                            ? "বাংলালিংক SMS · OTP ✓"
                            : "AppLink SMS · OTP ✓"
                          : locale === "bn"
                            ? "বাংলালিংক SMS ✓"
                            : "AppLink SMS ✓"}
                      </Badge>
                    )}
                    {tn.nid_status && tn.nid_status !== "unverified" && (
                      <Badge tone="blue">
                        <ShieldCheck className="mr-0.5 inline h-3 w-3" aria-hidden="true" />
                        NID ✓{tn.nid_last4 ? ` ···${tn.nid_last4}` : ""}
                      </Badge>
                    )}
                    {tn.tenant_user_id && (
                      <Badge tone="emerald">
                        {locale === "bn" ? "পোর্টাল যুক্ত ✓" : "Portal Linked ✓"}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* 6-Character Tenant Portal Invite Code Strip */}
                {tn.portal_invite_code && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 py-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[var(--ink-secondary)]">
                      <KeyRound className="h-3.5 w-3.5 text-[#0f766e]" aria-hidden="true" />
                      {locale === "bn" ? "পোর্টাল কোড:" : "Portal Code:"}
                      <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-xs font-extrabold tracking-wider text-[#0f766e]">
                        {tn.portal_invite_code}
                      </code>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(tn.portal_invite_code!).catch(() => {});
                        onToast?.(
                          locale === "bn"
                            ? `ইনভাইট কোড ${tn.portal_invite_code} কপি হয়েছে — ভাড়াটিয়াকে পাঠান!`
                            : `Invite code ${tn.portal_invite_code} copied — share with tenant!`
                        );
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-bold text-[#0f766e] hover:bg-teal-50"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      {locale === "bn" ? "কপি" : "Copy"}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  {lease ? (
                    <Badge tone="blue">
                      {locale === "bn"
                        ? `ফ্ল্যাট ${lease.units?.unit_code}`
                        : `Unit ${lease.units?.unit_code}`}
                    </Badge>
                  ) : (
                    <Badge tone="neutral">
                      {locale === "bn" ? "ফ্ল্যাট বরাদ্দ নেই" : "Unassigned"}
                    </Badge>
                  )}

                  <div className="flex items-center gap-1.5">
                    {!lease && vacantUnits.length > 0 && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setTenantId(tn.id);
                          setOpenModal("assign");
                        }}
                      >
                        {locale === "bn" ? "বরাদ্দ করুন" : "Assign"}
                      </Button>
                    )}
                    {(!tn.nid_status || tn.nid_status === "unverified") && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setNidTenant(tn)}
                      >
                        <CreditCard className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                        {locale === "bn" ? "NID যাচাই" : "Verify NID"}
                      </Button>
                    )}
                    {tn.is_banglalink && !tn.applink_verified_at && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setOtpTenant(tn);
                          setOtpRefNo(null);
                          setOtpCode("");
                          setOtpError(null);
                        }}
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                        {locale === "bn" ? "OTP যাচাই" : "Verify OTP"}
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const matchedProp = properties.find(
                          (p) => p.name === lease?.units?.properties?.name
                        );
                        openDmpThanaFormPrint({
                          tenantName: tn.full_name,
                          tenantPhone: tn.phone_e164,
                          tenantEmail: tn.email,
                          nidLast4: tn.nid_last4,
                          propertyName: lease?.units?.properties?.name,
                          propertyAddress: matchedProp?.address,
                          unitCode: lease?.units?.unit_code,
                          monthlyRentPaisa: lease?.monthly_rent_paisa,
                          startDate: lease?.start_date
                        });
                      }}
                      aria-label={locale === "bn" ? "DMP থানা ফরম প্রিন্ট করুন" : "Print DMP Thana Form"}
                      title={locale === "bn" ? "DMP থানা ফরম (PDF)" : "Print DMP Police Verification Form"}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-default)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[#0f766e]"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTenant(tn);
                        setEditTenantName(tn.full_name);
                        setEditTenantPhone(tn.phone_e164);
                        setEditTenantEmail(tn.email ?? "");
                        setEditTenantNotes(tn.notes ?? "");
                        setEditTenantSubscriberId(tn.applink_subscriber_id ?? "");
                      }}
                      aria-label={
                        locale === "bn" ? `${tn.full_name} সম্পাদনা করুন` : `Edit ${tn.full_name}`
                      }
                      title={locale === "bn" ? "সম্পাদনা" : "Edit tenant"}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-default)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[#046c4e]"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <a
                      href={`tel:${tn.phone_e164}`}
                      aria-label={`Call ${tn.full_name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                    >
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TENANT PDPA-SAFE NID VERIFICATION MODAL */}
      {nidTenant && (
        <NidVerifyModal
          open={Boolean(nidTenant)}
          accessToken={accessToken}
          locale={locale}
          target={{ type: "tenant", tenantId: nidTenant.id, name: nidTenant.full_name }}
          onClose={() => setNidTenant(null)}
          onVerified={() => {
            onToast?.(
              locale === "bn"
                ? "ভাড়াটিয়ার NID PDPA সুরক্ষিতভাবে যাচাই হয়েছে!"
                : "Tenant NID verified (PDPA-hashed, zero raw NID stored)!"
            );
            void load();
          }}
        />
      )}

      {/* ADD TENANT MODAL */}
      <Modal
        open={openModal === "tenant"}
        onClose={() => setOpenModal("none")}
        titleId="add-tenant-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Users className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "নতুন ভাড়াটিয়ার তথ্য" : "New Tenant Profile"}
          </span>
        }
      >
        <form onSubmit={addTenant} className="space-y-4">
          <Field
            id="tenant-fullname-input"
            label={locale === "bn" ? "ভাড়াটিয়ার পূর্ণ নাম" : "Tenant Full Name"}
            required
          >
            <Input
              id="tenant-fullname-input"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={locale === "bn" ? "যেমন: রহিম উদ্দিন" : "e.g. Rahim Uddin"}
            />
          </Field>

          <Field
            id="tenant-phone-input"
            label={locale === "bn" ? "মোবাইল নম্বর (বাংলাদেশ)" : "Mobile Number (Bangladesh)"}
            required
            hint={
              locale === "bn"
                ? "019 বা 014 নম্বর হলে সরাসরি Banglalink AppLink SMS পাঠানো যাবে।"
                : "019 or 014 numbers support direct Banglalink AppLink SMS."
            }
          >
            <Input
              id="tenant-phone-input"
              required
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="019XXXXXXXX"
              className="tabular-nums font-mono"
            />
          </Field>

          <Field
            id="tenant-email-input"
            label={locale === "bn" ? "ইমেইল (ঐচ্ছিক)" : "Email (Optional)"}
          >
            <Input
              id="tenant-email-input"
              type="email"
              value={tenantEmail}
              onChange={(e) => setTenantEmail(e.target.value)}
              placeholder="tenant@example.com"
            />
          </Field>

          <Field
            id="tenant-notes-input"
            label={locale === "bn" ? "নোট (ঐচ্ছিক)" : "Notes (Optional)"}
          >
            <Textarea
              id="tenant-notes-input"
              rows={2}
              maxLength={500}
              value={tenantNotes}
              onChange={(e) => setTenantNotes(e.target.value)}
              placeholder={
                locale === "bn"
                  ? "জরুরি যোগাযোগ বা পরিবারের সদস্য সংখ্যা..."
                  : "Emergency contact or lease notes..."
              }
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpenModal("none")}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {locale === "bn" ? "ভাড়াটিয়া সেভ করুন" : "Save Tenant"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ASSIGN UNIT MODAL */}
      <Modal
        open={openModal === "assign"}
        onClose={() => setOpenModal("none")}
        titleId="assign-unit-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn"
              ? "খালি ফ্ল্যাটে ভাড়াটিয়া বরাদ্দ করুন"
              : "Assign Tenant to Vacant Unit"}
          </span>
        }
      >
        <form onSubmit={assignTenancy} className="space-y-4">
          {vacantUnits.length === 0 && (
            <AlertBanner
              tone="info"
              message={
                locale === "bn"
                  ? "এই মুহূর্তে কোনো খালি ফ্ল্যাট নেই। আগে 'বাড়ি ও ফ্ল্যাট' পাতা থেকে একটি ফ্ল্যাট যুক্ত করুন।"
                  : "There are no vacant units right now. Add a unit from the Properties view first."
              }
            />
          )}

          <Field
            id="assign-unit-select"
            label={locale === "bn" ? "খালি ফ্ল্যাট" : "Vacant Unit"}
            required
          >
            <Select
              id="assign-unit-select"
              required
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value);
                const found = units.find((u) => u.id === e.target.value);
                if (found) setMonthlyRentBdt(paisaToBdtString(found.default_rent_paisa));
              }}
            >
              <option value="">
                {locale === "bn" ? "খালি ফ্ল্যাট বাছাই করুন" : "Select Vacant Unit"}
              </option>
              {vacantUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {locale === "bn" ? `ফ্ল্যাট ${u.unit_code}` : `Unit ${u.unit_code}`}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            id="assign-tenant-select"
            label={locale === "bn" ? "ভাড়াটিয়া" : "Tenant"}
            required
          >
            <Select
              id="assign-tenant-select"
              required
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
            >
              <option value="">
                {locale === "bn" ? "ভাড়াটিয়া বাছাই করুন" : "Select Tenant"}
              </option>
              {tenants.map((tn) => (
                <option key={tn.id} value={tn.id}>
                  {tn.full_name} ({tn.phone_e164})
                </option>
              ))}
            </Select>
          </Field>

          <Field
            id="assign-rent-input"
            label={locale === "bn" ? "মাসিক ভাড়া (টাকা)" : "Monthly Rent (BDT)"}
            required
          >
            <Input
              id="assign-rent-input"
              required
              type="number"
              min="1"
              step="0.01"
              value={monthlyRentBdt}
              onChange={(e) => setMonthlyRentBdt(e.target.value)}
              className="tabular-nums font-semibold"
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="assign-start-date"
              label={locale === "bn" ? "চুক্তি শুরুর তারিখ" : "Lease Start Date"}
              required
            >
              <Input
                id="assign-start-date"
                type="date"
                required
                value={leaseStartDate}
                onChange={(e) => setLeaseStartDate(e.target.value)}
                className="tabular-nums"
              />
            </Field>
            <Field
              id="assign-due-day"
              label={locale === "bn" ? "প্রতি মাসের শেষ তারিখ (১–২৮)" : "Rent Due Day (1–28)"}
              required
            >
              <Input
                id="assign-due-day"
                type="number"
                required
                min="1"
                max="28"
                value={rentDueDay}
                onChange={(e) => setRentDueDay(e.target.value)}
                className="tabular-nums"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpenModal("none")}>
              {t(locale, "cancel")}
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              disabled={!unitId || !tenantId}
            >
              {locale === "bn" ? "চুক্তি চালু করুন" : "Start Lease"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT TENANT MODAL */}
      <Modal
        open={Boolean(editingTenant)}
        onClose={() => setEditingTenant(null)}
        titleId="edit-tenant-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Users className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "ভাড়াটিয়ার তথ্য সম্পাদনা" : "Edit Tenant Profile"}
          </span>
        }
      >
        {editingTenant && (
          <form onSubmit={saveTenantEdit} className="space-y-4">
            <Field
              id="edit-tenant-name"
              label={locale === "bn" ? "পূর্ণ নাম" : "Full Name"}
              required
            >
              <Input
                id="edit-tenant-name"
                required
                value={editTenantName}
                onChange={(e) => setEditTenantName(e.target.value)}
              />
            </Field>
            <Field
              id="edit-tenant-phone"
              label={locale === "bn" ? "মোবাইল নম্বর" : "Mobile Number"}
              required
            >
              <Input
                id="edit-tenant-phone"
                type="tel"
                required
                value={editTenantPhone}
                onChange={(e) => setEditTenantPhone(e.target.value)}
                className="tabular-nums font-mono"
              />
            </Field>
            <Field
              id="edit-tenant-email"
              label={locale === "bn" ? "ইমেইল (ঐচ্ছিক)" : "Email (Optional)"}
            >
              <Input
                id="edit-tenant-email"
                type="email"
                value={editTenantEmail}
                onChange={(e) => setEditTenantEmail(e.target.value)}
              />
            </Field>
            <Field
              id="edit-tenant-notes"
              label={locale === "bn" ? "নোট (ঐচ্ছিক)" : "Notes (Optional)"}
            >
              <Textarea
                id="edit-tenant-notes"
                rows={2}
                maxLength={500}
                value={editTenantNotes}
                onChange={(e) => setEditTenantNotes(e.target.value)}
              />
            </Field>
            {editingTenant.is_banglalink && (
              <Field
                id="edit-tenant-applink-sub"
                label={
                  locale === "bn"
                    ? "AppLink Subscriber ID (ঐচ্ছিক)"
                    : "AppLink Subscriber ID (Optional)"
                }
                hint={
                  locale === "bn"
                    ? "সরাসরি বাংলালিংক SMS-এর জন্য ফাঁকা রাখুন (শুধুমাত্র মাস্কড ID থাকলে প্রয়োজন)।"
                    : "Leave blank for direct Banglalink SMS (only needed if a masked subscriber ID is used)."
                }
              >
                <Input
                  id="edit-tenant-applink-sub"
                  value={editTenantSubscriberId}
                  onChange={(e) => setEditTenantSubscriberId(e.target.value)}
                  placeholder="tel:..."
                  className="font-mono text-xs"
                />
              </Field>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setEditingTenant(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {locale === "bn" ? "পরিবর্তন সেভ করুন" : "Save Changes"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* BANGLALINK APPLINK OTP LINK MODAL */}
      <Modal
        open={Boolean(otpTenant)}
        onClose={() => {
          setOtpTenant(null);
          setOtpRefNo(null);
          setOtpCode("");
          setOtpError(null);
        }}
        titleId="tenant-otp-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn"
              ? "Banglalink AppLink SMS লিঙ্ক (OTP)"
              : "Link Banglalink AppLink SMS (OTP)"}
          </span>
        }
      >
        {otpTenant && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              {locale === "bn"
                ? `${otpTenant.full_name} (${otpTenant.phone_e164}) এর বাংলালিংক নম্বরে OTP পাঠিয়ে AppLink SMS সাবস্ক্রিপশন সক্রিয় করুন।`
                : `Send an AppLink OTP to ${otpTenant.full_name} (${otpTenant.phone_e164}) to activate Banglalink SMS receipts and reminders.`}
            </p>
            {otpError && <AlertBanner tone="error" message={otpError} />}
            {!otpRefNo ? (
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setOtpTenant(null)}>
                  {t(locale, "cancel")}
                </Button>
                <Button variant="primary" loading={otpBusy} onClick={() => void requestTenantOtp()}>
                  {locale === "bn" ? "OTP পাঠান" : "Send AppLink OTP"}
                </Button>
              </div>
            ) : (
              <form onSubmit={verifyTenantOtp} className="space-y-3">
                <Field
                  id="tenant-otp-code"
                  label={locale === "bn" ? "মোবাইলে আসা OTP কোড দিন" : "Enter OTP from Handset"}
                  required
                >
                  <Input
                    id="tenant-otp-code"
                    required
                    inputMode="numeric"
                    pattern="[0-9]{4,8}"
                    maxLength={8}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="12345"
                    className="tabular-nums font-mono"
                  />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setOtpRefNo(null);
                      setOtpCode("");
                    }}
                  >
                    {locale === "bn" ? "আবার পাঠান" : "Resend"}
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    loading={otpBusy}
                    disabled={otpCode.trim().length < 4}
                  >
                    {locale === "bn" ? "যাচাই ও লিঙ্ক করুন" : "Verify & Link"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>

      {/* END TENANCY / MOVE-OUT MODAL */}
      <Modal
        open={Boolean(endingLease)}
        onClose={() => setEndingLease(null)}
        titleId="end-lease-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2 text-rose-800">
            <DoorOpen className="h-4 w-4" aria-hidden="true" />
            {locale === "bn" ? "চুক্তি সমাপ্ত ও বাসা ত্যাগ" : "End Lease / Move-Out"}
          </span>
        }
        subtitle={
          endingLease
            ? `${endingLease.tenants?.full_name ?? ""} · ${
                locale === "bn"
                  ? `ফ্ল্যাট ${endingLease.units?.unit_code ?? ""}`
                  : `Unit ${endingLease.units?.unit_code ?? ""}`
              }`
            : undefined
        }
      >
        {endingLease && (
          <form onSubmit={confirmEndTenancy} className="space-y-4">
            <AlertBanner
              tone="info"
              message={
                locale === "bn"
                  ? "চুক্তি সমাপ্ত করলে ফ্ল্যাটটি আবার 'খালি আছে' হিসেবে চিহ্নিত হবে। পূর্ববর্তী সব বিল ও পেমেন্ট লেজার অপরিবর্তিত থাকবে।"
                  : "Ending this lease marks the unit as vacant for new tenants while preserving all past rent bills and payment history."
              }
            />
            <Field
              id="move-out-date"
              label={locale === "bn" ? "বাসা ত্যাগের তারিখ" : "Move-Out Date"}
              required
              hint={
                locale === "bn"
                  ? `চুক্তি শুরুর তারিখ: ${endingLease.start_date}`
                  : `Lease start date: ${endingLease.start_date}`
              }
            >
              <Input
                id="move-out-date"
                type="date"
                required
                min={endingLease.start_date}
                value={moveOutDate}
                onChange={(e) => setMoveOutDate(e.target.value)}
                className="tabular-nums"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setEndingLease(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="danger" loading={saving}>
                {locale === "bn" ? "চুক্তি সমাপ্ত নিশ্চিত করুন" : "Confirm Move-Out"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
