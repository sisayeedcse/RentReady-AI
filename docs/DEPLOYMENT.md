# RentReady AI — Local Setup & Production Deployment Guide

**Last Updated:** 2026-12-05  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev` *(Connected Marketplace: `/explore` & `/marketplace`)*  
**Live AppLink Relay URL:** `https://rentready-applink-relay.onrender.com` *(v0.3.2)*

This guide covers:
1. **Running 100% locally on Windows** (before deploying anything to the cloud).
2. **Deploying the \$0/month production stack** on **Cloudflare Workers Static Assets + Supabase + Google Gemini API + Render Free Docker Relay + Fixie Free Static-IP Proxy + Banglalink AppLink (SMS & OTP)**.
3. **Optional dedicated VPS deployment** (`services/applink-relay/scripts/install-vm.sh`) for commercial scaling on DigitalOcean / Azure / GCP / local BDIX VPS.

---

## Part A: Run Locally on Windows First (5 Minutes)

### 1. Supabase Database Setup (11 Sequential Migrations — 25 RLS Tables)
1. Create a project at `https://supabase.com/dashboard` (Region: Singapore `ap-southeast-1`).
2. Run all **11 sequential migrations** in exact order (via `supabase db push` or SQL Editor):
   - `supabase/migrations/20261122000001_initial_schema.sql` *(19 core integer-paisa ledger tables)*
   - `supabase/migrations/20261122000002_views_and_rpcs.sql`
   - `supabase/migrations/20261122000003_rls_policies.sql`
   - `supabase/migrations/20261124000004_security_hardening.sql`
   - `supabase/migrations/20261125000005_drop_duplicate_single_fks.sql`
   - `supabase/migrations/20261129000006_release_b_media_and_otp.sql` *(+`otp_verifications`, `media_attachments`)*
   - `supabase/migrations/20261201000007_applink_subscriber_id.sql` *(masked `applink_subscriber_id`)*
   - `supabase/migrations/20261201000008_platform_ops_and_applink_callbacks.sql` *(+`platform_admins`, QR `verify_receipt_public`, scheduled billing cron, Admin Ops RPCs)*
   - `supabase/migrations/20261205000009_subscriptions_nid_listings.sql` *(+`lease_requests`, 30-day Pro subscriptions, PDPA salted SHA-256 NID, public listing discovery)*
   - `supabase/migrations/20261205000010_pilot_billing_and_health.sql` *(+`subscription_payment_requests`, 1-time 30-day Free Pro Trial, super-admin renewal review RPCs, `ping_db_health()` heartbeat)*
   - `supabase/migrations/20261205000011_marketplace_discovery_and_boosts.sql` *(+`listing_boost_requests`, zero-float `lat_e6`/`lng_e6` GPS, Family/Student Dorm categories, amenities, Admin Boost Queue — **25 RLS tables total**)*
3. Under **Authentication → Providers → Email**:
   - For **commercial pilot / production**: attach a custom SMTP provider (Gmail App Password `smtp.gmail.com:465`, Resend `smtp.resend.com:465`, or Brevo) and keep **Confirm email ENABLED**.
   - For **hackathon testing / zero-SMTP staging** (avoiding Supabase Free Tier's 2 emails/hour default cap): toggle **Confirm email OFF**.
   - Set **Minimum password length** to **8**, and set **Site URL** + **Redirect URLs** to your deployed `https://...` origin.
4. Copy **Project URL** and **anon public key** from **Project Settings → API**. Never use `service_role` in user-facing routes.

### 2. Generate a Strong 32-Byte Shared Relay Secret (PowerShell)
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Create the 3 Local Gitignored Env Files
1. **`apps/web/.env.local`** (copy from `apps/web/.env.example`):
   ```env
   VITE_SUPABASE_URL=https://xxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
2. **`apps/api/.dev.vars`** (copy from `apps/api/.dev.vars.example`):
   ```env
   SUPABASE_URL=https://xxxxx.supabase.co
   SUPABASE_ANON_KEY=eyJ...
   GEMINI_API_KEY=AIzaSy...
   GEMINI_MODEL=gemini-3.5-flash-lite
   APPLINK_RELAY_URL=http://127.0.0.1:8788
   ALLOW_INSECURE_LOCAL_RELAY=true
   RELAY_SHARED_SECRET=<your-64-char-hex-secret>
   ALLOWED_ORIGINS=http://localhost:5173
   # Optional Release B / Pilot flags:
   # APPLINK_OTP_ENABLED=true
   # BD_SMS_GATEWAY_URL=https://...
   # BD_SMS_API_KEY=...
   # BD_SMS_SENDER_ID=RentReady
   ```
3. **`services/applink-relay/.env`** (copy from `services/applink-relay/.env.example`):
   ```env
   PORT=8788
   RELAY_HOST=0.0.0.0
   RELAY_SHARED_SECRET=<same-64-char-hex-secret>
   APPLINK_APPLICATION_ID=APP_019181
   APPLINK_PASSWORD=<your-applink-api-key>
   # Optional static-IP outbound proxy (Fixie Free Tier):
   # FIXIE_URL=http://fixie:<token>@<host>.usefixie.com:80
   ```

### 4. Start All 3 Local Services (3 PowerShell Terminals)
- **Terminal 1 (Local AppLink Relay — port 8788):** `pnpm dev:relay`
- **Terminal 2 (Cloudflare Worker API — port 8787):** `pnpm dev:api`
- **Terminal 3 (React Bangla/English SPA — port 5173):** `pnpm dev:web`

Open **`http://localhost:5173`**.

---

## Part B: Live \$0/Month Production Deployment (Currently Deployed)

### 1. Deploy AppLink SMS + OTP Relay on Render Free + Fixie Free Static-IP Proxy
Because Banglalink AppLink requires individual static IPv4 whitelisting (CIDR `/24` ranges are not supported) and Cloudflare Workers use rotating Anycast IPs:

1. **Provision 2 Fixed Single IPv4s via Fixie Free (\$0/mo, no credit card):**
   - Sign up at `https://usefixie.com` on the **Free (`Tricycle`)** HTTP/HTTPS plan (500 req/mo, 100 MB/mo).
   - Copy your **`FIXIE_URL`** and your **2 individual static outbound IPv4 addresses** (`52.87.82.133` and `52.5.155.132`).
   - Whitelist those two individual IPv4 addresses for `APP_019181` with AppLink Dev Support (`devsupport@applink.com` / `support@applink.com.bd`).
2. **Deploy Dockerized Relay on Render Free (`render.yaml`):**
   - Connect your GitHub repo in Render Dashboard using the root `render.yaml` blueprint (Docker image built from `services/applink-relay/Dockerfile`, non-root `node` user, health check `/health`, serving `/relay/applink/sms/send`, `/relay/applink/otp/request`, and `/relay/applink/otp/verify`).
   - Set environment variables in Render: `NODE_ENV=production`, `RELAY_HOST=0.0.0.0`, `APPLINK_APPLICATION_ID=APP_019181`, `APPLINK_PASSWORD`, `RELAY_SHARED_SECRET`, `FIXIE_URL`.
   - Verify startup logs display `outbound static-IP proxy: http://<host>.usefixie.com` (token automatically redacted) and `GET https://rentready-applink-relay.onrender.com/health` returns `200 OK`.

### 2. Deploy Cloudflare Worker (Static Assets + Hono API + 10-Min Keep-Warm Cron)
```powershell
pnpm typecheck && pnpm test && pnpm build
cd apps/api
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put APPLINK_RELAY_URL        # https://rentready-applink-relay.onrender.com
npx wrangler secret put RELAY_SHARED_SECRET
# Optional once AppLink OTP is enabled on APP_019181:
# npx wrangler secret put APPLINK_OTP_ENABLED    # "true"
npx wrangler deploy
```

*(Security Enforcement: `apps/api` rejects non-HTTPS remote relay URLs by default with `INSECURE_RELAY_URL` so SMS/OTP payloads and phone numbers are always encrypted in transit.)*

### 3. Verify Live Relay & AppLink Delivery (Manual Smoke Test)
Never send real SMS inside automated CI tests. For manual verification against a whitelisted Banglalink test handset:
```powershell
$env:APPLINK_RELAY_URL="https://rentready-applink-relay.onrender.com"
node scripts/test-applink-relay.mjs +88019XXXXXXXX
```
Expected result on whitelisted Banglalink test numbers (verified live on `APP_019181` with Subscription Check & Mobile Masking OFF): `statusCode: "S1000"` with a live `requestId` (e.g., `1120223510473842`).

---

## Part C: Dedicated VPS Relay Option (For Commercial Scale)

When graduating from hackathon free tiers to a dedicated VPS (DigitalOcean \$4/mo Droplet, Azure, GCP, or a local BDIX VPS with 1 static IPv4), run our hardened Ubuntu 24.04 installer on the VM:
```bash
curl -fsSL https://raw.githubusercontent.com/sisayeedcse/RentReady-AI/main/services/applink-relay/scripts/install-vm.sh | sudo bash
```
It installs Node 22, pnpm `10.33.0`, locked-down `systemd` service bound to `127.0.0.1:8788`, and automatic Let's Encrypt HTTPS via Caddy (`https://<STATIC_IP>.nip.io`).

---

## Part D: Automated Git-Push CI/CD Pipeline (Supabase + Cloudflare + Render)

`.github/workflows/deploy.yml` runs automatically on every `git push origin main` (and via manual **Actions → Deploy Production → Run workflow**):

1. **Verify Gate (`verify`):** Runs secret leak scan, `pnpm typecheck`, and all **108/108 automated Vitest tests** (zero live SMS in CI), and detects which targets changed (`supabase/migrations/**`, `apps/web|api|packages/shared/**`, `services/applink-relay/**`).
2. **Supabase (`deploy-supabase`):** Runs `supabase db push` when `supabase/migrations/**` changes.
3. **Cloudflare (`deploy-cloudflare`):** Waits for `verify` + `deploy-supabase`, builds the SPA with zero `.map` files, runs `wrangler deploy`, and runs **8 post-deploy smoke checks** (`/api/health` 200, `/api/profile` 401, `/api/public/flats` 200, `/explore` 200, `/marketplace` 200, `/verify/...` 200, `/sw.js` 200, `/manifest.webmanifest` 200).
4. **Render Relay (`deploy-render`):** Triggers Render's HTTPS Deploy Hook (`https://api.render.com/deploy/...`) when `services/applink-relay/**` changes.
5. **Nightly Automated Backups (`.github/workflows/daily-backup.yml`):** Runs every night at **02:00 AM BST (`20:00 UTC`)** (and via manual `workflow_dispatch`), archiving compressed `schema.sql.gz` + `data.sql.gz` for 30 days using the existing Supabase GitHub secrets.

### One-Time Setup: GitHub Repository Secrets
Add these under **GitHub Repo → Settings → Secrets and variables → Actions** *(each target skips gracefully until its secrets are set)*:

| Target | Required GitHub Secrets |
| :--- | :--- |
| **Supabase** | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD` |
| **Cloudflare** | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| **Render** | `RENDER_DEPLOY_HOOK_URL` *(from Render → `rentready-applink-relay` → Settings → Deploy Hook; set Render Auto-Deploy to Off so deploys stay test-gated)* |

### One-Time Supabase Migration Baseline (For Existing Cloud DB)
If Migrations `001`–`007` were originally executed manually in Supabase SQL Editor, record them in Supabase's migration history once before your first automated `supabase db push`:
```powershell
npx supabase login
npx supabase link --project-ref <YOUR_PROJECT_REF>
npx supabase migration repair --status applied 20261122000001 20261122000002 20261122000003 20261124000004 20261125000005 20261129000006 20261201000007
```

---

## Part E: Post-Deploy Security Hardening Checklist
- Configure Cloudflare Dashboard **Security → WAF → Rate limiting rules** on `/api/voice/*`, `/api/auth/otp/*`, and `/api/notifications/send` for global multi-POP enforcement beyond per-isolate Worker limits.
- Keep **Always Use HTTPS** and **Automatic HTTPS Rewrites** enabled in Cloudflare SSL/TLS settings.
- Confirm `apps/web/public/_headers` security headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy: microphone=(self)`) are present on the deployed origin.
- See [`docs/SECURITY_OPERATIONS.md`](./SECURITY_OPERATIONS.md) for incident response, monitoring, and backup procedures.
