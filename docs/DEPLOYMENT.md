# RentReady AI — Local Setup & Production Deployment Guide

**Last Updated:** 2026-11-29  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev`  
**Live AppLink Relay URL:** `https://rentready-applink-relay.onrender.com`

This guide covers:
1. **Running 100% locally on Windows** (before deploying anything to the cloud).
2. **Deploying the \$0/month production stack** on **Cloudflare Workers Static Assets + Supabase + Google Gemini API + Render Free Docker Relay + Fixie Free Static-IP Proxy + Banglalink AppLink (SMS & OTP)**.
3. **Optional dedicated VPS deployment** (`services/applink-relay/scripts/install-vm.sh`) for commercial scaling on DigitalOcean / Azure / GCP / local BDIX VPS.

---

## Part A: Run Locally on Windows First (5 Minutes)

### 1. Supabase Database Setup (6 Sequential Migrations)
1. Create a project at `https://supabase.com/dashboard` (Region: Singapore `ap-southeast-1`).
2. Open **SQL Editor** and run all **6 sequential migrations** in exact order:
   - `supabase/migrations/20261122000001_initial_schema.sql`
   - `supabase/migrations/20261122000002_views_and_rpcs.sql`
   - `supabase/migrations/20261122000003_rls_policies.sql`
   - `supabase/migrations/20261124000004_security_hardening.sql`
   - `supabase/migrations/20261125000005_drop_duplicate_single_fks.sql`
   - `supabase/migrations/20261129000006_release_b_media_and_otp.sql` *(adds `otp_verifications`, `media_attachments`, and `profiles` OTP/PDPA closure columns — 21 RLS tables total)*
3. Under **Authentication → Providers → Email**:
   - For **commercial production** (with custom SMTP such as Resend): keep **Confirm email ENABLED**.
   - For **hackathon testing / staging** (avoiding Supabase Free Tier's 2–4 emails/hour default SMTP cap): toggle **Confirm email OFF** or attach a custom SMTP provider.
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
Expected result once AppLink whitelists the Fixie IPs: `statusCode: "S1000"` with a live `requestId`.

---

## Part C: Dedicated VPS Relay Option (For Commercial Scale)

When graduating from hackathon free tiers to a dedicated VPS (DigitalOcean \$4/mo Droplet, Azure, GCP, or a local BDIX VPS with 1 static IPv4), run our hardened Ubuntu 24.04 installer on the VM:
```bash
curl -fsSL https://raw.githubusercontent.com/sisayeedcse/RentReady-AI/main/services/applink-relay/scripts/install-vm.sh | sudo bash
```
It installs Node 22, pnpm `10.33.0`, locked-down `systemd` service bound to `127.0.0.1:8788`, and automatic Let's Encrypt HTTPS via Caddy (`https://<STATIC_IP>.nip.io`).

---

## Part D: Post-Deploy Security Hardening Checklist
- Configure Cloudflare Dashboard **Security → WAF → Rate limiting rules** on `/api/voice/*`, `/api/auth/otp/*`, and `/api/notifications/send` for global multi-POP enforcement beyond per-isolate Worker limits.
- Keep **Always Use HTTPS** and **Automatic HTTPS Rewrites** enabled in Cloudflare SSL/TLS settings.
- Confirm `apps/web/public/_headers` security headers (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy: microphone=(self)`) are present on the deployed origin.
- See [`docs/SECURITY_OPERATIONS.md`](./SECURITY_OPERATIONS.md) for incident response, monitoring, and backup procedures.
