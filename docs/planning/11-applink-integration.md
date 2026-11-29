# 11 — Banglalink AppLink Integration (SMS + OTP Relay & Multi-Operator Router)

**Last Updated:** 2026-11-29  
**AppLink Application ID:** `APP_019181` *(Approved for AppQuest 2.0 Testing)*  
**Live Relay URL:** `https://rentready-applink-relay.onrender.com`  
**Whitelisted Static Outbound IPv4s (Fixie):** `52.87.82.133`, `52.5.155.132`

---

## 1. Verified AppLink APIs Implemented (`hSenidMobileCPaaS/Applink-as-a-Skill`)

| AppLink API | Upstream Endpoint | Relay Endpoint | Status |
| :--- | :--- | :--- | :--- |
| **SMS MT API** | `POST https://api.applink.com.bd/sms/send` | `POST /relay/applink/sms/send` | **Live in MVP (Release A)** — receipts, reminders & Safe Overdue Reminder Queue |
| **OTP Request API** | `POST https://api.applink.com.bd/otp/request` | `POST /relay/applink/otp/request` | **Implemented & Tested** (feature-gated by `APPLINK_OTP_ENABLED`; Banglalink `+88019`/`+88014` enforced; zero plaintext OTP stored in `otp_verifications`) |
| **OTP Verify API** | `POST https://api.applink.com.bd/otp/verify` | `POST /relay/applink/otp/verify` | **Implemented & Tested** (verifies reference + 4–8 digit OTP strictly on `S1000`, stamps `profiles.phone_verified_at`) |

- **Body Credentials:** `applicationId` and `password` passed strictly inside server-side JSON body (never in browser code, never logged or returned in API responses).
- **Strict Response Parsing:** AppLink frequently returns HTTP `200 OK` for logical failures. `services/applink-relay/src/applink.ts` treats SMS & OTP operations as successful **ONLY when `body.statusCode === "S1000"`**, explicitly classifying `E1303` (`ip_not_provisioned`) and `E1313` (`auth_failed`) and logging sanitized `statusCode` + `requestId` into `notification_logs`.
- **Multi-Operator BD SMS Router (`apps/api/src/modules/notifications/router.ts`):** Routes Banglalink subscribers (`+88019`/`+88014`) via Banglalink AppLink, supports optional BTRC-compliant multi-operator BD SMS gateway (`BD_SMS_GATEWAY_URL`, `BD_SMS_API_KEY`, `BD_SMS_SENDER_ID`) for GP/Robi/Airtel/Teletalk in Release C, and provides instant **1-tap WhatsApp (`wa.me`)** & **Copy Text** fallbacks today.
- **Test-Data Compliance (Booklet p. 17):** Build-phase verification uses whitelisted test numbers only; automated CI tests mock AppLink and never fire live SMS/OTP.

---

## 2. How We Solved the Static-IPv4 Blocker (`E1303`) at \$0/Month

1. **The Constraint:** Cloudflare Workers use rotating Anycast IPs, and Render Free uses shared `/24` outbound ranges (which AppLink rejects because AppLink requires individual single IPv4 addresses).
2. **Live \$0 Solution (`Render Free Docker + Fixie Free Static-IP Proxy`):**
   - `apps/api` signs every confirmed SMS/OTP payload with Web Crypto **HMAC-SHA256** over `{timestampSec}.{nonce}.{rawBody}` and enforces HTTPS (`INSECURE_RELAY_URL` rejects non-HTTPS remote relays).
   - A Cloudflare Worker **10-minute Cron trigger** (`*/10 * * * *`) pings `GET /health` on Render so the free container stays warm.
   - `services/applink-relay` (non-root Dockerized Node 22 + Hono) verifies HMAC using `crypto.timingSafeEqual`, rejects timestamps `> 60s` old and replayed nonces, restricts upstream strictly to hardcoded `api.applink.com.bd` SMS & OTP URLs (zero SSRF risk), and routes outbound HTTPS via `undici` `ProxyAgent` (`FIXIE_URL`) through Fixie's **2 fixed single IPv4 addresses (`52.87.82.133`, `52.5.155.132`)** — verified live with `api.applink.com.bd` returning a live `requestId` (`1112919090030837`) with zero auth or network errors.
3. **Commercial Scaling Path (Release C):** For >500 SMS/month, the exact same `services/applink-relay` package deploys onto a dedicated Static-IPv4 VPS behind Caddy automatic HTTPS using `services/applink-relay/scripts/install-vm.sh`.
