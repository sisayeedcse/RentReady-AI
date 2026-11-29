import { Camera, ExternalLink, Image as ImageIcon, Loader2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/api";
import { toFriendlyError } from "../lib/friendlyError";
import type { Locale } from "../lib/i18n";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { AlertBanner } from "./ui/States";

export type MediaEntityType = "property" | "unit" | "maintenance_request";

interface MediaItem {
  id: string;
  entity_type: MediaEntityType;
  entity_id: string;
  mime_type: string;
  byte_size: number;
  caption: string | null;
  created_at: string;
  signed_url: string | null;
}

const MAX_BYTES = 5 * 1024 * 1024;

export function MediaGallery({
  accessToken,
  locale,
  entityType,
  entityId,
  onToast
}: {
  accessToken: string;
  locale: Locale;
  entityType: MediaEntityType;
  entityId: string;
  onToast?: (msg: string) => void;
}) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        entity_type: entityType,
        entity_id: entityId
      });
      const res = await apiFetch<{ data: MediaItem[] }>(
        `/api/media?${qs.toString()}`,
        accessToken
      );
      setItems(res.data);
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [accessToken, entityId, entityType, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_BYTES) {
      setError(
        locale === "bn"
          ? "ছবির সাইজ ৫ MB-এর বেশি হতে পারবে না।"
          : "Photo must be 5 MB or smaller."
      );
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("entity_type", entityType);
      form.append("entity_id", entityId);
      if (caption.trim()) form.append("caption", caption.trim());
      form.append("file", file);

      const res = await apiFetch<{ data: MediaItem }>("/api/media/upload", accessToken, {
        method: "POST",
        body: form
      });
      setItems((prev) => [res.data, ...prev]);
      setCaption("");
      onToast?.(locale === "bn" ? "ছবি সফলভাবে আপলোড হয়েছে!" : "Photo uploaded!");
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      await apiFetch(`/api/media/${id}`, accessToken, { method: "DELETE" });
      setItems((prev) => prev.filter((item) => item.id !== id));
      onToast?.(locale === "bn" ? "ছবি মুছে ফেলা হয়েছে।" : "Photo removed.");
    } catch (err) {
      setError(toFriendlyError(err, locale));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-rail)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ink-primary)]">
          <ImageIcon className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />
          <span>
            {locale === "bn" ? `সংযুক্ত ছবি (${items.length})` : `Photos (${items.length})`}
          </span>
        </p>
        <span className="text-[10px] text-[var(--ink-muted)]">
          {locale === "bn" ? "JPEG / PNG / WebP · সর্বোচ্চ ৫ MB" : "JPEG / PNG / WebP · Max 5 MB"}
        </span>
      </div>

      {/* Upload Row */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="text"
          maxLength={200}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={
            locale === "bn" ? "ছবির ক্যাপশন (ঐচ্ছিক)..." : "Photo caption (optional)..."
          }
          aria-label={locale === "bn" ? "ছবির ক্যাপশন" : "Photo caption"}
          className="min-w-[140px] flex-1 text-xs!"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleFileSelected(e)}
          className="sr-only"
          aria-label={locale === "bn" ? "ছবি নির্বাচন করুন" : "Choose photo file"}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {!uploading && <Camera className="h-3.5 w-3.5 text-[#046c4e]" aria-hidden="true" />}
          <span>{locale === "bn" ? "ছবি আপলোড" : "Add Photo"}</span>
        </Button>
      </div>

      {error && <AlertBanner tone="error" message={error} onDismiss={() => setError(null)} />}

      {loading ? (
        <div className="flex items-center gap-2 py-2 text-[11px] text-[var(--ink-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>{locale === "bn" ? "ছবি লোড হচ্ছে..." : "Loading photos..."}</span>
        </div>
      ) : items.length === 0 ? (
        <p className="text-[11px] text-[var(--ink-muted)]">
          {locale === "bn" ? "এখনো কোনো ছবি যুক্ত করা হয়নি।" : "No photos uploaded yet."}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="group relative overflow-hidden rounded-lg border border-[var(--border-default)] bg-white"
            >
              {item.signed_url ? (
                <a
                  href={item.signed_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block aspect-4/3 w-full overflow-hidden bg-slate-100"
                >
                  <img
                    src={item.signed_url}
                    alt={item.caption ?? "Attachment"}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                </a>
              ) : (
                <div className="flex aspect-4/3 items-center justify-center bg-slate-100 text-[11px] text-[var(--ink-muted)]">
                  {locale === "bn" ? "প্রিভিউ নেই" : "No preview"}
                </div>
              )}

              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <p className="truncate text-[10px] font-medium text-[var(--ink-secondary)]">
                  {item.caption || `${Math.max(1, Math.round(item.byte_size / 1024))} KB`}
                </p>
                <div className="flex shrink-0 items-center gap-1">
                  {item.signed_url && (
                    <a
                      href={item.signed_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={locale === "bn" ? "বড় করে দেখুন" : "Open full photo"}
                      className="flex h-6 w-6 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[#046c4e]"
                    >
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => void handleDelete(item.id)}
                    aria-label={locale === "bn" ? "ছবি মুছুন" : "Delete photo"}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[var(--ink-muted)] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
