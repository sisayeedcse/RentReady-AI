# 13 — Security, Privacy & Production Readiness Plan (As Deployed Live)

**Last Updated:** 2026-11-29  
**Epistemic Legend:** `[Official requirement]` | `[Verified technical fact]` | `[Recommendation]` | `[Assumption]` | `[Unknown]` | `[Unverified]`

---

## 1. Threat Model & Core Controls

| Threat | Mitigation in RentReady AI | Verification Method |
| :--- | :--- | :--- |
| **Cross-Landlord Data Leak (IDOR)** | All **21/21 tables** carry `landlord_id` + PostgreSQL RLS (`landlord_id = auth.uid()`) + composite cross-tenant FKs (Migrations 004–006) + `security_invoker` views/RPCs. Worker forwards user JWT to Supabase instead of using `service_role`. | Automated SQL migration RLS tests + fail-closed 401 API tests |
| **Prompt Injection / AI Financial Manipulation** | LLM never generates SQL, never writes directly to DB, never computes balances. Output validated by strict Zod v4 schemas; entity resolution is deterministic (including close-match `4K→4A`); every write/SMS requires explicit human confirmation. | Unit & API tests (`apps/api/src/__tests__/voice.test.ts`) |
| **Duplicate Payments or Duplicate SMS** | Mandatory client-generated `idempotency_key` enforced via `UNIQUE(landlord_id, idempotency_key)` on `payments`, `expenses`, `notifications` + live pre-confirmation `POST /api/payments/check` warnings. | Automated API & reconciliation tests |
| **Secret Exposure (AppLink / Gemini / Fixie / Supabase)** | Server-side only via `wrangler secret put` and Render env (`GEMINI_API_KEY` sent via `x-goog-api-key` header only; `FIXIE_URL` & `APPLINK_PASSWORD` redacted). Zero plaintext OTP codes stored in `otp_verifications`. | Automated `security-hygiene.test.ts` + relay secret redaction tests |
| **SQL Injection, XSS & CSV Injection** | Parameterized Supabase/PostgreSQL queries; React auto-escaping; strict CSP & HSTS headers; XSS-escaped HTML receipts/reports; formula-injection neutralization (`'=HYPERLINK`) on all CSV exports. | Automated security header & `receiptExport.test.ts` tests |
| **Abuse of Free AI / ASR / SMS / OTP Quotas** | Per-landlord rate limiting on `/api/voice/*`, `/api/notifications/*`, `/api/auth/otp/*`, max audio upload 5 MB (30s cap) + binary magic-byte checks, OTP `<=5` verification attempts. | Automated rate-limit & magic-byte tests |
| **CSRF** | API authenticates via `Authorization: Bearer <Supabase JWT>` header (not ambient cookies); strict `Origin` check (HTTP 403 on untrusted origins). | Automated + live production CORS tests |
| **Open Proxy / SSRF on AppLink Relay** | Relay hardcodes `https://api.applink.com.bd` (`/sms/send`, `/otp/request`, `/otp/verify`) allowlist and verifies constant-time HMAC-SHA256 + single-use nonce + 60-second replay window. | Automated relay tests (`services/applink-relay`) |

---

## 2. Data Minimization & Privacy (Bangladesh PDPA 2026 Context)

- **Avoid Sensitive Identity Documents:** Do **not** collect or store National ID (NID) numbers, NID photographs, passport scans, or bank account credentials.
- **Voice Audio & OTP Minimization:** Audio blobs are validated and transcribed in-memory and **immediately discarded** (only text transcript stored in `voice_sessions`). `otp_verifications` stores only AppLink `reference_no` and lifecycle state — never plaintext OTP digits.
- **PDPA Self-Service Export & Account Closure (Live):** Implemented via `GET /api/account/export` (RLS-scoped JSON export) and `POST /api/account/request-closure` (requiring explicit `confirm_phrase: "CLOSE MY ACCOUNT"` while preserving statutory immutable financial audit trails), backed by bilingual Privacy Policy & Terms of Service in signup and footer.
- **PII-Scrubbed Telemetry:** `apps/web/src/lib/telemetry.ts` scrubs phone numbers, emails, JWTs, and Bearer tokens before reporting client telemetry.

---

## 3. Production Readiness Gate (Status as of 29 Nov 2026)

- [x] **21/21 tables** have RLS enabled + composite cross-tenant FKs verified by automated migration hygiene tests (`packages/shared`).
- [x] Zero `service_role` usage in user-facing API handlers (verified across all routes including PDPA export & account closure).
- [x] Fixed-IP AppLink Relay runs over HTTPS (Render Free Docker + Fixie Free Static-IP Proxy `52.87.82.133`, `52.5.155.132`) with 10-minute Cloudflare Cron keep-warm.
- [x] Published bilingual Privacy Policy & Terms of Service linked in auth/footer, plus self-service PDPA Export & Account Closure.
- [x] PII-scrubbed client telemetry (`apps/web/src/lib/telemetry.ts`) verified by automated tests.
- [ ] *(Before Release C Paid Pilot)* Upgrade Supabase to Pro (\$25/mo, daily automated backups) + complete 1 verified test restore, and migrate relay to dedicated Static-IPv4 VPS (`install-vm.sh`).
