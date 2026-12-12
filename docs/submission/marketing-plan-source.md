# RentReady AI — Marketing, Marketplace & Go-To-Market Plan (Markdown Source)

> **Print-Ready 6-Page PDF:** [`docs/submission/RentReady-AI-Marketing-and-Growth-Plan.pdf`](./RentReady-AI-Marketing-and-Growth-Plan.pdf) (rendered from [`docs/submission/RentReady-AI-Marketing-and-Growth-Plan.html`](./RentReady-AI-Marketing-and-Growth-Plan.html)).

---

## Page 1 — Executive Positioning: Connected SaaS + Broker-Free Marketplace
- **Core Thesis:** Standalone landlord accounting apps suffer slow organic adoption; classified sites (Bikroy, Facebook To-Let groups) suffer broker scams and stale listings. **RentReady AI connects both sides over one verified PostgreSQL ledger**:
  1. Verified Landlord lists vacant flat/student seat in 1 tap (`PropertiesView`)
  2. Goes live instantly on **RentReady Marketplace (`/explore` & `/marketplace`)** with **NID-Verified + Phone-Verified badges** (0% broker commission)
  3. Family or University Student searches via **"Near Me" GPS**, 1-tap area/university chips, budget presets, **Bangla Voice Search**, or **1-tap Bangla TTS readout (`শুনুন`)**
  4. Visit/Lease Request enters Landlord Inbox → 1-click **Approve & Lease** auto-delists the flat (zero ghost ads) and activates monthly billing, Bangla voice rent collection, QR receipts & Banglalink AppLink SMS.
- **Live URLs Today (\$0/mo):** `https://rentready-ai.thenerds.workers.dev` (Role-First Entry), `/landlord` (Landlord Workspace), `/tenant` (Tenant Portal with Welcome & Bill-Paid Notifications), `/admin` (Isolated Ops Console), & `/explore` (Zero-Login Marketplace). **Phase 2 Custom Domain:** `marketplace.rentready.app` (Cloudflare Pages, same monorepo & DB) + `app.rentready.app`.

## Page 2 — Broad Multi-Segment Audience & Non-Tech UX
- **4 Target Segments:** (A) Small Building Owners (3–20 flats), (B) Senior/Non-Tech Landlords (45–70 yrs via Easy Mode `সহজ মোড`, Dark/Light, `A+`), (C) University Students (Dorms, Messes, Seats near NSU/IUB/AIUB/BRAC/EWU/DIU/UIU/DU/BUET), (D) Urban Families & Renters using the dedicated Cobalt-Teal `/tenant` Portal.
- **Non-Tech Native-App UX Live Today (Verified at `390×844` Mobile & `1440×900` Desktop):** Zero login wall on `/explore`, **Padma Teal & Marigold Copper** theme (`#0F766E` + `#D97706`), role-coded portal signatures, **Wallet Hero + Animated Collection Ring** & **4-Icon Quick-Action Dock** for landlords, floating 5-slot bottom nav + glowing Bangla Mic FAB, spring bottom-sheet modals, `16px` anti-zoom mobile inputs, `44px+` snap-scrolling Area/University & Budget chips, GPS "Find Near Me", Bangla Voice Search + 1-tap Bangla TTS Readout (`শুনুন`), Large Text (`A+`), Warm Alabaster Light / Midnight Teal Dark Mode, persistent **Welcome & Bill-Paid Notifications (with TrxID & QR Receipt)**, and 1-tap WhatsApp sharing.

## Page 3 — Hyper-Local Go-To-Market Wedge (Beating the Cold-Start Trap)
- **Never launch nationwide on Day 1.** Dominate one 2 km campus/residential corridor at a time:
  - **Wave 1 (Dec 2026–Jan 2027):** Dhanmondi/Mohammadpur (DIU/UIU/UAP) or Bashundhara R/A (NSU/IUB/AIUB) — onboard 15–25 landlords & mess managers (40+ live flats/seats) before campus QR flyers.
  - **Wave 2 (Feb–Mar 2027):** Badda/Aftabnagar (BRAC/EWU) + Mirpur 10–12 (50+ landlords, 150+ units).
  - **Wave 3 (Apr–May 2027):** Uttara Sectors 3–13 + Azimpur/Lalbagh (DU/BUET) (120+ landlords, 1,000+ units).

## Page 4 — Dual Monetization & 6-Month Unit Economics
- **SaaS Tiers:** **Free Starter** (1–2 flats, ৳0 + 1-time 30d Pro Trial + Free basic listing), **Landlord Pro** (3–25 flats, ৳350/30d), **Student Dorm / Mess Pro** (৳799/30d), **Multi-Building / NRB** (26+ flats, ৳1,200/30d).
- **Pay-Per-Vacancy Marketplace Boosts (Live in Admin Ops Queue):** **৳199 (7d Featured Pin)**, **৳499 (30d Featured Pin)**, **৳999 (30d Featured + Managed Local Promo Pack)**.
- **Month-6 Conservative Model (100 Active Landlords):** 35 Pro (৳12,250) + 5 Dorm/Multi (৳5,000) + 18 Featured Boosts (৳5,400) + 5 Promo Packs net (৳2,000) = **৳24,650/mo net revenue** vs. ~৳8,500 infra/AI/SMS COGS (**~72–76% blended gross margin**, cash-flow positive by Month 4).

## Page 5 — Viral Distribution & Banglalink AppLink Trust Loop
- **4 Low-CAC Organic Loops:** (1) Tamper-Proof QR Receipt Viral Loop (`/verify/RR-...`), (2) 1-Tap WhatsApp Family & Roommate Sharing on every flat card, (3) 30-second Bangla Reels/TikTok demos, (4) Campus Ambassadors + *Flat Malik Samity* 1-month-free referral loop.
- **Banglalink AppLink Synergy:** Live unmasked `S1000` SMS/OTP (`APP_019181`) gives instant telco credibility for non-tech landlords & student parents, generating ~1,200–2,000 monthly SMS/OTP events per 100 landlords.

## Page 6 — 6-Month Roadmap & North-Star KPIs
- **North-Star KPIs:** `>= 75%` Month-2 Landlord Retention • `<= 14 Days` Avg Time-to-Lease on Boosted Verified Listings • `>= 98%` AppLink `S1000` Delivery Rate.
- **Phase 2 Scale Plan:** Dedicated `marketplace.rentready.app` SEO domain on Cloudflare Pages (same DB), WebP listing photo galleries, OpenStreetMap view, \$5/mo static-IP VPS relay, Supabase Pro (PITR), BTRC multi-op SMS, automated bKash/Nagad checkout & Caretaker RBAC.
