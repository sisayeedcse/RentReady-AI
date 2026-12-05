import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  titleId,
  maxWidth = "max-w-lg",
  closeLabel = "Close dialog",
  footer,
  children
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  titleId: string;
  maxWidth?: "max-w-md" | "max-w-lg" | "max-w-xl" | "max-w-2xl";
  closeLabel?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Shift focus inside dialog ONCE when opened (never re-run on parent state/onClose re-renders)
    const raf = window.requestAnimationFrame(() => {
      if (!panelRef.current) return;
      if (panelRef.current.contains(document.activeElement)) return;

      // Prefer the first interactive form field inside the modal body over the header close button
      const firstFormField = bodyRef.current?.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled])'
      );
      const fallbackFocusable = panelRef.current.querySelector<HTMLElement>(
        'button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (firstFormField) {
        firstFormField.focus({ preventScroll: true });
      } else if (fallbackFocusable) {
        fallbackFocusable.focus({ preventScroll: true });
      } else {
        panelRef.current.focus({ preventScroll: true });
      }
    });

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && panelRef.current) {
        const nodes = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  const modalNode = (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#09110e]/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`animate-sheet-up flex max-h-[92dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xl focus:outline-none sm:rounded-3xl`}
      >
        {/* Tactile mobile bottom-sheet grab pill */}
        <div className="flex justify-center pt-3 pb-0.5 sm:hidden" aria-hidden="true">
          <div className="h-1.5 w-11 rounded-full bg-[var(--border-strong)]/80" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-base font-extrabold tracking-tight text-[var(--ink-primary)]"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-transparent bg-[var(--bg-subtle)]/70 text-[var(--ink-muted)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] active:scale-95"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Opaque Body */}
        <div
          ref={bodyRef}
          className="flex-1 overflow-y-auto bg-[var(--bg-surface)] px-5 py-4 pb-safe sm:px-6 sm:py-5"
        >
          {children}
        </div>

        {/* Optional Sticky Thumb-Zone Footer */}
        {footer && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-rail)] px-5 py-3.5 pb-safe sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === "undefined") return modalNode;
  return createPortal(modalNode, document.body);
}
