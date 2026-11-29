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
| **M2: Database Schema, RPCs & RLS** | 6 sequential SQL migrations (21 tables including `otp_verifications` & `media_attachments`, composite FKs, `security_invoker` views, 3 atomic RPCs, 100% RLS) | **100% Done** | Applied on Supabase Cloud + verified by migration hygiene tests. |
| **M3: Auth, Profile, OTP, PDPA & Full Entity Lifecycle** | Supabase Auth, Owner Profile Settings (`GET/PATCH /api/profile`), **Banglalink AppLink OTP Verification UI/API** (feature-gated `APPLINK_OTP_ENABLED`), **PDPA Self-Service Data Export (`GET /api/account/export`) & Account Closure (`POST /api/account/request-closure`)**, full edit/archive CRUD for Properties/Units/Tenants + **Lease Move-Out (`PATCH /api/tenancies/:id/end`)** | **100% Done** | All APIs, UI, schemas & 401/hygiene tests verified live. |
| **M4: Immutable Ledger, Deposits, Receipts, Reports & Overdue Queue** | Obligations + **Utility Charges**, Full/Partial Payments, Reversals, **Security Deposits (`GET/POST/PATCH /api/deposits`)**, **Expense Soft-Void (`PATCH /api/expenses/:id/void`)**, **Digital Receipts**, **Duplicate/Mismatch Reconciliation**, **Monthly Owner Reports + 12-Month Annual Income & Tax Pack (PDF/CSV)**, **Safe Overdue Reminder Queue (`GET /api/notifications/reminder-queue`)**, **Maintenance Notes Timeline + Linked Repair Costs**, Dashboard, Audit Log | **100% Done** | All routes & UI deployed and verified by **84/84 Vitest tests**. |
| **M5: Live AppLink Relay (SMS + OTP) & Multi-Op Router** | Render Free Docker + Fixie Free Static-IP Proxy + 10-min Cron keep-warm + HMAC/nonce + `/relay/applink/sms/send` & `/relay/applink/otp/{request,verify}` + `S1000` logs + optional **Multi-Operator BD SMS Router** + WhatsApp fallback | **95% Done** | Live Fixie tunnel hit `api.applink.com.bd` (`requestId: 1112919090030837`); awaiting IP whitelist confirmation for live `S1000` handset test. |
| **M6: Bangla Voice ASR, Safe AI Copilot, Voice History & TTS** | Google Gemini `3.5-flash-lite` (+ 3 live 3.x fallbacks), vocab-hinted ASR, close-match disambiguation (`4K→4A`), `use_full_due`, disambiguated payment history/reminders, pre-confirmation duplicate/mismatch warnings, hardened `MediaRecorder`, **Voice History (`GET /api/voice/actions`)**, **Bangla/English Web Speech TTS Readout (`VoiceAnswerCard`)**, **PII-scrubbed Telemetry** | **100% Done** | QA `TC-003`–`TC-006` fixed & verified live against Gemini API. |
| **M7: Prod Deploy, Security Audit & Demo Video** | Cloudflare Workers deploy (`rentready-ai.thenerds.workers.dev`, bundle `index-yyY_oyrn.js`), WCAG 2.2 AA & security audit (`0` vulns, **84/84** tests, **22/22** live probes), **≤ 2-min English Demo Video** | **85% Done** | Live app (`437404f`) & security audit complete. **Next: Record ≤ 2-minute English demo video.** |
| **M8: 8-Page Proposal PDF & Portal Submit** | Synced 8-page English Proposal HTML + PDF, AI disclosure, public GitHub, official portal submission before 30 Nov 11:59 PM BST | **92% Done** | Updated HTML & 8-page PDF synced to all 84/84 features. **Next: Fill team names/university, live `S1000` screenshot & video link, submit before 30 Nov 6:00 PM BST.** |

---

## 2. Post-Submission Roadmap

- **Release B — Official Enhancement Sprint (6–16 Dec 2026, if shortlisted on 5 Dec):** Apply jury feedback, flip `APPLINK_OTP_ENABLED=true` once `APP_019181` moves to Active Production live APIs by 16 Dec, connect private `property-media` uploads for receipts/maintenance photos (`media_attachments` table ready), and add Playwright E2E suite.
- **Release C — Small Customer Pilot (Jan–Feb 2027):** 5–10 Dhaka landlords, Supabase Pro (\$25/mo + daily backups), dedicated VPS relay (`install-vm.sh`), activate `BD_SMS_GATEWAY_URL` multi-operator aggregator for GP/Robi/Teletalk, Caretaker RBAC.
- **Release D — Commercial Expansion (Q2 2027+):** Paid SaaS tiers (bKash/Nagad billing), Tenant self-service portal.
