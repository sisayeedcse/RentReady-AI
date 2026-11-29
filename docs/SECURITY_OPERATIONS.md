# RentReady AI — Security Operations, Monitoring & Incident Response

**Last Updated:** 2026-11-29

---

## 1. Current Monitoring & Logging Posture (Honest Live Status)

| Control | Current Code & Live Status | Operator Activation for Commercial Pilot |
| :--- | :--- | :--- |
| **Structured JSON Security Logs** | Implemented in `apps/api` (`logSecurityEvent`) and `services/applink-relay` (`logRelayEvent`) with secret redaction, proxy token redaction, and newline sanitization. | View in Cloudflare Workers Observability (`wrangler.jsonc` has `observability.enabled = true`) and Render Service Logs. |
| **Append-Only Audit Trail & Voice History** | Implemented in PostgreSQL (`audit_logs` with `SELECT`/`INSERT` only RLS and `actor_user_id = auth.uid()`). Captures profile updates, property/unit/tenant edits & archival, lease move-outs, utility adjustments, payments, reversals, expense soft-voids, security deposits, maintenance notes, PDPA data exports, voice actions (`GET /api/voice/actions`), and SMS dispatches. | Review periodically in Supabase Dashboard or RentReady **SMS & Audit** (SMS, Voice History, and Audit tabs). |
| **PDPA 2026 Self-Service Data Export** | Implemented via `GET /api/account/export` (strictly RLS-scoped caller JWT, zero `service_role`, audited with `action: "export_account_data"`) accessible inside **Owner Profile & Settings**. | Verify legal contact email in `LegalPages.tsx` before commercial launch. |
| **Per-Isolate Rate Limiting** | Implemented in `apps/api` (general, voice transcribe/interpret/confirm, SMS) and `services/applink-relay` (60 req/min sliding window). | **Required for multi-POP scale:** Add Cloudflare Dashboard WAF Rate Limiting rules on `/api/voice/*` and `/api/notifications/send`. |
| **XSS & CSV Formula Injection Protection** | Printable receipts & Owner Reports strictly HTML-escape all user fields (`escapeHtml`); exported Owner Report CSV neutralizes leading `=`, `+`, `-`, `@` formula characters. | Verified continuously by Vitest security suites (**80/80** tests). |
| **External Error Tracking / Alerting** | **Not yet configured** (no live Sentry DSN or webhook active). | Configure Cloudflare Logpush / Sentry with PII scrubbing before onboarding paying landlords. |
| **Automated Uptime & Relay Warm-Up** | Health endpoints live (`GET /api/health`, `GET /health` on Render relay, Docker `HEALTHCHECK`) + 10-minute Cloudflare Worker Cron keep-warm. | Add external uptime alerting (e.g., UptimeRobot / Cloudflare Health Checks) for commercial SLA. |

---

## 2. Events Logged (Without Leaking Secrets, Tokens, or Passwords)

- `auth_missing_bearer`, `auth_malformed_bearer`, `auth_invalid_session` (failed/invalid JWT checks)
- `cors_origin_rejected` (untrusted cross-origin preflight or mutating request — HTTP 403)
- `rate_limit_exceeded` / `relay_rate_limited` (HTTP 429 violations)
- `invalid_audio_upload_rejected` (MIME/magic-byte failure on `/api/voice/transcribe`)
- `voice_action_invalid_state_confirm`, `voice_entity_tampering_blocked` (state-machine or candidate-list bypass attempts)
- `relay_auth_failed`, `relay_replay_rejected` (invalid HMAC, expired timestamp >60s, or replayed nonce)
- `sms_dispatch_completed`, `applink_sms_dispatched` (sanitized `statusCode` & `requestId` only)
- `db_operation_failed`, `unhandled_api_error`, `relay_unhandled_error` (correlated via `X-Request-Id`)

---

## 3. Incident Response Procedure (Credential Compromise or Data Breach)

### Step 1: Contain Immediately (0–15 Minutes)
1. **If `GEMINI_API_KEY` is leaked:** Revoke immediately in Google AI Studio, generate a new key, and run `npx wrangler secret put GEMINI_API_KEY`.
2. **If `FIXIE_URL` token is leaked:** Regenerate credentials in the Fixie dashboard (static outbound IPs remain unchanged), update `FIXIE_URL` in Render Environment, and redeploy.
3. **If `RELAY_SHARED_SECRET` is leaked:** Generate a fresh 32-byte hex secret (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`), update Render Environment (`RELAY_SHARED_SECRET`), and run `npx wrangler secret put RELAY_SHARED_SECRET`.
4. **If `APPLINK_PASSWORD` is leaked:** Rotate credentials in `user.applink.com.bd`, update `APPLINK_PASSWORD` in Render Environment, and redeploy.
5. **If a Landlord Account is Compromised:** Revoke active sessions in Supabase Dashboard (**Authentication → Users**), force a password reset, and inspect `audit_logs`, `payments`, `deposits`, and `notifications` (correct unauthorized payments via immutable reversals and expenses via soft-void — never hard-delete).
6. **If Database Access is Suspected:** Rotate Supabase database password and API keys in Supabase Project Settings, inspect Postgres & Auth logs, and verify all 19 tables still have RLS enabled.

### Step 2: Investigate & Preserve Evidence (15 Minutes – 4 Hours)
- Correlate `X-Request-Id` values across Cloudflare Workers logs, Supabase Postgres/Auth logs, `audit_logs`, Render relay logs, and Fixie proxy request history.
- Determine scope: which landlord accounts, tenant phone numbers, or financial records were accessed or modified.

### Step 3: Notify & Remediate (Bangladesh Legal Context)
- Under Bangladesh's **Personal Data Protection Act, 2026 (PDPA)** (Act No. 63 of 2026) and **Cyber Security Act, 2026**, assess whether a personal data breach poses significant harm to affected data subjects and follow applicable notification obligations to relevant authorities (e.g., BGD e-GOV CIRT / designated authority) and affected landlords/users. Consult qualified Bangladeshi legal counsel for formal notification timelines.
- Patch root cause, add regression security tests, and document a post-incident review.

---

## 4. Database Backup & Recovery Procedure

- **Hackathon / Free Tier:** Take manual `pg_dump` backups before schema upgrades or live demos; landlords can also export their own full RLS-scoped JSON snapshot anytime via **Owner Profile & Settings → Download My Data (PDPA Export)** (`GET /api/account/export`).
- **Commercial Pilot (Release C):** Upgrade to **Supabase Pro** for automated daily backups + Point-in-Time Recovery (PITR), and verify at least one test restore into a separate staging project before onboarding paying landlords.
