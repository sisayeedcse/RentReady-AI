import { getDhakaBillingMonthString } from "@rentready/shared/date";
import { formatBdt } from "@rentready/shared/money";
import {
  Building2,
  Calendar,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";
import { Input, Select } from "../../components/ui/Input";
import { AlertBanner, EmptyState, SkeletonCards } from "../../components/ui/States";
import { apiFetch } from "../../lib/api";
import { formatBillingMonth } from "../../lib/format";
import { toFriendlyError } from "../../lib/friendlyError";
import type { Locale } from "../../lib/i18n";
import {
  buildOwnerReportCsv,
  buildPrintableOwnerReportHtml,
  downloadTextFile,
  type MonthlyOwnerReportData,
  openPrintWindow
} from "./receiptExport";

export function OwnerReportView({
  accessToken,
  locale,
  properties,
  ownerName,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  properties: Array<{ id: string; name: string }>;
  ownerName?: string;
  onToast?: (msg: string) => void;
}) {
  const defaultMonth = getDhakaBillingMonthString().slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);
  const [propertyId, setPropertyId] = useState("all");
  const [report, setReport] = useState<MonthlyOwnerReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        month,
        property_id: propertyId
      });
      const res = await apiFetch<{ data: MonthlyOwnerReportData }>(
        `/api/reports/monthly?${qs.toString()}`,
        accessToken
      );
      setReport(res.data);
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, locale, month, propertyId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  function handleDownloadCsv() {
    if (!report) return;
    const csv = buildOwnerReportCsv(report);
    const safeProp = report.property.name.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 32) || "all";
    const filename = `RentReady-Owner-Report-${safeProp}-${report.reporting_period}.csv`;
    downloadTextFile(filename, csv, "text/csv;charset=utf-8");
    onToast?.(
      locale === "bn"
        ? `CSV রিপোর্ট (${report.reporting_period}) ডাউনলোড হয়েছে।`
        : `Downloaded CSV report (${report.reporting_period}).`
    );
  }

  function handlePrintPdf() {
    if (!report) return;
    const html = buildPrintableOwnerReportHtml(report, locale, ownerName);
    const opened = openPrintWindow(html);
    if (!opened) {
      const safeProp = report.property.name.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 32) || "all";
      downloadTextFile(
        `RentReady-Owner-Report-${safeProp}-${report.reporting_period}.html`,
        html,
        "text/html;charset=utf-8"
      );
      onToast?.(
        locale === "bn"
          ? "পপ-আপ বন্ধ থাকায় রিপোর্ট ফাইল ডাউনলোড হয়েছে।"
          : "Popup blocked — downloaded report HTML instead."
      );
    }
  }

  return (
    <div className="space-y-4">
      {/* Controls & Download Toolbar */}
      <Card>
        <CardBody className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid gap-3 sm:grid-cols-2 lg:flex lg:items-end">
            <div>
              <label
                htmlFor="report-property-select"
                className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]"
              >
                {locale === "bn" ? "বাড়ি নির্বাচন করুন" : "Building / Property"}
              </label>
              <Select
                id="report-property-select"
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className="min-h-9! text-xs! lg:w-56"
              >
                <option value="all">
                  {locale === "bn" ? "সব বাড়ি (সম্মিলিত)" : "All Buildings (Combined)"}
                </option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label
                htmlFor="report-month-input"
                className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]"
              >
                {locale === "bn" ? "রিপোর্টের মাস" : "Reporting Month"}
              </label>
              <Input
                id="report-month-input"
                type="month"
                value={month}
                onChange={(e) => {
                  if (e.target.value) setMonth(e.target.value);
                }}
                className="min-h-9! text-xs! lg:w-44"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void loadReport()} loading={loading}>
              {!loading && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{locale === "bn" ? "আপডেট" : "Refresh"}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!report}
              onClick={handleDownloadCsv}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
              <span>{locale === "bn" ? "CSV ডাউনলোড" : "Export CSV"}</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!report}
              onClick={handlePrintPdf}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{locale === "bn" ? "PDF / প্রিন্ট রিপোর্ট" : "Download / Print PDF"}</span>
            </Button>
          </div>
        </CardBody>
      </Card>

      {error && <AlertBanner tone="error" message={error} onRetry={() => void loadReport()} />}

      {loading ? (
        <SkeletonCards count={5} cols="sm:grid-cols-2 lg:grid-cols-5" />
      ) : !report ? (
        <EmptyState
          icon={<Download className="h-5 w-5" aria-hidden="true" />}
          title={locale === "bn" ? "রিপোর্ট লোড করা যায়নি" : "Report unavailable"}
        />
      ) : (
        <>
          {/* Clear Reporting Period & Building Header */}
          <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 border-l-[#046c4e] px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ecfdf5] text-[#046c4e]">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--ink-primary)]">
                  {report.property.id === "all" && locale === "bn"
                    ? "সব বাড়ি (সম্মিলিত রিপোর্ট)"
                    : report.property.name}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">{report.property.address}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="emerald" dot>
                <Calendar className="h-3 w-3" aria-hidden="true" />
                {formatBillingMonth(report.reporting_period, locale)}
              </Badge>
              <span className="tabular-nums text-[11px] font-medium text-[var(--ink-muted)]">
                {report.period_start} → {report.period_end}
              </span>
            </div>
          </div>

          {/* 5 Financial & Occupancy KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="surface-card rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                {locale === "bn" ? "মোট আদায়" : "Collections"}
              </p>
              <p className="tabular-nums mt-1 text-lg font-extrabold text-[#046c4e]">
                {formatBdt(report.financials.collected_rent_paisa, locale)}
              </p>
              <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {report.financials.collection_rate_pct}%{" "}
                {locale === "bn" ? "আদায় হার" : "collected"}
              </p>
            </div>

            <div className="surface-card rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                {locale === "bn" ? "বকেয়া" : "Outstanding"}
              </p>
              <p
                className={`tabular-nums mt-1 text-lg font-extrabold ${
                  report.financials.outstanding_paisa > 0 ? "text-amber-800" : "text-[#046c4e]"
                }`}
              >
                {formatBdt(report.financials.outstanding_paisa, locale)}
              </p>
              <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {locale === "bn" ? "মোট বিল" : "Billed"}:{" "}
                {formatBdt(report.financials.expected_rent_paisa, locale)}
              </p>
            </div>

            <div className="surface-card rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                {locale === "bn" ? "মোট খরচ" : "Expenses"}
              </p>
              <p className="tabular-nums mt-1 text-lg font-extrabold text-rose-700">
                {formatBdt(report.financials.total_expenses_paisa, locale)}
              </p>
              <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {report.expenses.length} {locale === "bn" ? "টি এন্ট্রি" : "entry(s)"}
              </p>
            </div>

            <div className="surface-card rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                {locale === "bn" ? "ভাড়া আছে (অকুপ্যান্সি)" : "Occupancy"}
              </p>
              <p className="tabular-nums mt-1 text-lg font-extrabold text-[var(--ink-primary)]">
                {report.occupancy.occupancy_rate_pct}%
              </p>
              <p className="tabular-nums mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {report.occupancy.occupied_units}/{report.occupancy.total_units}{" "}
                {locale === "bn" ? "ফ্ল্যাট" : "units"}
              </p>
            </div>

            <div className="surface-card col-span-2 rounded-xl p-3.5 lg:col-span-1">
              <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                {locale === "bn" ? "নিট আয়" : "Net Income"}
              </p>
              <p
                className={`tabular-nums mt-1 text-lg font-extrabold ${
                  report.financials.net_income_paisa >= 0 ? "text-[#046c4e]" : "text-rose-700"
                }`}
              >
                {formatBdt(report.financials.net_income_paisa, locale)}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                {locale === "bn" ? "আদায় − খরচ" : "Collected − Expenses"}
              </p>
            </div>
          </div>

          {/* Unit-by-Unit Rent Roll + Expense Category Breakdown */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="overflow-hidden lg:col-span-8">
              <CardHeader
                title={locale === "bn" ? "ফ্ল্যাট অনুযায়ী ভাড়ার বিবরণী" : "Unit-by-Unit Rent Roll"}
                badge={<Badge tone="neutral">{report.unit_rent_roll.length}</Badge>}
              />
              {report.unit_rent_roll.length === 0 ? (
                <CardBody>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {locale === "bn" ? "এই বাড়িতে কোনো ইউনিট নেই।" : "No units found for this building."}
                  </p>
                </CardBody>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--ink-secondary)] uppercase">
                        <th className="px-4 py-2.5">{locale === "bn" ? "ফ্ল্যাট" : "Unit"}</th>
                        <th className="px-4 py-2.5">{locale === "bn" ? "ভাড়াটিয়া" : "Tenant"}</th>
                        <th className="px-4 py-2.5 text-right">{locale === "bn" ? "বিল" : "Billed"}</th>
                        <th className="px-4 py-2.5 text-right">{locale === "bn" ? "আদায়" : "Collected"}</th>
                        <th className="px-4 py-2.5 text-right">{locale === "bn" ? "বকেয়া" : "Due"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] bg-white">
                      {report.unit_rent_roll.map((u) => (
                        <tr key={u.unit_id}>
                          <td className="px-4 py-2.5 font-bold text-[var(--ink-primary)]">
                            {u.unit_code}
                            {propertyId === "all" && u.property_name && (
                              <span className="ml-1.5 text-[11px] font-normal text-[var(--ink-muted)]">
                                ({u.property_name})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--ink-secondary)]">
                            {u.tenant_name ?? (
                              <Badge tone="neutral">{locale === "bn" ? "খালি" : "Vacant"}</Badge>
                            )}
                          </td>
                          <td className="tabular-nums px-4 py-2.5 text-right font-medium">
                            {formatBdt(u.billed_paisa, locale)}
                          </td>
                          <td className="tabular-nums px-4 py-2.5 text-right font-semibold text-[#046c4e]">
                            {formatBdt(u.collected_paisa, locale)}
                          </td>
                          <td
                            className={`tabular-nums px-4 py-2.5 text-right font-bold ${
                              u.outstanding_paisa > 0 ? "text-amber-800" : "text-[#046c4e]"
                            }`}
                          >
                            {formatBdt(u.outstanding_paisa, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="h-fit lg:col-span-4">
              <CardHeader
                title={locale === "bn" ? "খাতভিত্তিক খরচ" : "Expenses by Category"}
                badge={
                  <Badge tone="rose">
                    <span className="tabular-nums">
                      {formatBdt(report.financials.total_expenses_paisa, locale)}
                    </span>
                  </Badge>
                }
              />
              <div className="divide-y divide-[var(--border-subtle)]">
                {report.expense_by_category.length === 0 ? (
                  <p className="p-4 text-xs text-[var(--ink-muted)]">
                    {locale === "bn"
                      ? "এই রিপোর্টিং মাসে কোনো খরচ নথিভুক্ত হয়নি।"
                      : "No expenses recorded in this reporting period."}
                  </p>
                ) : (
                  report.expense_by_category.map((cat) => (
                    <div
                      key={cat.category_name}
                      className="flex items-center justify-between gap-2 px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--ink-primary)]">
                          {cat.category_name}
                        </p>
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          {cat.count} {locale === "bn" ? "টি আইটেম" : "item(s)"}
                        </p>
                      </div>
                      <span className="tabular-nums shrink-0 font-bold text-rose-700">
                        {formatBdt(cat.total_paisa, locale)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
