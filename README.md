# RentReady AI — AppQuest 2.0

**Team:** The Nerds (4 members — Inter-University Track)  
**Theme / Category:** Theme 4 — Frontier Technologies & Resilient Systems / Category 11: Agentic AI & Autonomous Systems (SDG 8, 9)  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev` *(Connected Marketplace: `/explore` & `/marketplace`)*  
**Live AppLink Relay URL:** `https://rentready-applink-relay.onrender.com` *(v0.3.2 • outbound via Fixie Static IPv4: `52.87.82.133`, `52.5.155.132`)*  
**Status:** Pilot-Production Ready (\$0/mo Full Stack) • **108/108 Automated Vitest Tests Passing** • **0 Security Audit Vulnerabilities** • **Live Unmasked AppLink `S1000` Verified (SMS + OTP)**

---

## Overview

**RentReady AI** is a Bangla-first, AI-assisted rental property operations SaaS for small residential landlords in Bangladesh (2–20 units). It replaces paper *khatas* and scattered bKash screenshots with:

- **Two-Speed Accessible UX (`সহজ মোড` Easy Mode + Pro Mode + Dark/Light Mode + Large Text `A+` + Installable Android PWA):**
  - **Senior-Friendly Easy Mode (`সহজ মোড`):** Built specifically for older or non-tech-savvy landlords (aged 45–70) with 4 oversized Bangla action tiles, **1-Tap Quick-Collect**, **Large Text (`A+`)**, **Dark/Light Mode**, and **Bangla TTS spoken monthly summary readout**—backed by the exact same immutable ledger and wrapped in a bilingual React crash-recovery `ErrorBoundary`.
  - **Connected Non-Tech Rental Marketplace (`/explore` & `/marketplace`) + Featured Boost Monetization:** Connects families, university students (dorms/messes/seats), and bachelors directly to NID-verified landlords with **0% broker commission**, visual category tiles, **"Near Me" GPS distance sorting** (zero-float `lat_e6`/`lng_e6`), 1-tap Dhaka area/university chips, budget presets, **Bangla Voice Search + Bangla TTS readout (`শুনুন`)**, WhatsApp sharing, server-priced **Featured Boosts (`৳199/7d`, `৳499/30d`, `৳999 Promo Pack`)**, and 1-click **Approve & Lease** into the landlord ledger.
  - **Installable PWA:** Web manifest (`manifest.webmanifest`), crisp `192x192` / `512x512` PNG + maskable SVG icons, safe static-shell Service Worker (`sw.js` — never caches `/api/*` financial data), and live offline indicator.
- **Deterministic Financial Ledger, PDPA-Safe NID Verification & Pilot Subscription Billing (PostgreSQL):** Integer minor units (`BIGINT *_paisa`, zero floats), full & partial FIFO payment allocations, utility/service charge adjustments (`PATCH /api/obligations/:id/utility`), **Security Deposits lifecycle (`GET/POST/PATCH /api/deposits`)**, immutable payment reversals & expense soft-voiding (`PATCH /api/expenses/:id/void`), DB-computed outstanding balances (`security_invoker` views), **Automated 1st-of-Month Dhaka Rent Bill Generation** + 6-hour anti-pause DB heartbeat (`ping_db_health`) via Cloudflare Cron, **PDPA-Safe Salted SHA-256 NID Verification** (for landlords & tenants — zero raw NID numbers or photos stored), **Free Plan 2-Flat Cap + One-Time 30-Day Free Pro Trial + Super-Admin Verified 30-Day Paid Renewal Queue (`subscription_payment_requests`)**, composite cross-tenant foreign keys (**11 sequential SQL migrations**), **100% RLS isolation across all 25 tables**, and append-only audit trails.
- **Tamper-Proof QR Digital Receipts & Payment Reconciliation:** Downloadable/printable bilingual rent receipts (`RR-YYYYMM-XXXXXX`) embedding a scannable SVG QR code (`uqr`) linking to public zero-PII ledger verification (`/verify/:code` → `GET /api/receipts/verify/:code` → `verify_receipt_public` RPC), showing reversal status if modified; 1-click **AppLink SMS** and **WhatsApp (`wa.me`)** sharing; deterministic pre-confirmation duplicate TrxID, 48-hour duplicate payment, and amount-mismatch warnings (`POST /api/payments/check`); plus batch **TrxID Statement Reconciliation**.
- **Monthly Owner Reports & Annual Income/Tax Pack:** Database-computed per-building **Monthly Owner Reports** (`GET /api/reports/monthly`) AND **12-Month Annual Income & Tax Summary Packs** (`GET /api/reports/annual?year=YYYY&property_id=...`) with `Asia/Dhaka` periods, collections, dues, expenses, occupancy %, net operating income, **Print/Save A4 PDF**, and **formula-safe CSV export**.
- **Full Property, Lease, Maintenance & Platform Ops Admin:** Full edit & archive flows for properties/units/tenants, lease move-out workflow (`PATCH /api/tenancies/:id/end`), maintenance ticket transitions + append-only repair notes + linked repair expenses + private photo attachments (`property-media`), plus a **100% RLS-Safe Platform Operations Admin Panel** (`GET /api/admin/overview`, `/landlords`, `PATCH /api/admin/landlords/:id/plan`, `platform_admins` table, zero `service_role`) tracking platform KPIs, AppLink `S1000` health, Fixie monthly quota, and landlord SaaS tiers.
- **Safe Bangla/Banglish Voice Copilot, TTS Readout & Voice History:** Cross-browser audio capture (`MediaRecorder`, `250ms` timeslice, 5 MB + binary magic-byte validation) → in-memory **Google Gemini Native Multimodal Audio ASR** with landlord-scoped unit/tenant vocabulary hints (zero audio stored) → editable Bangla transcript (with direct text fallback) → pinned **Google Gemini** structured JSON extraction (`x-goog-api-key` header) with `use_full_due` DB-derived balances and deterministic 5xx fallback → strict Zod v4 validation → deterministic entity resolution (`4K→4A` close-match & multi-tenant disambiguation, never auto-guessing) → **explicit human confirmation** → **Bangla/English Web Speech TTS answer readout** → searchable **Voice History** (`GET /api/voice/actions`).
- **Live Banglalink AppLink SMS, OTP & 2-Way Callbacks (`APP_019181` — Verified Unmasked `S1000`):**
  - **Auto-SMS Receipt on Confirmed Payment:** When a landlord accepts a payment in Finance, Easy Mode, or Voice Confirmation, RentReady AI dispatches an instant Banglalink AppLink SMS receipt (verified live `S1000`, `requestId: 1120223510473842` with Mobile Masking & Subscription Check OFF).
  - **Mobile Signup + Live AppLink OTP Activation + Welcome SMS:** Signup requires a validated BD mobile number; Banglalink (`019`/`014`) signups auto-open the in-app **AppLink OTP Activation Modal** (`POST /api/auth/otp/request` → `/verify`), capturing `applink_subscriber_id`, stamping `phone_verified_at`, and dispatching a best-effort **Welcome SMS** (`S1000`)—with a non-blocking *"Verify later in Settings"* fallback and a live **Profile Settings OTP Card** (plus automatic verification reset if a landlord changes their phone number).
  - **2-Way AppLink Callbacks:** Production inbound webhooks (`POST /api/applink/subscription/notify` & `POST /api/applink/sms/report`) validating `applicationId` + constant-time password with deduplication and zero credential logging.
  - **Multi-Operator BD SMS Router:** Routes Banglalink (`019`/`014`) via the HMAC-SHA256 + nonce-signed Fixed-IP Relay (`Render Free + Fixie Static IPv4: 52.87.82.133, 52.5.155.132` + 10m Cron keep-warm), supports optional BTRC-compliant multi-operator gateways (`BD_SMS_GATEWAY_URL`), and provides instant **1-tap WhatsApp (`wa.me`)** & **Copy Text** fallbacks.
- **Owner Profile, PDPA 2026 Compliance & Bilingual UX:** Full Bangla (`bn`) / English (`en`) UI with 100% key parity, synced `preferred_lang`, WCAG 2.2 AA accessibility, PII-scrubbed telemetry hooks, bilingual PDPA Legal Policies, self-service **PDPA JSON Data Export** (`GET /api/account/export`), and audited **Account Closure Request** (`POST /api/account/request-closure`).

---

## Architecture (Modular Monolith)

```text
apps/web/              # React 19 + TypeScript + Vite 6 + Tailwind v4 Installable PWA (Bangla/English, Simple Mode, TTS)
apps/api/              # Cloudflare Worker (Hono REST API + Workers Static Assets + 10m Cron + 2-Way AppLink Callbacks)
packages/shared/       # Shared Zod v4 schemas, action contracts, exact BigInt paisa <-> BDT helpers
services/applink-relay/# Dockerized Node 22 / Hono HMAC + Fixie static-IP SMS & OTP relay v0.3.2 (Render / VPS)
supabase/migrations/   # 11 sequential SQL migrations (25 RLS tables, views, atomic RPCs, composite FKs, Marketplace & Pilot Billing)
.github/workflows/     # Automated CI/CD + Nightly 02:00 AM BST Supabase DB Backups + Production Smoke Tests
docs/                  # Pilot Launch & Judge Demo Runbook, deployment/security docs & 8-page Proposal PDF
```

---

## Quick Verification Commands

```bash
pnpm install
pnpm typecheck   # Strict tsc --noEmit across all 4 workspace packages
pnpm test        # 108/108 Vitest tests (shared 35, applink-relay 11, api 46, web 16)
pnpm build       # Production Vite code-split SPA + Worker typecheck (0 .map files)
pnpm audit --prod
```

---

## Documentation

- **Pilot Launch Operations & AppQuest 2.0 Judge Demo Runbook:** [`docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md`](./docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md)
- **Local Setup & Production Deployment Runbook:** [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)
- **Security Operations & Incident Response:** [`docs/SECURITY_OPERATIONS.md`](./docs/SECURITY_OPERATIONS.md)
- **Official 8-Page Proposal (HTML & Print-Ready PDF):** [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html`](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html) & [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf)
- **Dedicated 6-Page Marketing & Go-To-Market Plan (HTML & Print-Ready PDF):** [`docs/submission/RentReady-AI-Marketing-and-Growth-Plan.html`](./docs/submission/RentReady-AI-Marketing-and-Growth-Plan.html) & [`docs/submission/RentReady-AI-Marketing-and-Growth-Plan.pdf`](./docs/submission/RentReady-AI-Marketing-and-Growth-Plan.pdf)
- **Architecture & Planning Specifications:** [`docs/planning/`](./docs/planning/) (`01-product-vision.md` through `21-source-register.md`)

---

## AI Tools & Open-Source Disclosure (AppQuest 2.0 Compliance)

In accordance with AppQuest 2.0 Rules & Regulations (Delegate Booklet p. 11, 15, 18), Team **The Nerds** explicitly discloses the use of the following AI tools and open-source technologies:

- **AI Development Assistants:** Google Antigravity and OpenCode CLI.
- **Runtime AI / ASR Services:** Google Gemini API (`gemini-3.5-flash-lite` primary with pinned failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, and `gemini-3.8-flash` via `x-goog-api-key` header, plus safe deterministic rent-payment fallback on transient 5xx) for in-memory Bangla/Banglish speech transcription and strict Zod-validated JSON intent extraction; browser Web Speech API for optional Bangla/English TTS answer & monthly summary readout.
- **Telco & Open-Source Stack:** Banglalink AppLink SMS, OTP & Callback APIs (guided by `hSenidMobileCPaaS/Applink-as-a-Skill`), React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, `uqr`, Hono, `undici` (`ProxyAgent`), Cloudflare Workers (with Static Assets & Cron Triggers), Render + Fixie Static-IP Proxy, Supabase (PostgreSQL + Auth + RLS), Zod v4, Vitest. All build-phase testing uses test data only.
