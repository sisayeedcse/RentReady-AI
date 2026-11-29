# 05 — AppQuest 2.0 MVP Scope (As Delivered in Release A)

**Last Updated:** 2026-11-29  
**Live Deployment:** `https://rentready-ai.thenerds.workers.dev`  
**Epistemic Legend:** `[Official requirement]` | `[Verified technical fact]` | `[Recommendation]` | `[Assumption]` | `[Unknown]` | `[Unverified]`

---

## 1. Delivered Release A Scope (AppQuest 2.0 MVP)

All core Release A vertical slices plus high-value financial reconciliation and reporting upgrades are **implemented, tested (78/78 Vitest tests), and deployed live**:

1. **Auth, Profile & Tenant Isolation:** Supabase Email/Password sign-up/sign-in/password recovery, **Owner Profile Settings** (`GET/PATCH /api/profile` syncing `public.profiles` and Auth metadata), and 100% Supabase RLS across all 19 tables with composite cross-tenant foreign keys (5 sequential SQL migrations).
2. **Property & Unit Setup:** Create/manage properties (auto-creating a default Main Building for fast onboarding) and units (unit code, floor label, default monthly rent in integer `paisa`, occupancy status).
3. **Tenants & Tenancies:** Create tenants (with Bangladesh phone normalization and Banglalink `+88019`/`+88014` operator badge), assign active tenancy to a unit (single active tenancy constraint enforced in PostgreSQL).
4. **Rent Obligations, Utility Charges & Immutable Ledger:**
   - Generate monthly rent obligations idempotently (`Asia/Dhaka`).
   - Adjust **Utility / Service Charges** on open bills (`PATCH /api/obligations/:id/utility` — PostgreSQL recomputes `amount_due_paisa = base_rent_paisa + utility_charges_paisa`).
   - Record **full or partial payments** with FIFO `payment_allocations` (integer `BIGINT *_paisa`, zero floats), optional `reference_no` (TrxID), and **immutable payment reversals** (zero hard deletes).
5. **Digital Receipts & Payment Reconciliation:**
   - Downloadable & print-ready bilingual **Digital Rent Receipts** (`RR-YYYYMM-XXXXXX`) with TrxID, immutable ledger ID, Reversal watermark, 1-click **AppLink SMS**, and **WhatsApp (`wa.me`)** sharing.
   - Pre-confirmation deterministic **Duplicate & Amount Mismatch Guard** (`POST /api/payments/check` + Voice Copilot warnings) flagging duplicate TrxIDs, recent 48-hour identical payments, overpayments, and partial payments before confirmation.
   - Batch **Reference / TrxID Statement Reconciliation** modal matching pasted bKash/Nagad/Bank lines against recorded payments (`Matched`, `Amount Mismatch`, `Duplicate Ref`, `Unrecorded`).
6. **Monthly Owner Report (Per-Building & Combined):**
   - RLS-enforced `GET /api/reports/monthly?month=YYYY-MM&property_id=...` with explicit reporting period, collections, outstanding balances, expenses + category breakdown, occupancy %, net operating income, and unit-by-unit rent roll.
   - One-click **Print / Save A4 PDF** and **Formula-Safe CSV Export**.
7. **Expenses & Maintenance:** Record property/unit expenses by category; create and update maintenance requests (`open`, `in_progress`, `resolved`, `closed`).
8. **Bangla/Banglish Voice + Text AI Copilot:**
   - Cross-browser `MediaRecorder` capture (`250ms` timeslice, 5 MB + binary magic-byte validation) → in-memory **Google Gemini Native Multimodal Audio ASR** with landlord-scoped unit/tenant vocabulary hints → editable transcript (+ direct text fallback).
   - Pinned **Google Gemini** structured JSON extraction (`gemini-3.5-flash-lite` + 3 live 3.x fallbacks + safe deterministic 5xx fallback) → strict Zod v4 validation → deterministic DB entity resolution (including `use_full_due` DB balance lookup and close-match disambiguation like `4K` → confirms `4A`) → mandatory **Confirmation Card** with duplicate/mismatch warnings.
   - Supports all 8 core action contracts (`record_rent_payment`, `record_expense`, `get_outstanding_rent`, `get_monthly_collection`, `get_payment_history`, `create_maintenance_request`, `prepare_rent_reminder`, `get_property_summary`).
9. **Banglalink AppLink SMS Integration (`APP_019181`):**
   - Confirmed payment receipts & rent reminders routed through HMAC-SHA256 + nonce-protected Dockerized relay (`https://rentready-applink-relay.onrender.com`) using **Fixie Free** static-IP outbound proxy (`52.87.82.133`, `52.5.155.132`) to `https://api.applink.com.bd/sms/send`.
   - Strict `statusCode === "S1000"` parsing, `idempotency_key` deduplication, `notification_logs` audit trail, and 1-tap **WhatsApp** / **Copy** fallback for non-Banglalink numbers.
10. **Quality, Security & Deployment:** **78/78 Vitest tests**, **0 production npm vulnerabilities**, GitHub Actions CI, CSP/HSTS/CORS/rate-limits, WCAG 2.2 AA bilingual UI, live \$0/mo production deployment.

---

## 2. Explicitly Postponed (Scheduled for Release B / C)

- AppLink OTP verification (`POST /otp/request`, `/otp/verify`) & live production operator sign-off (Release B — Dec 6–16 Enhancement Sprint).
- Security Deposits management UI (`deposits` table is already deployed in Migration 001 with RLS).
- Multi-operator BD SMS aggregator fallback (GP/Robi/Airtel), Caretaker RBAC, and bKash/Nagad SaaS subscription billing (Release C).
- Property marketplace listings, AI rent price prediction, and native Android/iOS apps (out of scope).

---

## 3. MVP Acceptance Criteria (Verified Status)

- [x] Landlord registration, property/unit/tenant setup, utility adjustments, monthly bills, and full/partial payments in exact integer `paisa`.
- [x] Immutable payment reversals restoring exact due balances while preserving full audit history.
- [x] Digital downloadable rent receipts, pre-confirmation duplicate/mismatch flags, statement TrxID reconciliation, and per-building downloadable Monthly Owner Reports (PDF & CSV).
- [x] Bangla/Banglish voice → editable transcript → Zod-validated JSON → deterministic entity resolution → mandatory human Confirmation Card → deterministic DB write + audit log.
- [x] Cross-tenant RLS + composite FK isolation, zero production vulnerabilities, and 78/78 automated tests passing in CI.
- [ ] Live AppLink `S1000` SMS handset screenshot *(relay + Fixie static-IP tunnel verified live against `api.applink.com.bd` returning `requestId`; awaiting AppLink Dev Support whitelist confirmation for `52.87.82.133` & `52.5.155.132`)*.
