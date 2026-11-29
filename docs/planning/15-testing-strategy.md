# 15 — Testing & QA Automation Strategy (Verified Live Suite)

**Last Updated:** 2026-11-29  
**Automated Suite Status:** **80 / 80 Vitest Tests Passing** • **0 Production Audit Vulnerabilities** • **17 / 17 Live Production Checks Passing**

---

## 1. Core Testing Principles

1. **Zero Unverified Claims:** Every reported pass reflects an actual executed command exiting `0`.
2. **Continuous Safety Coverage:** Every new route, lifecycle mutation, financial calculation, export, and security gate ships with automated tests in GitHub Actions CI (`.github/workflows/ci.yml`).
3. **Zero Live SMS in CI:** Automated unit/API tests mock Banglalink AppLink and Google Gemini; live AppLink smoke tests run strictly on demand via `scripts/test-applink-relay.mjs` against whitelisted test numbers only.

---

## 2. Verified Test Breakdown (80 / 80 Passing)

| Workspace Package | Test Files | Tests Passing | What Is Verified |
| :--- | :---: | :---: | :--- |
| **`packages/shared`** | 3 | **26 / 26** | Exact `BigInt` `paisa` <-> BDT conversion (zero float drift), `Asia/Dhaka` midnight boundary dates, BD phone normalization & Banglalink prefix checks, all Zod v4 domain & voice schemas (Properties/Units/Tenants edit, Lease Move-Out, Security Deposits, Maintenance Notes, Utility Charges, Payment Warnings, Profile, `use_full_due`), 19/19 SQL migration RLS + composite FK + append-only invariants, CSP/HSTS/WCAG/PDPA static security hygiene. |
| **`services/applink-relay`** | 1 | **9 / 9** | `GET /health`, unsigned/expired (>60s)/replayed nonce 401 rejections, strict `statusCode === "S1000"` success check, HTTP `200 OK` with `E1303`/`E1313` parsed as failure (502), zero password leakage, 413 body limit, 429 rate limit, `FIXIE_URL` validation & credential redaction. |
| **`apps/api`** | 4 | **33 / 33** | Fail-closed 401 JWT checks across ALL protected routes (profile, properties/units/tenants/tenancies edit & move-out, expenses void, deposits CRUD, maintenance notes, PDPA account export, payment check, monthly reports, voice actions/interpret/confirm), CSP/HSTS/CORS (403)/rate-limit (429)/413 controls, audio binary magic-byte validation, `x-goog-api-key` header enforcement, `PGRST201` FK fallback, deterministic entity resolver (exact, ambiguous "Rahim", close-match `4K` → `4A`), vocab-hinted ASR prompt, Gemini 3.x failover & deterministic 5xx fallback, duplicate ref / 48h duplicate / overpayment / partial payment warnings, Monthly Owner Report integer-`paisa` math & leap-year date ranges. |
| **`apps/web`** | 3 | **12 / 12** | 100% `bn`/`en` i18n key parity, zero hackathon/demo copy in UI dictionary, `toFriendlyError` translations (429, E1303, Supabase signup/email limits, microphone `NotFoundError`/`NotReadableError`/`voice_unsupported`), Dhaka date/currency formatters, statement TrxID reconciliation (`matched`/`amount_mismatch`/`duplicate_ref`/`unrecorded`), XSS escaping in printable receipts, and CSV formula-injection neutralization (`'=HYPERLINK`). |

---

## 3. Live Production Verification Checklist (17 / 17 Passed)

Verified against `https://rentready-ai.thenerds.workers.dev` and `https://rentready-applink-relay.onrender.com`:
- SPA root (`HTTP 200`), latest code-split bundle, `Permissions-Policy: microphone=(self)`, `HSTS` (`max-age=31536000`).
- `/api/health` (`HTTP 200`), `CSP: default-src 'none'`, `X-Request-Id`.
- Fail-closed unauthenticated `401` on protected domain, profile, reconciliation, report, utility, and voice endpoints.
- Cross-origin untrusted `Origin` rejected (`HTTP 403`).
- Render + Fixie relay `/health` (`HTTP 200`), unsigned relay `POST` rejected (`HTTP 401`), Fixie static-IP tunnel confirmed (`1/500` request reaching `api.applink.com.bd` with live `requestId`).
