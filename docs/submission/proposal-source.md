# RentReady AI — AppQuest 2.0 Official 8-Page Proposal (Markdown Source)

> **Instructions for Team: The Nerds:** Replace the remaining `[FILL IN]` placeholders (University name, 4 member names/emails, Demo Video URL, and live `S1000` handset screenshots), then re-print `docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html` to PDF (A4, Margins: None, Background graphics: ON) — a synced 8-page PDF is already compiled at `docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`.

---

## Page 1 — Project Overview & Team Details
- **Project Name:** RentReady AI
- **Tagline:** Bangla-First, AI-Assisted Rental Property Operations PWA with Senior-Friendly Easy Mode, Public Flat Discovery, PDPA-Safe NID Verification, Immutable Integer-Paisa Ledger, QR Receipts & Live Banglalink AppLink SMS/OTP
- **Brief Description:** RentReady AI is a full-lifecycle Bangladesh rental ecosystem combining a **Zero-Broker, NID-Verified Family & Student Dormitory Marketplace (`/explore` & `/marketplace`)** (Near Me GPS, 1-tap Dhaka/university chips, budget presets, Bangla voice search + TTS readout, Featured Boosts) with a Bangla-first **Landlord Operations PWA** featuring **Senior-Friendly Easy Mode (`সহজ মোড`)**, Dark/Light Mode, Large Text (`A+`), immutable `BIGINT *_paisa` accounting (**11 migrations, 25/25 RLS tables**), tamper-proof QR receipts (`/verify/:code`), TrxID reconciliation, Monthly & 12-Month Annual Tax Packs, PDPA-safe hashed NID verification, Free 2-Flat Limit + 1-Time 30-Day Pro Trial + Admin-verified Renewal & Boost queues, nightly automated DB backups, Bangla/Banglish voice AI, and **live unmasked `S1000` Banglalink AppLink SMS, OTP & 2-Way Callbacks**.
- **Competition:** AppQuest 2.0 — The AppLink Innovation Hackathon (Bangladesh, 2026)
- **Track:** Inter-University Track
- **Team Name:** The Nerds (4 Members)
- **University:** `[FILL IN: Your University Name, Bangladesh]`
- **Declared Theme & Category:** Theme 4 — Frontier Technologies & Resilient Systems / Category 11: Agentic AI & Autonomous Systems (SDG 8, SDG 9)
- **Links:**
  - **GitHub Repository:** `https://github.com/sisayeedcse/RentReady-AI`
  - **Live Production URL:** `https://rentready-ai.thenerds.workers.dev`
  - **Live AppLink Relay:** `https://rentready-applink-relay.onrender.com` *(v0.3.2 • Fixie Static IPs: `52.87.82.133`, `52.5.155.132`)*
  - **2-Minute English Demo Video:** `[FILL IN: https://youtu.be/<video-id>]`

---

## Page 2 — Executive Summary
Small residential landlords in Bangladesh managing 2 to 20 flats still run their rental operations on paper notebooks (*khata*), phone calls, and scattered bKash screenshots. Manual tracking and simple "Paid/Unpaid" checklists break down the moment a tenant pays partial installments, adds utility charges, holds a security deposit, sends a duplicate TrxID, or disputes a prior month's balance.

**RentReady AI** solves this with three tightly integrated, live-deployed pillars:
1. **Native Mobile-App UX, Bangla Voice Copilot & Connected Family/Student Marketplace (`/explore`):** Engineered around Bangladesh user psychology, color theory (Heritage Emerald + warm Stone-Mint / Obsidian-Pine WCAG 2.2 AA), and dual-script typography (`Hind Siliguri` + `Plus Jakarta Sans` `tabular-nums`, `16px` anti-zoom mobile inputs) with a **Bank-App Wallet Hero Card + Animated Collection Ring**, **4-Icon Quick-Action Dock**, **floating 5-slot native Bottom Nav + glowing Bangla Mic FAB**, **spring bottom-sheet modals**, **Senior Easy Mode (`সহজ মোড`)**, Dark/Light + `A+`, and a zero-login **Family & Student Dorm Marketplace** (Near Me GPS, `44px+` snap-scroll chips, Bangla voice search + TTS readout). Our unified **Google Gemini API** pipeline transcribes in-memory, extracts strict Zod v4 JSON, resolves entities deterministically, flags duplicate TrxIDs & mismatches, and requires human confirmation before any write or SMS.
2. **Immutable Ledger, PDPA-Safe NID Verification, Pilot Billing, Marketplace Boosts & Admin Ops:** Built on Supabase PostgreSQL with `BIGINT *_paisa` integer math (zero floats, scaled `lat_e6`/`lng_e6` GPS coordinates), **11 sequential SQL migrations, 25/25 RLS tables** + composite FKs, atomic FIFO allocations, automated 1st-of-month Dhaka billing + 6h anti-pause DB heartbeat + nightly automated backups, **PDPA-safe salted SHA-256 NID verification** (zero raw NID/photos stored), **Free 2-flat tier + 1-time 30-day Pro trial + Admin-verified renewal & Featured Boost queues (`৳199/7d`, `৳499/30d`, `৳999 Promo Pack`)**, **Tamper-Proof QR Digital Receipts (`/verify/RR-YYYYMM-XXXXXX`)**, TrxID Reconciliation, Monthly & 12-Month Annual Tax Packs (PDF/CSV), **100% RLS-Safe Platform Ops Admin Panel** (zero `service_role`), and PDPA Export & Closure.
3. **Live Unmasked `S1000`-Verified Banglalink AppLink SMS, OTP & 2-Way Callbacks (`APP_019181`) at \$0/Month:** Confirmed payment auto-SMS receipts (`requestId: 1120223510473842`), reminders, **Mobile Signup + Live Banglalink OTP Activation (`referenceNo: 1120112270073624`) + Welcome SMS**, and **2-Way AppLink Callbacks** (`/api/applink/subscription/notify`, `/api/applink/sms/report`) run through our HMAC-SHA256 + nonce Dockerized Node 22 / Hono relay (`v0.3.2`) on Render Free via **Fixie Free Static-IP Proxy (`52.87.82.133`, `52.5.155.132`)** + 10-minute Cloudflare Cron warm-up, plus multi-operator routing & 1-tap WhatsApp fallbacks.

Live today at `https://rentready-ai.thenerds.workers.dev` (Connected Marketplace at `/explore` & `/marketplace`) and verified by **108/108 automated Vitest tests**, **0 security audit vulnerabilities**, automated GitHub Actions CI/CD + nightly DB backups, and live unmasked `S1000` AppLink proofs, RentReady AI is pilot-production ready for 5–10 Dhaka landlords immediately.

---

## Page 3 — Problem Statement
Across urban and semi-urban Bangladesh, small landlords (2–20 units) suffer four recurring operational failures:
1. **Partial-Payment, Utility & Deposit Drift:** Split bKash/cash installments, utility charges, and move-out deposit refunds quickly corrupt paper *khata* balances.
2. **Form Fatigue for Non-Tech / Elderly Landlords:** Owners (often aged 45–70) abandon English, form-heavy property apps within weeks.
3. **Fake/Missing Receipts, Duplicate TrxIDs & Awkward Chasing:** Unverified cash/bKash entries cause disputes and double-entry mistakes; personal rent-chasing calls create social friction.
4. **Zero Building-Level Net Income Visibility:** Repairs and caretaker costs aren't tied to maintenance tickets or monthly rent collections, leaving owners without clean monthly or tax statements.

### Honest Market Gap Comparison (Verified Nov–Dec 2026)
| Competitor | Observed Strength | Gap Addressed by RentReady AI + Marketplace |
| :--- | :--- | :--- |
| **Baario** | Free mobile rent tracker, QR onboarding, reminders | Form-based; no Bangla voice-to-confirmed-ledger, Senior Easy Mode TTS, or broker-free marketplace |
| **NibashPlus** | Remote property & utility tracking for NRBs | No conversational Bangla voice operations, 1-tap Easy Mode, or immutable reversal ledger |
| **KRTaker** | Enterprise ERP, bKash/Nagad, tax/PRCA, 24/7 AI chat | Heavy enterprise/legal scope; not built for small/elderly landlords or student dorms |
| **Bikroy / FB To-Let** | Broad classified reach | Flooded with brokers, stale ads & fake listings; zero NID verification or live ledger sync |

---

## Page 4 — Proposed Solution
RentReady AI pairs a **mobile-first Bangla/English Installable PWA (WCAG 2.2 AA)** with **Two-Speed UX (`সহজ মোড` Easy Mode + Pro Mode + Dark/Light + `A+`)**, a **Connected Non-Tech Rental Marketplace (`/explore` & `/marketplace`)**, and a **9-step human-in-the-loop Bangla Voice Copilot**:
- **Voice Safety Pipeline, Voice History & TTS Readout:** Cross-browser `MediaRecorder` (`250ms` timeslice, 5 MB + magic-byte validation) → vocab-hinted in-memory Gemini Bangla ASR → editable transcript (+ text fallback) → pinned Gemini JSON extraction (`use_full_due` + 4-model failover + deterministic 5xx fallback) → strict Zod v4 validation → deterministic DB resolution (`4K→4A` close-match & disambiguated pickers) → pre-confirmation duplicate/mismatch warnings → explicit Confirmation Card → deterministic RPC / AppLink SMS → searchable **Voice History**, **Bangla/English Web Speech TTS**, & append-only audit trail.
- **8 Structured Voice Action Contracts:** `record_rent_payment`, `record_expense`, `get_outstanding_rent`, `get_monthly_collection`, `get_payment_history`, `create_maintenance_request`, `prepare_rent_reminder`, and `get_property_summary`.
- **Connected Marketplace & Operations Parity:** Zero-login Family & Student Dorm Marketplace (Near Me GPS, university corridor chips, budget presets, Bangla voice search + TTS readout, WhatsApp share, Featured Boosts), scannable QR receipts (`/verify/RR-YYYYMM-XXXXXX`), TrxID Reconciliation, Safe Overdue Reminder Queue, Security Deposits, Monthly & Annual Tax Packs (A4 PDF & formula-safe CSV), PDPA-safe Hashed NID Verification, **Mobile Signup + Live Banglalink OTP Activation**, **Platform Ops Admin (Renewal + Boost Queues)**, and PDPA Data Export & Closure.

---

## Page 5 — Technical Implementation & AI Disclosure
### Modular Monolith Architecture (`pnpm` Workspace)
- **Frontend (`apps/web`):** React 19, TypeScript (strict), Vite 6 (code-split, zero prod source maps), Tailwind CSS v4, Lucide icons, `uqr` SVG QR generator, Installable PWA (`manifest.webmanifest`, `192/512` PNG + SVG icons, static-shell `sw.js`), **Native Mobile-App UI** (Wallet Hero Card + Collection Ring, 4-Icon Quick-Action Dock, floating 5-slot Bottom Nav + glowing Mic FAB, spring bottom-sheet modals, `16px` mobile inputs, shimmer skeletons), Senior Easy Mode + Pro Mode + Stone-Mint Light / Obsidian-Pine Dark + Large Text (`A+`) + bilingual `ErrorBoundary`, Connected Marketplace (`/explore` & `/marketplace`), WCAG 2.2 AA, `Hind Siliguri` + `Plus Jakarta Sans`, 100% Bangla/English parity, Web Speech Voice Search & TTS, PII-scrubbed telemetry.
- **Edge API (`apps/api`):** Cloudflare Workers + Hono + **Workers Static Assets** (SPA fallback for `/verify/:code`, `/explore`, `/marketplace`) + 10-minute Cron trigger (relay keep-warm + automated 1st-of-month Dhaka rent bill generation + 6-hour anti-pause `ping_db_health()` heartbeat) + 2-Way AppLink Webhooks + Platform Ops Admin routes (zero `service_role` anywhere).
- **Database (`supabase/migrations/`):** **11 sequential migrations, 25 RLS-protected PostgreSQL tables** (including `lease_requests`, `subscription_payment_requests`, and `listing_boost_requests`), composite cross-tenant FKs, `BIGINT *_paisa` integer money + scaled `lat_e6`/`lng_e6` GPS coordinates (zero floats), `security_invoker` views, atomic RPCs, and append-only audit trails.
- **Static-IP Telco Relay (`services/applink-relay` v0.3.2):** Dockerized non-root Node 22 / Hono relay on Render Free using `undici` `ProxyAgent` over **Fixie Free** (`52.87.82.133`, `52.5.155.132`), authenticated via constant-time HMAC-SHA256 + single-use nonce + `<=60s` replay guard, serving SMS MT, OTP, and Subscription endpoints with `tel:880...` & masked `subscriberId` support.
- **Automated Verification, Nightly Backups & CI/CD:** **108 / 108 Vitest tests passing** (`shared` 35, `applink-relay` 11, `api` 46, `web` 16), **0 security audit vulnerabilities**, nightly 02:00 AM BST compressed PostgreSQL backups, and automated GitHub Actions CI/CD + 8-endpoint production smoke checks.

### Official AI Tools & Open-Source Disclosure (Booklet p. 11, 15, 18)
Team **The Nerds** explicitly discloses: (1) **Runtime AI:** Google Gemini API (`gemini-3.5-flash-lite` with failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, `gemini-3.8-flash` via `x-goog-api-key` header) for in-memory Bangla ASR and Zod-validated JSON extraction; (2) **AI Development Assistants:** Google Antigravity and OpenCode CLI; (3) **Open-Source & Telco Stack:** React 19, TypeScript, Vite 6, Tailwind CSS v4, `uqr`, Hono, `undici`, Zod v4, Vitest, Supabase JS, Render + Fixie, and `hSenidMobileCPaaS/Applink-as-a-Skill`. All build-phase tests use test data only.

---

## Page 6 — Banglalink AppLink Integration: APIs & User Flows
- **Live SMS MT API (`POST https://api.applink.com.bd/sms/send`, `APP_019181`):** Verified live unmasked `S1000` (`requestId: 1120223510473842`, Mobile Masking & Subscription Check OFF) for automatic confirmed payment receipts, Welcome SMS, voice reminders, and Overdue Reminder Queue dispatches, supporting both `tel:880...` and masked `applink_subscriber_id`s.
- **Live OTP API (`POST /otp/request`, `/otp/verify` — `APPLINK_OTP_ENABLED=true`):** Verified live `S1000` (`referenceNo: 1120112270073624`, real OTP delivered to Banglalink test handset). Auto-triggers post-signup for Banglalink (`019`/`014`) accounts, activates the account on our SMS list, sends a Welcome SMS, and is accessible anytime via Profile Settings & Tenant verification (with automatic verification reset on phone change).
- **2-Way AppLink Callbacks (`POST /api/applink/subscription/notify`, `/api/applink/sms/report`):** Live inbound handlers per `Applink-as-a-Skill` validating `applicationId` + constant-time password, deduplicating events, never logging secrets, and responding `{ statusCode: "S1000" }`.
- **Solving Cloudflare Anycast & Render `/24` `E1303` Blockers at \$0/mo:** Render Free + **Fixie Free (`52.87.82.133`, `52.5.155.132`)** + 10-minute Cloudflare Cron keep-warm + strict `statusCode === "S1000"` parsing + Multi-Operator BD SMS Router & 1-tap WhatsApp/Copy fallbacks.

---

## Page 7 — Revenue Model, 6-Month Business Plan & Marketing Plan
- **Dual Revenue Model (Landlord SaaS + Marketplace Featured Boosts & Student Dorm Pro):** **Free Starter** (1–2 flats, ৳0/forever + **1-Time 30-Day Free Pro Trial** + Free basic Marketplace listing), **Landlord Pro** (3–25 flats, ৳350/30 days), **Multi-Building / Dorm Pro** (26+ flats or student messes, ৳799–৳1,200/30 days), PLUS **Pay-Per-Vacancy Marketplace Boosts** (**৳199 / 7-day Featured Pin**, **৳499 / 30-day Featured Pin**, **৳999 / 30-day Managed Local Promo Pack**) verified in Admin Ops. See the dedicated 6-page `RentReady-AI-Marketing-and-Growth-Plan.pdf` for full campus-corridor GTM strategy.
- **Unit Economics (~100 Landlords / ~1,000 Units):** Estimated COGS **৳61–98/landlord/mo** (Supabase Pro + Workers Paid + VPS Relay + Gemini API + multi-op SMS) → **~74% gross margin** at ৳350/mo Pro; **30 paying Pro landlords** cover full 100-landlord infrastructure.
- **6-Month Plan:** Months 1–2 (Dec 2026–Jan 2027): Promote `APP_019181` to Active Production + 5–10 Dhaka landlord pilot + Wave 1 Campus Corridor (25 landlords/messes, 40+ live listings on `/explore`); Months 3–4: Dedicated `marketplace.rentready.app` SEO domain (Cloudflare Pages, same DB), WebP photos, \$5/mo VPS relay & BTRC multi-op SMS + Wave 2 (Mirpur/Badda); Months 5–6: Supabase Pro, automated bKash/Nagad checkout, Caretaker RBAC & Student Dorm seat billing → 100 active landlords (**৳24,650+ projected MRR**).

---

## Page 8 — Blank Page Challenge (Engineered Proof)
- **108 / 108 Automated Vitest Tests Passing** + **0 Security Audit Vulnerabilities** + **Live Unmasked `S1000` AppLink SMS (`1120223510473842`) & OTP (`1120112270073624`) Verified** + **\$0 / Month Live Full-Stack Cost**.
- **Live AppLink Proof:** `[INSERT SCREENSHOT 1: AppLink OTP Activation, SMS Delivery Log & QR Receipt Verification showing S1000 + requestId]` & `[INSERT SCREENSHOT 2: Real Banglalink Handset receiving live RentReady OTP & Receipt SMS]`.
- **Direct Jury Access:** `https://github.com/sisayeedcse/RentReady-AI` | `https://rentready-ai.thenerds.workers.dev` | `[FILL IN: 2-Min Demo Video URL]`.
