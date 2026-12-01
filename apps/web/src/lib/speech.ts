import { formatBdt } from "@rentready/shared/money";
import { formatPaymentMethodLabel } from "./format";
import type { Locale } from "./i18n";

export function isTtsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech synthesis cancel errors
  }
}

export function speakText(
  text: string,
  locale: Locale,
  onStateChange?: (speaking: boolean) => void
): boolean {
  if (!isTtsSupported() || !text.trim()) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = locale === "bn" ? "bn-BD" : "en-US";
    utter.rate = 0.96;
    utter.onend = () => onStateChange?.(false);
    utter.onerror = () => onStateChange?.(false);
    onStateChange?.(true);
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    onStateChange?.(false);
    return false;
  }
}

export function buildMonthlyAudioSummary(params: {
  collectedPaisa: number;
  outstandingPaisa: number;
  expensesPaisa: number;
  netPaisa: number;
  unpaidCount: number;
  monthLabel: string;
  locale: Locale;
}): string {
  const { collectedPaisa, outstandingPaisa, expensesPaisa, netPaisa, unpaidCount, monthLabel, locale } =
    params;

  const collected = formatBdt(collectedPaisa, locale);
  const due = formatBdt(outstandingPaisa, locale);
  const expenses = formatBdt(expensesPaisa, locale);
  const net = formatBdt(netPaisa, locale);

  if (locale === "bn") {
    const dueClause =
      unpaidCount > 0
        ? `মোট ${unpaidCount} টি ফ্ল্যাটে ${due} বাকি আছে।`
        : "এই মাসে কোনো ফ্ল্যাটে ভাড়া বাকি নেই।";
    return `${monthLabel} মাসের হিসাব। মোট ভাড়া আদায় হয়েছে ${collected}। ${dueClause} মোট খরচ হয়েছে ${expenses} এবং নিট আয় ${net}।`;
  }

  const dueClause =
    unpaidCount > 0
      ? `${unpaidCount} unit${unpaidCount === 1 ? "" : "s"} still owe ${due}.`
      : "There is no outstanding rent remaining this month.";
  return `Summary for ${monthLabel}. Total rent collected is ${collected}. ${dueClause} Total expenses are ${expenses}, leaving a net income of ${net}.`;
}

export function buildQuickPayConfirmationSpeech(params: {
  tenantName: string;
  unitCode: string;
  amountPaisa: number;
  method: string;
  locale: Locale;
}): string {
  const amount = formatBdt(params.amountPaisa, params.locale);
  const methodLabel = formatPaymentMethodLabel(params.method, params.locale);

  if (params.locale === "bn") {
    return `ধন্যবাদ। ফ্ল্যাট ${params.unitCode} এর ${params.tenantName} এর ${amount} ${methodLabel} মাধ্যমে সফলভাবে জমা হয়েছে।`;
  }
  return `Recorded. ${amount} received from ${params.tenantName} for Unit ${params.unitCode} via ${methodLabel}.`;
}
