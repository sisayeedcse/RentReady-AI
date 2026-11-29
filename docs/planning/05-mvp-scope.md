# 05 — AppQuest 2.0 MVP Scope (As Delivered Live in Production)

**Last Updated:** 2026-11-29  
**Live Deployment:** `https://rentready-ai.thenerds.workers.dev`  
**Epistemic Legend:** `[Official requirement]` | `[Verified technical fact]` | `[Recommendation]` | `[Assumption]` | `[Unknown]` | `[Unverified]`

---

## 1. Delivered Live System Scope (Release A + Early Release B Capabilities)

All core Release A vertical slices PLUS advanced financial, compliance, and telco capabilities are **implemented, deployed live, and verified (84/84 Vitest tests, 0 prod vulnerabilities, 22/22 live production probes)**:

1. **Auth, Profile, PDPA 2026 Controls & Tenant Isolation:** Supabase Email/Password login/signup/password recovery, **Owner Profile Settings** (`GET/PATCH /api/profile` syncing `public.profiles`, `preferred_lang`, and Auth metadata), self-service **PDPA JSON Data Export** (`GET /api/account/export`), audited **PDPA Account Closure Request** (`POST /api/account/request-closure` requiring `"CLOSE MY ACCOUNT"`), bilingual Legal Policies, and **100% Supabase RLS across all 21 tables** (6 sequential SQL migrations, composite cross-tenant FKs).
2. **Full Property, Unit, Tenant & Lease Lifecycle:** Create, edit, and soft-archive properties (`PATCH /api/properties/:id`), edit unit details/status (`PATCH /api/units/:id`), create/edit/deactivate tenants (`PATCH /api/tenants/:id`, with Banglalink `+88019`/`+88014` operator badge), assign active tenancy (single active tenancy constraint), and execute audited **Lease Move-Out** (`PATCH /api/tenancies/:id/end`) releasing the unit cleanly.
3. **Rent Obligations, Utility Charges, Security Deposits & Immutable Ledger:**
   - Generate monthly rent obligations idempotently (`Asia/Dhaka`).
   - Adjust **Utility / Service Charges** on open bills (`PATCH /api/obligations/:id/utility` — PostgreSQL recomputes `amount_due_paisa = base_rent_paisa + utility_charges_paisa`).
   - Record **full or partial payments** with FIFO `payment_allocations` (integer `BIGINT *_paisa`, zero floats), optional `reference_no` (TrxID), and **immutable payment reversals** (zero hard deletes).
   - **Security Deposits Full Lifecycle (`GET/POST/PATCH /api/deposits`):** Record held deposits per tenancy and track `held`, `partially_refunded`, `refunded`, or `forfeited` balances with append-only `audit_logs`.
   - **Expenses with Maintenance Linking & Immutable Soft-Void (`PATCH /api/expenses/:id/void`):** Link expenses to specific maintenance requests (`maintenance_request_id`) and void mistaken expenses immutably without deleting ledger history.
4. **Digital Receipts & Payment Reconciliation:**
   - Downloadable & print-ready bilingual **Digital Rent Receipts** (`RR-YYYYMM-XXXXXX`) with TrxID, immutable ledger ID, Reversal watermark, 1-click **AppLink SMS**, and **WhatsApp (`wa.me`)** sharing.
   - Pre-confirmation deterministic **Duplicate & Amount Mismatch Guard** (`POST /api/payments/check` + Voice Copilot warnings) flagging duplicate TrxIDs, recent 48-hour identical payments, overpayments, and partial payments before confirmation.
   - Batch **Reference / TrxID Statement Reconciliation** modal matching pasted bKash/Nagad/Bank lines against recorded payments (`Matched`, `Amount Mismatch`, `Duplicate Ref`, `Unrecorded`).
5. **Monthly Owner Report & Annual Income/Tax Summary Pack:**
   - **Monthly Owner Report** (`GET /api/reports/monthly?month=YYYY-MM&property_id=...`) with explicit reporting period, collections, outstanding balances, expenses + category breakdown, occupancy %, net operating income, and unit-by-unit rent roll.
   - **12-Month Annual Income & Tax Pack** (`GET /api/reports/annual?year=YYYY&property_id=...`) summarizing full-year collections, dues, expenses, and net income per month and per building.
   - One-click **Print / Save A4 PDF** and **Formula-Safe CSV Export** for both monthly and annual reports.
6. **Maintenance Operations & Repair Timeline:** Create and transition tickets (`open`, `in_progress`, `resolved`, `closed`), log append-only **Maintenance Notes / Updates Timeline** (`GET /api/maintenance/notes`, `POST /api/maintenance/:id/notes`), and record repair costs linked directly to the property expense ledger.
7. **Bangla/Banglish Voice Copilot, TTS Readout & Voice Audit History:**
   - Cross-browser `MediaRecorder` capture (`250ms` timeslice, 5 MB + binary magic-byte validation) → in-memory **Google Gemini Native Multimodal Audio ASR** with landlord-scoped unit/tenant vocabulary hints → editable transcript (+ direct text fallback).
   - Pinned **Google Gemini** structured JSON extraction (`gemini-3.5-flash-lite` + 3 live 3.x fallbacks + safe deterministic 5xx fallback) → strict Zod v4 validation → deterministic DB resolution (`use_full_due`, close-match `4K→4A`, property/month-scoped summaries, disambiguated payment history/reminders) → mandatory **Confirmation Card** with duplicate/mismatch warnings.
   - **Bangla/English Text-to-Speech (TTS)** readout on voice query answers (`VoiceAnswerCard.tsx`) + searchable **Voice History** (`GET /api/voice/actions`).
8. **Banglalink AppLink SMS + OTP Relay, Overdue Reminder Queue & Multi-Operator Router (`APP_019181`):**
   - Confirmed payment receipts, **Safe Overdue Reminder Queue** (`GET /api/notifications/reminder-queue`), and **AppLink OTP Verification** (`POST /api/auth/otp/request`, `/verify` → `/relay/applink/otp/request`, `/verify`, zero plaintext OTP stored).
   - Multi-operator BD SMS router (`apps/api/src/modules/notifications/router.ts`) sending Banglalink SMS via HMAC+nonce Render relay + **Fixie Free Static-IP Proxy (`52.87.82.133`, `52.5.155.132`)** and supporting optional BTRC-compliant multi-operator BD SMS gateway + instant **WhatsApp (`wa.me`)** / **Copy** fallbacks.
9. **Quality, Security & Deployment:** **84/84 Vitest tests**, **0 production npm vulnerabilities**, GitHub Actions CI, PII-scrubbed telemetry hook, CSP/HSTS/CORS/rate-limits, WCAG 2.2 AA bilingual UI, live \$0/mo deployment (**22/22 live checks passing**).

---

## 2. Scheduled for Enhancement Sprint & Commercial Scale (Dec 6–16 / Release C)

- **Enhancement Sprint (6–16 Dec):** Complete AppLink Active Production live API approval by 16 Dec, activate `APPLINK_OTP_ENABLED=true` once OTP API is enabled on `APP_019181`, activate Supabase private Storage bucket `property-media` (Migration 006 metadata table already ready), and add Playwright E2E suite.
- **Commercial Pilot (Release C — Jan–Mar 2027):** Supabase Pro (\$25/mo + daily backups), dedicated VPS relay (`install-vm.sh`), live BTRC multi-operator SMS credentials (`BD_SMS_GATEWAY_URL`), Caretaker RBAC, and bKash/Nagad subscription billing.

---

## 3. MVP Acceptance Criteria (Verified Status)

- [x] Full landlord onboarding, edit/archive CRUD for properties/units/tenants, lease move-out, utility charges, security deposits, full/partial payments, and immutable reversals/expense soft-voids.
- [x] Digital downloadable rent receipts, pre-confirmation duplicate/mismatch flags, statement TrxID reconciliation, Monthly Owner Reports + Annual Tax Pack (PDF & CSV), Overdue Reminder Queue, maintenance timeline notes, PDPA data export & account closure request.
- [x] Bangla/Banglish voice → editable transcript → Zod-validated JSON → deterministic entity resolution → mandatory Confirmation Card → deterministic DB write + TTS readout + Voice/Audit log.
- [x] Cross-tenant RLS (21/21 tables, 6 migrations) + composite FK isolation, zero production vulnerabilities, **84/84 automated tests**, and **22/22 live production checks** passing.
- [ ] Live AppLink `S1000` SMS handset screenshot *(relay + Fixie static-IP tunnel verified live against `api.applink.com.bd` returning `requestId`; awaiting AppLink Dev Support whitelist confirmation for `52.87.82.133` & `52.5.155.132`)*.
