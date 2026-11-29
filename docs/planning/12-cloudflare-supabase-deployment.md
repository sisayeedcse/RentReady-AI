# 12 — Cloudflare, Supabase & Fixed-IP Relay Deployment Status

**Last Updated:** 2026-11-29  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev`  
**Live Relay URL:** `https://rentready-applink-relay.onrender.com`  
**Whitelisted Fixie Outbound IPv4s:** `52.87.82.133`, `52.5.155.132`

---

## 1. Deployed Environments

| Environment | Database & Auth | Frontend + API | AppLink Relay | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Local Dev** | Supabase Cloud / Local CLI | Vite (`:5173`) + Wrangler (`:8787`) | `pnpm dev:relay` (`:8788`) | Active |
| **Live Production / AppQuest Demo** | Supabase PostgreSQL + Auth (6 Migrations, 21 RLS Tables) | Cloudflare Workers Static Assets + Hono (`rentready-ai.thenerds.workers.dev`) + 10-Min Cron | Render Free Docker + Fixie Free Static-IP Proxy (`52.87.82.133`, `52.5.155.132`) | **Deployed & Verified (22/22 live checks)** |
| **Commercial Pilot (Release C)** | **Supabase Pro (\$25/mo)** *(no 7-day pause + daily backups)* | Cloudflare Workers (Free or \$5/mo Paid) | Dedicated Static-IPv4 VPS behind Caddy HTTPS (`install-vm.sh`) | Planned |

---

## 2. Cloudflare Workers Static Assets & Security Headers

- Configured in `apps/api/wrangler.jsonc` (`"assets": { "directory": "../web/dist", "not_found_handling": "single-page-application" }`, `observability.enabled = true`, and 10-minute keep-warm Cron trigger).
- Serves both the React 19 SPA and `/api/*` under one HTTPS origin (`https://rentready-ai.thenerds.workers.dev`), eliminating cross-origin preflight overhead.
- `apps/web/public/_headers` enforces `CSP`, `HSTS (max-age=31536000; includeSubDomains)`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy: camera=(), geolocation=(), microphone=(self), payment=()`.

---

## 3. Secrets Inventory (Never Committed to Git)

| Secret Name | Stored In | Never Exposed To |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Frontend build env (public by design, protected by RLS) | N/A |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Cloudflare Worker Secrets (`wrangler secret put`) | Git |
| `GEMINI_API_KEY` | Cloudflare Worker Secrets (sent strictly via `x-goog-api-key` header) | Browser / URLs / Git / Logs |
| `APPLINK_RELAY_URL`, `RELAY_SHARED_SECRET` | Cloudflare Worker Secrets + Render Environment | Browser / Git / Logs |
| `APPLINK_APPLICATION_ID`, `APPLINK_PASSWORD`, `FIXIE_URL` | Render Relay Environment Variables | Browser / Worker / Git / Logs |
| `APPLINK_OTP_ENABLED` *(optional, default `false`)* | Cloudflare Worker Secrets / Vars (enables live AppLink OTP endpoints) | Git |
| `BD_SMS_GATEWAY_URL`, `BD_SMS_API_KEY`, `BD_SMS_SENDER_ID` *(optional)* | Cloudflare Worker Secrets (multi-operator fallback for non-Banglalink numbers) | Browser / Git / Logs |
| `SUPABASE_SERVICE_ROLE_KEY` | **NEVER used in user-facing Worker routes** | Browser / Worker / Git |
