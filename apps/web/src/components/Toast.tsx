import { CheckCircle2, X } from "lucide-react";

export function Toast({
  message,
  onClose
}: {
  message: string | null;
  onClose: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="animate-sheet-up fixed right-4 bottom-24 left-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-[#0d1c17]/95 px-4 py-3 text-xs font-bold text-white shadow-2xl backdrop-blur-md md:right-6 md:bottom-6 md:left-auto md:mx-0"
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        </span>
        <span className="leading-snug">{message}</span>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close notification"
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/10 hover:text-white active:scale-95"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
