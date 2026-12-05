-- Migration 010: Pilot Production Billing Security (One-Time 30-Day Free Trial +
-- RLS-Protected Paid Subscription Renewal Request Queue + Super-Admin Approval RPCs)
-- and Zero-PII Anti-Pause DB Heartbeat RPC.
-- Strictly preserves all invariants: BIGINT *_paisa only, zero floats, 100% RLS, zero service_role.

-- 1. Track one-time 30-day free trial usage per landlord on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS trial_used_at TIMESTAMPTZ;

-- 2. RLS-Protected Subscription Renewal Payment Requests Table
-- Landlords can only SELECT and INSERT their own pending requests; ONLY super_admin RPC can approve/reject.
CREATE TABLE IF NOT EXISTS public.subscription_payment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('pro', 'multi_building')),
  duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days BETWEEN 1 AND 365),
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bkash', 'nagad', 'bank')),
  reference_no TEXT NOT NULL CHECK (char_length(trim(reference_no)) >= 4),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_sub_pay_req_landlord_created
  ON public.subscription_payment_requests(landlord_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sub_pay_req_status_created
  ON public.subscription_payment_requests(status, created_at DESC);

ALTER TABLE public.subscription_payment_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sub_pay_req_select_own" ON public.subscription_payment_requests;
CREATE POLICY "sub_pay_req_select_own"
  ON public.subscription_payment_requests
  FOR SELECT
  USING (landlord_id = auth.uid());

DROP POLICY IF EXISTS "sub_pay_req_insert_own" ON public.subscription_payment_requests;
CREATE POLICY "sub_pay_req_insert_own"
  ON public.subscription_payment_requests
  FOR INSERT
  WITH CHECK (
    landlord_id = auth.uid()
    AND status = 'pending'
    AND reviewed_at IS NULL
    AND reviewed_by IS NULL
  );

-- Note: Deliberately NO UPDATE or DELETE policy for regular landlords on subscription_payment_requests!

-- 3. Strict One-Time 30-Day Pro Free Trial RPC (auth.uid() only; cannot be replayed)
CREATE OR REPLACE FUNCTION public.start_free_trial_subscription()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row RECORD;
  v_new_expires TIMESTAMPTZ := now() + interval '30 days';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT plan_tier, trial_used_at, subscription_expires_at
  INTO v_row
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.trial_used_at IS NOT NULL THEN
    RAISE EXCEPTION 'free trial already used' USING ERRCODE = 'P0001';
  END IF;

  IF v_row.plan_tier <> 'free' AND coalesce(v_row.subscription_expires_at, now() - interval '1 second') > now() THEN
    RAISE EXCEPTION 'paid plan already active' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.profiles
  SET
    plan_tier = 'pro',
    trial_used_at = now(),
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
    'start_free_trial',
    'ui',
    jsonb_build_object('plan_tier', v_row.plan_tier),
    jsonb_build_object('plan_tier', 'pro', 'subscription_expires_at', v_new_expires, 'trial_days', 30)
  );

  RETURN jsonb_build_object(
    'plan_tier', 'pro',
    'trial_used_at', now(),
    'subscription_started_at', now(),
    'subscription_expires_at', v_new_expires
  );
END;
$$;

REVOKE ALL ON FUNCTION public.start_free_trial_subscription() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_free_trial_subscription() TO authenticated;

-- Lock down legacy self-service activate_landlord_subscription so it cannot bypass payment verification
REVOKE ALL ON FUNCTION public.activate_landlord_subscription(TEXT, INTEGER, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.activate_landlord_subscription(TEXT, INTEGER, TEXT) FROM authenticated;

-- 4. Super-Admin Renewal Queue List RPC (Zero raw tenant PII)
CREATE OR REPLACE FUNCTION public.list_subscription_requests_admin()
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
      r.id,
      r.landlord_id,
      p.full_name AS landlord_name,
      p.plan_tier AS current_plan_tier,
      r.plan_tier,
      r.duration_days,
      r.amount_paisa,
      r.payment_method,
      r.reference_no,
      r.status,
      r.admin_note,
      r.created_at,
      r.reviewed_at
    FROM public.subscription_payment_requests r
    INNER JOIN public.profiles p ON p.id = r.landlord_id
    ORDER BY
      CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END,
      r.created_at DESC
    LIMIT 100
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_subscription_requests_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_subscription_requests_admin() TO authenticated;

-- 5. Super-Admin Atomic Renewal Review RPC (Approve extends subscription_expires_at by duration_days)
CREATE OR REPLACE FUNCTION public.review_subscription_request_admin(
  p_request_id UUID,
  p_decision TEXT,
  p_admin_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_req RECORD;
  v_prev_expires TIMESTAMPTZ;
  v_new_expires TIMESTAMPTZ := NULL;
BEGIN
  SELECT role INTO v_role FROM public.platform_admins WHERE landlord_id = auth.uid();
  IF v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'forbidden: super_admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'invalid decision' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_req
  FROM public.subscription_payment_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'renewal request not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'renewal request already reviewed' USING ERRCODE = 'P0001';
  END IF;

  IF p_decision = 'approve' THEN
    SELECT subscription_expires_at
    INTO v_prev_expires
    FROM public.profiles
    WHERE id = v_req.landlord_id
    FOR UPDATE;

    v_new_expires := greatest(coalesce(v_prev_expires, now()), now()) + make_interval(days => v_req.duration_days);

    UPDATE public.profiles
    SET
      plan_tier = v_req.plan_tier,
      subscription_started_at = coalesce(subscription_started_at, now()),
      subscription_expires_at = v_new_expires
    WHERE id = v_req.landlord_id;

    UPDATE public.subscription_payment_requests
    SET
      status = 'approved',
      admin_note = nullif(left(trim(coalesce(p_admin_note, '')), 300), ''),
      reviewed_at = now(),
      reviewed_by = auth.uid()
    WHERE id = v_req.id;
  ELSE
    UPDATE public.subscription_payment_requests
    SET
      status = 'rejected',
      admin_note = nullif(left(trim(coalesce(p_admin_note, '')), 300), ''),
      reviewed_at = now(),
      reviewed_by = auth.uid()
    WHERE id = v_req.id;
  END IF;

  INSERT INTO public.audit_logs (
    landlord_id,
    actor_user_id,
    entity_type,
    entity_id,
    action,
    source,
    after_data
  )
  VALUES (
    v_req.landlord_id,
    auth.uid(),
    'subscription_payment_request',
    v_req.id,
    CASE WHEN p_decision = 'approve' THEN 'admin_approve_subscription' ELSE 'admin_reject_subscription' END,
    'system',
    jsonb_build_object(
      'plan_tier', v_req.plan_tier,
      'duration_days', v_req.duration_days,
      'amount_paisa', v_req.amount_paisa,
      'reference_no', v_req.reference_no,
      'decision', p_decision,
      'subscription_expires_at', v_new_expires
    )
  );

  RETURN jsonb_build_object(
    'id', v_req.id,
    'landlord_id', v_req.landlord_id,
    'status', CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
    'plan_tier', v_req.plan_tier,
    'subscription_expires_at', v_new_expires
  );
END;
$$;

REVOKE ALL ON FUNCTION public.review_subscription_request_admin(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_subscription_request_admin(UUID, TEXT, TEXT) TO authenticated;

-- 6. Zero-PII Anti-Pause DB Heartbeat RPC (keeps Supabase active via Cloudflare Worker Cron)
CREATE OR REPLACE FUNCTION public.ping_db_health()
RETURNS TIMESTAMPTZ
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT now();
$$;

REVOKE ALL ON FUNCTION public.ping_db_health() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ping_db_health() TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
