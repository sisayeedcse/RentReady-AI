# RentReady AI v2.0 — AppQuest 2.0

**Team:** The Nerds (4 Members — Premier University, Inter-University Track)  
**Theme / Category:** Theme 4 — Frontier Technologies & Resilient Systems / Category 11: Agentic AI & Autonomous Systems *(SDG 8, SDG 9)*  
**Live Role-First Entry:** `https://rentready-ai.thenerds.workers.dev`  
**Live Connected Marketplace (Zero Login):** `https://rentready-ai.thenerds.workers.dev/explore` *(alias: `/marketplace`)*  
**Live 3 Separate Portals:** Landlord (`/landlord`) • Tenant / User (`/tenant`) • Isolated Admin Console (`/admin`)  
**Live AppLink Fixed-IP Relay:** `https://rentready-applink-relay.onrender.com` *(v0.3.2 • Fixie Static IPv4: `52.87.82.133`, `52.5.155.132`)*

> **Production Proof:** **\$0/mo Full Stack** • **112 / 112 Automated Vitest Tests Passing** • **0 Security Audit Vulnerabilities** • **13 SQL Migrations / 28 RLS Tables** • **3 Isolated Portals + Padma Teal & Marigold Copper Theme Verified at `390×844` & `1440×900`** • **Live Unmasked Banglalink AppLink `S1000` Verified (SMS + OTP)**

---

## Quick Links for AppQuest 2.0 Judges

| Resource | Location |
| :--- | :--- |
| **Live Role-First Entry (Landlord / Tenant / Marketplace)** | `https://rentready-ai.thenerds.workers.dev` |
| **Portal 1 — Landlord Workspace** | `https://rentready-ai.thenerds.workers.dev/landlord` |
| **Portal 2 — Tenant / User Portal** | `https://rentready-ai.thenerds.workers.dev/tenant` |
| **Portal 3 — Platform Admin Command Center** | `https://rentready-ai.thenerds.workers.dev/admin` *(strictly `platform_admins`)* |
| **Public Rental Marketplace (Zero Login)** | `https://rentready-ai.thenerds.workers.dev/explore` |
| **Official 8-Page Proposal PDF** | [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf) ([HTML](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html)) |
| **6-Page Marketing & Go-To-Market Plan PDF** | [`docs/submission/RentReady-AI-Marketing-and-Growth-Plan.pdf`](./docs/submission/RentReady-AI-Marketing-and-Growth-Plan.pdf) ([HTML](./docs/submission/RentReady-AI-Marketing-and-Growth-Plan.html)) |
| **Pilot Operations & 5-Case Judge Demo Runbook** | [`docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md`](./docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md) |
| **Deployment & Security Operations Docs** | [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) • [`docs/SECURITY_OPERATIONS.md`](./docs/SECURITY_OPERATIONS.md) |

---

## What Is RentReady AI v2.0?

**RentReady AI v2.0** is Bangladesh's first **3-portal, full-lifecycle, Bangla-first rental ecosystem** built to beat fragmented local tools across ease of use, financial integrity, accessibility, and carrier-grade telecom automation:

1. **Zero-Login, NID-Verified Rental Marketplace (`/explore`)** for **families, university students (dorms/messes/seats), and bachelors** with 0% broker fees;
2. **Portal 1 — Landlord Workspace (`/landlord`):** Bangla Voice-AI Copilot, Senior Easy Mode (`সহজ মোড`), 4-Step Guided Onboarding, immutable integer-paisa ledger, 1-tap verification of tenant bKash/Nagad payment claims, Building Notices, 1-click PDPA-safe DMP Thana Form PDF, Arrears Aging, Annual Tax Packs, and live Banglalink AppLink SMS & OTP;
3. **Portal 2 — Tenant / User Portal (`/tenant`):** Calm Royal Cobalt-Teal home passbook with auto-phone or 6-char invite-code flat linking, 1-tap copy Landlord bKash/Nagad numbers, "I Paid" TrxID submission, **persistent Welcome & Monthly Bill Paid Notification Center (with TrxID copy + QR Receipt launch)**, Maintenance ticketing, Building Notices, and live Marketplace Application tracking;
4. **Portal 3 — Isolated Platform Admin Console (`/admin`):** Completely separated Carbon-Slate command center for AppLink Relay & Fixie `500/mo` quota telemetry, Pro Renewal & Featured Boost approval queues, Marketplace Listing Moderation (`Hide / Restore`), and a sanitized Global Platform Audit Stream.

```text
1. Verified Landlord lists vacant flat / student seat on /landlord (1-tap publish + optional Boost)
   └─► 2. Live on /explore Marketplace with NID-Verified + Phone-Verified badges (0% broker fee)
         └─► 3. Family or Student finds via GPS "Near Me", Bangla Voice Search, or Audio Readout (শুনুন)
               └─► 4. Lease Request Approved ─► Tenant auto-links /tenant via phone or 6-char Portal Code
                     └─► 5. Tenant copies Landlord bKash/Nagad & submits TrxID Claim
                           └─► 6. Landlord taps Approve (or uses Bangla Voice AI)
                                 └─► Atomic Ledger RPC + Banglalink AppLink S1000 SMS + Instant Tenant Bill-Paid Notification + QR Receipt
```

---

## Key Features (All Live in Production)

### 1. Role-Coded Design System — *Padma Teal & Marigold Copper*
- **Role-Coded Visual Signatures (`html[data-portal]`):**
  - **Public & Marketplace (`/`, `/explore`):** Warm Alabaster (`#F6F7F5`) + Deep Padma Teal (`#0F766E`) + Marigold Copper (`#D97706`) highlights.
  - **Landlord Portal (`/landlord`):** Deep Padma Teal Wallet Hero with animated SVG Collection Ring, 4-Icon Quick-Action Dock, and floating 5-slot Mobile Bottom Nav with a raised glowing **Center Bangla Voice Mic FAB**.
  - **Tenant Portal (`/tenant`):** Royal Cobalt-Teal Home Passbook (`#1D4ED8 → #0F766E`) + clean 4-slot mobile bottom bar — visually distinct so dual-role users never confuse portals.
  - **Admin Console (`/admin`):** Isolated Carbon Slate (`#0B1120`) + Electric Teal (`#14B8A6`) telemetry workspace.
- **Universal Accessibility:** Warm Light Mode + Midnight Teal Dark Mode (WCAG 2.2 AA `>= 4.5:1`), **`Hind Siliguri`** + **`Plus Jakarta Sans`** (`tabular-nums`), **`A+` Large Text (`115%`)**, **Senior Easy Mode (`সহজ মোড`)**, 1-tap **Bangla TTS Audio Readout (`শুনুন`)**, 100% Bangla/English parity, and installable PWA (`0` `.map` source maps).

### 2. Portal 1 — Landlord Workspace (`/landlord`)
- **4-Step Interactive Onboarding Checklist:** Guides new landlords cleanly (`Add Building → Add Flat → Add Tenant + Portal Code → Record First Rent`) with live progress tracking.
- **Safe 9-Step Bangla/Banglish Voice Copilot:** `Mic Capture (<=5 MB)` → `In-Memory Google Gemini Multimodal Bangla ASR (zero audio stored)` → `Editable Transcript (+ Text Fallback)` → `Pinned Gemini JSON Extraction (4-model failover)` → `Strict Zod v4 Validation` → `Deterministic DB Entity Resolution` → `Duplicate TrxID & Amount-Mismatch Checks` → `Explicit Confirmation Card` → `Idempotent PostgreSQL RPC / AppLink SMS + Audit Log`.
- **Tenant Payment Claims Queue:** Review tenant-submitted bKash/Nagad TrxID proofs with automatic Duplicate TrxID alerts and 1-tap **Approve & Send AppLink SMS Receipt (`S1000`)** via atomic `review_tenant_payment_claim()` → `record_payment_atomic()`.
- **Local Bangladesh Essentials:** Landlord **bKash / Nagad / Bank Payout Profile** (synced directly to linked tenants), **Caretaker Name & Phone** per property (NRB-ready), **Building Notice Board** (broadcasts straight to tenants), **6-char Tenant Portal Invite Codes**, **1-Click Printable PDPA-Safe DMP Thana Police Verification Form PDF** (zero raw NID stored), **Arrears Aging (`Current / 1–30d / 31–60d / 60+d`)**, **Monthly Owner PDF**, and **12-Month Annual Tax Packs (A4 PDF & formula-safe CSV)**.

### 3. Portal 2 — Tenant / User Portal (`/tenant`) & Zero-Login Marketplace (`/explore`)
- **Persistent User Notification System (Migration `013`):**
  - **Automatic Welcome Notification** via PostgreSQL `handle_new_user()` trigger on every new account creation (bilingual Bangla + English).
  - **Automatic Monthly Bill Paid Notification** via `AFTER INSERT ON public.payments` trigger showing exact Taka amount, payment method (`bKash` / `Nagad` / `Bank` / `Cash`), **1-tap Copy `TrxID`**, and direct **QR Receipt (`RR-YYYYMM-XXXXXX`)** verification button.
  - **Interactive `🔔` Bell + Unread Count Badge + My Home Highlight Banner + Claim Submitted/Rejected Alerts**, with persistent `POST /api/tenant/notifications/read` single & mark-all-read actions.
- **Complete Tenant Living Suite:** Auto-link by phone or 6-char invite code, 1-tap copy Landlord bKash/Nagad/Bank details, "I Paid" TrxID submission with 3-step live verification bar, permanent **QR Receipt Vault**, **Maintenance Repair Tickets**, **Building Notices**, and embedded `/explore` Marketplace with live **My Applications** status tracker.
- **Zero-Login Public Marketplace (`/explore`):** Broad audience categories (**Family**, **Student Dorm/Mess**, **Bachelor**, **Sublet**, **Commercial**), integer `lat_e6`/`lng_e6` GPS **"Near Me"** distance sorting, 1-tap Dhaka University/Area chips, Bangla Voice Search, Bangla TTS Readout, and Featured Verified listings.

### 4. Portal 3 — Isolated Platform Admin Command Center (`/admin`)
- **Strict Separation & RLS Gate:** Removed completely from Landlord navigation; enforced at the PostgreSQL layer via `platform_admins` (`403` / Access Denied for non-admins, zero `service_role`).
- **Full Ops Control:** Live AppLink Relay health + Fixie `500/mo` quota gauge, `S1000` status telemetry, **Pro Subscription Renewal Queue** (`৳350/30d`, `৳1,200/30d`), **Marketplace Featured Boost Queue** (`৳199/7d`, `৳499/30d`, `৳999`), **Landlord Directory**, **Marketplace Listing Moderation (`Hide / Restore`)**, and **Global Sanitized Audit Stream**.

### 5. Immutable Financial Ledger & Live Banglalink AppLink (`APP_019181`)
- **Zero-Float Integer Accounting:** All money stored in PostgreSQL `BIGINT *_paisa`; balances derived deterministically from `rent_obligations - SUM(payment_allocations)`; immutable reversals (zero hard deletes); mandatory `idempotency_key` on mutations; **28 / 28 public tables RLS-protected** with zero `service_role` in user routes.
- **PDPA-Safe Identity:** Salted SHA-256 `nid_hash` + `nid_last4` only (zero raw NID numbers or ID photos), self-service JSON Data Export, and 30-day audited Account Closure.
- **Live Unmasked Banglalink AppLink `S1000` Proof (`APP_019181`):** Mobile Masking & Subscription Check OFF; verified live SMS (`statusCode: "S1000"`, `requestId: 1120223510473842`), live OTP (`referenceNo: 1120112270073624`), **2-Way Webhooks** (`/api/applink/subscription/notify`, `/api/applink/sms/report`), and HMAC + nonce fixed-IP relay (`services/applink-relay` v0.3.2 on Render Free + Fixie Static IPv4).

---

## Repository Structure (Modular Monolith)

```text
apps/web/               # React 19 + TypeScript + Vite 6 + Tailwind v4 PWA (3 Portals + /explore Marketplace)
  src/portals/landlord/ # Landlord onboarding checklist, tenant claim verifier, building notices, DMP Thana PDF
  src/portals/tenant/   # Isolated Tenant / User Portal + Interactive Welcome & Bill-Paid Notification Center
  src/portals/admin/    # Isolated Carbon-Slate Admin Console (Queues, Listing Moderation, Global Audit)
apps/api/               # Cloudflare Worker (Hono API + /api/tenant/* + /api/admin/* + 10m Cron + AppLink Webhooks)
packages/shared/        # Shared Zod v4 schemas, BigInt paisa math, GPS distance math, subscription & boost catalogs
services/applink-relay/ # Dockerized Node 22 / Hono HMAC + Fixie static-IP AppLink SMS/OTP relay (v0.3.2)
supabase/migrations/    # 13 sequential SQL migrations (28 RLS tables, views, triggers, composite FKs, atomic RPCs)
.github/workflows/      # CI (audit/test/build), Production Deploy, Nightly DB Backups
docs/                   # 8-page Proposal PDF, 6-page Marketing Plan PDF, Pilot & Demo Runbooks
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
#    112 / 112 passing: shared (36) + applink-relay (11) + api (49) + web (16)
pnpm test

# 4. Run production build (code-split Vite SPA + Worker check, 0 .map files)
pnpm build

# 5. Verify zero security vulnerabilities
pnpm audit --prod --audit-level=high
```

For local environment variables, Supabase migrations, Cloudflare Workers secrets, Render + Fixie relay setup, and nightly backup restores, see [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) and [`docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md`](./docs/PILOT_LAUNCH_AND_DEMO_RUNBOOK.md).

---

## AI Tools & Open-Source Disclosure (AppQuest 2.0 Compliance)

In accordance with AppQuest 2.0 Rules & Regulations (Delegate Booklet p. 11, 15, 18), Team **The Nerds** explicitly discloses:

- **AI Development Assistants:** Google Antigravity and OpenCode CLI.
- **Runtime AI & Speech Services:** Google Gemini API (`gemini-3.5-flash-lite` primary with pinned failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, and `gemini-3.8-flash` via `x-goog-api-key` header, plus safe deterministic rent-payment fallback on transient 5xx) for in-memory Bangla/Banglish audio transcription and Zod-validated JSON extraction; browser Web Speech API for optional Bangla/English voice search and TTS flat/summary readout.
- **Telco & Open-Source Stack:** Banglalink AppLink SMS, OTP & Callback APIs (following `hSenidMobileCPaaS/Applink-as-a-Skill`), React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, `uqr`, Hono, `undici` (`ProxyAgent`), Cloudflare Workers (Static Assets & Cron), Render + Fixie Static-IP Proxy, Supabase (PostgreSQL + Auth + RLS), Zod v4, Vitest. All build-phase automated testing uses synthetic test data only.
