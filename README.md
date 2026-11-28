# RentReady AI — AppQuest 2.0

**Team:** The Nerds (4 members — Inter-University Track)  
**Theme / Category:** Theme 4 — Frontier Technologies & Resilient Systems / Category 11: Agentic AI & Autonomous Systems (SDG 8, 9)  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev`  
**Status:** Production-Deployed on Cloudflare Workers • 70/70 Automated Vitest Tests Passing • Security Hardened

---

## Overview

**RentReady AI** is a Bangla-first, AI-assisted rental property operations SaaS for small residential landlords in Bangladesh (2–20 units). It replaces paper *khatas* and unstructured bKash screenshots with:

- **Deterministic Financial Ledger (PostgreSQL):** Integer minor units (`paisa`), full & partial payment allocations, immutable reversals, DB-computed outstanding balances, composite cross-tenant foreign keys (5 sequential SQL migrations), 100% RLS isolation across all 19 tables, and append-only audit trails.
- **Safe Bangla/Banglish Voice Copilot:** Browser audio capture → magic-byte validation → Google Gemini Native Multimodal Audio ASR with domain-aware landlord vocabulary hints (in-memory only, zero raw audio stored) → editable Bangla transcript (with direct text fallback) → pinned Google Gemini structured JSON extraction (`x-goog-api-key` header) with `use_full_due` DB-derived balance resolution → Zod v4 validation → deterministic entity resolution → **explicit human confirmation** before any write or SMS.
- **Live Banglalink AppLink SMS Integration (`APP_019181`):** Confirmed payment receipts and rent reminders sent via `https://api.applink.com.bd/sms/send` through an HMAC-SHA256 + nonce replay-protected Dockerized Node 22 / Hono relay (deployed on Render Singapore with automated 10-minute Cloudflare Worker Cron keep-warm, or a DigitalOcean Static-IPv4 droplet behind Caddy HTTPS), with strict `statusCode === "S1000"` parsing and `requestId` audit logging.

---

## Documentation

- **Deployment Runbook:** [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)
- **Security Operations & Incident Response:** [`docs/SECURITY_OPERATIONS.md`](./docs/SECURITY_OPERATIONS.md)
- **Official 8-Page Proposal HTML (Print-to-PDF):** [`docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html`](./docs/submission/RentReady-AI-AppQuest-2.0-Proposal.html)
- **Architecture & Planning Specs:** [`docs/planning/`](./docs/planning/) (`01-product-vision.md` through `21-source-register.md`)

---

## AI Tools & Open-Source Disclosure (AppQuest 2.0 Compliance)

In accordance with AppQuest 2.0 Rules & Regulations (Delegate Booklet p. 11, 15, 18), Team **The Nerds** explicitly discloses the use of the following AI tools and open-source technologies:

- **AI Development Assistants:** Google Antigravity and OpenCode CLI.
- **Runtime AI / ASR Services:** Google Gemini API (`gemini-3.5-flash-lite` primary with pinned failover to `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, and `gemini-3.8-flash`, plus deterministic rent-payment fallback on transient 5xx) for in-memory Bangla/Banglish speech transcription and strict Zod-validated JSON intent extraction.
- **Telco & Open-Source Stack:** Banglalink AppLink SMS API (guided by `hSenidMobileCPaaS/Applink-as-a-Skill`), React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons, Hono, Cloudflare Workers (with Static Assets & Cron Triggers), Supabase (PostgreSQL + Auth + RLS), Zod v4, Vitest.
