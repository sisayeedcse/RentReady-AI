import { CheckCircle2, FileText, Mic, RefreshCw, Send, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import {
  AlertBanner,
  EmptyState,
  PageHeader,
  SearchInput,
  SkeletonRows
} from "../../components/ui/States";
import { FilterPills, SegmentedTabs } from "../../components/ui/Tabs";
import { apiFetch } from "../../lib/api";
import { formatDhakaDateTime } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";

interface NotificationRow {
  id: string;
  template_type: string;
  recipient_phone_e164: string;
  message_body: string;
  status: string;
  created_at: string;
  tenants: { full_name: string } | null;
  notification_logs: Array<{
    provider_status_code: string;
    provider_status_detail: string;
    provider_request_id: string | null;
    http_status: number;
  }>;
}

interface AuditRow {
  id: string;
  entity_type: string;
  action: string;
  source: string;
  created_at: string;
}

interface VoiceActionRow {
  id: string;
  intent_name: string;
  status: string;
  created_at: string;
  confirmed_at: string | null;
  voice_sessions: {
    asr_provider?: string | null;
    raw_transcript?: string | null;
    edited_transcript?: string | null;
  } | null;
}

export function LogsView({ accessToken, locale }: { accessToken: string; locale: Locale }) {
  const [subTab, setSubTab] = useState<"sms" | "audit" | "voice">("sms");
  const [notifs, setNotifs] = useState<NotificationRow[]>([]);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [voiceActions, setVoiceActions] = useState<VoiceActionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [smsFilter, setSmsFilter] = useState<"all" | "delivered" | "failed">("all");
  const [auditSourceFilter, setAuditSourceFilter] = useState<"all" | "voice" | "ui">("all");
  const [voiceFilter, setVoiceFilter] = useState<"all" | "executed" | "rejected" | "pending">("all");
  const [search, setSearch] = useState("");
  const [, startTransition] = useTransition();

  const load = useCallback(
    async (isManual = false) => {
      try {
        if (isManual) setRefreshing(true);
        setError(null);
        const [nRes, aRes, vRes] = await Promise.all([
          apiFetch<{ data: NotificationRow[] }>("/api/notifications", accessToken),
          apiFetch<{ data: AuditRow[] }>("/api/audit-logs", accessToken),
          apiFetch<{ data: VoiceActionRow[] }>("/api/voice/actions", accessToken)
        ]);
        setNotifs(nRes.data);
        setAudits(aRes.data);
        setVoiceActions(vRes.data);
      } catch (err) {
        setError(toFriendlyError(err, locale));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [accessToken, locale]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const friendlyAuditAction = useCallback(
    (action: string) => {
      const bnMap: Record<string, string> = {
        record_payment: "ভাড়া জমা হয়েছে",
        reverse_payment: "পেমেন্ট সংশোধন (রিভার্স)",
        record_expense: "বাড়ির খরচ যুক্ত হয়েছে",
        void_expense: "খরচ বাতিল (ভয়েড) করা হয়েছে",
        create_maintenance_request: "মেরামতের অনুরোধ যুক্ত হয়েছে",
        update_maintenance_status: "মেরামতের অবস্থা পরিবর্তন হয়েছে",
        add_maintenance_note: "মেরামতের নোট যুক্ত হয়েছে",
        send_sms: "নিশ্চিতকৃত SMS পাঠানো হয়েছে",
        update_profile: "মালিকের প্রোফাইল আপডেট হয়েছে",
        update_utility_charge: "ইউটিলিটি চার্জ আপডেট হয়েছে",
        update_property: "বাড়ির তথ্য আপডেট হয়েছে",
        archive_property: "বাড়ি আর্কাইভ করা হয়েছে",
        update_unit: "ফ্ল্যাটের তথ্য আপডেট হয়েছে",
        update_tenant: "ভাড়াটিয়ার তথ্য আপডেট হয়েছে",
        end_tenancy: "চুক্তি সমাপ্ত (বাসা ত্যাগ) করা হয়েছে",
        record_deposit: "জামানত (Deposit) জমা হয়েছে",
        update_deposit: "জামানত সমন্বয় / ফেরত হয়েছে",
        export_account_data: "অ্যাকাউন্ট ডেটা এক্সপোর্ট (PDPA)",
        request_account_closure: "অ্যাকাউন্ট বন্ধের অনুরোধ (PDPA)",
        verify_phone_otp: "বাংলালিংক OTP ফোন যাচাইকরণ",
        upload_media: "ছবি আপলোড করা হয়েছে",
        delete_media: "ছবি মুছে ফেলা হয়েছে"
      };
      const enMap: Record<string, string> = {
        record_payment: "Rent Payment Recorded",
        reverse_payment: "Payment Reversed",
        record_expense: "Expense Recorded",
        void_expense: "Expense Voided",
        create_maintenance_request: "Maintenance Ticket Created",
        update_maintenance_status: "Maintenance Status Updated",
        add_maintenance_note: "Maintenance Note Added",
        send_sms: "Confirmed SMS Dispatched",
        update_profile: "Owner Profile Updated",
        update_utility_charge: "Utility Charge Updated",
        update_property: "Property Updated",
        archive_property: "Property Archived",
        update_unit: "Unit Updated",
        update_tenant: "Tenant Profile Updated",
        end_tenancy: "Tenancy Ended (Move-Out)",
        record_deposit: "Security Deposit Recorded",
        update_deposit: "Security Deposit Updated",
        export_account_data: "Account Data Exported (PDPA)",
        request_account_closure: "Account Closure Requested (PDPA)",
        verify_phone_otp: "Banglalink OTP Phone Verified",
        upload_media: "Photo Attachment Uploaded",
        delete_media: "Photo Attachment Deleted"
      };
      return (locale === "bn" ? bnMap[action] : enMap[action]) ?? action;
    },
    [locale]
  );

  const friendlyVoiceIntent = useCallback(
    (intent: string) => {
      const bnMap: Record<string, string> = {
        record_rent_payment: "ভাড়া জমা (ভয়েস)",
        record_expense: "খরচ যুক্ত (ভয়েস)",
        create_maintenance_request: "মেরামতের অনুরোধ (ভয়েস)",
        prepare_rent_reminder: "SMS তাগাদা (ভয়েস)",
        get_payment_history: "পেমেন্ট ইতিহাস (ভয়েস)",
        get_outstanding_rent: "বকেয়া জিজ্ঞাসা",
        get_monthly_collection: "মাসিক আদায় জিজ্ঞাসা",
        get_property_summary: "সম্পত্তির সারাংশ"
      };
      const enMap: Record<string, string> = {
        record_rent_payment: "Record Rent Payment",
        record_expense: "Record Property Expense",
        create_maintenance_request: "Create Maintenance Ticket",
        prepare_rent_reminder: "Prepare Rent Reminder SMS",
        get_payment_history: "Payment History Lookup",
        get_outstanding_rent: "Outstanding Rent Query",
        get_monthly_collection: "Monthly Collection Query",
        get_property_summary: "Property Summary Query"
      };
      return (locale === "bn" ? bnMap[intent] : enMap[intent]) ?? intent;
    },
    [locale]
  );

  const filteredNotifs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifs.filter((n) => {
      const ok = n.notification_logs?.[0]?.provider_status_code === "S1000";
      if (smsFilter === "delivered" && !ok) return false;
      if (smsFilter === "failed" && ok) return false;
      if (!q) return true;
      return (
        (n.tenants?.full_name ?? "").toLowerCase().includes(q) ||
        n.recipient_phone_e164.includes(q) ||
        n.message_body.toLowerCase().includes(q)
      );
    });
  }, [notifs, smsFilter, search]);

  const filteredAudits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audits.filter((a) => {
      if (auditSourceFilter === "voice" && a.source !== "voice") return false;
      if (auditSourceFilter === "ui" && a.source === "voice") return false;
      if (!q) return true;
      return (
        friendlyAuditAction(a.action).toLowerCase().includes(q) ||
        a.entity_type.toLowerCase().includes(q)
      );
    });
  }, [audits, auditSourceFilter, search, friendlyAuditAction]);

  const filteredVoice = useMemo(() => {
    const q = search.trim().toLowerCase();
    return voiceActions.filter((v) => {
      if (voiceFilter === "executed" && v.status !== "executed") return false;
      if (voiceFilter === "rejected" && v.status !== "rejected" && v.status !== "failed") return false;
      if (voiceFilter === "pending" && v.status !== "proposed" && v.status !== "needs_clarification") {
        return false;
      }
      if (!q) return true;
      const transcriptText = (
        v.voice_sessions?.edited_transcript ??
        v.voice_sessions?.raw_transcript ??
        ""
      ).toLowerCase();
      return (
        transcriptText.includes(q) ||
        friendlyVoiceIntent(v.intent_name).toLowerCase().includes(q) ||
        v.status.toLowerCase().includes(q)
      );
    });
  }, [voiceActions, voiceFilter, search, friendlyVoiceIntent]);

  const voiceStatusMeta = (
    status: string
  ): { tone: "emerald" | "amber" | "rose" | "neutral"; label: string } => {
    if (status === "executed") {
      return { tone: "emerald", label: locale === "bn" ? "নিশ্চিত ও সম্পন্ন" : "Executed" };
    }
    if (status === "rejected") {
      return { tone: "neutral", label: locale === "bn" ? "বাতিল" : "Cancelled" };
    }
    if (status === "failed") {
      return { tone: "rose", label: locale === "bn" ? "ব্যর্থ" : "Failed" };
    }
    return { tone: "amber", label: locale === "bn" ? "অপেক্ষমাণ" : "Pending" };
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={locale === "bn" ? "SMS, ভয়েস ও হিসাবের অডিট" : "SMS, Voice & Audit Trail"}
        subtitle={
          locale === "bn"
            ? "পাঠানো প্রতিটি SMS রসিদ (AppLink কোডসহ), ভয়েস কমান্ড ইতিহাস এবং আর্থিক লেনদেনের স্থায়ী রেকর্ড"
            : "Delivery receipts for AppLink SMS, voice command history, and immutable ledger audit trail"
        }
        actions={
          <Button variant="secondary" size="sm" loading={refreshing} onClick={() => void load(true)}>
            {!refreshing && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{locale === "bn" ? "রিফ্রেশ" : "Refresh"}</span>
          </Button>
        }
      />

      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onRetry={() => void load(true)}
          onDismiss={() => setError(null)}
        />
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedTabs
          ariaLabel={locale === "bn" ? "লগ বিভাগ" : "Log views"}
          value={subTab}
          onChange={(next) => {
            startTransition(() => {
              setSubTab(next);
              setSearch("");
            });
          }}
          options={[
            {
              id: "sms",
              label: locale === "bn" ? "SMS রিপোর্ট" : "SMS History",
              count: notifs.length,
              icon: <Send className="h-3.5 w-3.5" aria-hidden="true" />
            },
            {
              id: "audit",
              label: locale === "bn" ? "অডিট খাতা" : "Audit Trail",
              count: audits.length,
              icon: <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            },
            {
              id: "voice",
              label: locale === "bn" ? "ভয়েস ইতিহাস" : "Voice History",
              count: voiceActions.length,
              icon: <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            }
          ]}
        />

        <SearchInput
          value={search}
          onChange={(v) => startTransition(() => setSearch(v))}
          placeholder={
            subTab === "sms"
              ? locale === "bn"
                ? "প্রাপক, নম্বর বা বার্তা খুঁজুন..."
                : "Search recipient, phone, or message..."
              : subTab === "voice"
                ? locale === "bn"
                  ? "ভয়েস কথা বা কমান্ড খুঁজুন..."
                  : "Search transcript or command..."
                : locale === "bn"
                  ? "কার্যক্রম খুঁজুন..."
                  : "Search audit actions..."
          }
          ariaLabel={locale === "bn" ? "রেকর্ড খুঁজুন" : "Search logs"}
          className="sm:w-64"
        />
      </div>

      {subTab === "sms" ? (
        <FilterPills
          ariaLabel={locale === "bn" ? "SMS অবস্থা ফিল্টার" : "Filter SMS status"}
          value={smsFilter}
          onChange={(v) => startTransition(() => setSmsFilter(v))}
          options={[
            { id: "all", label: t(locale, "all") },
            { id: "delivered", label: locale === "bn" ? "সফল (S1000)" : "Delivered (S1000)" },
            { id: "failed", label: locale === "bn" ? "ব্যর্থ" : "Failed" }
          ]}
        />
      ) : subTab === "audit" ? (
        <FilterPills
          ariaLabel={locale === "bn" ? "উৎস ফিল্টার" : "Filter audit source"}
          value={auditSourceFilter}
          onChange={(v) => startTransition(() => setAuditSourceFilter(v))}
          options={[
            { id: "all", label: t(locale, "all") },
            { id: "voice", label: locale === "bn" ? "ভয়েস এন্ট্রি" : "Voice" },
            { id: "ui", label: locale === "bn" ? "অ্যাপ UI" : "App UI" }
          ]}
        />
      ) : (
        <FilterPills
          ariaLabel={locale === "bn" ? "ভয়েস অবস্থা ফিল্টার" : "Filter voice actions"}
          value={voiceFilter}
          onChange={(v) => startTransition(() => setVoiceFilter(v))}
          options={[
            { id: "all", label: t(locale, "all") },
            { id: "executed", label: locale === "bn" ? "সম্পন্ন" : "Executed" },
            { id: "pending", label: locale === "bn" ? "অপেক্ষমাণ" : "Pending" },
            { id: "rejected", label: locale === "bn" ? "বাতিল / ব্যর্থ" : "Cancelled / Failed" }
          ]}
        />
      )}

      {loading ? (
        <SkeletonRows count={5} />
      ) : subTab === "sms" ? (
        filteredNotifs.length === 0 ? (
          <EmptyState icon={<Send className="h-5 w-5" aria-hidden="true" />} title={t(locale, "noData")} />
        ) : (
          <Card className="divide-y divide-[var(--border-subtle)]">
            {filteredNotifs.map((n) => {
              const log = n.notification_logs?.[0];
              const ok = log?.provider_status_code === "S1000";
              return (
                <div key={n.id} className="space-y-1.5 px-4 py-3.5 text-xs sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--ink-primary)]">
                        {n.tenants?.full_name ?? "—"}
                      </span>
                      <span className="tabular-nums font-mono text-[11px] text-[var(--ink-muted)]">
                        {n.recipient_phone_e164}
                      </span>
                    </div>
                    <Badge tone={ok ? "emerald" : "rose"}>
                      {ok ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                      )}
                      {ok
                        ? locale === "bn"
                          ? "সফল (S1000)"
                          : "Delivered (S1000)"
                        : log?.provider_status_code ?? n.status}
                    </Badge>
                  </div>
                  <p className="leading-relaxed text-[var(--ink-secondary)]">{n.message_body}</p>
                  <p className="tabular-nums font-mono text-[11px] text-[var(--ink-muted)]">
                    {formatDhakaDateTime(n.created_at, locale)}
                    {log?.provider_request_id ? ` · Ref: ${log.provider_request_id}` : ""}
                  </p>
                </div>
              );
            })}
          </Card>
        )
      ) : subTab === "audit" ? (
        filteredAudits.length === 0 ? (
          <EmptyState icon={<FileText className="h-5 w-5" aria-hidden="true" />} title={t(locale, "noData")} />
        ) : (
          <Card className="divide-y divide-[var(--border-subtle)]">
            {filteredAudits.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5 text-xs transition-colors hover:bg-[var(--bg-hover)] sm:px-5"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[var(--ink-primary)]">
                    {friendlyAuditAction(a.action)}
                  </p>
                  <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                    {formatDhakaDateTime(a.created_at, locale)}
                  </p>
                </div>
                <Badge tone={a.source === "voice" ? "emerald" : "neutral"}>
                  {a.source === "voice"
                    ? locale === "bn"
                      ? "ভয়েস"
                      : "Voice"
                    : locale === "bn"
                      ? "অ্যাপ"
                      : "App"}
                </Badge>
              </div>
            ))}
          </Card>
        )
      ) : filteredVoice.length === 0 ? (
        <EmptyState icon={<Mic className="h-5 w-5" aria-hidden="true" />} title={t(locale, "noData")} />
      ) : (
        <Card className="divide-y divide-[var(--border-subtle)]">
          {filteredVoice.map((v) => {
            const st = voiceStatusMeta(v.status);
            const transcriptText =
              v.voice_sessions?.edited_transcript ?? v.voice_sessions?.raw_transcript ?? "";
            return (
              <div key={v.id} className="space-y-1.5 px-4 py-3.5 text-xs sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--ink-primary)]">
                    {friendlyVoiceIntent(v.intent_name)}
                  </span>
                  <Badge tone={st.tone} dot>
                    {st.label}
                  </Badge>
                </div>
                {transcriptText && (
                  <p className="rounded-lg bg-[var(--bg-rail)] px-3 py-1.5 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
                    “{transcriptText}”
                  </p>
                )}
                <p className="tabular-nums text-[11px] text-[var(--ink-muted)]">
                  {formatDhakaDateTime(v.created_at, locale)}
                  {v.voice_sessions?.asr_provider ? ` · ${v.voice_sessions.asr_provider}` : ""}
                </p>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
