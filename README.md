# RentReady AI — AppQuest 2.0

**Team:** The Nerds (4 Members — Inter-University Track)  
**Theme / Category:** Theme 4 — Frontier Technologies & Resilient Systems / Category 11: Agentic AI & Autonomous Systems *(SDG 8, SDG 9)*  
**Live Landlord PWA:** `https://rentready-ai.thenerds.workers.dev`  
**Live Connected Marketplace (Zero Login):** `https://rentready-ai.thenerds.workers.dev/explore` *(alias: `/marketplace`)*  
**Live AppLink Fixed-IP Relay:** `https://rentready-applink-relay.onrender.com` *(v0.3.2 • Fixie Static IPv4: `52.87.82.133`, `52.5.155.132`)*

> **Production Proof:** **\$0/mo Full Stack** • **108 / 108 Automated Vitest Tests Passing** • **0 Security Audit Vulnerabilities** • **11 SQL Migrations / 25 RLS Tables** • **Native Mobile-App UI Verified at `390×844` & `1440×900`** • **Live Unmasked Banglalink AppLink `S1000` Verified (SMS + OTP)**

---

## Quick Links for AppQuest 2.0 Judges

| Resource | Location |
| :--- | :--- |
| **Live Production App (Landlord PWA)** | `https://rentready-ai.thenerds.workers.dev` |
| **Live Public Rental Marketplace (Zero Login)** | `https://rentready-ai.thenerds.workers.dev/explore` |
| **Official 8-Page Proposal PDF** | [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf) ([HTML](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html)) |
| **6-Page Marketing & Go-To-Market Plan PDF** | [`docs/submission/RentReady-AI-Marketing-and-Growth-Plan.pdf`](./docs/submission/RentReady-AI-Marketing-and-Growth-Plan.pdf) ([HTML](./docs/submission/RentReady-AI-Marketing-and-Growth-Plan.html)) |
| **Pilot Operations & 5-Case Judge Demo Runbook** | [`docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md`](./docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md) |
| **Deployment & Security Operations Docs** | [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) • [`docs/SECURITY_OPERATIONS.md`](./docs/SECURITY_OPERATIONS.md) |

---

## What Is RentReady AI?

**RentReady AI** is Bangladesh's first **full-lifecycle, Bangla-first rental ecosystem** combining:
1. **A Zero-Broker, NID-Verified Rental Marketplace (`/explore`)** for **families, university students (dorms/messes/seats), and bachelors** — directly synced to real landlord vacancies; and
2. **An Inclusive Bangla Voice-AI Landlord Operations PWA** with **Senior-Friendly Easy Mode (`সহজ মোড`)**, an immutable PostgreSQL integer-paisa ledger, tamper-proof QR receipts, and **live Banglalink AppLink SMS & OTP**.

```text
1. Verified Landlord lists vacant flat / student seat (1-tap inside RentReady AI)
   └─► 2. Live on Marketplace (/explore) with NID-Verified + Phone-Verified badges (0% broker fee)
         └─► 3. Family or Student finds via "Near Me" GPS, Bangla Voice Search, or Audio Readout (শুনুন)
               └─► 4. Direct Visit/Lease Request enters Landlord Inbox ─► 1-Click "Approve & Lease"
                     └─► 5. Monthly billing, Bangla voice rent collection & AppLink SMS receipts run automatically
```

---

## Key Features (All Live in Production)

### 1. Connected Non-Tech Rental Marketplace (`/explore` & `/marketplace`)
- **Zero Login Wall:** Everyday families and university students browse and submit visit/lease requests with only Name + Mobile Number.
- **Broad Audience Categories:** Oversized visual tiles for **Family Flats**, **Student Dorms / Messes / Seats**, **Bachelor Flats**, **Sublets**, and **Commercial Spaces**.
- **Built for Non-Tech & Low-Literacy Users:** **"Find Near Me" GPS distance sorting** (using zero-float integer `lat_e6`/`lng_e6` coordinates), **1-tap Dhaka Area & University Corridor chips** *(Bashundhara NSU/IUB, Dhanmondi DIU/UIU, Badda BRAC/EWU, Azimpur DU/BUET, Mirpur, Uttara, Mohammadpur)*, **1-tap Budget Presets** (`<৳5,000` seats to `৳20,000+`), **Bangla Voice Search**, **1-tap Bangla TTS Readout (`শুনুন`)**, **1-tap WhatsApp sharing**, and **Featured Verified** boosted listings pinned first.

### 2. Native Mobile-App UX, Accessibility & Two-Speed Interface
- **Native-App Mobile Ergonomics (Psychology-Driven Redesign):** Built to feel like a native mobile banking app rather than a shrunk website — featuring a **Heritage Emerald Wallet Hero Card** with an **animated SVG Collection Progress Ring** (Zeigarnik habit loop), a **bKash/TallyKhata-inspired 4-Icon Quick-Action Dock**, a **frosted-glass top bar**, a **floating 5-slot native Bottom Tab Bar** with a raised glowing **Center Bangla Voice Mic FAB**, **spring bottom-sheet modals (`rounded-t-3xl`)**, **tile-grid "More" drawer**, shimmer skeleton loaders, and **`16px` mobile inputs** preventing iOS Safari zoom.
- **Senior-Friendly Easy Mode (`সহজ মোড`) + Pro Mode:** Designed for elderly/non-tech landlords (aged 45–70) with 4 oversized Bangla action tiles, **1-Tap Quick-Collect**, and **Bangla spoken monthly summary readout** over the exact same ledger.
- **Color, Typography & Full Accessibility Suite:** Warm Stone-Mint (`#f3f5f2`) Light Mode & Obsidian-Pine (`#09110e`) Dark Mode (WCAG 2.2 AA `>= 4.5:1`), dual-script **`Hind Siliguri`** (Bangla) + **`Plus Jakarta Sans`** (`tabular-nums` Latin/digits), **Large Text (`A+`)** scaling, **44px+ minimum touch targets**, **100% Bangla / English UI parity**, bilingual crash-recovery `ErrorBoundary`, and an **Installable Android/iOS PWA** (`manifest.webmanifest`, `192/512` PNG icons, safe static-only `sw.js`).

### 3. Safe 9-Step Bangla/Banglish Voice Copilot
- `Mic Capture (MediaRecorder, 5 MB + magic-byte check)` → `In-Memory Google Gemini Multimodal Bangla ASR (zero audio stored)` → `Editable Bangla Transcript (+ Text Fallback)` → `Pinned Gemini JSON Extraction (4-model failover + safe 5xx fallback)` → `Strict Zod v4 Validation` → `Deterministic DB Entity Resolution (4K→4A close-match & disambiguated pickers — never guesses)` → `Pre-Confirmation Duplicate TrxID & Amount-Mismatch Warnings` → `Explicit Human Confirmation Card` → `Idempotent PostgreSQL RPC / AppLink SMS + Audit Log`.
- **Hard AI Safety Rule:** The LLM **never** writes SQL, **never** computes financial balances, and **never** sends an SMS without explicit human tap confirmation.

### 4. Immutable Financial Ledger, QR Receipts & PDPA-Safe Identity
- **Zero-Float Integer Accounting:** Every monetary column is PostgreSQL `BIGINT *_paisa` (`1 BDT = 100 paisa`); balances are derived deterministically from `rent_obligations - SUM(payment_allocations)` via `security_invoker` views.
- **Immutable Auditability:** Full/partial FIFO allocations, utility adjustments, Security Deposits, lease move-outs, maintenance timelines + photos, **immutable payment reversals** (zero hard deletes), soft-voidable expenses, **Duplicate TrxID & Amount-Mismatch checks (`POST /api/payments/check`)**, batch **TrxID Reconciliation**, **Monthly Owner Reports**, and **12-Month Annual Tax Packs (A4 PDF & formula-safe CSV)**.
- **Tamper-Proof QR Digital Receipts:** Scannable SVG QR receipts (`RR-YYYYMM-XXXXXX`) verified publicly at `/verify/:code` (zero PII leaked; displays reversal watermark if reversed).
- **PDPA-Safe Hashed NID Verification:** Verifies both Landlords and Tenants using **irreversible salted SHA-256 hashes + last 4 digits** — zero raw NID numbers or ID photos ever stored — plus self-service **PDPA Data Export** and audited **Account Closure**.

### 5. Dual Monetization & 100% RLS-Safe Platform Ops Admin
- **Landlord SaaS Tiers:** **Free Starter (1–2 flats, ৳0)** → **One-Time 30-Day Free Pro Trial** (`POST /api/subscription/trial`) → **Landlord Pro (3–25 flats, ৳350/30d)** / **Multi-Building (26+ flats, ৳1,200/30d)** with server-priced bKash/Nagad TrxID renewal verification (`subscription_payment_requests`).
- **Marketplace Featured Boosts:** Pay-per-vacancy boosts (**৳199 / 7d**, **৳499 / 30d**, **৳999 / 30d Promo Pack**) submitted via bKash/Nagad TrxID (`listing_boost_requests`) and approved atomically in **Admin Ops**.
- **Zero `service_role` Anywhere:** All **25 / 25 public PostgreSQL tables** enforce Row-Level Security (`landlord_id = auth.uid()`), composite cross-tenant FKs, and `super_admin` RPC gates.

### 6. Live Unmasked Banglalink AppLink SMS, OTP & 2-Way Callbacks (`APP_019181`)
- **Live Verified `S1000` Proof:** Mobile Masking & Subscription Check are OFF on `APP_019181`. Verified live unmasked SMS (`statusCode: "S1000"`, `requestId: 1120223510473842`) and live OTP (`referenceNo: 1120112270073624`).
- **Automated Payment Receipts & Onboarding:** Auto-dispatches confirmed payment receipt SMS on acceptance, runs post-signup Banglalink OTP activation + Welcome SMS, and handles **2-Way AppLink Webhooks** (`/api/applink/subscription/notify`, `/api/applink/sms/report`).
- **Solving `E1303` Static-IP Blocking at \$0/mo:** Signed `HMAC-SHA256` + single-use nonce + `<=60s` replay-guarded Dockerized Node 22 relay (`services/applink-relay` v0.3.2) on Render Free via **Fixie Free Static IPv4 (`52.87.82.133`, `52.5.155.132`)**, strictly checking `body.statusCode === "S1000"` (never trusting HTTP `200 OK` alone), kept warm by a 10-minute Cloudflare Cron (which also runs 1st-of-month Dhaka rent billing and a 6-hour anti-pause DB heartbeat), plus 1-tap WhatsApp & Copy Text fallbacks for non-Banglalink numbers.

---

## Repository Structure (Modular Monolith)

```text
apps/web/               # React 19 + TypeScript + Vite 6 + Tailwind v4 PWA (Landlord Ops + /explore Marketplace)
apps/api/               # Cloudflare Worker (Hono API + Static Assets + 10m Cron + 2-Way AppLink Webhooks)
packages/shared/        # Shared Zod v4 schemas, BigInt paisa math, GPS distance math, subscription & boost catalogs
services/applink-relay/ # Dockerized Node 22 / Hono HMAC + Fixie static-IP AppLink SMS/OTP relay (v0.3.2)
supabase/migrations/    # 11 sequential SQL migrations (25 RLS tables, views, composite FKs, atomic RPCs)
.github/workflows/      # CI (audit/test/build), Deploy Production (Supabase + Workers + 8 smoke checks), Nightly DB Backups
docs/                   # 8-page Proposal PDF, 6-page Marketing Plan PDF, Judge Demo Runbook & Architecture Specs
```

---

## Quick Start & Verification Commands

**Prerequisites:** Node.js `>= 22`, `pnpm 10.33.0`.

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Run strict TypeScript typechecking across all 4 packages
pnpm typecheck

# 3. Run full automated Vitest suite (zero live SMS fired in CI)
#    108 / 108 passing: shared (35) + applink-relay (11) + api (46) + web (16)
pnpm test

# 4. Run production build (code-split Vite SPA + Worker check, 0 .map files)
pnpm build

# 5. Verify zero security vulnerabilities
pnpm audit --prod
pnpm audit --audit-level=high
```

For local environment variables, Supabase setup, Cloudflare Workers secrets, Render + Fixie relay setup, and nightly backup restore instructions, see [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) and [`docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md`](./docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md).

---

## AI Tools & Open-Source Disclosure (AppQuest 2.0 Compliance)

In accordance with AppQuest 2.0 Rules & Regulations (Delegate Booklet p. 11, 15, 18), Team **The Nerds** explicitly discloses:

- **AI Development Assistants:** Google Antigravity and OpenCode CLI.
- **Runtime AI & Speech Services:** Google Gemini API (`gemini-3.5-flash-lite` primary with pinned failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, and `gemini-3.8-flash` via `x-goog-api-key` header, plus safe deterministic rent-payment fallback on transient 5xx) for in-memory Bangla/Banglish audio transcription and Zod-validated JSON extraction; browser Web Speech API for optional Bangla/English voice search and TTS flat/summary readout.
- **Telco & Open-Source Stack:** Banglalink AppLink SMS, OTP & Callback APIs (following `hSenidMobileCPaaS/Applink-as-a-Skill`), React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, `uqr`, Hono, `undici` (`ProxyAgent`), Cloudflare Workers (Static Assets & Cron), Render + Fixie Static-IP Proxy, Supabase (PostgreSQL + Auth + RLS), Zod v4, Vitest. All build-phase automated testing uses synthetic test data only.
