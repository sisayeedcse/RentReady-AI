# RentReady AI — AppQuest 2.0

**Team:** The Nerds (4 members — Inter-University Track)  
**Theme / Category:** Theme 4 — Frontier Technologies & Resilient Systems / Category 11: Agentic AI & Autonomous Systems (SDG 8, 9)  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev`  
**Live AppLink Relay URL:** `https://rentready-applink-relay.onrender.com` *(outbound via Fixie Static IPv4: `52.87.82.133`, `52.5.155.132`)*  
**Status:** Production-Deployed (\$0/mo Full Stack) • **84/84 Automated Vitest Tests Passing** • **0 Production Audit Vulnerabilities** • **17/17 Live Production Checks Passed**

---

## Overview

**RentReady AI** is a Bangla-first, AI-assisted rental property operations SaaS for small residential landlords in Bangladesh (2–20 units). It replaces paper *khatas* and scattered bKash screenshots with:

- **Deterministic Financial Ledger (PostgreSQL):** Integer minor units (`BIGINT *_paisa`, zero floats), full & partial FIFO payment allocations, utility/service charge adjustments (`PATCH /api/obligations/:id/utility`), **Security Deposits lifecycle (`GET/POST/PATCH /api/deposits`)**, immutable payment reversals & expense soft-voiding (`PATCH /api/expenses/:id/void`), DB-computed outstanding balances (`security_invoker` views), composite cross-tenant foreign keys (5 sequential SQL migrations), 100% RLS isolation across all 19 tables, and append-only audit trails.
- **Digital Receipts & Payment Reconciliation:** Downloadable/printable bilingual rent receipts (`RR-YYYYMM-XXXXXX`) with immutable ledger ID, payment reference/TrxID, and reversal watermark; 1-click **AppLink SMS** and **WhatsApp (`wa.me`)** sharing; deterministic pre-confirmation duplicate reference, 48-hour duplicate payment, and amount-mismatch warnings (`POST /api/payments/check`) across both manual forms and Voice Copilot; plus a batch **TrxID Statement Reconciliation** matcher.
- **Monthly Owner Reports (Per-Building & Combined):** Database-computed per-building statements (`GET /api/reports/monthly?month=YYYY-MM&property_id=...`) with clear reporting period (`Asia/Dhaka`), collections, outstanding balances, expenses + category breakdown, occupancy %, net operating income, unit-by-unit rent roll, **Print/Save A4 PDF**, and **formula-safe CSV export**.
- **Full Property, Lease & Maintenance Operations:** Full edit & archive flows for properties/units/tenants, lease move-out workflow (`PATCH /api/tenancies/:id/end`), maintenance ticket status transitions (`open`/`in_progress`/`resolved`/`closed`), append-only repair notes/updates timeline (`GET /api/maintenance/notes`, `POST /api/maintenance/:id/notes`), and linked repair expense tracking (`maintenance_request_id`).
- **Safe Bangla/Banglish Voice Copilot:** Cross-browser audio capture (`MediaRecorder`, `250ms` timeslice, 5 MB + binary magic-byte validation) → in-memory **Google Gemini Native Multimodal Audio ASR** with landlord-scoped unit/tenant vocabulary hints (zero audio stored) → editable Bangla transcript (with direct text fallback) → pinned **Google Gemini** structured JSON extraction (`x-goog-api-key` header) with `use_full_due` DB-derived balances and deterministic 5xx fallback → strict Zod v4 validation → deterministic entity resolution (including close-match & disambiguated reminder/payment-history confirmation, never auto-guessing) → **explicit human confirmation** before any write or SMS → searchable **Voice History** log (`GET /api/voice/actions`).
- **Banglalink AppLink SMS Integration (`APP_019181`):** Confirmed payment receipts and overdue rent reminders sent via `https://api.applink.com.bd/sms/send` through an HMAC-SHA256 + single-use nonce replay-protected Dockerized Node 22 / Hono relay deployed on **Render Free** with **Fixie Free** static-IP outbound proxy (`52.87.82.133`, `52.5.155.132`) and automated 10-minute Cloudflare Worker keep-warm Cron trigger, with strict `statusCode === "S1000"` parsing and `requestId` audit logging.
- **Owner Profile, PDPA Privacy & Bilingual UX:** Full Bangla (`bn`) / English (`en`) UI with 100% key parity, synced `preferred_lang`, WCAG 2.2 AA accessibility, Owner Profile Settings (`GET/PATCH /api/profile`), bilingual PDPA Legal Policies, and self-service **PDPA JSON Data Export** (`GET /api/account/export`).

---

## Architecture (Modular Monolith)

```text
apps/web/              # React 19 + TypeScript + Vite 6 + Tailwind v4 SPA (Bangla/English)
apps/api/              # Cloudflare Worker (Hono REST API + Workers Static Assets + 10m Cron)
packages/shared/       # Shared Zod v4 schemas, action contracts, exact BigInt paisa <-> BDT helpers
services/applink-relay/# Dockerized Node 22 / Hono HMAC + Fixie static-IP relay (Render / VPS)
supabase/migrations/   # 5 sequential SQL migrations (19 tables, views, atomic RPCs, 100% RLS)
docs/                  # Deployment runbook, security operations, planning specs & 8-page Proposal
```

---

## Quick Verification Commands

```bash
pnpm install
pnpm typecheck   # Strict tsc --noEmit across all 4 workspace packages
pnpm test        # 84/84 Vitest tests (shared 27, applink-relay 10, api 34, web 13)
pnpm build       # Production Vite code-split SPA + Worker typecheck
pnpm audit --prod
```

---

## Documentation

- **Local Setup & Production Deployment Runbook:** [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)
- **Security Operations & Incident Response:** [`docs/SECURITY_OPERATIONS.md`](./docs/SECURITY_OPERATIONS.md)
- **Official 8-Page Proposal (HTML & Print-Ready PDF):** [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html`](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html) & [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf)
- **Architecture & Planning Specifications:** [`docs/planning/`](./docs/planning/) (`01-product-vision.md` through `21-source-register.md`)

---

## AI Tools & Open-Source Disclosure (AppQuest 2.0 Compliance)

In accordance with AppQuest 2.0 Rules & Regulations (Delegate Booklet p. 11, 15, 18), Team **The Nerds** explicitly discloses the use of the following AI tools and open-source technologies:

- **AI Development Assistants:** Google Antigravity and OpenCode CLI.
- **Runtime AI / ASR Services:** Google Gemini API (`gemini-3.5-flash-lite` primary with pinned failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, and `gemini-3.8-flash` via `x-goog-api-key` header, plus safe deterministic rent-payment fallback on transient 5xx) for in-memory Bangla/Banglish speech transcription and strict Zod-validated JSON intent extraction.
- **Telco & Open-Source Stack:** Banglalink AppLink SMS API (guided by `hSenidMobileCPaaS/Applink-as-a-Skill`), React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, Hono, `undici` (`ProxyAgent`), Cloudflare Workers (with Static Assets & Cron Triggers), Render + Fixie Static-IP Proxy, Supabase (PostgreSQL + Auth + RLS), Zod v4, Vitest. All build-phase testing uses test data only.
