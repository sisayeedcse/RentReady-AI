import { formatBdt } from "@rentready/shared/money";
import { AlertTriangle, CheckCircle2, FileSearch, HelpCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Field, Textarea } from "../../components/ui/Input";
import { Modal } from "../../components/ui/Modal";
import type { Locale } from "../../lib/i18n";
import {
  type ReconcilePaymentInput,
  reconcileReferenceStatement
} from "./receiptExport";

export function ReconciliationModal({
  open,
  locale,
  payments,
  onClose
}: {
  open: boolean;
  locale: Locale;
  payments: ReconcilePaymentInput[];
  onClose: () => void;
}) {
  const [inputText, setInputText] = useState("");

  const rows = useMemo(
    () => reconcileReferenceStatement(inputText, payments),
    [inputText, payments]
  );

  const stats = useMemo(() => {
    let matched = 0;
    let mismatched = 0;
    let duplicate = 0;
    let unrecorded = 0;
    for (const r of rows) {
      if (r.status === "matched") matched += 1;
      else if (r.status === "amount_mismatch") mismatched += 1;
      else if (r.status === "duplicate_ref") duplicate += 1;
      else unrecorded += 1;
    }
    return { matched, mismatched, duplicate, unrecorded };
  }, [rows]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      titleId="reconciliation-modal-title"
      maxWidth="max-w-2xl"
      closeLabel={locale === "bn" ? "বন্ধ করুন" : "Close"}
      title={
        <span className="inline-flex items-center gap-2">
          <FileSearch className="h-4 w-4 text-[#046c4e]" aria-hidden="true" />
          {locale === "bn"
            ? "পেমেন্ট রেফারেন্স (TrxID) মিলিয়ে দেখুন"
            : "Payment Reference Reconciliation"}
        </span>
      }
      subtitle={
        locale === "bn"
          ? "বিকাশ, নগদ বা ব্যাংক স্টেটমেন্টের TrxID ও পরিমাণ পেস্ট করে রেকর্ডকৃত পেমেন্টের সাথে যাচাই করুন"
          : "Paste bKash, Nagad, or bank TrxIDs (and optional amounts) to match against recorded ledger transactions"
      }
    >
      <div className="space-y-4">
        <Field
          id="reconcile-textarea"
          label={
            locale === "bn"
              ? "প্রতি লাইনে TrxID, পরিমাণ (BDT) লিখুন বা পেস্ট করুন"
              : "Paste one transaction per line: TrxID, Amount (BDT)"
          }
          hint={
            locale === "bn"
              ? "উদাহরণ: BK9A82C1, 8000 অথবা শুধু TrxID লিখলেও চলবে।"
              : "Example: BK9A82C1, 8000 (amount is optional — if provided, mismatches are flagged automatically)."
          }
        >
          <Textarea
            id="reconcile-textarea"
            rows={4}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={"BK9A82C1, 8000\nNG44210Z, 12000\nBNK-2026-114"}
            className="font-mono text-xs!"
          />
        </Field>

        {rows.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                <p className="text-[11px] font-semibold text-emerald-800">
                  {locale === "bn" ? "সঠিক মিল" : "Matched"}
                </p>
                <p className="tabular-nums text-lg font-extrabold text-[#046c4e]">{stats.matched}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                <p className="text-[11px] font-semibold text-amber-900">
                  {locale === "bn" ? "টাকার গরমিল" : "Mismatch"}
                </p>
                <p className="tabular-nums text-lg font-extrabold text-amber-800">{stats.mismatched}</p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                <p className="text-[11px] font-semibold text-rose-800">
                  {locale === "bn" ? "ডুপ্লিকেট Ref" : "Duplicate Ref"}
                </p>
                <p className="tabular-nums text-lg font-extrabold text-rose-700">{stats.duplicate}</p>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2">
                <p className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                  {locale === "bn" ? "খাতায় নেই" : "Unrecorded"}
                </p>
                <p className="tabular-nums text-lg font-extrabold text-[var(--ink-primary)]">
                  {stats.unrecorded}
                </p>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-default)] bg-white">
              {rows.map((r) => {
                const match = r.matchedPayments[0];
                return (
                  <div
                    key={`${r.lineNumber}-${r.rawReference}`}
                    className="flex flex-col gap-2 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[var(--ink-primary)]">
                          {r.rawReference}
                        </span>
                        {r.expectedAmountPaisa !== null && (
                          <span className="tabular-nums text-[var(--ink-muted)]">
                            ({formatBdt(r.expectedAmountPaisa, locale)})
                          </span>
                        )}
                      </div>
                      {match ? (
                        <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                          {match.tenant_name}
                          {match.unit_code ? ` (${match.unit_code})` : ""} ·{" "}
                          <strong className="tabular-nums">
                            {formatBdt(match.amount_paisa, locale)}
                          </strong>
                          {r.status === "amount_mismatch" && r.diffPaisa !== null && (
                            <span className="ml-1.5 font-bold text-amber-800">
                              (
                              {locale === "bn" ? "পার্থক্য" : "Diff"}:{" "}
                              {r.diffPaisa > 0 ? "+" : ""}
                              {formatBdt(r.diffPaisa, locale)})
                            </span>
                          )}
                          {r.status === "duplicate_ref" && (
                            <span className="ml-1.5 font-bold text-rose-700">
                              ({r.matchedPayments.length}{" "}
                              {locale === "bn" ? "টি এন্ট্রিতে পাওয়া গেছে" : "ledger entries found"})
                            </span>
                          )}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                          {locale === "bn"
                            ? "রেকর্ডকৃত কোনো পেমেন্টে এই রেফারেন্স পাওয়া যায়নি।"
                            : "No active recorded payment matches this reference."}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0">
                      {r.status === "matched" && (
                        <Badge tone="emerald">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          {locale === "bn" ? "মিলেছে" : "Matched"}
                        </Badge>
                      )}
                      {r.status === "amount_mismatch" && (
                        <Badge tone="amber">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          {locale === "bn" ? "অঙ্কে গরমিল" : "Amount Mismatch"}
                        </Badge>
                      )}
                      {r.status === "duplicate_ref" && (
                        <Badge tone="rose">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          {locale === "bn" ? "ডুপ্লিকেট" : "Duplicate Ref"}
                        </Badge>
                      )}
                      {r.status === "unrecorded" && (
                        <Badge tone="neutral">
                          <HelpCircle className="h-3 w-3" aria-hidden="true" />
                          {locale === "bn" ? "খাতায় নেই" : "Unrecorded"}
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-1">
          {inputText && (
            <Button variant="ghost" size="sm" onClick={() => setInputText("")}>
              {locale === "bn" ? "মুছুন" : "Clear"}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            {locale === "bn" ? "বন্ধ করুন" : "Close"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
