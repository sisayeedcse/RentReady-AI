# 05 — AppQuest 2.0 MVP Scope (As Delivered in Release A)

**Last Updated:** 2026-11-29  
**Live Deployment:** `https://rentready-ai.thenerds.workers.dev`  
**Epistemic Legend:** `[Official requirement]` | `[Verified technical fact]` | `[Recommendation]` | `[Assumption]` | `[Unknown]` | `[Unverified]`

---

## 1. Delivered Release A Scope (AppQuest 2.0 Complete System)

All core Release A vertical slices plus full lifecycle management, reconciliation, reporting, security deposits, and PDPA self-service controls are **implemented and verified (80/80 Vitest tests, 0 prod vulnerabilities)**:

1. **Auth, Profile, PDPA Export & Tenant Isolation:** Supabase Email/Password login/signup/password recovery, **Owner Profile Settings** (`GET/PATCH /api/profile` syncing `public.profiles`, `preferred_lang`, and Auth metadata), self-service **PDPA 2026 JSON Data Export** (`GET /api/account/export`), bilingual Legal Policies, and 100% Supabase RLS across all 19 tables with composite cross-tenant foreign keys (5 sequential SQL migrations).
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
5. **Monthly Owner Report (Per-Building & Combined):**
   - RLS-enforced `GET /api/reports/monthly?month=YYYY-MM&property_id=...` with explicit reporting period, collections, outstanding balances, expenses + category breakdown, occupancy %, net operating income, and unit-by-unit rent roll.
   - One-click **Print / Save A4 PDF** and **Formula-Safe CSV Export**.
6. **Maintenance Operations & Repair Timeline:** Create and transition tickets (`open`, `in_progress`, `resolved`, `closed`), log append-only **Maintenance Notes / Updates Timeline** (`GET /api/maintenance/notes`, `POST /api/maintenance/:id/notes`), and record repair costs linked directly to the property expense ledger.
7. **Bangla/Banglish Voice + Text AI Copilot & Voice Audit History:**
   - Cross-browser `MediaRecorder` capture (`250ms` timeslice, 5 MB + binary magic-byte validation) → in-memory **Google Gemini Native Multimodal Audio ASR** with landlord-scoped unit/tenant vocabulary hints → editable transcript (+ direct text fallback).
   - Pinned **Google Gemini** structured JSON extraction (`gemini-3.5-flash-lite` + 3 live 3.x fallbacks + safe deterministic 5xx fallback) → strict Zod v4 validation → deterministic DB entity resolution (including `use_full_due`, close-match disambiguation `4K→4A`, property/month-scoped summaries, and disambiguated payment-history / reminder confirmation) → mandatory **Confirmation Card** with duplicate/mismatch warnings.
   - Searchable **Voice Action History** log (`GET /api/voice/actions`) inside **SMS & Audit**.
8. **Banglalink AppLink SMS Integration (`APP_019181`):**
   - Confirmed payment receipts & rent reminders routed through HMAC-SHA256 + nonce-protected Dockerized relay (`https://rentready-applink-relay.onrender.com`) using **Fixie Free** static-IP outbound proxy (`52.87.82.133`, `52.5.155.132`) to `https://api.applink.com.bd/sms/send`.
   - Strict `statusCode === "S1000"` parsing, `idempotency_key` deduplication, `notification_logs` audit trail, and 1-tap **WhatsApp** / **Copy** fallback for non-Banglalink numbers.
9. **Quality, Security & Deployment:** **80/80 Vitest tests**, **0 production npm vulnerabilities**, GitHub Actions CI, CSP/HSTS/CORS/rate-limits, WCAG 2.2 AA bilingual UI, live \$0/mo deployment.

---

## 2. Scheduled for Enhancement Sprint & Commercial Scale (Release B / C)

- **Release B (6–16 Dec Enhancement Sprint):** AppLink OTP verification (`POST /otp/request`, `/otp/verify`), Active Production AppLink approval by 16 Dec, and Playwright E2E suite.
- **Release C (Jan–Mar 2027 Pilot):** Supabase Pro (\$25/mo + daily backups), dedicated VPS relay (`install-vm.sh`), BTRC multi-operator SMS fallback (GP/Robi/Airtel), Caretaker RBAC, and bKash/Nagad subscription billing.

---

## 3. MVP Acceptance Criteria (Verified Status)

- [x] Full landlord onboarding, edit/archive CRUD for properties/units/tenants, lease move-out, utility charges, security deposits, full/partial payments, and immutable reversals/expense soft-voids.
- [x] Digital downloadable rent receipts, pre-confirmation duplicate/mismatch flags, statement TrxID reconciliation, per-building Monthly Owner Reports (PDF & CSV), maintenance timeline notes, and PDPA self-service JSON export.
- [x] Bangla/Banglish voice → editable transcript → Zod-validated JSON → deterministic entity resolution → mandatory Confirmation Card → deterministic DB write + Voice/Audit log.
- [x] Cross-tenant RLS + composite FK isolation, zero production vulnerabilities, and **80/80 automated tests** passing in CI.
- [ ] Live AppLink `S1000` SMS handset screenshot *(relay + Fixie static-IP tunnel verified live against `api.applink.com.bd` returning `requestId`; awaiting AppLink Dev Support whitelist confirmation for `52.87.82.133` & `52.5.155.132`)*.
