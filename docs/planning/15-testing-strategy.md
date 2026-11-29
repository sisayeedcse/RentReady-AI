# 15 — Testing & QA Automation Strategy (Verified Live Suite)

**Last Updated:** 2026-11-29  
**Automated Suite Status:** **84 / 84 Vitest Tests Passing** • **0 Production Audit Vulnerabilities** • **22 / 22 Live Production Checks Passing**

---

## 1. Core Testing Principles

1. **Zero Unverified Claims:** Every reported pass reflects an actual executed command exiting `0`.
2. **Continuous Safety Coverage:** Every new route, lifecycle mutation, financial calculation, export, and security gate ships with automated tests in GitHub Actions CI (`.github/workflows/ci.yml`).
3. **Zero Live SMS in CI:** Automated unit/API tests mock Banglalink AppLink and Google Gemini; live AppLink smoke tests run strictly on demand via `scripts/test-applink-relay.mjs` against whitelisted test numbers only.

---

## 2. Verified Test Breakdown (84 / 84 Passing)

| Workspace Package | Test Files | Tests Passing | What Is Verified |
| :--- | :---: | :---: | :--- |
| **`packages/shared`** | 3 | **27 / 27** | Exact `BigInt` `paisa` <-> BDT conversion (zero float drift), `Asia/Dhaka` midnight boundary dates, BD phone normalization & Banglalink prefix checks, all Zod v4 domain & voice schemas (Properties/Units/Tenants edit, Lease Move-Out, Security Deposits, Maintenance Notes, Utility Charges, Payment Warnings, Profile, Banglalink OTP request/verify, PDPA Account Closure, `use_full_due`), 21/21 SQL migration RLS (6 migrations, including `otp_verifications` & `media_attachments`) + composite FK + append-only invariants, CSP/HSTS/WCAG/PDPA static security hygiene. |
| **`services/applink-relay`** | 1 | **10 / 10** | `GET /health`, unsigned/expired (>60s)/replayed nonce 401 rejections, strict `statusCode === "S1000"` success check across SMS + OTP (`/relay/applink/sms/send`, `/relay/applink/otp/request`, `/relay/applink/otp/verify`), HTTP `200 OK` with `E1303`/`E1313` parsed as failure (502), zero password leakage, 413 body limit, 429 rate limit, `FIXIE_URL` validation & credential redaction. |
| **`apps/api`** | 4 | **34 / 34** | Fail-closed 401 JWT checks across ALL protected routes (profile, properties/units/tenants/tenancies edit & move-out, expenses void, deposits CRUD, maintenance notes, PDPA account export & closure, Banglalink OTP request/verify, overdue reminder queue, payment check, monthly & annual reports, voice actions/interpret/confirm), CSP/HSTS/CORS (403)/rate-limit (429)/413 controls, audio binary magic-byte validation, `x-goog-api-key` header enforcement, `PGRST201` FK fallback, deterministic entity resolver (exact, ambiguous "Rahim", close-match `4K` → `4A`), vocab-hinted ASR prompt, Gemini 3.x failover & deterministic 5xx fallback, duplicate ref / 48h duplicate / overpayment / partial payment warnings, Monthly & Annual Report integer-`paisa` math & leap-year date ranges, multi-operator BD SMS routing. |
| **`apps/web`** | 3 | **13 / 13** | 100% `bn`/`en` i18n key parity, zero hackathon/demo copy in UI dictionary, `toFriendlyError` translations (429, E1303, Supabase signup/email limits, microphone `NotFoundError`/`NotReadableError`/`voice_unsupported`), Dhaka date/currency formatters, statement TrxID reconciliation (`matched`/`amount_mismatch`/`duplicate_ref`/`unrecorded`), XSS escaping in printable receipts & annual tax packs, CSV formula-injection neutralization (`'=HYPERLINK`), and PII-scrubbed client telemetry. |

---

## 3. Live Production Verification Checklist (22 / 22 Passed)

Verified against `https://rentready-ai.thenerds.workers.dev` and `https://rentready-applink-relay.onrender.com`:
- SPA root (`HTTP 200`, live bundle `index-yyY_oyrn.js`), `Permissions-Policy: microphone=(self)`, `HSTS` (`max-age=31536000; includeSubDomains`).
- `/api/health` (`HTTP 200`), `CSP: default-src 'none'`, `X-Request-Id`.
- Fail-closed unauthenticated `401` across 13 probed protected routes (`/api/profile`, `/api/deposits`, `/api/maintenance/notes`, `/api/voice/actions`, `/api/payments/check`, `/api/reports/monthly`, `/api/reports/annual`, `/api/notifications/reminder-queue`, `/api/auth/otp/request`, `/api/auth/otp/verify`, `/api/account/export`, `/api/account/request-closure`, `/api/voice/interpret`).
- Cross-origin untrusted `Origin` rejected (`HTTP 403`).
- Render + Fixie relay `/health` (`HTTP 200`), unsigned relay `POST` rejected (`HTTP 401`), Fixie static-IP tunnel confirmed (`1/500` request reaching `api.applink.com.bd` with live `requestId: 1112919090030837`).
