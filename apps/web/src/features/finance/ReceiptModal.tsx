import { formatBdt } from "@rentready/shared/money";
import { Download, MessageCircle, Printer, Send } from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { formatBillingMonth, formatDhakaDateTime, formatPaymentMethodLabel } from "../../lib/format";
import { type Locale, t } from "../../lib/i18n";
import {
  buildPrintableReceiptHtml,
  buildReceiptNumber,
  buildWhatsAppShareUrl,
  downloadTextFile,
  openPrintWindow,
  type PrintableReceiptData
} from "./receiptExport";

export function ReceiptModal({
  receipt,
  locale,
  onClose,
  onSendSms,
  onToast
}: {
  receipt: PrintableReceiptData | null;
  locale: Locale;
  onClose: () => void;
  onSendSms?: (receipt: PrintableReceiptData) => void;
  onToast?: (msg: string) => void;
}) {
  if (!receipt) return null;

  const receiptNo = buildReceiptNumber(receipt.id, receipt.paid_at);
  const amountText = formatBdt(receipt.amount_paisa, locale);
  const methodText = formatPaymentMethodLabel(receipt.payment_method, locale);
  const monthsLabel =
    receipt.billing_months && receipt.billing_months.length > 0
      ? receipt.billing_months.map((m) => formatBillingMonth(m, locale)).join(", ")
      : locale === "bn"
        ? "ভাড়া হিসাব"
        : "Rent Account";

  const shareText =
    locale === "bn"
      ? `RentReady ডিজিটাল রসিদ (${receiptNo}): ${receipt.tenant_name}${receipt.unit_code ? ` (ফ্ল্যাট ${receipt.unit_code})` : ""}, ${amountText} (${methodText}${receipt.reference_no ? `, Ref: ${receipt.reference_no}` : ""}) গৃহীত হয়েছে। তারিখ: ${formatDhakaDateTime(receipt.paid_at, "bn")}। ধন্যবাদ।`
      : `RentReady Digital Receipt (${receiptNo}): ${amountText} received from ${receipt.tenant_name}${receipt.unit_code ? ` (Unit ${receipt.unit_code})` : ""} via ${methodText}${receipt.reference_no ? ` (Ref: ${receipt.reference_no})` : ""} on ${formatDhakaDateTime(receipt.paid_at, "en")}. Thank you.`;

  function handlePrint() {
    if (!receipt) return;
    const html = buildPrintableReceiptHtml(receipt, locale);
    const opened = openPrintWindow(html);
    if (!opened) {
      downloadTextFile(`${receiptNo}.html`, html, "text/html;charset=utf-8");
      onToast?.(
        locale === "bn"
          ? "পপ-আপ বন্ধ থাকায় রসিদটি ডাউনলোড করা হয়েছে।"
          : "Popup blocked — downloaded receipt file instead."
      );
    }
  }

  function handleDownload() {
    if (!receipt) return;
    const html = buildPrintableReceiptHtml(receipt, locale);
    downloadTextFile(`${receiptNo}.html`, html, "text/html;charset=utf-8");
    onToast?.(
      locale === "bn"
        ? `রসিদ ${receiptNo} ডাউনলোড হয়েছে।`
        : `Downloaded receipt ${receiptNo}.`
    );
  }

  return (
    <Modal
      open={Boolean(receipt)}
      onClose={onClose}
      titleId="digital-receipt-title"
      maxWidth="max-w-lg"
      closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
      title={
        <span className="inline-flex items-center gap-2">
          <span>{locale === "bn" ? "ডিজিটাল ভাড়ার রসিদ" : "Digital Rent Receipt"}</span>
          <Badge tone={receipt.is_reversal || receipt.is_reversed ? "rose" : "emerald"} dot>
            {receipt.is_reversal
              ? locale === "bn"
                ? "সংশোধন (রিভার্সাল)"
                : "Reversal"
              : receipt.is_reversed
                ? locale === "bn"
                  ? "সংশোধিত"
                  : "Reversed"
                : receiptNo}
          </Badge>
        </span>
      }
      subtitle={receipt.property_name || (locale === "bn" ? "অপরিবর্তনীয় লেজার রেকর্ড" : "Immutable ledger record")}
    >
      <div className="space-y-4">
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3.5 ${
            receipt.is_reversal || receipt.is_reversed
              ? "border-rose-200 bg-rose-50"
              : "border-emerald-200 bg-[#ecfdf5]"
          }`}
        >
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            {locale === "bn" ? "নথিভুক্ত পরিমাণ" : "Recorded Amount"}
          </span>
          <span
            className={`tabular-nums text-2xl font-extrabold ${
              receipt.is_reversal || receipt.is_reversed ? "text-rose-700" : "text-[#046c4e]"
            }`}
          >
            {amountText}
          </span>
        </div>

        <dl className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-default)] bg-[var(--bg-rail)] px-4 text-xs">
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[var(--ink-muted)]">{locale === "bn" ? "রসিদ নম্বর" : "Receipt No."}</dt>
            <dd className="font-mono font-bold text-[var(--ink-primary)]">{receiptNo}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[var(--ink-muted)]">{locale === "bn" ? "ভাড়াটিয়া" : "Tenant"}</dt>
            <dd className="font-bold text-[var(--ink-primary)]">
              {receipt.tenant_name}
              {receipt.unit_code ? ` (${receipt.unit_code})` : ""}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[var(--ink-muted)]">{locale === "bn" ? "বিলের মাস" : "Billing Period"}</dt>
            <dd className="font-semibold text-[var(--ink-primary)]">{monthsLabel}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[var(--ink-muted)]">{locale === "bn" ? "মাধ্যম" : "Method"}</dt>
            <dd className="font-semibold text-[var(--ink-primary)]">{methodText}</dd>
          </div>
          {receipt.reference_no && (
            <div className="flex items-center justify-between gap-2 py-2.5">
              <dt className="text-[var(--ink-muted)]">
                {locale === "bn" ? "রেফারেন্স / TrxID" : "Reference / TrxID"}
              </dt>
              <dd className="font-mono font-bold text-[#046c4e]">{receipt.reference_no}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[var(--ink-muted)]">{locale === "bn" ? "তারিখ ও সময়" : "Timestamp (BST)"}</dt>
            <dd className="tabular-nums font-medium text-[var(--ink-secondary)]">
              {formatDhakaDateTime(receipt.paid_at, locale)}
            </dd>
          </div>
          {receipt.notes && (
            <div className="py-2.5">
              <dt className="text-[var(--ink-muted)]">{locale === "bn" ? "নোট" : "Notes"}</dt>
              <dd className="mt-0.5 text-[var(--ink-primary)]">{receipt.notes}</dd>
            </div>
          )}
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {!receipt.is_reversal && receipt.tenant_phone && (
              <>
                {onSendSms && (
                  <Button variant="subtle" size="sm" onClick={() => onSendSms(receipt)}>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {t(locale, "sendReceipt")}
                  </Button>
                )}
                <a
                  href={buildWhatsAppShareUrl(receipt.tenant_phone, shareText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  WhatsApp
                </a>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleDownload}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "ডাউনলোড" : "Download"}
            </Button>
            <Button variant="primary" size="sm" onClick={handlePrint}>
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === "bn" ? "প্রিন্ট / PDF" : "Print / PDF"}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
