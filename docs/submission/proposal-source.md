# RentReady AI v2.0 — AppQuest 2.0 Official 8-Page Proposal (Markdown Source)

> **Print-Ready 8-Page PDF:** [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`](./RentReady-AI-AppQuest-2.0-Proposal.pdf) (rendered from [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html`](./RentReady-AI-AppQuest-2.0-Proposal.html)).

---

## Page 1 — Cover, Project Overview & Team Details
- **Track / Theme / Category:** Inter-University Track • Theme 4: Frontier Technologies & Resilient Systems • Category 11: Agentic AI & Autonomous Systems *(SDG 8, SDG 9)*
- **University:** Premier University, Chattogram, Bangladesh
- **Team: The Nerds (4 Members):**
  1. **Sayeed Ibne Saif** (Team Lead) — `sayeedibnesaif123@gmail.com` — System Architecture, AppLink Relay, 3-Portal Design & Edge Deployment
  2. **Shahin Alam** — `shahintalukdarctg@gmail.com` — PostgreSQL Financial Ledger, Composite FKs, Triggers, Atomic RPCs & 100% RLS
  3. **Mahfuz Hossain Sami** — `mahfuzsami007@gmail.com` — WCAG 2.2 AA React 19 / TypeScript 3-Portal SPA, Bangla/English UX & Voice UI
  4. **Md. Jahidur Rahman** — `jahidcse1079@gmail.com` — Google Gemini Bangla Voice AI Pipeline, Automated QA & Business Strategy
- **Official Links:**
  - GitHub: `https://github.com/sisayeedcse/RentReady-AI`
  - Live Role-First App: `https://rentready-ai.thenerds.workers.dev`
  - Portals: `/explore` (Marketplace) • `/landlord` • `/tenant` • `/admin`

## Page 2 — Executive Summary
- **3 Separate Role-Coded Portals (`Padma Teal & Marigold Copper`):** Landlord (`/landlord`), Tenant / User (`/tenant`), and Isolated Admin Console (`/admin`) plus Zero-Login Marketplace (`/explore`).
- **28 / 28 RLS PostgreSQL Tables (13 Migrations)**, **112 / 112 Automated Vitest Tests**, **0 Security Vulnerabilities**, **\$0/month Full Stack**, and **Live Unmasked Banglalink AppLink `S1000` (SMS + OTP + 2-Way Callbacks)**.

## Page 3 — Problem Statement & Bangladesh Competitor Audit (Dec 2026)
- Beats **Nibash Plus** (distributor-gated, opaque fees, desktop dark-only, no voice/marketplace), **KRTaker** (11-tab Finance clutter, trial lockouts, no Bangla voice, no carrier SMS), and **Barighor** (basic CRUD, no Voice AI, no AppLink SMS, stores raw NID) by combining every best BD operational feature with RentReady AI's Bangla Voice Copilot, 28/28 RLS Ledger, User Welcome & Bill-Paid Notifications, Marketplace, and Live Banglalink AppLink `S1000` SMS/OTP.

## Page 4 — Proposed Solution: 3-Portal Ecosystem + Safe 9-Step Bangla Voice AI
- **9-Step Voice Safety Pipeline:** Mic Capture → In-Memory Gemini Bangla ASR → Editable Transcript → Pinned Gemini JSON Extraction → Strict Zod v4 Validation → Deterministic DB Resolution & Duplicate TrxID/Amount-Mismatch Check → Confirmation Card → Atomic PostgreSQL RPC / AppLink SMS → Append-Only Audit.
- **Landlord (`/landlord`):** 4-Step Guided Onboarding, Senior Easy Mode (`সহজ মোড`), Tenant Claim Verifier, Payout Profile (bKash/Nagad/Bank), Caretaker Contacts, Building Notices, 6-char Portal Codes, 1-Click PDPA-safe DMP Thana PDF, Arrears Aging (`30/60/90d`), Annual Tax Packs, and Featured Boosts.
- **Tenant (`/tenant`) + Marketplace (`/explore`):** Auto-phone/6-char linking, Cobalt-Teal Passbook, 1-tap Copy Landlord bKash/Nagad, TrxID Claim Submission, **Persistent Welcome & Bill-Paid Notifications (with TrxID copy + QR Receipt launch)**, Repair Tickets, Building Notices, GPS Near Me & Bangla TTS Marketplace.
- **Admin (`/admin`):** Isolated Carbon-Slate Ops Console with Relay/Fixie Telemetry, Pro Renewal & Boost Queues, Marketplace Listing Moderation, and Global Audit Stream.

## Page 5 — Technical Implementation, Security & AI Disclosure
- Modular Monolith (`apps/web`, `apps/api`, `packages/shared`, `services/applink-relay`, `supabase/migrations`).
- `BIGINT *_paisa` only (zero floats), `28/28` RLS tables, zero `service_role`, zero raw NID/audio/plaintext OTP, 0 `.map` files, **112/112 Vitest tests**, CI/CD + nightly backups, full AppQuest 2.0 AI & Open-Source disclosure.

## Page 6 — Banglalink AppLink Integration (`APP_019181`)
- Live unmasked `S1000` SMS (`1120223510473842`), OTP (`1120112270073624`), and 2-Way Callbacks (`/api/applink/subscription/notify`, `/api/applink/sms/report`) via Render Free + Fixie Static IPv4 (`52.87.82.133`, `52.5.155.132`) HMAC+nonce relay (`v0.3.2`) at `\$0/mo`.
- End-to-end Tenant TrxID Claim → Landlord Approve → `record_payment_atomic()` + Tenant Bill-Paid In-App Notification + Banglalink AppLink `S1000` SMS Receipt.

## Page 7 — Revenue Model & 6-Month Business Plan
- **SaaS + Boosts:** Free Starter (`1–2 flats, ৳0 + 30d Pro Trial`), Landlord Pro (`৳350/30d`), Dorm / Multi-Building (`৳799–৳1,200/30d`), Marketplace Boosts (`৳199/7d`, `৳499/30d`, `৳999 Promo`).
- **Month-6 Net MRR Target (100 Active Landlords):** `35 Pro (৳12,250)` + `5 Dorm/Multi (৳5,000)` + `18 Featured Boosts (৳5,400)` + `5 Promo Packs net (৳2,000)` = **`৳24,650/mo`** (~74% blended gross margin).

## Page 8 — Blank Page Challenge: Live Product & Verification Proof
- Embedded live v2.0 Desktop (`1440×900`) Role-First Padma Teal UI and Mobile (`390×844`) `/explore` Marketplace screenshots.
- Verified `112/112` Vitest tests (`shared 36`, `relay 11`, `api 49`, `web 16`), `S1000` AppLink proof, and `\$0/mo` production deployment.
