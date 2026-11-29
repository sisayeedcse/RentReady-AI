# 16 — Implementation Roadmap & Delivery Status

**Last Updated:** 2026-11-29  
**Hard Deadline:** **30 Nov 2026, 11:59 PM BST**  
**Team:** **The Nerds** (4 members, Inter-University Track)

---

## 1. Release A Execution Status (22 Nov – 30 Nov 2026)

| Milestone | Deliverables | Status | Verification Evidence |
| :--- | :--- | :---: | :--- |
| **M0: Repo, `AGENTS.md` & AppLink** | Git repo, `AGENTS.md`, AppLink `APP_019181` approval, Fixie static-IP setup (`52.87.82.133`, `52.5.155.132`) | **95% Done** | Repo & `APP_019181` live; awaiting AppLink Dev Support confirmation of the 2 single Fixie IPs. |
| **M1: Monorepo & CI Scaffold** | `apps/web`, `apps/api`, `packages/shared`, `services/applink-relay`, GitHub Actions CI | **100% Done** | `pnpm typecheck`, `pnpm test`, `pnpm build` green. |
| **M2: Database Schema, RPCs & RLS** | 5 sequential SQL migrations (19 tables, composite FKs, `security_invoker` views, 3 atomic RPCs, 100% RLS) | **100% Done** | Applied on Supabase Cloud + verified by 7 migration tests. |
| **M3: Auth, Profile, PDPA & Full Entity Lifecycle** | Supabase Auth, Owner Profile Settings (`GET/PATCH /api/profile`), **PDPA Self-Service Data Export (`GET /api/account/export`)**, full edit/archive CRUD for Properties/Units/Tenants + **Lease Move-Out (`PATCH /api/tenancies/:id/end`)** | **100% Done** | All APIs, UI, schemas & 401/hygiene tests verified. |
| **M4: Immutable Ledger, Deposits, Receipts, Reports & Maintenance** | Obligations + **Utility Charges**, Full/Partial Payments, Reversals, **Security Deposits (`GET/POST/PATCH /api/deposits`)**, **Expense Soft-Void (`PATCH /api/expenses/:id/void`)**, **Digital Receipts**, **Duplicate/Mismatch Reconciliation**, **Monthly Owner Reports (PDF/CSV)**, **Maintenance Notes Timeline + Linked Repair Costs**, Dashboard, Audit Log | **100% Done** | All routes & UI built and verified by **80/80 Vitest tests**. |
| **M5: Live AppLink Relay & SMS** | Render Free Docker + Fixie Free Static-IP Proxy + 10-min Cron keep-warm + HMAC/nonce + `S1000` logs + WhatsApp fallback | **95% Done** | Live Fixie tunnel hit `api.applink.com.bd` (`requestId: 1112919090030837`); awaiting IP whitelist confirmation for live `S1000` handset test. |
| **M6: Bangla Voice ASR, Safe AI Copilot & Voice History** | Google Gemini `3.5-flash-lite` (+ 3 live 3.x fallbacks), vocab-hinted ASR, close-match disambiguation (`4K→4A`), `use_full_due`, disambiguated payment history/reminders, pre-confirmation duplicate/mismatch warnings, hardened `MediaRecorder`, **Voice History (`GET /api/voice/actions`)** | **100% Done** | QA `TC-003`–`TC-006` fixed & verified live against Gemini API. |
| **M7: Prod Deploy, Security Audit & Demo Video** | Cloudflare Workers deploy (`rentready-ai.thenerds.workers.dev`), WCAG 2.2 AA & security audit (`0` vulns, `80/80` tests, `17/17` live probes), **≤ 2-min English Demo Video** | **80% Done** | Live app & security audit complete. **Next: Redeploy latest working-tree features + record ≤ 2-minute English demo video.** |
| **M8: 8-Page Proposal PDF & Portal Submit** | Synced 8-page English Proposal HTML + PDF, AI disclosure, public GitHub, official portal submission before 30 Nov 11:59 PM BST | **90% Done** | Updated HTML & 8-page PDF synced to all 80/80 features. **Next: Fill team names/university, live `S1000` screenshot & video link, submit before 30 Nov 6:00 PM BST.** |

---

## 2. Post-Submission Roadmap

- **Release B — Official Enhancement Sprint (6–16 Dec 2026, if shortlisted on 5 Dec):** Apply jury feedback, move `APP_019181` to Active Production live APIs by 16 Dec, add AppLink OTP verification (`POST /otp/request`, `/otp/verify`), and Playwright E2E suite.
- **Release C — Small Customer Pilot (Jan–Feb 2027):** 5–10 Dhaka landlords, Supabase Pro (\$25/mo + daily backups), dedicated VPS relay (`install-vm.sh`), multi-operator BD SMS aggregator fallback, Caretaker RBAC.
- **Release D — Commercial Expansion (Q2 2027+):** Paid SaaS tiers (bKash/Nagad billing), Tenant self-service portal, Bangla TTS.
