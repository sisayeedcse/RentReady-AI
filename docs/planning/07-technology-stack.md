# 07 — Technology Stack (As Deployed Live in Production)

**Last Updated:** 2026-11-29  
**Live Stack Cost:** **\$0.00 / month** (zero credit card required)  
**Epistemic Legend:** `[Official requirement]` | `[Verified technical fact]` | `[Recommendation]` | `[Assumption]` | `[Unknown]` | `[Unverified]`

---

## 1. Deployed Stack Summary

| Layer | Live Production Choice | Why Chosen & Verified Benefits |
| :--- | :--- | :--- |
| **Frontend SPA** | **React 19 + TypeScript (strict) + Vite 6 + Tailwind CSS v4 + Lucide Icons** | Code-split mobile-first Bangla/English SPA with Web Speech TTS readout, PII-scrubbed client telemetry, zero SSR hydration overhead, WCAG 2.2 AA accessible, fits cleanly under Workers Static Assets. |
| **Edge API & Hosting** | **Cloudflare Workers + Hono + Workers Static Assets + 10-Min Cron Trigger** | Serves SPA + `/api/*` under one HTTPS origin (`https://rentready-ai.thenerds.workers.dev`), eliminating CORS preflights, with 100K req/day Free tier and automated relay keep-warm. |
| **Database & Auth** | **Supabase (PostgreSQL + Auth + RLS)** | 6 sequential SQL migrations, 21 RLS-protected tables (including `otp_verifications` & `media_attachments`), composite cross-tenant FKs, `BIGINT *_paisa` integer money, `security_invoker` views, and 3 atomic SQL RPCs. |
| **Bangla Voice ASR & AI Intent** | **Unified Google Gemini API (`gemini-3.5-flash-lite` + live 3.x failover)** | Single replaceable provider interface handling BOTH in-memory Bangla/Banglish native audio ASR (with landlord vocabulary hints) AND strict Zod-validated JSON intent extraction (`x-goog-api-key` header) — eliminating OpenRouter's 50 RPD bottleneck while staying \$0/mo. |
| **Static-IP AppLink Relay & Multi-Op Router** | **Render Free Docker (Node 22 + Hono + `undici` `ProxyAgent`) + Fixie Free Static-IP Proxy + BD SMS Router** | Solves Cloudflare Anycast `E1303` at **\$0/mo (no credit card)** by routing HMAC-SHA256 + nonce-authenticated AppLink SMS & OTP calls through 2 fixed single IPv4 addresses (`52.87.82.133`, `52.5.155.132`), plus optional multi-operator BD SMS gateway routing (`BD_SMS_GATEWAY_URL`) for non-Banglalink numbers. Portable to a dedicated VPS (`services/applink-relay/scripts/install-vm.sh`) for commercial scale. |
| **Validation & Shared Logic** | **Zod v4 + `@rentready/shared` (`BigInt` paisa math, `Asia/Dhaka` dates)** | Single source of truth for schemas, money math, BD phone normalization, and voice action contracts across API and SPA. |
| **Testing & CI** | **Vitest 4 + GitHub Actions CI (`.github/workflows/ci.yml`)** | **84/84 automated tests passing** (`shared` 27, `applink-relay` 10, `api` 34, `web` 13), strict `tsc --noEmit`, Vite build, and `pnpm audit --prod` (0 vulnerabilities). |

---

## 2. Key Architectural Evolution From Initial Draft

1. **Unified Google Gemini API (Replaced Groq Whisper + OpenRouter 50 RPD):** Early planning evaluated Groq Whisper + OpenRouter Free, which introduced two vendor keys and a strict 50 RPD free ceiling. Consolidating on Google Gemini Native Multimodal Audio + JSON Extraction (`gemini-3.5-flash-lite` with automatic failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, and `gemini-3.8-flash`, plus a safe deterministic 5xx fallback) improved Banglish accuracy via landlord-scoped vocabulary hints while keeping our replaceable `SpeechToTextProvider` interface intact.
2. **Render Free + Fixie Free Static-IP Proxy (Replaced Card-Gated OCI / GCP / \$4 VPS for Hackathon):** Because AppLink strictly requires individual static IPv4 addresses (rejecting `/24` ranges) and major cloud VPS free tiers require international card/prepayment verification, routing our Dockerized Render relay through Fixie Free's 2 static IPv4 addresses (`52.87.82.133`, `52.5.155.132`) achieved a verified **\$0/mo** telco egress tunnel without weakening HMAC/nonce security. At commercial pilot scale (Release C), the same container deploys via `services/applink-relay/scripts/install-vm.sh` onto a dedicated Static-IPv4 VPS behind Caddy HTTPS.
3. **Zero-Dependency Client-Side PDF/CSV Exports:** Digital Rent Receipts (`RR-YYYYMM-XXXXXX`), Monthly Owner Reports, and 12-Month Annual Income & Tax Packs generate XSS-escaped printable A4/A5 HTML/PDF documents and formula-injection-safe UTF-8 BOM CSV files directly in the browser without bloating bundle size or adding vulnerable server-side PDF binaries.
