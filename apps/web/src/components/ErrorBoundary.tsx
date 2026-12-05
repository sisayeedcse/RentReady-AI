import { AlertTriangle, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Deliberately avoid printing sensitive user tokens or ledger PII to console
  }

  override render() {
    if (this.state.hasError) {
      const isBn =
        typeof document !== "undefined" && document.documentElement.lang === "bn";
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-10 text-[var(--ink-primary)]">
          <div className="surface-card w-full max-w-md rounded-2xl p-6 text-center shadow-lg">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold">
              {isBn ? "কিছু একটা অপ্রত্যাশিত সমস্যা হয়েছে" : "Something went wrong"}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
              {isBn
                ? "আপনার সব হিসাব ও ডেটা সার্ভারে নিরাপদ আছে। অনুগ্রহ করে অ্যাপটি রিলোড করুন।"
                : "Your ledger and records are safely stored on the server. Please reload the app to continue."}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#046c4e] px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#03543f]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {isBn ? "অ্যাপ রিলোড করুন" : "Reload App"}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
