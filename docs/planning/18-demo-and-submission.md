# 18 — AppQuest 2.0 Demo Script, 8-Page Proposal & Pre-Submission Checklist

**Last Updated:** 2026-11-29  
**Submission Deadline:** **30 Nov 2026, 11:59 PM BST** (Target early submit: **30 Nov, 6:00 PM BST**)  
**Team:** **The Nerds** (4 members, Inter-University Track)  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev`  
**GitHub Repository:** `https://github.com/sisayeedcse/RentReady-AI`

---

## 1. Official 8-Page English Proposal PDF Structure (Synced With Complete Live System)

Maintained in `docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html` and compiled to `docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`:

| Page | Official Required Section (Booklet p. 11) | Synced Live RentReady AI Content |
| :---: | :--- | :--- |
| **P1** | **Project name, brief description, team details** | RentReady AI, Team **The Nerds** (Inter-University Track), Theme 4 / Category 11 (SDG 8, 9), live GitHub + Deployed URL. |
| **P2** | **Executive summary** | Problem synthesis, 9-step Google Gemini Bangla voice-to-ledger pipeline (+ Bangla/English TTS readout), Digital Receipts & Reconciliation, Security Deposits, Monthly Reports & Annual Tax Pack, Overdue Reminder Queue, full edit/move-out/maintenance lifecycle, PDPA export & account closure, live Banglalink AppLink SMS + OTP API ready (`APP_019181`), **\$0/mo** architecture, **84/84** tests. |
| **P3** | **Problem statement** | Paper *khata*, partial-payment drift, form fatigue, missing receipts, zero net-income visibility + honest BD competitor gap table (Baario, NibashPlus, KRTaker). |
| **P4** | **Proposed solution** | 9-step Bangla/Banglish voice pipeline (vocab-hinted ASR, close-match `4K→4A` & disambiguated payment history/reminders, `use_full_due`, pre-confirmation warnings, Voice History, Web Speech TTS readout), 8 voice contracts, Digital Receipts (PDF + SMS + WhatsApp), TrxID Reconciliation, Security Deposits, Expense Soft-Void & Maintenance Notes Timeline, Monthly Owner Reports + 12-Month Annual Tax Pack (PDF/CSV), Safe Overdue Reminder Queue, Utility Charges, Property/Unit/Tenant Edit + Move-Out, Owner Profile, Banglalink OTP & PDPA Export/Closure. |
| **P5** | **Technical implementation & AI Disclosure** | Modular monolith SVG diagram (React 19 + Cloudflare Workers + Supabase 21/21 RLS + Google Gemini `3.5-flash-lite` + Render/Fixie Static-IP Relay), `BIGINT *_paisa`, 6 migrations, **84/84 tests**, 0 prod vulnerabilities, PII-scrubbed telemetry, explicit AI & open-source disclosure. |
| **P6** | **AppLink integration: APIs used and user flows** | `POST https://api.applink.com.bd/sms/send` (live) + AppLink OTP API (`/otp/request`, `/otp/verify`, implemented & feature-gated via `APPLINK_OTP_ENABLED`), solving Cloudflare Anycast & Render `/24` `E1303` via HMAC+nonce Render relay + Fixie static IPv4 (`52.87.82.133`, `52.5.155.132`) + 10-min Cron warm-up, `S1000` parsing, multi-operator BD SMS router + WhatsApp/Copy fallback, test-data compliance. |
| **P7** | **Revenue model, 6-month business plan & marketing** | Freemium BDT tiers (Free ৳0, Pro ৳350, Multi-Building ৳1,200), transparent unit economics (৳61–98 COGS/landlord, ~74% margin), 6-month execution & *Flat Malik Samity* marketing plan. |
| **P8** | **Blank Page Challenge** | **84/84** automated tests + **22/22** live production probes + **\$0/mo** verified stack + live AppLink `S1000` & handset proof placeholders + direct jury links. |

---

## 2. Official 2-Minute (120-Second) English Demo Video Script

*Official Rule: Up to 2 minutes, in English, showing your AppLink integration working (Booklet p. 11).*

| Time | Scene | Spoken Narration (English) | On-Screen Proof |
| :---: | :--- | :--- | :--- |
| **0:00–0:15** | Problem Hook | Small Bangladeshi landlords managing 2 to 20 flats still rely on paper *khatas* and bKash screenshots, causing partial-payment mistakes and missing receipts. Meet **RentReady AI**, built by Team **The Nerds**, live at `rentready-ai.thenerds.workers.dev`. | Clean mobile-first RentReady AI Dashboard (Bangla/English toggle). |
| **0:15–0:35** | Voice-to-Confirmed-Ledger | Instead of slow forms, the landlord taps the mic and speaks naturally: *"Flat 3B er Rahim bhai 8000 taka bKash korse."* Google Gemini transcribes it with landlord vocabulary hints, validates strict JSON, checks for duplicates and mismatches, and **always requires explicit human confirmation**. | Live mic / voice input → Confirmation Card (`Rahim, Unit 3B, ৳8,000, Remaining: ৳4,000`) → Click **Confirm**. |
| **0:35–1:05** | **Live Banglalink AppLink SMS Proof** | One tap dispatches a verified payment receipt via **Banglalink AppLink SMS (`APP_019181`)** through our HMAC-authenticated static-IP relay. Here is the live `S1000` confirmation and `requestId` in our audit log—and the real SMS arriving on our Banglalink test handset. | Click **Send Receipt** → **SMS & Audit** (`statusCode: S1000`, `requestId`, **Voice History** tab) + real Banglalink phone receiving the SMS! |
| **1:05–1:35** | Receipts, Reconciliation, Deposits & Owner Reports | Every payment produces a downloadable Digital Rent Receipt with TrxID reconciliation, security deposits, and an Overdue Reminder Queue. In one click, owners export a per-building **Monthly Owner Report** or **12-Month Annual Income & Tax Pack** (PDF or CSV). | Open **Digital Receipt** + **Reconcile Refs** + **Overdue Queue** + **Owner Report / Annual Tax Pack** → click **Print / PDF** & **Export CSV**. |
| **1:35–2:00** | Security, PDPA & Vision | Every taka is stored in integer `paisa` across 21 RLS-protected PostgreSQL tables with immutable reversals, AppLink OTP readiness, PDPA data export & account closure, and **84 passing automated tests**—running live at \$0/month and ready to scale on AppLink. | Audit log + Profile PDPA export/closure + Closing card (Team The Nerds, GitHub, Live URL). |

---

## 3. Official Pre-Submission Checklist (Updated 29 Nov 2026)

### 01 / TEAM
- [x] 4 members (within 2–4), all 18+ (Team **The Nerds**)
- [x] Correct track (**Inter-University** — student IDs ready)
- [ ] Team Lead & member names/university filled into Proposal P1
- [x] Registered by 18 Nov
- [x] AppLink developer account & `APP_019181` approved for testing

### 02 / BUILD
- [x] AppLink SP & App (`APP_019181`) approved; Fixie static IPs (`52.87.82.133`, `52.5.155.132`) sent to AppLink Dev Support
- [ ] Live `S1000` SMS handset delivery verified *(immediately after AppLink confirms IP whitelist)*
- [x] Declared theme & category: Theme 4 / Category 11 (SDG 8, 9)
- [x] Open-source libraries and AI tools (Antigravity, OpenCode, Google Gemini) explicitly disclosed in `README.md` & Proposal P5
- [x] Test data only used during build phase
- [x] **84/84 automated tests** + 0 prod vulnerabilities + **22/22 live production probes** passing

### 03 / SUBMIT BY 30 NOV, 11:59 PM BST
- [ ] Proposal PDF finalized with team names + live `S1000` screenshot (`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.pdf`)
- [x] Live deployed URL active (`https://rentready-ai.thenerds.workers.dev`)
- [x] GitHub repo synced (`https://github.com/sisayeedcse/RentReady-AI`) — confirm visibility is **Public**
- [ ] Demo video recorded & uploaded (`<= 2 minutes`, English, showing AppLink working)
- [ ] Official AppQuest 2.0 submission portal form completed (target: **30 Nov, 6:00 PM BST**)
