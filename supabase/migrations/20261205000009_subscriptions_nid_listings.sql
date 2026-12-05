-- Migration 009: 30-Day Pro Subscriptions & Renewal, PDPA-Safe Hashed NID Verification,
-- and Public Vacant Flat Discovery + RLS-Protected Lease Requests
-- Strictly preserves all invariants: BIGINT *_paisa only, zero floats, 100% RLS, zero raw NID stored, zero service_role.

-- 1. Time-based Subscription Tracking & PDPA-Safe Hashed NID on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS subscription_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS nid_hash TEXT,
  ADD COLUMN IF NOT EXISTS nid_last4 TEXT CHECK (nid_last4 IS NULL OR nid_last4 ~ '^[0-9]{4}$'),
  ADD COLUMN IF NOT EXISTS nid_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS nid_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (nid_status IN ('unverified', 'verified_hashed', 'verified_ec'));

-- Ensure existing paid plans and platform admin demo accounts start with an active 30-day period
UPDATE public.profiles
SET
  plan_tier = CASE WHEN plan_tier = 'free' THEN 'pro' ELSE plan_tier END,
  subscription_started_at = coalesce(subscription_started_at, now()),
  subscription_expires_at = coalesce(subscription_expires_at, now() + interval '30 days')
WHERE id IN (SELECT landlord_id FROM public.platform_admins)
   OR plan_tier IN ('pro', 'multi_building');

-- 2. PDPA-Safe Hashed NID Verification on tenants (zero raw NID numbers or ID photos stored)
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS nid_hash TEXT,
  ADD COLUMN IF NOT EXISTS nid_last4 TEXT CHECK (nid_last4 IS NULL OR nid_last4 ~ '^[0-9]{4}$'),
  ADD COLUMN IF NOT EXISTS nid_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS nid_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (nid_status IN ('unverified', 'verified_hashed', 'verified_ec'));

-- 3. Public Vacant Flat Listing opt-in on units
ALTER TABLE public.units
  ADD COLUMN IF NOT EXISTS is_listed_public BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS listing_description TEXT;

-- 4. RLS-Protected Tenant Lease Requests Table (Composite Cross-Tenant FKs)
CREATE TABLE IF NOT EXISTS public.lease_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  property_id UUID NOT NULL,
  unit_id UUID NOT NULL,
  applicant_name TEXT NOT NULL CHECK (char_length(trim(applicant_name)) >= 2),
  applicant_phone_e164 TEXT NOT NULL CHECK (applicant_phone_e164 ~ '^\+8801[3-9][0-9]{8}$'),
  preferred_move_in DATE NOT NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  CONSTRAINT fk_lease_requests_property_landlord
    FOREIGN KEY (property_id, landlord_id) REFERENCES public.properties(id, landlord_id) ON DELETE CASCADE,
  CONSTRAINT fk_lease_requests_unit_landlord
    FOREIGN KEY (unit_id, landlord_id) REFERENCES public.units(id, landlord_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lease_requests_landlord_status
  ON public.lease_requests(landlord_id, status, created_at DESC);

ALTER TABLE public.lease_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lease_requests_select_own" ON public.lease_requests;
CREATE POLICY "lease_requests_select_own"
  ON public.lease_requests
  FOR SELECT
  USING (landlord_id = auth.uid());

DROP POLICY IF EXISTS "lease_requests_insert_own" ON public.lease_requests;
CREATE POLICY "lease_requests_insert_own"
  ON public.lease_requests
  FOR INSERT
  WITH CHECK (landlord_id = auth.uid());

DROP POLICY IF EXISTS "lease_requests_update_own" ON public.lease_requests;
CREATE POLICY "lease_requests_update_own"
  ON public.lease_requests
  FOR UPDATE
  USING (landlord_id = auth.uid())
  WITH CHECK (landlord_id = auth.uid());

-- 5. Update Platform Admin Landlord Directory RPC to include 30-day subscription expiry & NID status
CREATE OR REPLACE FUNCTION public.list_platform_landlords()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_rows JSONB;
BEGIN
  SELECT role INTO v_role FROM public.platform_admins WHERE landlord_id = auth.uid();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'forbidden: platform admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      p.id,
      p.full_name,
      p.preferred_lang,
      p.plan_tier,
      p.subscription_started_at,
      p.subscription_expires_at,
      p.nid_status,
      p.account_status,
      p.closure_requested_at,
      p.phone_verified_at,
      p.created_at,
      (SELECT count(*)::BIGINT FROM public.properties pr WHERE pr.landlord_id = p.id AND pr.is_archived = false) AS property_count,
      (SELECT count(*)::BIGINT FROM public.units u WHERE u.landlord_id = p.id) AS unit_count,
      (SELECT count(*)::BIGINT FROM public.notifications n WHERE n.landlord_id = p.id AND n.status = 'sent') AS sms_sent_count
    FROM public.profiles p
    ORDER BY p.created_at DESC
    LIMIT 100
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_platform_landlords() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_platform_landlords() TO authenticated;

-- 6. Update Admin Plan Update RPC to manage time-based 30-day (or custom day) subscription renewals
DROP FUNCTION IF EXISTS public.update_landlord_plan_admin(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.update_landlord_plan_admin(
  p_target_landlord_id UUID,
  p_plan_tier TEXT,
  p_duration_days INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_prev_plan TEXT;
  v_prev_expires TIMESTAMPTZ;
  v_new_expires TIMESTAMPTZ := NULL;
  v_days INTEGER := greatest(1, least(365, coalesce(p_duration_days, 30)));
BEGIN
  SELECT role INTO v_role FROM public.platform_admins WHERE landlord_id = auth.uid();
  IF v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'forbidden: super_admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_plan_tier NOT IN ('free', 'pro', 'multi_building') THEN
    RAISE EXCEPTION 'invalid plan_tier' USING ERRCODE = '22023';
  END IF;

  SELECT plan_tier, subscription_expires_at
  INTO v_prev_plan, v_prev_expires
  FROM public.profiles
  WHERE id = p_target_landlord_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'landlord not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_plan_tier IN ('pro', 'multi_building') THEN
    v_new_expires := greatest(coalesce(v_prev_expires, now()), now()) + make_interval(days => v_days);
    UPDATE public.profiles
    SET
      plan_tier = p_plan_tier,
      subscription_started_at = coalesce(subscription_started_at, now()),
      subscription_expires_at = v_new_expires
    WHERE id = p_target_landlord_id;
  ELSE
    UPDATE public.profiles
    SET
      plan_tier = 'free',
      subscription_expires_at = NULL
    WHERE id = p_target_landlord_id;
  END IF;

  INSERT INTO public.audit_logs (
    landlord_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    source,
    before_data,
    after_data
  )
  VALUES (
    p_target_landlord_id,
    auth.uid(),
    'profile',
    p_target_landlord_id,
    'admin_update_plan_tier',
    'system',
    jsonb_build_object('plan_tier', v_prev_plan, 'subscription_expires_at', v_prev_expires),
    jsonb_build_object('plan_tier', p_plan_tier, 'subscription_expires_at', v_new_expires, 'duration_days', v_days)
  );

  RETURN jsonb_build_object(
    'id', p_target_landlord_id,
    'previous_plan_tier', v_prev_plan,
    'plan_tier', p_plan_tier,
    'subscription_expires_at', v_new_expires
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_landlord_plan_admin(UUID, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_landlord_plan_admin(UUID, TEXT, INTEGER) TO authenticated;

-- 7. Self-Service 30-Day Pro / Multi-Building Subscription Activation & Renewal RPC (RLS-Safe, auth.uid() only)
CREATE OR REPLACE FUNCTION public.activate_landlord_subscription(
  p_plan_tier TEXT,
  p_duration_days INTEGER DEFAULT 30,
  p_payment_ref TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prev_plan TEXT;
  v_prev_expires TIMESTAMPTZ;
  v_new_expires TIMESTAMPTZ;
  v_days INTEGER := greatest(1, least(365, coalesce(p_duration_days, 30)));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_plan_tier NOT IN ('pro', 'multi_building') THEN
    RAISE EXCEPTION 'invalid paid plan_tier' USING ERRCODE = '22023';
  END IF;

  SELECT plan_tier, subscription_expires_at
  INTO v_prev_plan, v_prev_expires
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found' USING ERRCODE = 'P0002';
  END IF;

  v_new_expires := greatest(coalesce(v_prev_expires, now()), now()) + make_interval(days => v_days);

  UPDATE public.profiles
  SET
    plan_tier = p_plan_tier,
    subscription_started_at = now(),
    subscription_expires_at = v_new_expires
  WHERE id = v_uid;

  INSERT INTO public.audit_logs (
    landlord_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    source,
    before_data,
    after_data
  )
  VALUES (
    v_uid,
    v_uid,
    'profile',
    v_uid,
    'activate_subscription',
    'ui',
    jsonb_build_object('plan_tier', v_prev_plan, 'subscription_expires_at', v_prev_expires),
    jsonb_build_object(
      'plan_tier', p_plan_tier,
      'subscription_expires_at', v_new_expires,
      'duration_days', v_days,
      'payment_ref', left(coalesce(trim(p_payment_ref), ''), 80)
    )
  );

  RETURN jsonb_build_object(
    'plan_tier', p_plan_tier,
    'subscription_started_at', now(),
    'subscription_expires_at', v_new_expires,
    'duration_days', v_days
  );
END;
$$;

REVOKE ALL ON FUNCTION public.activate_landlord_subscription(TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.activate_landlord_subscription(TEXT, INTEGER, TEXT) TO authenticated;

-- 8. Public Read-Only Vacant Flat Discovery RPC (Zero landlord phone/email PII exposed)
CREATE OR REPLACE FUNCTION public.list_public_available_flats(p_city TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_city TEXT := nullif(trim(coalesce(p_city, '')), '');
  v_rows JSONB;
BEGIN
  SELECT coalesce(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.updated_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      u.id AS unit_id,
      u.unit_code,
      u.floor_label,
      u.size_sqft,
      u.default_rent_paisa,
      u.listing_description,
      u.updated_at,
      pr.name AS property_name,
      pr.address,
      pr.city,
      (p.nid_status <> 'unverified') AS landlord_nid_verified,
      (p.phone_verified_at IS NOT NULL) AS landlord_phone_verified
    FROM public.units u
    INNER JOIN public.properties pr
      ON pr.id = u.property_id AND pr.landlord_id = u.landlord_id
    INNER JOIN public.profiles p
      ON p.id = u.landlord_id
    WHERE u.is_listed_public = true
      AND u.status = 'vacant'
      AND pr.is_archived = false
      AND (v_city IS NULL OR lower(pr.city) LIKE '%' || lower(v_city) || '%')
    ORDER BY u.updated_at DESC
    LIMIT 60
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_public_available_flats(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_available_flats(TEXT) TO anon, authenticated;

-- 9. Public Lease Request Submission RPC (Strict vacant+listed validation; zero landlord PII leaked)
CREATE OR REPLACE FUNCTION public.submit_public_lease_request(
  p_unit_id UUID,
  p_applicant_name TEXT,
  p_applicant_phone_e164 TEXT,
  p_preferred_move_in DATE,
  p_message TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_unit RECORD;
  v_req_id UUID;
BEGIN
  IF char_length(trim(coalesce(p_applicant_name, ''))) < 2 THEN
    RAISE EXCEPTION 'applicant_name too short' USING ERRCODE = '22023';
  END IF;

  IF coalesce(p_applicant_phone_e164, '') !~ '^\+8801[3-9][0-9]{8}$' THEN
    RAISE EXCEPTION 'invalid Bangladesh mobile number' USING ERRCODE = '22023';
  END IF;

  SELECT u.id, u.landlord_id, u.property_id, u.unit_code
  INTO v_unit
  FROM public.units u
  INNER JOIN public.properties pr
    ON pr.id = u.property_id AND pr.landlord_id = u.landlord_id
  WHERE u.id = p_unit_id
    AND u.is_listed_public = true
    AND u.status = 'vacant'
    AND pr.is_archived = false
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'listing not available' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.lease_requests (
    landlord_id,
    property_id,
    unit_id,
    applicant_name,
    applicant_phone_e164,
    preferred_move_in,
    message,
    status
  )
  VALUES (
    v_unit.landlord_id,
    v_unit.property_id,
    v_unit.id,
    left(trim(p_applicant_name), 120),
    p_applicant_phone_e164,
    p_preferred_move_in,
    nullif(left(trim(coalesce(p_message, '')), 500), ''),
    'pending'
  )
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object(
    'id', v_req_id,
    'unit_code', v_unit.unit_code,
    'status', 'pending'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_public_lease_request(UUID, TEXT, TEXT, DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_public_lease_request(UUID, TEXT, TEXT, DATE, TEXT) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
