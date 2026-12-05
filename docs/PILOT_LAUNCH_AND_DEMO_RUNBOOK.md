# RentReady AI — Pilot Launch Operations & AppQuest 2.0 Judge Demo Runbook

**Project:** RentReady AI — Team **The Nerds** (AppQuest 2.0, Inter-University Track)  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev`  
**Live Connected Marketplace (Zero Login):** `https://rentready-ai.thenerds.workers.dev/explore` *(alias: `/marketplace`)*  
**Live AppLink Relay:** `https://rentready-applink-relay.onrender.com` *(v0.3.2 • Fixie Static IPv4: `52.87.82.133`, `52.5.155.132`)*  
**Target Pilot Cohort:** 5–10 Dhaka Residential Landlords & Wave 1 University Corridor (15–25 landlords/student messes)

---

## Part 1: Real-World Pilot Launch Operations Guide (5–10 Landlords)

### 1. Pre-Pilot Checklist (2 Manual External Dashboard Actions)

Every technical, security, database, backup, and frontend safeguard is automated in the repository. Only **two external provider dashboard actions** are required before inviting 5–10 real Dhaka landlords:

#### A. Configure Custom SMTP in Supabase Auth (or Hackathon Toggle)
Supabase's built-in email sender is strictly rate-limited to **2 emails/hour** project-wide.

- **Fastest Option (No Custom Domain Needed, 2 Minutes):** Use **Gmail SMTP with a Google App Password** (`smtp.gmail.com`, Port `465`, Username `your@gmail.com`, Password = 16-char Google App Password) — delivers directly to Primary Inbox (500 emails/day free).
- **Custom Domain Option (Recommended Once Domain Purchased):** Verify your domain in **Resend** (`smtp.resend.com`, Port `465`, Username `resend`, Password = `re_...` API key — 3,000 emails/month free).
- **Zero-SMTP Hackathon Workaround:** In Supabase → *Authentication → Providers → Email*, toggle **Confirm email** → **OFF** so unlimited judges/testers can register instantly while Banglalink signups still verify via live AppLink OTP SMS.

#### B. Promote AppLink App `APP_019181` to Active Production
- In build/test phase, AppLink `APP_019181` has **Subscription Check: OFF** and **Mobile Masking: OFF**, verified live with `statusCode: "S1000"` (`requestId: "1120223510473842"` for SMS, `referenceNo: "1120112270073624"` for OTP) on whitelisted Banglalink test numbers (`tel:8801924112064`).
- Before sending SMS to arbitrary real Banglalink tenants during the pilot, confirm with the Banglalink AppLink team that `APP_019181` is promoted from Test/Whitelisted mode to **Active Production** so all `019`/`014` subscribers receive receipts and reminders without whitelisting.
- Non-Banglalink numbers (`017`, `018`, `016`, `015`, `013`) automatically get **1-tap WhatsApp (`wa.me`)** and **Copy Text** fallbacks (or route via `BD_SMS_GATEWAY_URL` once a BTRC aggregator is attached).

---

### 2. Pilot Billing, Marketplace Boosts & Subscription Operations (Zero Self-Upgrade Security)

Migrations `010` & `011` enforce strict commercial billing isolation at the PostgreSQL RPC & RLS level:

1. **Free Tier (৳0/mo):** Up to **2 flats** permanently (`POST /api/units` returns `403 PLAN_LIMIT_REACHED` on unit #3) + free basic Marketplace listing.
2. **One-Time 30-Day Free Pro Trial:** Landlords with `trial_used_at IS NULL` can click **"Start 30-Day Free Pro Trial"** inside the Subscription modal (`POST /api/subscription/trial` → atomic `start_free_trial_subscription()` RPC). Once used, `trial_used_at` is permanently stamped and cannot be replayed.
3. **Verified Paid 30-Day Pro Renewal (৳350/30d) / Multi-Building (৳1,200/30d):**
   - Landlord pays via bKash/Nagad/Bank and submits their **TrxID** (`POST /api/subscription/renewal-requests`). Server computes `amount_paisa` deterministically from `PLAN_CATALOG`.
   - A `super_admin` opens **Admin Ops → Paid 30-Day Renewal Verification Queue**, verifies the TrxID, and clicks **`Approve (+30d)`** or **`Reject`**.
4. **Verified Marketplace Featured Boosts (`৳199/7d`, `৳499/30d`, `৳999 Promo Pack`):**
   - Landlord clicks **"Boost Listing"** on any vacant flat in `PropertiesView` (`POST /api/marketplace/boost-requests`, server-priced from `BOOST_CATALOG`) and submits their bKash/Nagad TrxID.
   - A `super_admin` approves in **Admin Ops → Marketplace Featured Boost Queue**, atomically pinning the listing to the top of `/explore` with a gold **Featured** badge for the paid duration.

---

### 3. Nightly Automated Backups, Anti-Pause Heartbeat & Quota Monitoring

- **Nightly Backups (`.github/workflows/daily-backup.yml`):** Runs automatically every night at **02:00 AM BST (`20:00 UTC`)** (and on manual `workflow_dispatch`), dumping both `schema.sql.gz` and `data.sql.gz` via Supabase CLI and storing the compressed archive as a 30-day GitHub Actions artifact.
  - **Restore Command (Disaster Recovery):**
    ```bash
    gunzip schema.sql.gz data.sql.gz
    psql "$SUPABASE_DIRECT_DB_URL" -f schema.sql
    psql "$SUPABASE_DIRECT_DB_URL" -f data.sql
    ```
- **Anti-Pause Database Heartbeat:** Cloudflare Workers Cron runs every 10 minutes to keep the Render AppLink relay warm, generates 1st-of-month Dhaka rent bills automatically, and invokes the lightweight `ping_db_health()` RPC every 6 hours so the Supabase Free-tier database never auto-pauses from inactivity.
- **Fixie Static-IP Quota (500 req/month Free Tier):** Monitor usage live in **Admin Ops → AppLink & Relay Health**. When pilot SMS + OTP volume approaches ~400/month, migrate `services/applink-relay` to a \$4–\$6/mo static-IPv4 VPS using the turnkey script `services/applink-relay/install-vm.sh`, whitelist the VPS IPv4 with AppLink, and update `APPLINK_RELAY_URL` in Cloudflare Workers secrets (zero code changes).

---

## Part 2: AppQuest 2.0 Structured 5-Minute Judge Pitch Script

> **Goal (Mentor Action Item #7):** Deliver a crisp, confident, problem-to-proof narrative in **under 5 minutes** without slides-only fluff—show live software handling real Bangladesh rental edge cases.

### 0:00 – 0:45 | Act 1: The Real Problem in Bangladesh
- **Hook:** "Across Dhaka, Chattogram, and Sylhet, hundreds of thousands of small residential landlords owning 2 to 20 flats still manage millions of taka every month inside paper *khatas* and messy bKash screenshot galleries."
- **Why existing tools fail:**
  1. **Partial payments & utilities break checklists:** A ৳15,000 flat paid as ৳8,000 bKash on the 5th and ৳7,000 cash on the 14th quickly causes balance drift.
  2. **Form fatigue for senior landlords:** Landlords aged 45–70 abandon complex English ERP screens within two weeks.
  3. **Disputes & awkward chasing:** Duplicate bKash TrxIDs, missing receipts, and personal phone calls for overdue rent create friction.

### 0:45 – 1:45 | Act 2: Our Solution — Two-Speed Accessible Bangla AI + Immutable Ledger
- **Introduce RentReady AI:** "RentReady AI is a Bangla-first, installable PWA built on three non-negotiable engineering pillars:"
  1. **Native Mobile-App Two-Speed UX (Psychology & Accessibility Driven):** Designed to feel like a native mobile banking app (Heritage Emerald **Wallet Hero Card + Animated Collection Ring**, **4-Icon Quick-Action Dock**, **floating 5-slot Bottom Nav + glowing Bangla Mic FAB**, spring bottom sheets, `16px` anti-zoom inputs, `44px+` tap targets, Stone-Mint Light / Obsidian-Pine Dark Mode, and `Hind Siliguri` + `Plus Jakarta Sans` typography). Senior landlords get **Easy Mode (`সহজ মোড`)** + **Large Text (`A+`)** + Bangla spoken summaries, while families & university students browse `/explore` with zero login, Near Me GPS, Bangla voice search, and TTS readout.
  2. **Safe 9-Step Bangla Voice Copilot:** Speak naturally in Bangla or Banglish → in-memory Gemini audio transcription (zero audio stored) → editable transcript → strict Zod-validated JSON → deterministic database entity matching → **human Confirmation Card** → atomic PostgreSQL RPC. **The LLM never writes SQL, never calculates balances, and never sends an SMS without landlord tap confirmation.**
  3. **Real Accounting Ledger + Live Banglalink AppLink:** Integer-paisa `BIGINT` accounting (zero floating-point bugs), tamper-proof QR receipts (`/verify/:code`), and **live `S1000` Banglalink AppLink SMS & OTP** running at **\$0/month** via our HMAC-signed static-IP relay.

### 1:45 – 3:45 | Act 3: 5 Live Real-World Test Cases (See Part 3 Below)
- Walk the judges straight through the **5 live test cases** (Full voice payment → Partial payment balance update → Duplicate TrxID catch → Amount mismatch guard → Live `S1000` AppLink SMS receipt + QR scan).

### 3:45 – 4:25 | Act 4: Engineering & Telco Credibility
- **How we solved AppLink `E1303` at \$0/mo:** Cloudflare Workers Anycast IPs trigger AppLink `E1303`. We built a Dockerized HMAC-SHA256 + nonce static-IP relay (`services/applink-relay` v0.3.2) over Fixie Static IPv4 (`52.87.82.133`, `52.5.155.132`), kept warm by Cloudflare Cron, strictly validating `body.statusCode === "S1000"` instead of trusting HTTP `200 OK`.
- **Security & PDPA Compliance:** 11 sequential SQL migrations, 25/25 tables protected by Row-Level Security (`landlord_id = auth.uid()`), zero `service_role` in any API route, zero-float integer paisa + integer GPS (`lat_e6`/`lng_e6`), salted SHA-256 NID verification (zero raw NID or photos stored), nightly automated backups, and **108/108 passing automated Vitest tests with 0 security vulnerabilities**.

### 4:25 – 5:00 | Act 5: Dual Business Model & Marketplace Ecosystem
- **Dual Monetization (Mentor-aligned):** **Free Starter (1–2 flats, ৳0)** → **1-time 30-day Free Pro Trial** → **Landlord Pro (৳350/30d)** / **Dorm & Multi-Building (৳799–৳1,200/30d)** PLUS **Pay-Per-Vacancy Marketplace Boosts (`৳199/7d`, `৳499/30d`, `৳999 Promo Pack`)** verified in Admin Ops.
- **Unit Economics:** ~৳61–98 COGS/landlord/mo → **~72–76% blended gross margin**; Month-6 target of 100 landlords (35 Pro + 5 Multi + 20 boosts) reaches **৳24,650+/mo (cash-flow positive)**.
- **Close:** "RentReady AI is a live full-lifecycle ecosystem at `rentready-ai.thenerds.workers.dev` (with our zero-broker Family & Student Marketplace at `/explore`), verified `S1000` on Banglalink AppLink `APP_019181`, and ready for our Dhaka pilot & Wave 1 campus corridor today."

---

## Part 3: 5 Real-World Live Test-Case Demo Choreography (Mentor Action Item #8)

### Pre-Demo 2-Minute Setup
1. Open `https://rentready-ai.thenerds.workers.dev` in Chrome/Edge (logged into the Demo Landlord account).
2. Confirm at least **2 active tenancies** exist with unpaid current-month bills (e.g., **Flat 1A — Rahim Uddin**, rent `৳12,000`, phone `+8801924112064` whitelisted Banglalink handset; **Flat 2B — Karim Hasan**, rent `৳15,000`).
3. Keep the physical Banglalink test handset (`01924112064`) visible beside the laptop with volume up so judges hear & see the real SMS arrive.
4. Keep `/explore` open in a second tab for the 30-second accessibility & flat discovery bonus showcase.

---

### Test Case 1: Recording a Full Rent Payment via Bangla Voice Command
- **What Judges See:**
  1. Tap the prominent **Mic / Voice Copilot** button on the Dashboard (or inside **Easy Mode**).
  2. Speak in Bangla: *"ফ্ল্যাট 1A এর রহিম ভাই পুরো ভাড়া বিকাশে দিয়েছে"* (or *"Flat 1A Rahim paid full rent by bKash"*).
  3. Show the **Editable Transcript** appearing immediately (zero raw audio saved) and click **Analyze**.
  4. Point out the **Human Confirmation Card**: the AI extracted `use_full_due: true`, the **PostgreSQL backend** (not the LLM) resolved the exact due `৳12,000`, matched **Rahim Uddin — Flat 1A**, and showed the `"Confirm & Save"` button.
  5. Click **Confirm & Save** → ledger updates atomically via `record_payment_atomic`, generating receipt `RR-YYYYMM-XXXXXX`.
- **Judge Takeaway:** Fast Bangla voice UX with **zero hallucinated math** and mandatory human confirmation.

### Test Case 2: Recording a Partial Rent Payment & Showing Exact Remaining Balance
- **What Judges See:**
  1. Open **Finance → Record Payment** (or use **Voice Copilot** with *"ফ্ল্যাট 2B এর করিম ভাই ৮০০০ টাকা নগদ দিয়েছে, TrxID BKDEMO001"*).
  2. Enter/confirm **`৳8,000`** against Flat 2B's **`৳15,000`** bill (reference `BKDEMO001`).
  3. Confirm & Save → immediately show Flat 2B's status switch from **`Unpaid`** to **`Partial`**, with **`Paid: ৳8,000`** and **`Remaining Due: ৳7,000`** computed dynamically from `rent_obligations - SUM(payment_allocations)` in `BIGINT *_paisa`.
- **Judge Takeaway:** No broken Paid/Unpaid boolean; FIFO partial allocations always reflect exact taka and paisa.

### Test Case 3: Detecting a Duplicate Transaction ID (TrxID)
- **What Judges See:**
  1. Attempt to record another payment for Flat 2B (or any flat) using the exact same bKash/Nagad reference **`BKDEMO001`**.
  2. Before the payment is saved, `POST /api/payments/check` fires deterministically and raises a prominent **Amber/Red Warning Banner**: **"Duplicate Transaction ID detected (`BKDEMO001` already recorded)"**.
  3. Show that the landlord can immediately cancel to prevent double-counting a tenant's bKash screenshot!
- **Judge Takeaway:** Real-world bKash fraud/double-entry protection before money hits the ledger.

### Test Case 4: Handling an Incorrect Payment Amount or Transaction Mismatch
- **What Judges See:**
  1. Attempt to record **`৳9,500`** for Flat 2B when the remaining balance is only **`৳7,000`**.
  2. `POST /api/payments/check` flags an **Amount Mismatch / Overpayment Warning** (`৳2,500` above remaining due).
  3. Also demonstrate our **Immutable Reversal Guard**: if a landlord *already* confirmed a wrong amount earlier, click **Reverse** on a payment row—show that RentReady AI **never deletes** the original payment, instead inserting an explicit reversal entry (`is_reversal = true`) and updating the QR receipt's public verification status to **Reversed**!
- **Judge Takeaway:** Bank-grade append-only auditability—impossible to silently tamper with rent history.

### Test Case 5: Generating & Sending a Confirmed Banglalink AppLink SMS Payment Receipt + QR Scan
- **What Judges See:**
  1. On a newly accepted payment for **Flat 1A (`+8801924112064`)**, leave **"Send Banglalink AppLink SMS receipt after confirmation"** checked (or open the Receipt Modal → click **Send SMS**).
  2. Show the live dispatch calling `apps/api` → HMAC-SHA256 + nonce → `rentready-applink-relay.onrender.com` → Fixie Static IPv4 → `https://api.applink.com.bd/sms/send`.
  3. Show the **Notification Log** recording `status: "sent"`, `provider_status_code: "S1000"`, and the real AppLink `requestId` (e.g., `1120223510473842`).
  4. Hold up the physical Banglalink handset (`01924112064`) showing the real Bangla/English SMS receipt delivered live!
  5. Open the receipt's **QR Code** (`/verify/RR-YYYYMM-XXXXXX`) on a phone camera to show the zero-PII public verification page proving authenticity.
- **Judge Takeaway:** End-to-end live Banglalink AppLink telco proof + tamper-proof tenant trust.

---

### Bonus 30-Second Showcase (Mentor Action Items #1–#6)
If judges ask about monetization, accessibility, or trust:
1. Toggle **Dark Mode** + **Large Text (`A+`)** + **Easy Mode (`সহজ মোড`)** in 3 taps.
2. Open **Subscription Modal**: show the **Free 2-Flat Limit**, **1-Time 30-Day Free Pro Trial**, and **bKash/Nagad Renewal Request Queue** verified in **Admin Ops**.
3. Open **Profile / Tenant NID Badge**: show PDPA-safe salted SHA-256 verification (zero raw NID or photo stored).
4. Switch to `/explore` (Connected Marketplace): tap **Student Dorm / Mess** or **Family Flat**, tap **Find Near Me** / **Bashundhara (NSU / IUB)**, tap the **Mic** for Bangla voice search, click **"Listen" (`শুনুন`)** on a **Featured Verified** flat card to hear the **Bangla TTS voice readout**, and submit a zero-login lease request into the landlord's **Tenants → Lease Requests** inbox.

---

### Quick Judge Q&A Cheat Sheet
| Judge Question | Crisp Answer |
| :--- | :--- |
| **"What if Gemini hallucinates an amount or wrong tenant?"** | "Gemini never touches SQL or balances. Every extraction is validated by Zod v4, matched deterministically against PostgreSQL (ambiguous names trigger a clarification picker), checked for duplicate TrxIDs, and blocked behind a human Confirmation Card." |
| **"How do you prevent floating-point rounding bugs?"** | "Every financial column is PostgreSQL `BIGINT *_paisa` (`1 BDT = 100 paisa`). Automated CI tests fail the build if any SQL migration contains `FLOAT`, `REAL`, or `DOUBLE PRECISION`." |
| **"How did you bypass AppLink `E1303` on Cloudflare Workers?"** | "Cloudflare uses Anycast IPs, which AppLink blocks with `E1303`. We route signed HMAC-SHA256 + nonce payloads through a Dockerized Node relay on Render Free with Fixie Static IPv4s (`52.87.82.133`, `52.5.155.132`), strictly checking `body.statusCode === 'S1000'`." |
| **"Isn't storing NID numbers a privacy/PDPA risk?"** | "We never store raw NID numbers or photos—only an irreversible salted SHA-256 hash (`nid_hash`) and last 4 digits (`nid_last4`) for audit-safe duplicate detection and trust badges." |
| **"What if a tenant isn't on Banglalink?"** | "Banglalink (`019`/`014`) routes natively via AppLink; all other operators get instant 1-tap WhatsApp (`wa.me`) and Copy Text fallbacks, plus a pluggable BTRC multi-operator gateway hook (`BD_SMS_GATEWAY_URL`)." |
