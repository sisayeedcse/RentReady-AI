export type PlanTier = "free" | "pro" | "multi_building";
export type SubscriptionLifecycleStatus = "free" | "active" | "expiring_soon" | "expired";

/**
 * Deterministic RentReady SaaS plan rules (integer paisa prices, zero floats):
 * - Free Plan: strictly 1–2 flats (3+ flats requires 30-day Pro upgrade)
 * - Pro Plan: ৳350 / 30 days (up to 25 flats)
 * - Multi-Building / NRB: ৳1,200 / 30 days (unlimited flats)
 */
export const FREE_PLAN_MAX_UNITS = 2;
export const PRO_PLAN_MAX_UNITS = 25;
export const MULTI_BUILDING_MAX_UNITS = 999;
export const DEFAULT_SUBSCRIPTION_DAYS = 30;
export const EXPIRING_SOON_THRESHOLD_DAYS = 5;

export const PLAN_CATALOG: Record<
  PlanTier,
  {
    tier: PlanTier;
    pricePaisaPer30Days: number;
    maxUnits: number;
    labelEn: string;
    labelBn: string;
  }
> = {
  free: {
    tier: "free",
    pricePaisaPer30Days: 0,
    maxUnits: FREE_PLAN_MAX_UNITS,
    labelEn: "Free Starter (1–2 Flats)",
    labelBn: "ফ্রি প্ল্যান (১–২টি ফ্ল্যাট)"
  },
  pro: {
    tier: "pro",
    pricePaisaPer30Days: 35_000, // ৳350 / 30 days
    maxUnits: PRO_PLAN_MAX_UNITS,
    labelEn: "Pro Landlord (30-Day · Up to 25 Flats)",
    labelBn: "প্রো প্ল্যান (৩০ দিন · সর্বোচ্চ ২৫টি ফ্ল্যাট)"
  },
  multi_building: {
    tier: "multi_building",
    pricePaisaPer30Days: 120_000, // ৳1,200 / 30 days
    maxUnits: MULTI_BUILDING_MAX_UNITS,
    labelEn: "Multi-Building / NRB (30-Day · Unlimited)",
    labelBn: "মাল্টি-বিল্ডিং / NRB (৩০ দিন · আনলিমিটেড)"
  }
};

export interface EvaluatedSubscription {
  plan_tier: PlanTier;
  effective_tier: PlanTier;
  status: SubscriptionLifecycleStatus;
  subscription_started_at: string | null;
  subscription_expires_at: string | null;
  days_remaining: number | null;
  unit_count: number;
  unit_limit: number;
  can_add_unit: boolean;
  needs_renewal: boolean;
  trial_used: boolean;
  trial_eligible: boolean;
}

export function normalizePlanTier(raw: unknown): PlanTier {
  if (raw === "pro" || raw === "multi_building") return raw;
  return "free";
}

export function evaluateSubscriptionStatus(params: {
  planTier: unknown;
  subscriptionStartedAt?: string | null;
  subscriptionExpiresAt?: string | null;
  trialUsedAt?: string | null;
  unitCount: number;
  now?: Date;
}): EvaluatedSubscription {
  const planTier = normalizePlanTier(params.planTier);
  const nowMs = (params.now ?? new Date()).getTime();
  const unitCount = Math.max(0, Math.floor(params.unitCount));
  const startedAt = params.subscriptionStartedAt ?? null;
  const expiresAt = params.subscriptionExpiresAt ?? null;
  const trialUsed = Boolean(params.trialUsedAt);

  if (planTier === "free") {
    return {
      plan_tier: "free",
      effective_tier: "free",
      status: "free",
      subscription_started_at: startedAt,
      subscription_expires_at: null,
      days_remaining: null,
      unit_count: unitCount,
      unit_limit: FREE_PLAN_MAX_UNITS,
      can_add_unit: unitCount < FREE_PLAN_MAX_UNITS,
      needs_renewal: false,
      trial_used: trialUsed,
      trial_eligible: !trialUsed
    };
  }

  // Paid plan: check time-based expiry (if expiry timestamp is set)
  let daysRemaining: number | null = null;
  let status: SubscriptionLifecycleStatus = "active";
  let effectiveTier: PlanTier = planTier;

  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (!Number.isNaN(expMs)) {
      const diffMs = expMs - nowMs;
      if (diffMs <= 0) {
        daysRemaining = 0;
        status = "expired";
        effectiveTier = "free";
      } else {
        daysRemaining = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
        status = daysRemaining <= EXPIRING_SOON_THRESHOLD_DAYS ? "expiring_soon" : "active";
      }
    }
  }

  const unitLimit = PLAN_CATALOG[effectiveTier].maxUnits;
  return {
    plan_tier: planTier,
    effective_tier: effectiveTier,
    status,
    subscription_started_at: startedAt,
    subscription_expires_at: expiresAt,
    days_remaining: daysRemaining,
    unit_count: unitCount,
    unit_limit: unitLimit,
    can_add_unit: unitCount < unitLimit,
    needs_renewal: status === "expired" || status === "expiring_soon",
    trial_used: trialUsed,
    trial_eligible: false
  };
}
