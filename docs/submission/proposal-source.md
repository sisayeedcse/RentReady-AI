# RentReady AI — AppQuest 2.0 Official 8-Page Proposal (Markdown Source)

> **Instructions for Team: The Nerds:** Replace the remaining `[FILL IN]` placeholders (University name, 4 member names/emails, Demo Video URL, and live `S1000` handset screenshots), then re-print `docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html` to PDF (A4, Margins: None, Background graphics: ON) — a synced 8-page PDF is already compiled at `docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`.

---

## Page 1 — Project Overview & Team Details
- **Project Name:** RentReady AI
- **Tagline:** Bangla-First, AI-Assisted Rental Property Operations SaaS with an Immutable Integer-Paisa Ledger, Digital Receipts & Reconciliation, Monthly & Annual Tax Reports, Overdue Reminder Queue & Confirmed Banglalink AppLink SMS/OTP
- **Brief Description:** RentReady AI helps small residential landlords in Bangladesh (2–20 units) manage properties, units, tenants, lease move-outs, utility charges, security deposits, full/partial rent payments, downloadable digital receipts, TrxID reconciliation, per-building monthly reports & 12-month annual tax packs (PDF/CSV), safe overdue reminder queues, soft-voidable expenses, maintenance timelines, and PDPA self-service data export & account closure—powered by Bangla/Banglish voice AI (with TTS readout), an immutable PostgreSQL ledger, and confirmed Banglalink AppLink SMS/OTP.
- **Competition:** AppQuest 2.0 — The AppLink Innovation Hackathon (Bangladesh, 2026)
- **Track:** Inter-University Track
- **Team Name:** The Nerds (4 Members)
- **University:** `[FILL IN: Your University Name, Bangladesh]`
- **Declared Theme & Category:** Theme 4 — Frontier Technologies & Resilient Systems / Category 11: Agentic AI & Autonomous Systems (SDG 8, SDG 9)
- **Links:**
  - **GitHub Repository:** `https://github.com/sisayeedcse/RentReady-AI`
  - **Live Production URL:** `https://rentready-ai.thenerds.workers.dev`
  - **Live AppLink Relay:** `https://rentready-applink-relay.onrender.com` *(Fixie Static IPs: `52.87.82.133`, `52.5.155.132`)*
  - **2-Minute English Demo Video:** `[FILL IN: https://youtu.be/<video-id>]`

---

## Page 2 — Executive Summary
Small residential landlords in Bangladesh managing 2 to 20 flats still run their rental operations on paper notebooks (*khata*), phone calls, and scattered bKash screenshots. Manual tracking and simple "Paid/Unpaid" checklists break down the moment a tenant pays partial installments, adds utility charges, holds a security deposit, sends a duplicate TrxID, or disputes a prior month's balance.

**RentReady AI** solves this with three tightly integrated, live-deployed pillars:
1. **Safe Bangla & Banglish Voice-to-Confirmed-Ledger (+ TTS Readout):** Landlords speak naturally (*"ফ্ল্যাট 3B এর রহিম ভাই ৮০০০ টাকা বিকাশ করেছে"* or *"Unit 1 A Paid Rent"*). Our unified **Google Gemini API** pipeline (`gemini-3.5-flash-lite` + 3 live 3.x fallbacks) validates audio magic bytes, transcribes in-memory with landlord-scoped unit/tenant vocabulary hints, extracts strict Zod v4 JSON (resolving `use_full_due`, close unit matches `4K→4A`, and disambiguated payment history/reminders in PostgreSQL), runs duplicate/mismatch checks, logs searchable **Voice History**, reads answers aloud via **Bangla/English Web Speech TTS**, and requires explicit human confirmation before any write or SMS.
2. **Immutable Ledger, Deposits, Receipts, Reports & Overdue Queue:** Built on Supabase PostgreSQL with `BIGINT *_paisa` integer math (zero floats), **6 sequential SQL migrations, 21/21 RLS tables** + composite FKs, atomic FIFO allocations, utility charges, **Security Deposits (`GET/POST/PATCH /api/deposits`)**, immutable payment reversals & expense soft-voids, full property/unit/tenant edit & lease move-out, maintenance timeline notes + linked repair costs, **downloadable Digital Rent Receipts (`RR-YYYYMM-XXXXXX`)**, **TrxID Reconciliation**, **per-building Monthly Owner Reports + 12-Month Annual Income & Tax Packs (PDF & CSV)**, **Safe Overdue Reminder Queue**, and **PDPA 2026 JSON Data Export & Account Closure**.
3. **Production-Grade Banglalink AppLink SMS & OTP (`APP_019181`) at \$0/Month:** Confirmed receipts and overdue reminders dispatch via `POST https://api.applink.com.bd/sms/send`—with **AppLink OTP** (`/otp/request`, `/otp/verify`) implemented and feature-gated via `APPLINK_OTP_ENABLED`—through our HMAC-SHA256 + single-use nonce Dockerized Node 22 / Hono relay on Render Free routed via **Fixie Free Static-IP Proxy (`52.87.82.133`, `52.5.155.132`)** and kept warm by a 10-minute Cloudflare Worker Cron trigger, plus an optional multi-operator BD SMS router & 1-tap WhatsApp fallback.

Live today at `https://rentready-ai.thenerds.workers.dev` and verified by **84/84 automated Vitest tests**, **0 production npm vulnerabilities**, and **22/22 live production probes**, RentReady AI is engineered to graduate directly into a 5–10 landlord pilot in Dhaka after the December Grand Finale.

---

## Page 3 — Problem Statement
Across urban and semi-urban Bangladesh, small landlords (2–20 units) suffer four recurring operational failures:
1. **Partial-Payment, Utility & Deposit Drift:** Split bKash/cash installments, utility charges, and move-out deposit refunds quickly corrupt paper *khata* balances.
2. **Form Fatigue for Non-Tech Landlords:** Owners (often aged 45–70) abandon English, form-heavy property apps within weeks.
3. **Missing Receipts, Duplicate TrxIDs & Awkward Chasing:** Unverified cash/bKash entries cause disputes and double-entry mistakes; personal rent-chasing calls create social friction.
4. **Zero Building-Level Net Income Visibility:** Repairs and caretaker costs aren't tied to maintenance tickets or monthly rent collections, leaving owners without clean monthly statements.

### Honest Market Gap Comparison (Verified Nov 2026)
| Competitor | Observed Strength | Gap Addressed by RentReady AI |
| :--- | :--- | :--- |
| **Baario** | Free mobile rent tracker, QR onboarding, reminders | Form-based; no Bangla voice-to-confirmed-ledger or TrxID reconciliation observed |
| **NibashPlus** | Remote property & utility tracking for NRBs | No conversational Bangla voice operations or immutable reversal ledger |
| **KRTaker** | Enterprise ERP, bKash/Nagad, tax/PRCA, 24/7 AI chat | Heavy enterprise/legal scope; not optimized for fast Bangla voice-to-ledger for 2–20 unit landlords |

---

## Page 4 — Proposed Solution
RentReady AI pairs a **mobile-first Bangla/English WCAG 2.2 AA app** with a **9-step human-in-the-loop Bangla Voice Copilot**:
- **Voice Safety Pipeline, Voice History & TTS Readout:** Cross-browser `MediaRecorder` (`250ms` timeslice, 5 MB + binary magic-byte validation) → vocab-hinted in-memory Gemini Bangla ASR → editable transcript (+ text fallback) → pinned Gemini JSON extraction (`use_full_due` + 4-model failover + deterministic 5xx fallback) → strict Zod v4 validation → deterministic DB resolution (exact, multiple & edit-distance-1 close-match disambiguation like `4K→4A`, plus disambiguated payment history/reminders) → pre-confirmation duplicate/mismatch warnings → explicit Confirmation Card → deterministic RPC / AppLink SMS → searchable **Voice History** (`GET /api/voice/actions`), **Bangla/English Web Speech TTS readout**, & append-only audit trail.
- **8 Structured Voice Action Contracts:** `record_rent_payment`, `record_expense`, `get_outstanding_rent`, `get_monthly_collection`, `get_payment_history`, `create_maintenance_request`, `prepare_rent_reminder`, and `get_property_summary`.
- **Digital Receipts, Deposits, Reconciliation & Overdue Queue:** Downloadable/printable bilingual Rent Receipts (`RR-YYYYMM-XXXXXX`), TrxID reference field with live pre-confirmation duplicate/48h-duplicate/amount-mismatch alerts (`POST /api/payments/check`), batch statement TrxID reconciliation, **Safe Overdue Reminder Queue (`GET /api/notifications/reminder-queue`)**, **Security Deposits lifecycle (`GET/POST/PATCH /api/deposits`)**, immutable expense soft-void, and 1-click **AppLink SMS** + **WhatsApp (`wa.me`)** sharing.
- **Full Operations, Monthly & Annual Tax Reports & PDPA Self-Service:** Per-building downloadable **Monthly Owner Reports** (`GET /api/reports/monthly`) & **12-Month Annual Income & Tax Packs** (`GET /api/reports/annual`, A4 PDF & formula-safe CSV), utility charge adjustments, full property/unit/tenant edit & archive + lease move-out (`PATCH /api/tenancies/:id/end`), maintenance timeline notes + linked repair expenses, synced Owner Profile Settings + **Banglalink OTP verification** (feature-gated), and **PDPA 2026 JSON Data Export & Account Closure** (`GET /api/account/export`, `POST /api/account/request-closure`).

---

## Page 5 — Technical Implementation & AI Disclosure
### Modular Monolith Architecture (`pnpm` Workspace)
- **Frontend (`apps/web`):** React 19, TypeScript (strict), Vite 6 (code-split, zero prod source maps), Tailwind CSS v4, Lucide icons, WCAG 2.2 AA, 100% Bangla/English i18n parity, Web Speech TTS readout, PII-scrubbed telemetry, XSS-escaped print exports & formula-safe CSV exports.
- **Edge API (`apps/api`):** Cloudflare Workers + Hono + **Workers Static Assets** + 10-minute Cron trigger (single HTTPS origin, CSP, HSTS, strict CORS, rate limits, multi-operator BD SMS router, zero `service_role` in user routes — including RLS-scoped PDPA export & account closure).
- **Database (`supabase/migrations/`):** **6 sequential migrations, 21 RLS-protected PostgreSQL tables** (including `otp_verifications` with zero plaintext OTP storage & `media_attachments` for private 5 MB media), composite cross-tenant FKs, `BIGINT *_paisa` integer money, `security_invoker` views (`v_obligation_balances`, `v_dashboard_summary`), 3 atomic RPCs (`record_payment_atomic`, `reverse_payment_atomic`, `generate_monthly_obligations`), append-only `payments`, `payment_allocations`, `notification_logs`, and `audit_logs`.
- **Static-IP Telco Relay (`services/applink-relay`):** Dockerized non-root Node 22 / Hono relay on Render Free using `undici` `ProxyAgent` over **Fixie Free** (`52.87.82.133`, `52.5.155.132`), authenticated via constant-time HMAC-SHA256 + single-use nonce + `<=60s` replay guard, serving SMS MT (`/relay/applink/sms/send`) and OTP (`/relay/applink/otp/request`, `/verify`), with turnkey VPS script (`install-vm.sh`) for commercial scale.
- **Automated Verification:** **84 / 84 Vitest tests passing** (`shared` 27, `applink-relay` 10, `api` 34, `web` 13), **0 production npm vulnerabilities**, GitHub Actions CI, and **22 / 22 live production probes passed**.

### Official AI Tools & Open-Source Disclosure (Booklet p. 11, 15, 18)
Team **The Nerds** explicitly discloses: (1) **Runtime AI:** Google Gemini API (`gemini-3.5-flash-lite` with pinned failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, and `gemini-3.8-flash` via `x-goog-api-key` header) for in-memory Bangla ASR and Zod-validated JSON extraction; (2) **AI Development Assistants:** Google Antigravity and OpenCode CLI; (3) **Open-Source & Telco Stack:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Hono, `undici`, Zod v4, Vitest, Supabase JS, Render + Fixie, and `hSenidMobileCPaaS/Applink-as-a-Skill`. All build-phase tests use test data only.

---

## Page 6 — Banglalink AppLink Integration: APIs & User Flows
- **Release A (Live MVP):** **AppLink SMS MT API** (`POST https://api.applink.com.bd/sms/send`, `APP_019181`) for confirmed payment receipts, voice reminders, and Overdue Reminder Queue dispatches.
- **Release B (Implemented & Feature-Gated for 6–16 Dec Sprint):** **AppLink OTP API** (`POST /otp/request`, `/otp/verify`) fully built end-to-end across `otp_verifications` (Migration 006), `services/applink-relay`, `apps/api` (`POST /api/auth/otp/{request,verify}`), and Owner Profile UI — gated via `APPLINK_OTP_ENABLED` until Active Production approval by 16 Dec 2026.
- **Solving Both Cloudflare Anycast & Render `/24` `E1303` Blockers at \$0/mo:** AppLink requires individual static IPv4 addresses (rejecting `/24` CIDR blocks). Routing our HMAC + nonce-authenticated Render Free Docker relay through **Fixie Free (`52.87.82.133`, `52.5.155.132`)** delivers two fixed single IPv4 addresses at **\$0/month** with a 10-minute Cloudflare Cron keep-warm (verified live reaching `api.applink.com.bd` with `requestId: 1112919090030837`).
- **Strict `statusCode === "S1000"` Contract & Multi-Operator Honesty:** Never trusts HTTP `200 OK` alone; parses `S1000` vs `E1303`/`E1313`, never logs `password`, OTP codes, or proxy tokens, enforces `idempotency_key` deduplication, logs sanitized `statusCode` + `requestId` in `notification_logs`, routes Banglalink numbers via AppLink, and supports an optional **Multi-Operator BD SMS Router** (`BD_SMS_GATEWAY_URL`) plus instant **1-tap WhatsApp (`wa.me`)** and **Copy Text** fallbacks for non-Banglalink numbers.

---

## Page 7 — Revenue Model, 6-Month Business Plan & Marketing Plan
- **Freemium BDT Tiers:** **Free Starter** (1–4 units, ৳0/mo), **Landlord Pro** (5–20 units, ৳350/mo — includes multi-op SMS, monthly PDF/CSV reports, TrxID reconciliation, deposits), **Multi-Building / NRB** (21+ units, ৳1,200/mo — caretaker RBAC, annual tax/income summaries).
- **Unit Economics (~100 Landlords / ~1,000 Units):** Estimated COGS **৳61–98/landlord/mo** (Supabase Pro + Workers Paid + VPS Relay + Gemini API + multi-op SMS) → **~74% gross margin** at ৳350/mo Pro; **30 paying Pro landlords** cover full 100-landlord infrastructure.
- **6-Month Plan:** Months 1–2 (Dec 2026–Jan 2027): Enhancement Sprint (AppLink Live + OTP) + 5–10 Dhaka landlord pilot; Months 3–4: Supabase Pro, dedicated VPS relay, BTRC multi-op SMS & Caretaker RBAC; Months 5–6: bKash/Nagad billing, Bangla Reels & *Flat Malik Samity* partnerships.

---

## Page 8 — Blank Page Challenge (Engineered Proof)
- **84 / 84 Automated Vitest Tests Passing** + **0 Production Audit Vulnerabilities** + **22 / 22 Live Production Checks Passed** + **\$0 / Month Live Full-Stack Cost**.
- **Live AppLink Proof:** `[INSERT SCREENSHOT 1: SMS Delivery, Voice History & Audit Trail with statusCode: S1000 + requestId]` & `[INSERT SCREENSHOT 2: Real Banglalink Handset receiving live RentReady SMS Receipt]`.
- **Direct Jury Access:** `https://github.com/sisayeedcse/RentReady-AI` | `https://rentready-ai.thenerds.workers.dev` | `[FILL IN: 2-Min Demo Video URL]`.
