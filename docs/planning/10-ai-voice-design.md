# 10 — AI Safety, Bangla Voice Pipeline & Action Contracts (As Implemented)

**Last Updated:** 2026-11-29  
**Epistemic Legend:** `[Official requirement]` | `[Verified technical fact]` | `[Recommendation]` | `[Assumption]` | `[Unknown]` | `[Unverified]`

---

## 1. Deployed 9-Step Deterministic Voice Execution Pipeline

Every voice or text command in RentReady AI executes through this strict, human-in-the-loop pipeline:

```text
1. Cross-Browser Audio Capture (MediaRecorder, best supported MIME WebM/MP4/Ogg, 250ms timeslice,
   30s auto-stop, >=100B guard, 5 MB limit, binary magic-byte check) OR Bangla/English Text Input
2. In-Memory Bangla/Banglish ASR (Replaceable SpeechToTextProvider -> GeminiAudioAsrProvider)
   - Fetches caller's own units(unit_code) & tenants(full_name) via RLS as bounded vocabulary hints
     to prevent phonetic mishearings (e.g. "Flat 4A" vs "Flat 4K"). Zero audio files stored.
3. Editable Transcript UI (Landlord can inspect or fix any name/amount before interpreting)
4. Structured JSON Intent Extraction (Google Gemini API via x-goog-api-key header, temperature = 0)
   - Pinned live failover chain: gemini-3.5-flash-lite -> gemini-3.1-flash-lite ->
     gemini-flash-lite-latest -> gemini-3.8-flash (+ safe deterministic rent fallback on 5xx outage)
5. Strict Zod v4 Validation (Rejects malformed JSON, negative amounts, or missing entity queries)
6. Deterministic DB Entity & Balance Resolution (apps/api/src/modules/voice/resolver.ts)
   - Strips "Flat/Unit/ফ্ল্যাট/ইউনিট/ভাই" and converts Bangla digits (০-৯ -> 0-9)
   - Resolves use_full_due: true ("Unit 1 A Paid Rent") strictly from PostgreSQL (NEVER from LLM!)
   - Exact match -> resolved; multiple matches ("Rahim") or edit-distance-1 close matches ("4K" -> "4A")
     ALWAYS return needs_clarification radio picker (including payment history & reminders) — NEVER guesses!
   - Runs detectPaymentWarnings() to flag duplicate TrxID, 48h duplicate payment, or amount mismatch
7. Human-Readable Confirmation Card (Tenant, Unit, exact BDT, Full Due badge, Remaining Due,
   Duplicate/Mismatch warnings, or editable SMS preview per candidate)
8. Explicit Confirmation -> Deterministic Backend Execution (Idempotent RPC, Payment History lookup, or Confirmed AppLink SMS)
9. Append-Only Audit Trail, Searchable Voice History & Bangla/English TTS Readout
   (voice_sessions -> voice_actions -> GET /api/voice/actions -> audit_logs + Web Speech API readout in VoiceAnswerCard.tsx)
```

### Non-Negotiable AI Safety Rules (Enforced by Automated Tests)
- **Never** let an LLM generate SQL or write directly to Supabase.
- **Never** let an LLM calculate financial balances, totals, or full due amounts — always query PostgreSQL in integer `paisa`.
- **Never** auto-execute ambiguous or fuzzy close-match entities (`needs_clarification` mandatory).
- **Never** invent missing payment amounts (explicitly instructs Gemini to emit `use_full_due: true` without a number when landlord says `"Unit 1 A Paid Rent"`).
- **Never** send an AppLink SMS without explicit user confirmation (`confirmed: true`).

---

## 2. Replaceable Bangla ASR Interface (`apps/api/src/modules/voice/asr.ts`)

- **Interface:** `SpeechToTextProvider` (`transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult>`).
- **Live Implementation:** `GeminiAudioAsrProvider` using `gemini-3.5-flash-lite` (with automatic live 3.x model failover) and `buildTranscriptionPrompt({ unitCodes, tenantNames })` for landlord-scoped vocabulary hints.
- **Audio Security:** `validateAudioUpload` checks BOTH declared MIME type (`audio/webm`, `audio/ogg`, `audio/mp4`, `video/mp4`, `audio/mpeg`, `audio/wav`, `audio/aac`, `audio/flac`) AND binary file magic bytes (`EBML`, `OggS`, `RIFF/WAVE`, `ftyp`, `ID3`, `fLaC`, `ADTS`) in memory before forwarding; raw audio is never persisted.

---

## 3. Structured Action Contracts (`packages/shared/src/schemas/actions.ts`)

1. **`record_rent_payment` (Write — Confirmation Required):** Requires `(tenant_name_query || unit_code_query)` AND `(amount_bdt > 0 || use_full_due === true)`. Supports `payment_method` (`cash|bkash|nagad|bank|other`), `reference_no`, `billing_month`, `notes`. Runs `detectPaymentWarnings()` pre-confirmation and executes `record_payment_atomic` with `idempotency_key`.
2. **`record_expense` (Write — Confirmation Required):** Requires `amount_bdt > 0`, `category_query`, `description`. Resolves property deterministically; inserts into `expenses` + `audit_logs` with `idempotency_key`.
3. **`get_outstanding_rent` (Read-Only):** Queries `v_obligation_balances` (`outstanding_paisa > 0`) with escaped `ILIKE` filters.
4. **`get_monthly_collection` (Read-Only):** Computes month- and/or property-filtered expected, collected, outstanding, expenses, and net result deterministically from PostgreSQL (`v_dashboard_summary` / filtered queries).
5. **`get_payment_history` (Read-Only, Disambiguation-Safe):** Resolves tenancy deterministically; if multiple or close matches exist, creates a `needs_clarification` picker and returns exact payment + reversal history upon selection.
6. **`create_maintenance_request` (Write — Confirmation Required):** Requires `title`, `description`, `priority`. Inserts into `maintenance_requests` + `audit_logs`.
7. **`prepare_rent_reminder` (External SMS — Strict Confirmation Required):** Resolves tenant + phone + exact DB `outstanding_paisa` (including per-candidate SMS previews when disambiguating), checks Banglalink prefix, renders editable SMS preview, and dispatches via AppLink Relay only after confirmation.
8. **`get_property_summary` (Read-Only):** Returns occupancy, rent, expenses, net operating result, and open maintenance (supporting optional `property_name_query`).
9. **`unknown` (Safe Fallback):** Returned with a human-readable `reason` whenever input is invalid or unsupported.
