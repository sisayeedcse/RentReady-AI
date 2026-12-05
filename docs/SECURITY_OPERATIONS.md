# RentReady AI — Security Operations, Monitoring & Incident Response

**Last Updated:** 2026-12-05 *(11 SQL Migrations • 25/25 RLS Tables • 108/108 Vitest Tests • 0 Vulnerabilities)*

---

## 1. Current Monitoring & Logging Posture (Honest Live Status)

| Control | Current Code & Live Status | Operator Activation for Commercial Pilot |
| :--- | :--- | :--- |
| **Structured JSON Security Logs** | Implemented in `apps/api` (`logSecurityEvent`) and `services/applink-relay` (`logRelayEvent`) with secret redaction, proxy token redaction, and newline sanitization. | View in Cloudflare Workers Observability (`wrangler.jsonc` has `observability.enabled = true`) and Render Service Logs. |
| **Append-Only Audit Trail & Voice History** | Implemented in PostgreSQL (`audit_logs` with `SELECT`/`INSERT` only RLS and `actor_user_id = auth.uid()`). Captures profile updates, property/unit/tenant edits & archival, lease move-outs, utility adjustments, payments, reversals, expense soft-voids, security deposits, maintenance notes, PDPA exports & account closure requests, OTP verification events, voice actions (`GET /api/voice/actions`), and SMS dispatches. | Review periodically in Supabase Dashboard or RentReady **SMS & Audit** (SMS, Voice History, and Audit tabs). |
| **Zero Plaintext OTP & PDPA-Safe Hashed NID** | `otp_verifications` (Migration 006) stores zero plaintext OTP codes (`APPLINK_OTP_ENABLED=true` live, verified `S1000`). NID verification (Migration 009) stores ONLY an irreversible salted SHA-256 `nid_hash` + `nid_last4` — zero raw NID numbers or ID photos stored. | Optional upgrade to official Bangladesh EC NID API once commercial entity license is issued. |
| **Tamper-Proof Paid Billing & Boost Queues** | Migrations 010 & 011 revoke self-service paid upgrades, lock 30-day Free Pro Trial to 1-time per account (`trial_used_at`), and isolate `subscription_payment_requests` + `listing_boost_requests` with `SELECT`/`INSERT`-only landlord RLS and server-side pricing (`PLAN_CATALOG` / `BOOST_CATALOG`). Only `super_admin` RPCs can approve renewals or feature listings. | Review queues live inside **Admin Ops** (zero `service_role`). |
| **PDPA 2026 Self-Service Data Export & Account Closure** | Implemented via `GET /api/account/export` and `POST /api/account/request-closure` (requiring exact `"CLOSE MY ACCOUNT"` phrase; strictly RLS-scoped caller JWT, zero `service_role`, preserving immutable financial ledger integrity). | Verify operator legal contact email in `LegalPages.tsx` before commercial launch. |
| **Per-Isolate Rate Limiting** | Implemented in `apps/api` (general, voice transcribe/interpret/confirm, SMS, OTP, and public marketplace discovery/lease requests) and `services/applink-relay` (60 req/min sliding window). | **Required for multi-POP scale:** Add Cloudflare Dashboard WAF Rate Limiting rules on `/api/voice/*`, `/api/auth/otp/*`, and `/api/notifications/send`. |
| **XSS, CSV Formula Injection & Crash Safety** | Printable receipts, Monthly Owner Reports, and Annual Tax Packs strictly HTML-escape all user fields (`escapeHtml`); exported CSV files neutralize leading `=`, `+`, `-`, `@` formula characters; bilingual React `ErrorBoundary` prevents white-screen crashes without leaking tokens. | Verified continuously by Vitest security suites (**108/108** tests, **0 audit vulns**). |
| **PII-Scrubbed Client Telemetry** | Client telemetry module (`apps/web/src/lib/telemetry.ts`) automatically strips emails, BD phone numbers, and tokens before forwarding any error payload. | Attach a live Sentry / error-tracking endpoint DSN when onboarding paying landlords. |
| **Automated Uptime, Relay Warm-Up & DB Heartbeat** | Health endpoints live (`GET /api/health`, `GET /health` on Render relay, Docker `HEALTHCHECK`) + 10-minute Cloudflare Worker Cron keep-warm + 6-hour `ping_db_health()` anti-pause DB heartbeat. | Add external uptime alerting (e.g., UptimeRobot / Cloudflare Health Checks) for commercial SLA. |

---

## 2. Events Logged (Without Leaking Secrets, OTP Codes, Tokens, or Passwords)

- `auth_missing_bearer`, `auth_malformed_bearer`, `auth_invalid_session` (failed/invalid JWT checks)
- `cors_origin_rejected` (untrusted cross-origin preflight or mutating request — HTTP 403)
- `rate_limit_exceeded` / `relay_rate_limited` (HTTP 429 violations)
- `invalid_audio_upload_rejected` (MIME/magic-byte failure on `/api/voice/transcribe`)
- `voice_action_invalid_state_confirm`, `voice_entity_tampering_blocked` (state-machine or candidate-list bypass attempts)
- `relay_auth_failed`, `relay_replay_rejected` (invalid HMAC, expired timestamp >60s, or replayed nonce)
- `sms_dispatch_completed`, `applink_sms_dispatched`, `applink_otp_dispatched` (sanitized `statusCode` & `requestId` only)
- `db_operation_failed`, `unhandled_api_error`, `relay_unhandled_error` (correlated via `X-Request-Id`)

---

## 3. Incident Response Procedure (Credential Compromise or Data Breach)

### Step 1: Contain Immediately (0–15 Minutes)
1. **If `GEMINI_API_KEY` is leaked:** Revoke immediately in Google AI Studio, generate a new key, and run `npx wrangler secret put GEMINI_API_KEY`.
2. **If `FIXIE_URL` token is leaked:** Regenerate credentials in the Fixie dashboard (static outbound IPs remain unchanged), update `FIXIE_URL` in Render Environment, and redeploy.
3. **If `RELAY_SHARED_SECRET` is leaked:** Generate a fresh 32-byte hex secret (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`), update Render Environment (`RELAY_SHARED_SECRET`), and run `npx wrangler secret put RELAY_SHARED_SECRET`.
4. **If `APPLINK_PASSWORD` or `BD_SMS_API_KEY` is leaked:** Rotate credentials with the provider, update Render / Worker secrets, and redeploy.
5. **If a Landlord Account is Compromised:** Revoke active sessions in Supabase Dashboard (**Authentication → Users**), force a password reset, and inspect `audit_logs`, `payments`, `deposits`, and `notifications` (correct unauthorized payments via immutable reversals and expenses via soft-void — never hard-delete).
6. **If Database Access is Suspected:** Rotate Supabase database password and API keys in Supabase Project Settings, inspect Postgres & Auth logs, and verify all **25 tables** still have RLS enabled.

### Step 2: Investigate & Preserve Evidence (15 Minutes – 4 Hours)
- Correlate `X-Request-Id` values across Cloudflare Workers logs, Supabase Postgres/Auth logs, `audit_logs`, Render relay logs, and Fixie proxy request history.
- Determine scope: which landlord accounts, tenant phone numbers, or financial records were accessed or modified.

### Step 3: Notify & Remediate (Bangladesh Legal Context)
- Under Bangladesh's **Personal Data Protection Act, 2026 (PDPA)** (Act No. 63 of 2026) and **Cyber Security Act, 2026**, assess whether a personal data breach poses significant harm to affected data subjects and follow applicable notification obligations to relevant authorities (e.g., BGD e-GOV CIRT / designated authority) and affected landlords/users. Consult qualified Bangladeshi legal counsel for formal notification timelines.
- Patch root cause, add regression security tests, and document a post-incident review.

---

## 4. Database Backup & Recovery Procedure

- **Automated Nightly Backups (Live Today — `.github/workflows/daily-backup.yml`):** Runs automatically every night at **02:00 AM BST (`20:00 UTC`)** (and on manual `workflow_dispatch`), dumping compressed `schema.sql.gz` + `data.sql.gz` via Supabase CLI and archiving them for 30 days in GitHub Actions. Landlords can also export their own full RLS-scoped JSON snapshot anytime via **Profile Settings → Download My Data (PDPA Export)** (`GET /api/account/export`).
- **Restore Command:** `gunzip schema.sql.gz data.sql.gz && psql "$SUPABASE_DIRECT_DB_URL" -f schema.sql && psql "$SUPABASE_DIRECT_DB_URL" -f data.sql`.
- **Commercial Scale:** Upgrade to **Supabase Pro** for managed Point-in-Time Recovery (PITR) once monthly revenue exceeds infrastructure cost.
