# 08 — System Architecture (Deployed Modular Monolith)

**Last Updated:** 2026-11-29  
**Live Production URL:** `https://rentready-ai.thenerds.workers.dev`  
**Live Relay URL:** `https://rentready-applink-relay.onrender.com`  
**Epistemic Legend:** `[Official requirement]` | `[Verified technical fact]` | `[Recommendation]` | `[Assumption]` | `[Unknown]` | `[Unverified]`

---

## 1. Live Production Architecture Diagram

```mermaid
flowchart LR
    User["Landlord (Mobile / Desktop Browser)\nReact 19 + Vite 6 + Tailwind v4\nBangla / English SPA (WCAG 2.2 AA)"]

    subgraph Cloudflare["Cloudflare Workers (rentready-ai.thenerds.workers.dev)"]
        Assets["Workers Static Assets\n(Code-Split SPA + Security Headers)"]
        API["Hono REST API (apps/api)\nCRUD, Ledger, Deposits, Receipts, Reports, PDPA Export, Voice, SMS"]
        Cron["10-Min Cron Trigger\n(Relay Keep-Warm)"]
    end

    subgraph Supabase["Supabase PostgreSQL + Auth (100% RLS)"]
        Auth["Supabase Auth (JWT)"]
        PG["PostgreSQL (5 Migrations, 19 Tables)\nBIGINT *_paisa + Composite FKs + 3 Atomic RPCs"]
    end

    subgraph AI["Google Gemini API (x-goog-api-key Header)"]
        Gemini["gemini-3.5-flash-lite\n(+ 3.1-flash-lite / flash-lite-latest / 3.8-flash)\nVocab-Hinted Bangla ASR + Zod JSON Extraction"]
    end

    subgraph Telco["Fixed-IP Telco Egress ($0/mo)"]
        Relay["Render Free Docker Relay\n(Node 22 + Hono + HMAC + Nonce)"]
        Fixie["Fixie Free Static-IP Proxy\n52.87.82.133 / 52.5.155.132"]
        AppLink["Banglalink AppLink SMS API\nhttps://api.applink.com.bd/sms/send\n(APP_019181)"]
    end

    User -->|HTTPS| Assets
    User -->|HTTPS + Supabase JWT| API
    User -->|Auth Login / Signup| Auth
    API -->|Forward User JWT (RLS)| PG
    API -->|In-Memory Audio / Transcript| Gemini
    API -->|HMAC-SHA256 + Nonce POST| Relay
    Cron -->|GET /health| Relay
    Relay -->|ProxyAgent (FIXIE_URL)| Fixie
    Fixie -->|Whitelisted Single IPv4 POST| AppLink
```

---

## 2. Actual Repository Layout (Verified)

```text
RentReady AI/
├── AGENTS.md                           # Non-negotiable engineering & safety invariants
├── render.yaml                         # Render Free Docker blueprint for AppLink relay
├── scripts/
│   ├── seed-demo.mjs                   # Synthetic AppQuest test data seeder
│   └── test-applink-relay.mjs          # Manual live AppLink relay smoke test
├── apps/
│   ├── web/                            # React 19 + TypeScript + Vite 6 + Tailwind v4 SPA
│   │   ├── public/_headers             # CSP, HSTS, X-Frame-Options, Permissions-Policy
│   │   └── src/
│   │       ├── components/ui/          # Button, Card, Input, Modal, Badge, Tabs, States
│   │       ├── features/
│   │       │   ├── auth/               # AuthScreen (signup/signin/password recovery)
│   │       │   ├── dashboard/          # DB-computed KPIs, overdue quick actions, Hero Voice
│   │       │   ├── finance/            # FinanceView (Bills, Payments, Deposits, Expenses, Owner Report),
│   │       │   │                       # ReceiptModal, ReconciliationModal, OwnerReportView, receiptExport
│   │       │   ├── properties/         # PropertiesView (create/edit/archive properties & units)
│   │       │   ├── tenants/            # TenantsView (create/edit/deactivate tenants & lease move-out)
│   │       │   ├── maintenance/        # MaintenanceView (tickets, status, notes timeline, linked expenses)
│   │       │   ├── notifications/      # SmsModal, LogsView (SMS Delivery, Voice History & Audit Trail)
│   │       │   ├── settings/           # ProfileSettingsModal (Owner Name, Phone, Language & PDPA Export)
│   │       │   ├── legal/              # Bilingual Privacy, Terms & Cookie Policies
│   │       │   └── voice/              # HeroVoiceLauncher, VoiceConfirmationCard, VoiceAnswerCard
│   │       └── lib/                    # api, format, friendlyError, i18n (bn/en), supabase
│   └── api/                            # Cloudflare Worker (Hono) + Workers Static Assets
│       ├── wrangler.jsonc
│       └── src/
│           ├── lib/                    # hmac (Web Crypto), security (headers, CORS, rate-limit, magic bytes), supabase
│           ├── modules/
│           │   ├── finance/            # reconciliation.ts (duplicate/mismatch + monthly report engine)
│           │   ├── notifications/      # applink.ts (HMAC dispatch + SMS builders)
│           │   └── voice/              # asr.ts (GeminiAudioAsrProvider), extractor.ts, resolver.ts
│           └── routes/                 # domain.ts (profile, CRUD, deposits, receipts, reports, maintenance notes,
│                                       # PDPA export, audit), voice.ts (transcribe, interpret, actions history, confirm/reject)
├── packages/shared/                    # Shared Zod v4 schemas, action contracts, BigInt paisa <-> BDT, Asia/Dhaka dates
├── services/applink-relay/             # Dockerized Node 22 / Hono HMAC + Fixie proxy relay + install-vm.sh
├── supabase/migrations/                # 5 sequential migrations (001 through 005)
└── docs/                               # DEPLOYMENT.md, SECURITY_OPERATIONS.md, planning/, submission/
```

---

## 3. Core Architectural Invariants (Enforced in Code & 80/80 Tests)

1. **Single Source of Truth:** Supabase PostgreSQL holds all operational, financial, deposit, maintenance-note, voice-audit, and notification records; zero floats anywhere (`BIGINT *_paisa`).
2. **User-Scoped DB Execution:** `apps/api` validates and forwards the caller's Supabase JWT so PostgreSQL RLS (`landlord_id = auth.uid()`) enforces isolation across all 19 tables (including PDPA `GET /api/account/export`) — zero `service_role` usage in user routes.
3. **Immutable Financial Operations:** Payments use counter-row reversals, expenses use soft-void (`PATCH /api/expenses/:id/void`), properties/tenants use soft-archive/deactivate, and every mutation appends an `audit_logs` record.
4. **Zero-Trust Voice AI Pipeline:** Gemini proposes typed JSON only; `apps/api` validates via Zod v4, resolves entities deterministically (returning `needs_clarification` on multiple or close matches, including disambiguated payment history and reminders), checks duplicates/mismatches, requires explicit confirmation, and exposes full history via `GET /api/voice/actions`.
5. **Isolated Fixed-IP Telco Egress:** Only `services/applink-relay` holds `APPLINK_APPLICATION_ID`, `APPLINK_PASSWORD`, and `FIXIE_URL`, enforces HMAC-SHA256 + single-use nonce + `<=60s` replay protection, restricts upstream strictly to `https://api.applink.com.bd/sms/send`, and checks `body.statusCode === "S1000"`.
6. **Bangladesh Timezone Discipline:** All timestamps stored as UTC `TIMESTAMPTZ`; billing months (`YYYY-MM-01`), report periods, receipts, and UI dates formatted in `Asia/Dhaka` (`UTC+06:00`).
