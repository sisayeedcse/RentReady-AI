/**
 * Replaceable Bangla/Banglish Speech-to-Text (ASR) provider interface.
 * Implementation: Google Gemini Native Multimodal Audio Understanding (Free Tier via Google AI Studio).
 * Audio is processed in-memory and NEVER persisted to disk or database.
 * API key is sent strictly via the x-goog-api-key header (NEVER in URL query strings).
 */

import { DEFAULT_GEMINI_MODEL, PINNED_GEMINI_MODELS } from "./extractor.js";

const ASR_TIMEOUT_MS = 18_000;

export interface SpeechToTextInput {
  audio: ArrayBuffer;
  filename: string;
  mimeType: string;
  languageHint?: "bn" | "en";
  promptHint?: string;
}

export interface SpeechToTextResult {
  transcript: string;
  provider: string;
  durationMs?: number;
}

export interface SpeechToTextProvider {
  readonly name: string;
  transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult>;
}

const TRANSCRIPTION_PROMPT =
  "Transcribe this spoken Bangladeshi rental property command verbatim. " +
  "Preserve natural Bangla (বাংলা) and Banglish words (such as Flat, Unit, bKash, Nagad, taka, baki, rent, reminder). " +
  "Pay close attention to unit codes (like 1A, 2B, 3B, 4A) and spoken BDT amounts. " +
  "Return ONLY the raw transcript text with no markdown, no labels, and no commentary.";

function sanitizeVocabItem(value: string): string {
  return value.replace(/[\r\n\t`"'<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

/**
 * Builds a bounded domain-aware transcription prompt using ONLY the authenticated landlord's
 * own unit codes and tenant names (improves ASR accuracy on phonetically close codes like 4A vs 4K).
 */
export function buildTranscriptionPrompt(vocabulary?: {
  unitCodes?: string[];
  tenantNames?: string[];
}): string {
  if (!vocabulary) return TRANSCRIPTION_PROMPT;
  const units = Array.from(
    new Set((vocabulary.unitCodes ?? []).map(sanitizeVocabItem).filter(Boolean))
  ).slice(0, 40);
  const tenants = Array.from(
    new Set((vocabulary.tenantNames ?? []).map(sanitizeVocabItem).filter(Boolean))
  ).slice(0, 40);

  const hints: string[] = [];
  if (units.length > 0) {
    hints.push(`Known unit/flat codes in this property: ${units.join(", ")}.`);
  }
  if (tenants.length > 0) {
    hints.push(`Known tenant names: ${tenants.join(", ")}.`);
  }
  if (hints.length === 0) return TRANSCRIPTION_PROMPT;

  return `${TRANSCRIPTION_PROMPT}\nContext vocabulary (prefer these exact spellings if phonetically matched): ${hints.join(" ")}`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function normalizeAudioMimeType(raw: string): string {
  const base = (raw || "audio/webm").split(";")[0]?.trim().toLowerCase() ?? "audio/webm";
  if (base === "video/mp4") return "audio/mp4";
  if (base === "video/webm") return "audio/webm";
  if (["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac", "audio/flac"].includes(base)) {
    return base;
  }
  return "audio/webm";
}

export class GeminiAudioAsrProvider implements SpeechToTextProvider {
  readonly name: string;

  constructor(
    private readonly apiKey: string,
    private readonly primaryModel: string = DEFAULT_GEMINI_MODEL,
    private readonly fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args)
  ) {
    this.name = `gemini_audio:${primaryModel}`;
  }

  async transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult> {
    const base64Audio = arrayBufferToBase64(input.audio);
    const mimeType = normalizeAudioMimeType(input.mimeType);
    const models = [
      this.primaryModel,
      ...PINNED_GEMINI_MODELS.filter((m) => m !== this.primaryModel)
    ];

    const doFetch = this.fetchImpl;
    let lastError = "Audio transcription failed";

    for (const model of models) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), ASR_TIMEOUT_MS);

      try {
        const generationConfig: Record<string, unknown> = {
          temperature: 0,
          maxOutputTokens: 512
        };
        if (model.startsWith("gemini-2.5-")) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await doFetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": this.apiKey
          },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { text: input.promptHint ?? TRANSCRIPTION_PROMPT },
                  { inlineData: { mimeType, data: base64Audio } }
                ]
              }
            ],
            generationConfig
          }),
          signal: controller.signal
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as {
            error?: { status?: string; message?: string };
          } | null;
          const errCode = errJson?.error?.status ?? `HTTP_${res.status}`;
          const errDetail = (errJson?.error?.message ?? "").replace(/AIza[A-Za-z0-9_-]+/g, "[REDACTED]").slice(0, 120);
          lastError = `ASR provider ${model} failed (${errCode}${errDetail ? `: ${errDetail}` : ""})`;
          if ([400, 404, 429, 500, 502, 503, 504].includes(res.status)) {
            continue;
          }
          break;
        }

        const data = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>;
        };
        const parts = data.candidates?.[0]?.content?.parts ?? [];
        const transcript = parts
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text ?? "")
          .join(" ")
          .trim();
        if (!transcript) {
          throw new Error("ASR returned an empty transcript");
        }

        return {
          transcript,
          provider: `gemini_audio:${model}`
        };
      } catch (err) {
        if (err instanceof Error && err.message === "ASR returned an empty transcript") {
          throw err;
        }
        lastError =
          err instanceof Error && err.name === "AbortError"
            ? `ASR provider timed out (${model})`
            : `Audio transcription service unavailable (${model})`;
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new Error(lastError);
  }
}
