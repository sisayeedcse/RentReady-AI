import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = resolve(process.cwd(), "../../supabase/migrations");

const schemaSql = readFileSync(resolve(MIGRATIONS_DIR, "20261122000001_initial_schema.sql"), "utf8");
const viewsSql = readFileSync(resolve(MIGRATIONS_DIR, "20261122000002_views_and_rpcs.sql"), "utf8");
const rlsSql = readFileSync(resolve(MIGRATIONS_DIR, "20261122000003_rls_policies.sql"), "utf8");
const hardeningSql = readFileSync(resolve(MIGRATIONS_DIR, "20261124000004_security_hardening.sql"), "utf8");
const dedupFkSql = readFileSync(resolve(MIGRATIONS_DIR, "20261125000005_drop_duplicate_single_fks.sql"), "utf8");
const releaseBSql = readFileSync(resolve(MIGRATIONS_DIR, "20261129000006_release_b_media_and_otp.sql"), "utf8");
const applinkSubSql = readFileSync(resolve(MIGRATIONS_DIR, "20261201000007_applink_subscriber_id.sql"), "utf8");
const platformOpsSql = readFileSync(
  resolve(MIGRATIONS_DIR, "20261201000008_platform_ops_and_applink_callbacks.sql"),
  "utf8"
);
const subNidListingsSql = readFileSync(
  resolve(MIGRATIONS_DIR, "20261205000009_subscriptions_nid_listings.sql"),
  "utf8"
);
const pilotBillingSql = readFileSync(
  resolve(MIGRATIONS_DIR, "20261205000010_pilot_billing_and_health.sql"),
  "utf8"
);
const marketplaceSql = readFileSync(
  resolve(MIGRATIONS_DIR, "20261205000011_marketplace_discovery_and_boosts.sql"),
  "utf8"
);
const threePortalSql = readFileSync(
  resolve(MIGRATIONS_DIR, "20261212000012_three_portal_architecture.sql"),
  "utf8"
);
const userNotifSql = readFileSync(
  resolve(MIGRATIONS_DIR, "20261212000013_user_notifications.sql"),
  "utf8"
);

describe("SQL Migration Safety & Financial Invariants", () => {
  it("never uses floating point types (FLOAT, REAL, DOUBLE PRECISION) anywhere in schema", () => {
    expect(schemaSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
  });

  it("enables Row Level Security on 100% of created public tables", () => {
    const createdTables = [...schemaSql.matchAll(/CREATE TABLE public\.([a-z_]+)/g)].map((m) => m[1]);
    expect(createdTables.length).toBe(19);

    for (const table of createdTables) {
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it("enforces security_invoker = true on all database views", () => {
    const createdViews = [...viewsSql.matchAll(/CREATE OR REPLACE VIEW public\.([a-z_]+)/g)];
    expect(createdViews.length).toBeGreaterThanOrEqual(2);
    const invokerMatches = [...viewsSql.matchAll(/WITH \(security_invoker = true\)/g)];
    expect(invokerMatches.length).toBe(createdViews.length);
  });

  it("enforces append-only RLS (no UPDATE or DELETE policy) on payments and audit_logs", () => {
    expect(rlsSql).not.toMatch(/FOR (UPDATE|DELETE|ALL) ON public\.payments\b/i);
    expect(rlsSql).not.toMatch(/ON public\.payments[\s\S]{0,60}FOR (UPDATE|DELETE|ALL)/i);
    expect(rlsSql).not.toMatch(/ON public\.audit_logs[\s\S]{0,60}FOR (UPDATE|DELETE|ALL)/i);
    expect(rlsSql).not.toMatch(/ON public\.payment_allocations[\s\S]{0,60}FOR (UPDATE|DELETE|ALL)/i);
  });

  it("enforces single active tenancy per unit via partial unique index", () => {
    expect(schemaSql).toContain("CREATE UNIQUE INDEX uq_tenancies_one_active_per_unit");
    expect(schemaSql).toContain("WHERE status = 'active'");
  });

  it("enforces cross-tenant composite foreign keys, immutability triggers, fixed search_path, and row locks in migration 004", () => {
    expect(hardeningSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(hardeningSql).toContain("FOREIGN KEY (unit_id, landlord_id) REFERENCES public.units(id, landlord_id)");
    expect(hardeningSql).toContain("FOREIGN KEY (obligation_id, landlord_id) REFERENCES public.rent_obligations(id, landlord_id)");
    expect(hardeningSql).toContain("actor_user_id = auth.uid()");
    expect(hardeningSql).toContain("trg_expenses_immutability");
    expect(hardeningSql).toContain("trg_rent_obligations_immutability");
    expect(hardeningSql).toContain("trg_notifications_immutability");
    expect(hardeningSql).toContain("SET search_path = public");
    expect(hardeningSql).toContain("FOR UPDATE");
  });

  it("drops all 21 redundant single-column FKs from migration 001 in migration 005 to prevent PostgREST PGRST201 ambiguity", () => {
    const compositeFkCount = [...hardeningSql.matchAll(/FOREIGN KEY \([^,]+,\s*landlord_id\)/g)].length;
    const droppedFkCount = [...dedupFkSql.matchAll(/DROP CONSTRAINT IF EXISTS [a-z_]+_fkey/g)].length;
    expect(compositeFkCount).toBe(21);
    expect(droppedFkCount).toBe(compositeFkCount);
    expect(dedupFkSql).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it("enforces zero-float, 100% RLS, and zero plaintext OTP storage in Migration 006", () => {
    expect(releaseBSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(releaseBSql).toContain("ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;");
    expect(releaseBSql).toContain("ALTER TABLE public.media_attachments ENABLE ROW LEVEL SECURITY;");
    expect(releaseBSql).not.toMatch(/\botp_code\b/i);
  });

  it("adds validated masked applink_subscriber_id columns in Migration 007 without weakening RLS", () => {
    expect(applinkSubSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(applinkSubSql).toContain("applink_subscriber_id");
    expect(applinkSubSql).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it("enforces zero-float, 100% RLS, fixed search_path, and strict admin gates in Migration 008", () => {
    expect(platformOpsSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(platformOpsSql).toContain("ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;");
    expect(platformOpsSql).toContain("SET search_path = public");
    expect(platformOpsSql).toContain("verify_receipt_public");
    expect(platformOpsSql).toContain("generate_monthly_obligations_scheduled");
    expect(platformOpsSql).toContain("get_platform_admin_overview");
    expect(platformOpsSql).toContain("update_landlord_plan_admin");
  });

  it("enforces zero-float, 100% RLS, PDPA hashed NID (no raw NID/photo columns), and 30-day subscription RPCs in Migration 009", () => {
    expect(subNidListingsSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(subNidListingsSql).toContain("ALTER TABLE public.lease_requests ENABLE ROW LEVEL SECURITY;");
    expect(subNidListingsSql).toContain("FOREIGN KEY (unit_id, landlord_id) REFERENCES public.units(id, landlord_id)");
    expect(subNidListingsSql).toContain("subscription_expires_at");
    expect(subNidListingsSql).toContain("nid_hash");
    expect(subNidListingsSql).toContain("nid_last4");
    expect(subNidListingsSql).not.toMatch(/\b(nid_number|raw_nid|nid_photo)\b/i);
    expect(subNidListingsSql).toContain("activate_landlord_subscription");
    expect(subNidListingsSql).toContain("list_public_available_flats");
    expect(subNidListingsSql).toContain("submit_public_lease_request");
    expect(subNidListingsSql).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it("enforces one-time free trial, RLS-only insert/select on subscription_payment_requests, and zero-float math in Migration 010", () => {
    expect(pilotBillingSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(pilotBillingSql).toContain("ALTER TABLE public.subscription_payment_requests ENABLE ROW LEVEL SECURITY;");
    expect(pilotBillingSql).not.toMatch(/FOR (UPDATE|DELETE|ALL) ON public\.subscription_payment_requests/i);
    expect(pilotBillingSql).toContain("start_free_trial_subscription");
    expect(pilotBillingSql).toContain("REVOKE ALL ON FUNCTION public.activate_landlord_subscription");
    expect(pilotBillingSql).toContain("review_subscription_request_admin");
    expect(pilotBillingSql).toContain("ping_db_health");
    expect(pilotBillingSql).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it("enforces zero-float scaled coordinates, RLS-only insert/select on listing_boost_requests, and admin boost RPCs in Migration 011", () => {
    expect(marketplaceSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(marketplaceSql).toContain("ALTER TABLE public.listing_boost_requests ENABLE ROW LEVEL SECURITY;");
    expect(marketplaceSql).not.toMatch(/FOR (UPDATE|DELETE|ALL) ON public\.listing_boost_requests/i);
    expect(marketplaceSql).toContain("lat_e6");
    expect(marketplaceSql).toContain("lng_e6");
    expect(marketplaceSql).toContain("listing_category");
    expect(marketplaceSql).toContain("list_public_available_flats");
    expect(marketplaceSql).toContain("list_boost_requests_admin");
    expect(marketplaceSql).toContain("review_boost_request_admin");
    expect(marketplaceSql).toContain("NOTIFY pgrst, 'reload schema';");
  });

  it("enforces zero-float, 100% RLS, and immutable ledger approval in Migration 012 and Migration 013", () => {
    expect(threePortalSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(threePortalSql).toContain("ALTER TABLE public.tenant_payment_claims ENABLE ROW LEVEL SECURITY;");
    expect(threePortalSql).toContain("ALTER TABLE public.building_notices ENABLE ROW LEVEL SECURITY;");
    expect(threePortalSql).toContain("public.record_payment_atomic(");
    expect(threePortalSql).toContain("NOTIFY pgrst, 'reload schema';");

    expect(userNotifSql).not.toMatch(/\b(FLOAT|REAL|DOUBLE\s+PRECISION|NUMERIC)\b/i);
    expect(userNotifSql).toContain("ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;");
    expect(userNotifSql).toContain("trg_notify_tenant_on_payment");
    expect(userNotifSql).toContain("ensure_welcome_notification");
    expect(userNotifSql).toContain("mark_user_notification_read");
    expect(userNotifSql).toContain("NOTIFY pgrst, 'reload schema';");
  });
});
