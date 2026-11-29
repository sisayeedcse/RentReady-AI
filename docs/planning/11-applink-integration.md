# 11 — Banglalink AppLink Integration & Live Static-IP Relay Architecture

**Last Updated:** 2026-11-29  
**AppLink Application ID:** `APP_019181` *(Approved for AppQuest 2.0 Testing)*  
**Live Relay URL:** `https://rentready-applink-relay.onrender.com`  
**Whitelisted Static Outbound IPv4s (Fixie):** `52.87.82.133`, `52.5.155.132`

---

## 1. Verified AppLink API Contract (`hSenidMobileCPaaS/Applink-as-a-Skill`)

- **Endpoint:** `POST https://api.applink.com.bd/sms/send` (`Content-Type: application/json;charset=utf-8`).
- **Body Credentials:** `applicationId` and `password` passed strictly inside the server-side JSON body (never in browser code, never logged or returned in API responses).
- **Strict Response Parsing:** AppLink frequently returns HTTP `200 OK` for logical failures. `services/applink-relay/src/applink.ts` treats a dispatch as successful **ONLY when `body.statusCode === "S1000"`**, explicitly classifying `E1303` (`ip_not_provisioned`) and `E1313` (`auth_failed`) and logging sanitized `statusCode` + `requestId` into `notification_logs`.
- **Operator Scope & Fallbacks:** AppLink natively delivers SMS to Banglalink subscribers (`tel:+88019...` / `tel:+88014...`). RentReady AI displays a clear Banglalink badge and offers instant **1-tap WhatsApp (`wa.me`)** and **Copy Text** fallbacks for non-Banglalink numbers.
- **Test-Data Compliance (Booklet p. 17):** Build-phase verification uses whitelisted test numbers only; automated CI tests mock AppLink and never fire live SMS.

---

## 2. How We Solved the Static-IPv4 Blocker (`E1303`) at \$0/Month

1. **The Constraint:** Cloudflare Workers use rotating Anycast IPs, and Render Free uses shared `/24` outbound ranges (which AppLink rejects because AppLink requires individual single IPv4 addresses).
2. **Live \$0 Solution (`Render Free Docker + Fixie Free Static-IP Proxy`):**
   - `apps/api` signs every confirmed SMS payload with Web Crypto **HMAC-SHA256** over `{timestampSec}.{nonce}.{rawBody}` and enforces HTTPS (`INSECURE_RELAY_URL` rejects non-HTTPS remote relays).
   - A Cloudflare Worker **10-minute Cron trigger** (`*/10 * * * *`) pings `GET /health` on Render so the free container stays warm.
   - `services/applink-relay` (non-root Dockerized Node 22 + Hono) verifies the HMAC signature using `crypto.timingSafeEqual`, rejects timestamps `> 60s` old and replayed nonces, restricts upstream strictly to hardcoded `https://api.applink.com.bd/sms/send` (zero SSRF risk), and routes outbound HTTPS via `undici` `ProxyAgent` (`FIXIE_URL`) through Fixie's **2 fixed single IPv4 addresses (`52.87.82.133`, `52.5.155.132`)** — verified live with `api.applink.com.bd` returning a live `requestId` (`1112919090030837`) with zero auth or network errors.
3. **Commercial Scaling Path (Release C):** For >500 SMS/month, the exact same `services/applink-relay` package deploys onto a dedicated Static-IPv4 VPS (DigitalOcean / Azure / local BDIX VPS) behind Caddy automatic HTTPS using `services/applink-relay/scripts/install-vm.sh`.

---

## 3. Enhancement Sprint Roadmap (6–16 Dec 2026)

- Complete **AppLink Active Production** approval (live APIs) by 16 Dec 2026.
- Add **AppLink OTP API** (`POST /otp/request`, `POST /otp/verify`) for Banglalink landlord verification and high-value payment reversal confirmation.
