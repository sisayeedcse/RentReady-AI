import { getDhakaDateString } from "@rentready/shared/date";
import { addPaisa, bdtToPaisa, formatBdt } from "@rentready/shared/money";
import { ChevronDown, ChevronUp, MessageSquare, Plus, Receipt, Send, Wrench } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { MediaGallery } from "../../components/MediaGallery";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select, Textarea } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import {
  AlertBanner,
  EmptyState,
  PageHeader,
  SearchInput,
  SkeletonRows
} from "../../components/ui/States";
import { FilterPills } from "../../components/ui/Tabs";
import { apiFetch, generateIdempotencyKey } from "../../lib/api";
import { formatDhakaDate, formatDhakaDateTime } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import { type Locale, t } from "../../lib/i18n";

interface MaintenanceRow {
  id: string;
  property_id: string;
  unit_id?: string | null;
  title: string;
  description: string;
  priority: string;
  status: string;
  created_at?: string;
  properties: { name: string } | null;
  units: { unit_code: string } | null;
  tenants?: { full_name: string } | null;
}

interface UnitOption {
  id: string;
  property_id: string;
  unit_code: string;
}

interface LinkedExpenseRow {
  id: string;
  maintenance_request_id?: string | null;
  amount_paisa: number;
  description: string;
  incurred_on: string;
}

interface MaintenanceNoteRow {
  id: string;
  entity_id: string;
  action: string;
  after_data?: { note?: string; status?: string } | null;
  created_at: string;
}

export function MaintenanceView({
  accessToken,
  locale,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  onToast?: (msg: string) => void;
}) {
  const [items, setItems] = useState<MaintenanceRow[]>([]);
  const [properties, setProperties] = useState<Array<{ id: string; name: string }>>([]);
  const [units, setUnits] = useState<UnitOption[]>([]);
  const [expenses, setExpenses] = useState<LinkedExpenseRow[]>([]);
  const [notes, setNotes] = useState<MaintenanceNoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "open" | "in_progress" | "resolved" | "closed"
  >("all");
  const [search, setSearch] = useState("");
  const [, startTransition] = useTransition();

  const [showModal, setShowModal] = useState(false);
  const [propertyId, setPropertyId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high" | "urgent">("medium");

  // Ticket notes expansion + new note input
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [postingNote, setPostingNote] = useState(false);

  // Linked Repair Expense modal
  const [expenseTicket, setExpenseTicket] = useState<MaintenanceRow | null>(null);
  const [expAmountBdt, setExpAmountBdt] = useState("");
  const [expCategory, setExpCategory] = useState(
    locale === "bn" ? "প্লাম্বিং ও ইলেকট্রিক্যাল মেরামত" : "Plumbing & Electrical Repair"
  );
  const [expDesc, setExpDesc] = useState("");
  const [expDate, setExpDate] = useState(() => getDhakaDateString());

  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [mRes, pRes, uRes, eRes, nRes] = await Promise.all([
        apiFetch<{ data: MaintenanceRow[] }>("/api/maintenance", accessToken),
        apiFetch<{ data: Array<{ id: string; name: string }> }>("/api/properties", accessToken),
        apiFetch<{ data: UnitOption[] }>("/api/units", accessToken),
        apiFetch<{ data: LinkedExpenseRow[] }>("/api/expenses", accessToken),
        apiFetch<{ data: MaintenanceNoteRow[] }>("/api/maintenance/notes", accessToken)
      ]);
      setItems(mRes.data);
      setProperties(pRes.data);
      setUnits(uRes.data);
      setExpenses(eRes.data);
      setNotes(nRes.data);
      const firstId = pRes.data[0]?.id ?? "";
      if (firstId) {
        setPropertyId((prev) => prev || firstId);
      }
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createItem(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/maintenance", accessToken, {
        method: "POST",
        body: JSON.stringify({
          property_id: propertyId,
          unit_id: unitId || undefined,
          title,
          description,
          priority
        })
      });
      setTitle("");
      setDescription("");
      setUnitId("");
      setPriority("medium");
      setShowModal(false);
      onToast?.(locale === "bn" ? "মেরামতের অনুরোধ যুক্ত হয়েছে!" : "Maintenance request added!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(id: string, status: string) {
    setUpdatingId(id);
    setError(null);
    try {
      await apiFetch(`/api/maintenance/${id}`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      onToast?.(locale === "bn" ? "অবস্থা আপডেট হয়েছে!" : "Status updated!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setUpdatingId(null);
    }
  }

  async function submitTicketNote(e: React.FormEvent, ticketId: string) {
    e.preventDefault();
    if (noteDraft.trim().length < 2) return;
    setPostingNote(true);
    setError(null);
    try {
      await apiFetch(`/api/maintenance/${ticketId}/notes`, accessToken, {
        method: "POST",
        body: JSON.stringify({ note: noteDraft.trim() })
      });
      setNoteDraft("");
      onToast?.(locale === "bn" ? "নোট যুক্ত হয়েছে!" : "Update note added!");
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setPostingNote(false);
    }
  }

  async function submitLinkedExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!expenseTicket) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/expenses", accessToken, {
        method: "POST",
        body: JSON.stringify({
          property_id: expenseTicket.property_id,
          unit_id: expenseTicket.unit_id ?? undefined,
          maintenance_request_id: expenseTicket.id,
          category_name: expCategory.trim() || "Maintenance Repair",
          amount_paisa: bdtToPaisa(expAmountBdt),
          incurred_on: expDate || getDhakaDateString(),
          description: expDesc.trim() || expenseTicket.title,
          idempotency_key: generateIdempotencyKey("mexp")
        })
      });
      setExpenseTicket(null);
      setExpAmountBdt("");
      setExpDesc("");
      onToast?.(
        locale === "bn"
          ? "মেরামতের খরচ খাতায় যুক্ত ও সংযুক্ত হয়েছে!"
          : "Repair expense recorded and linked to ticket!"
      );
      await load();
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setSaving(false);
    }
  }

  const priorityLabel = (p: string) => {
    if (locale === "bn") {
      if (p === "urgent") return "অত্যন্ত জরুরি";
      if (p === "high") return "জরুরি";
      if (p === "medium") return "মাঝারি";
      return "সাধারণ";
    }
    return p.charAt(0).toUpperCase() + p.slice(1);
  };

  const priorityTone = (p: string): "rose" | "amber" | "neutral" => {
    if (p === "urgent" || p === "high") return "rose";
    if (p === "medium") return "amber";
    return "neutral";
  };

  const statusText = (s: string) => {
    if (locale === "bn") {
      if (s === "open") return "খোলা";
      if (s === "in_progress") return "চলমান";
      if (s === "resolved") return "সমাধান";
      if (s === "closed") return "বন্ধ";
      return s;
    }
    if (s === "in_progress") return "In Progress";
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  const expensesByTicket = useMemo(() => {
    const map = new Map<string, { count: number; totalPaisa: number }>();
    for (const ex of expenses) {
      if (!ex.maintenance_request_id) continue;
      const curr = map.get(ex.maintenance_request_id) ?? { count: 0, totalPaisa: 0 };
      curr.count += 1;
      curr.totalPaisa = addPaisa(curr.totalPaisa, ex.amount_paisa);
      map.set(ex.maintenance_request_id, curr);
    }
    return map;
  }, [expenses]);

  const notesByTicket = useMemo(() => {
    const map = new Map<string, MaintenanceNoteRow[]>();
    for (const n of notes) {
      const list = map.get(n.entity_id) ?? [];
      list.push(n);
      map.set(n.entity_id, list);
    }
    return map;
  }, [notes]);

  const propertyUnits = useMemo(
    () => units.filter((u) => u.property_id === propertyId),
    [units, propertyId]
  );

  const counts = useMemo(
    () => ({
      all: items.length,
      open: items.filter((m) => m.status === "open").length,
      in_progress: items.filter((m) => m.status === "in_progress").length,
      resolved: items.filter((m) => m.status === "resolved").length,
      closed: items.filter((m) => m.status === "closed").length
    }),
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        (m.properties?.name ?? "").toLowerCase().includes(q) ||
        (m.units?.unit_code ?? "").toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        title={locale === "bn" ? "মেরামত ও রক্ষণাবেক্ষণ" : "Maintenance & Repairs"}
        subtitle={
          locale === "bn"
            ? `${counts.open}টি খোলা · ${counts.in_progress}টি চলমান · ${counts.resolved}টি সমাধান · ${counts.closed}টি বন্ধ`
            : `${counts.open} open · ${counts.in_progress} in progress · ${counts.resolved} resolved · ${counts.closed} closed`
        }
        actions={
          <Button
            variant="primary"
            size="sm"
            disabled={properties.length === 0}
            onClick={() => setShowModal(true)}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === "bn" ? "নতুন অনুরোধ" : "Log Issue"}
          </Button>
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

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <FilterPills
          ariaLabel={locale === "bn" ? "মেরামত অবস্থা ফিল্টার" : "Filter tickets by status"}
          value={statusFilter}
          onChange={(v) => startTransition(() => setStatusFilter(v))}
          options={[
            { id: "all", label: t(locale, "all"), count: counts.all },
            { id: "open", label: locale === "bn" ? "খোলা" : "Open", count: counts.open },
            {
              id: "in_progress",
              label: locale === "bn" ? "চলমান" : "In Progress",
              count: counts.in_progress
            },
            {
              id: "resolved",
              label: locale === "bn" ? "সমাধান" : "Resolved",
              count: counts.resolved
            },
            {
              id: "closed",
              label: locale === "bn" ? "বন্ধ" : "Closed",
              count: counts.closed
            }
          ]}
        />

        <SearchInput
          value={search}
          onChange={(v) => startTransition(() => setSearch(v))}
          placeholder={locale === "bn" ? "সমস্যা বা ফ্ল্যাট খুঁজুন..." : "Search issue or unit..."}
          ariaLabel={locale === "bn" ? "মেরামত খুঁজুন" : "Search maintenance requests"}
          className="sm:w-64"
        />
      </div>

      {/* Tickets List */}
      {loading ? (
        <SkeletonRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Wrench className="h-5 w-5" aria-hidden="true" />}
          title={t(locale, "noData")}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => {
            const linkedExp = expensesByTicket.get(m.id);
            const ticketNotes = notesByTicket.get(m.id) ?? [];
            const isExpanded = expandedTicketId === m.id;
            return (
              <article
                key={m.id}
                className="surface-card rounded-xl p-4 transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[var(--ink-primary)]">{m.title}</h3>
                      <Badge tone={priorityTone(m.priority)} dot>
                        {priorityLabel(m.priority)}
                      </Badge>
                      {linkedExp && linkedExp.totalPaisa > 0 && (
                        <Badge tone="rose">
                          <span className="tabular-nums">
                            {locale === "bn" ? "খরচ: " : "Cost: "}
                            {formatBdt(linkedExp.totalPaisa, locale)}
                          </span>
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {m.description}
                    </p>
                    <p className="tabular-nums mt-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
                      {m.properties?.name}
                      {m.units?.unit_code
                        ? ` · ${locale === "bn" ? `ফ্ল্যাট ${m.units.unit_code}` : `Unit ${m.units.unit_code}`}`
                        : ""}
                      {m.tenants?.full_name ? ` · ${m.tenants.full_name}` : ""}
                      {m.created_at ? ` · ${formatDhakaDate(m.created_at, locale)}` : ""}
                    </p>
                  </div>

                  {/* Status Transition Controls */}
                  <div
                    role="group"
                    aria-label={locale === "bn" ? "অবস্থা পরিবর্তন" : "Update ticket status"}
                    className="flex shrink-0 flex-wrap items-center gap-1.5"
                  >
                    {(
                      [
                        ["open", locale === "bn" ? "খোলা" : "Open"],
                        ["in_progress", locale === "bn" ? "চলমান" : "In Progress"],
                        ["resolved", locale === "bn" ? "সমাধান" : "Resolved"],
                        ["closed", locale === "bn" ? "বন্ধ" : "Closed"]
                      ] as const
                    ).map(([st, label]) => {
                      const active = m.status === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          disabled={updatingId === m.id}
                          aria-pressed={active}
                          onClick={() => void updateStatus(m.id, st)}
                          className={`min-h-8 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                            active
                              ? "bg-[#046c4e] text-white"
                              : "border border-[var(--border-default)] bg-white text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Secondary Actions Row: Log Linked Expense + Notes Timeline Toggle */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedTicketId(isExpanded ? null : m.id);
                      setNoteDraft("");
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
                    <span>
                      {locale === "bn"
                        ? `আপডেট, নোট ও ছবি (${ticketNotes.length})`
                        : `Updates, Notes & Photos (${ticketNotes.length})`}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setExpenseTicket(m);
                      setExpAmountBdt("");
                      setExpDesc(m.title);
                      setExpDate(getDhakaDateString());
                    }}
                  >
                    <Receipt className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                    <span>{locale === "bn" ? "মেরামতের খরচ লিখুন" : "Log Repair Cost"}</span>
                  </Button>
                </div>

                {/* Collapsible Notes Timeline & Comment Input */}
                {isExpanded && (
                  <div className="mt-3 space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-rail)] p-3">
                    {ticketNotes.length === 0 ? (
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {locale === "bn"
                          ? "এখনো কোনো আপডেট নোট যুক্ত করা হয়নি।"
                          : "No updates or comments logged yet."}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {ticketNotes.map((n) => (
                          <div
                            key={n.id}
                            className="rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs"
                          >
                            <p className="font-medium text-[var(--ink-primary)]">
                              {n.action === "update_maintenance_status"
                                ? locale === "bn"
                                  ? `অবস্থা পরিবর্তন: ${statusText(String(n.after_data?.status ?? ""))}`
                                  : `Status changed to: ${statusText(String(n.after_data?.status ?? ""))}`
                                : String(n.after_data?.note ?? "")}
                            </p>
                            <p className="tabular-nums mt-0.5 text-[10px] text-[var(--ink-muted)]">
                              {formatDhakaDateTime(n.created_at, locale)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={(e) => void submitTicketNote(e, m.id)}
                      className="flex items-center gap-2"
                    >
                      <Input
                        type="text"
                        maxLength={1000}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder={
                          locale === "bn"
                            ? "মিস্ত্রি বা কাজের অগ্রগতির নোট লিখুন..."
                            : "Add technician update or comment..."
                        }
                        aria-label={locale === "bn" ? "মেরামতের নোট" : "Maintenance note"}
                        className="text-xs!"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        loading={postingNote}
                        disabled={noteDraft.trim().length < 2}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{locale === "bn" ? "যোগ করুন" : "Post"}</span>
                      </Button>
                    </form>

                    <MediaGallery
                      accessToken={accessToken}
                      locale={locale}
                      entityType="maintenance_request"
                      entityId={m.id}
                      onToast={onToast}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* LOG ISSUE MODAL */}
      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        titleId="maintenance-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
            {locale === "bn" ? "নতুন মেরামতের বিবরণ" : "New Maintenance Request"}
          </span>
        }
      >
        <form onSubmit={createItem} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="maint-prop-select"
              label={locale === "bn" ? "বাড়ি" : "Property"}
              required
            >
              <Select
                id="maint-prop-select"
                required
                value={propertyId}
                onChange={(e) => {
                  setPropertyId(e.target.value);
                  setUnitId("");
                }}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              id="maint-unit-select"
              label={locale === "bn" ? "ফ্ল্যাট (ঐচ্ছিক)" : "Unit (Optional)"}
            >
              <Select
                id="maint-unit-select"
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
              >
                <option value="">
                  {locale === "bn" ? "সাধারণ / পুরো বাড়ি" : "Common area / Whole property"}
                </option>
                {propertyUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {locale === "bn" ? `ফ্ল্যাট ${u.unit_code}` : `Unit ${u.unit_code}`}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field
            id="maint-priority-select"
            label={locale === "bn" ? "অগ্রাধিকার" : "Priority"}
          >
            <Select
              id="maint-priority-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
            >
              <option value="low">{priorityLabel("low")}</option>
              <option value="medium">{priorityLabel("medium")}</option>
              <option value="high">{priorityLabel("high")}</option>
              <option value="urgent">{priorityLabel("urgent")}</option>
            </Select>
          </Field>

          <Field
            id="maint-title-input"
            label={locale === "bn" ? "সমস্যার শিরোনাম" : "Issue Title"}
            required
          >
            <Input
              id="maint-title-input"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                locale === "bn" ? "যেমন: পানির কল লিক" : "e.g. Kitchen water tap leaking"
              }
            />
          </Field>

          <Field
            id="maint-desc-input"
            label={locale === "bn" ? "বিস্তারিত বিবরণ" : "Details"}
            required
          >
            <Textarea
              id="maint-desc-input"
              required
              minLength={2}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                locale === "bn"
                  ? "ফ্ল্যাট ও সমস্যার বিবরণ লিখুন..."
                  : "Describe location and repair needed..."
              }
            />
          </Field>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setShowModal(false)}>
              {t(locale, "cancel")}
            </Button>
            <Button type="submit" variant="primary" loading={saving} disabled={!propertyId}>
              {locale === "bn" ? "অনুরোধ সেভ করুন" : "Save Request"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* LINKED REPAIR EXPENSE MODAL */}
      <Modal
        open={Boolean(expenseTicket)}
        onClose={() => setExpenseTicket(null)}
        titleId="maint-expense-modal-title"
        maxWidth="max-w-md"
        closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close dialog"}
        title={
          <span className="inline-flex items-center gap-2">
            <Receipt className="h-4 w-4 text-rose-700" aria-hidden="true" />
            {locale === "bn" ? "মেরামতের খরচ যুক্ত করুন" : "Log Linked Repair Expense"}
          </span>
        }
        subtitle={
          expenseTicket
            ? `${expenseTicket.title} · ${expenseTicket.properties?.name ?? ""}`
            : undefined
        }
      >
        {expenseTicket && (
          <form onSubmit={submitLinkedExpense} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                id="mexp-amount"
                label={locale === "bn" ? "খরচের পরিমাণ (টাকা)" : "Repair Cost (BDT)"}
                required
              >
                <Input
                  id="mexp-amount"
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={expAmountBdt}
                  onChange={(e) => setExpAmountBdt(e.target.value)}
                  placeholder="1500"
                  className="tabular-nums font-bold"
                />
              </Field>
              <Field
                id="mexp-date"
                label={locale === "bn" ? "খরচের তারিখ" : "Date"}
                required
              >
                <Input
                  id="mexp-date"
                  required
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="tabular-nums"
                />
              </Field>
            </div>
            <Field
              id="mexp-cat"
              label={locale === "bn" ? "খরচের খাত" : "Category"}
              required
            >
              <Input
                id="mexp-cat"
                required
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
              />
            </Field>
            <Field
              id="mexp-desc"
              label={locale === "bn" ? "বিবরণ" : "Description"}
              required
            >
              <Input
                id="mexp-desc"
                required
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setExpenseTicket(null)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {locale === "bn" ? "খরচ সেভ করুন" : "Save Repair Expense"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
