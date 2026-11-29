# 14 — Cost Analysis & Zero-Budget Production Stack (USD & BDT)

**Last Updated:** 2026-11-29  
**Exchange Rate Reference:** `1 USD ≈ 125 BDT`  
**Verified Live Hackathon Cost:** **\$0.00 / month (0 BDT — Zero Credit Card Required)**

---

## 1. Live Deployed AppQuest 2.0 Stack (\$0.00 / Month)

| Service | Live Role in RentReady AI | Free Allowance | Card Required? | Live Monthly Cost |
| :--- | :--- | :--- | :---: | :---: |
| **Cloudflare Workers + Static Assets + Cron** | SPA + Hono REST API + 10-min relay warm-up (`rentready-ai.thenerds.workers.dev`) | 100,000 req/day, unlimited static bandwidth | No | **\$0.00 (0 BDT)** |
| **Supabase Free** | PostgreSQL (21 RLS tables, 6 migrations) + Auth | 500 MB DB, 50K MAU, 5 GB egress | No | **\$0.00 (0 BDT)** |
| **Google Gemini API** | Unified Bangla Audio ASR + Structured JSON Extraction (`gemini-3.5-flash-lite` + 3.x failover) | Google AI Studio Free Tier | No | **\$0.00 (0 BDT)** |
| **Render Free (Docker)** | Hardened Node 22 / Hono HMAC Relay (`rentready-applink-relay.onrender.com`) | 750 instance hrs/mo | No | **\$0.00 (0 BDT)** |
| **Fixie Free (`Tricycle`)** | 2 fixed single static outbound IPv4s (`52.87.82.133`, `52.5.155.132`) | 500 req/mo, 100 MB/mo | No | **\$0.00 (0 BDT)** |
| **Banglalink AppLink SMS & OTP** | Confirmed payment receipts, reminders & feature-gated OTP (`APP_019181`) | Free for developers (Banglalink subscribers) | No (Banglalink SIM) | **\$0.00 (0 BDT)** |
| **GitHub Actions CI** | Automated `typecheck`, `84/84` Vitest tests, `build` | Unlimited on public repos | No | **\$0.00 (0 BDT)** |
| **Total Live Hackathon Cost** | **Complete End-to-End Production Stack** | — | **No Card** | **\$0.00 / mo (0 BDT)** |

---

## 2. Scaling Cost Scenarios (Post-Hackathon Commercialization)

### Scenario A: Small Customer Pilot (5–10 Landlords, ~100 Units)
| Item | Monthly Cost (USD) | Monthly Cost (BDT) | Notes |
| :--- | :---: | :---: | :--- |
| **Supabase Pro** *(Mandatory for uptime + daily backups)* | \$25.00 | 3,125 BDT | Eliminates 7-day inactivity pause + enables PITR |
| **Cloudflare Workers Free** | \$0.00 | 0 BDT | Comfortably under 100K req/day |
| **Dedicated Static-IPv4 VPS Relay** *(DO \$4/mo or BDIX VPS)* | \$4.00 | 500 BDT | Replaces Fixie 500-req cap via `install-vm.sh` |
| **Google Gemini API** | \$0.00 – \$2.00 | 0 – 250 BDT | Low-cost pay-as-you-go SLA fallback |
| **Multi-Operator BD SMS (~100 non-BL SMS)** | ~\$0.40 | ~50 BDT | AppLink remains \$0 for Banglalink subscribers |
| **Custom Domain (amortized)** | \$1.00 | 125 BDT | ~\$12/year |
| **Total Monthly Pilot Cost** | **~\$30.40 – \$32.40 / mo** | **~3,800 – 4,050 BDT / mo** | **~380–405 BDT / landlord at 10 landlords** |

### Scenario B: Commercial Scale (~100 Landlords, ~1,000 Units)
| Item | Monthly Cost (USD) | Monthly Cost (BDT) | Notes |
| :--- | :---: | :---: | :--- |
| **Supabase Pro** | \$25.00 | 3,125 BDT | Fits 8 GB DB / 100K MAU |
| **Cloudflare Workers Paid** | \$5.00 | 625 BDT | 10M req/mo |
| **Dedicated Static-IPv4 VPS Relay** | \$6.00 | 750 BDT | With automated backups & Caddy TLS |
| **Google Gemini Paid API (ASR + JSON)** | \$5.00 – \$10.00 | 625 – 1,250 BDT | SLA-grade unified audio + extraction |
| **Local Multi-Operator SMS (~1,800 non-BL SMS)** | ~\$6.50 | ~810 BDT | AppLink \$0 for Banglalink |
| **Domain + Monitoring** | \$1.00 – \$26.00 | 125 – 3,250 BDT | Free or Team Sentry |
| **Total Monthly Scale Cost** | **~\$48.50 – \$78.50 / mo** | **~6,060 – 9,810 BDT / mo** | **~61 – 98 BDT / landlord/month (~74% margin at ৳350 Pro)** |
