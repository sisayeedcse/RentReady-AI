-- Migration 008: Platform Ops Admin (RLS-Safe), Public QR Receipt Verification & Automated Monthly Bill Cron
-- Strictly preserves all financial invariants: BIGINT *_paisa only, zero floats, 100% RLS, zero service_role in user routes.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'free'
    CHECK (plan_tier IN ('free', 'pro', 'multi_building'));

CREATE TABLE IF NOT EXISTS public.platform_admins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin', 'ops_viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

-- Users can only read their own admin membership row; promotion happens exclusively via SQL/console.
DROP POLICY IF EXISTS "platform_admins_select_own" ON public.platform_admins;
CREATE POLICY "platform_admins_select_own"
  ON public.platform_admins
  FOR SELECT
  USING (landlord_id = auth.uid());

-- 1. Public Tamper-Proof Receipt Verification RPC (Zero PII exposed; matches buildReceiptNumber RR-YYYYMM-XXXXXX)
CREATE OR REPLACE FUNCTION public.verify_receipt_public(p_receipt_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(trim(coalesce(p_receipt_code, '')));
  v_row RECORD;
  v_is_reversed BOOLEAN := false;
  v_initials TEXT := '';
  v_ref_masked TEXT := NULL;
BEGIN
  IF v_code !~ '^RR-[0-9]{6}-[A-F0-9]{6}$' THEN
    RETURN NULL;
  END IF;

  SELECT
    p.id,
    p.amount_paisa,
    p.payment_method,
    p.paid_at,
    p.reference_no,
    p.is_reversal,
    t.full_name AS tenant_name,
    u.unit_code,
    pr.name AS property_name
  INTO v_row
  FROM public.payments p
  LEFT JOIN public.tenants t ON t.id = p.tenant_id AND t.landlord_id = p.landlord_id
  LEFT JOIN public.tenancies tn ON tn.id = p.tenancy_id AND tn.landlord_id = p.landlord_id
  LEFT JOIN public.units u ON u.id = tn.unit_id AND u.landlord_id = p.landlord_id
  LEFT JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = p.landlord_id
  WHERE ('RR-' || to_char(p.paid_at AT TIME ZONE 'UTC', 'YYYYMM') || '-' || upper(left(replace(p.id::text, '-', ''), 6))) = v_code
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.payments r WHERE r.reversal_of_payment_id = v_row.id
  ) INTO v_is_reversed;

  -- Mask tenant name to initials/first-char per word (zero phone/email/full PII exposure)
  SELECT string_agg(left(part, 1) || repeat('*', greatest(1, least(3, char_length(part) - 1))), ' ')
  INTO v_initials
  FROM unnest(regexp_split_to_array(trim(coalesce(v_row.tenant_name, 'Tenant')), '\s+')) AS part
  WHERE char_length(part) > 0;

  IF v_row.reference_no IS NOT NULL AND char_length(v_row.reference_no) > 4 THEN
    v_ref_masked := left(v_row.reference_no, 2) || '****' || right(v_row.reference_no, 2);
  ELSIF v_row.reference_no IS NOT NULL THEN
    v_ref_masked := '****';
  END IF;

  RETURN jsonb_build_object(
    'verified', true,
    'receipt_code', v_code,
    'amount_paisa', v_row.amount_paisa,
    'payment_method', v_row.payment_method,
    'paid_at', v_row.paid_at,
    'reference_no_masked', v_ref_masked,
    'unit_code', v_row.unit_code,
    'property_name', v_row.property_name,
    'tenant_masked', coalesce(v_initials, 'T***'),
    'is_reversal', v_row.is_reversal,
    'is_reversed', v_is_reversed
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_receipt_public(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_receipt_public(TEXT) TO anon, authenticated;

-- 2. Idempotent Scheduled Monthly Bill Generation RPC (Zero args, zero PII, current Asia/Dhaka month only)
CREATE OR REPLACE FUNCTION public.generate_monthly_obligations_scheduled()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dhaka_month DATE := date_trunc('month', timezone('Asia/Dhaka', now()))::date;
  v_inserted INTEGER := 0;
BEGIN
  INSERT INTO public.rent_obligations (
    landlord_id,
    tenancy_id,
    unit_id,
    tenant_id,
    billing_month,
    base_rent_paisa,
    utility_charges_paisa,
    due_date,
    status
  )
  SELECT
    tn.landlord_id,
    tn.id,
    tn.unit_id,
    tn.tenant_id,
    v_dhaka_month,
    tn.monthly_rent_paisa,
    0,
    (v_dhaka_month + make_interval(days => greatest(0, least(27, coalesce(tn.rent_due_day, 5) - 1))))::date,
    'open'
  FROM public.tenancies tn
  WHERE tn.status = 'active'
    AND tn.start_date <= (v_dhaka_month + interval '1 month - 1 day')::date
  ON CONFLICT (tenancy_id, billing_month) WHERE status = 'open' DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_monthly_obligations_scheduled() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_monthly_obligations_scheduled() TO anon, authenticated;

-- 3. Platform Admin Aggregate Overview RPC (Strictly guarded by platform_admins membership)
CREATE OR REPLACE FUNCTION public.get_platform_admin_overview()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_month_start TIMESTAMPTZ := (date_trunc('month', timezone('Asia/Dhaka', now())) AT TIME ZONE 'Asia/Dhaka');
  v_status_breakdown JSONB;
BEGIN
  SELECT role INTO v_role FROM public.platform_admins WHERE landlord_id = auth.uid();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'forbidden: platform admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_object_agg(code, cnt), '{}'::jsonb)
  INTO v_status_breakdown
  FROM (
    SELECT coalesce(provider_status_code, 'UNKNOWN') AS code, count(*)::BIGINT AS cnt
    FROM public.notification_logs
    WHERE created_at >= v_month_start
    GROUP BY coalesce(provider_status_code, 'UNKNOWN')
  ) s;

  RETURN jsonb_build_object(
    'admin_role', v_role,
    'totals', jsonb_build_object(
      'landlords', (SELECT count(*)::BIGINT FROM public.profiles),
      'properties', (SELECT count(*)::BIGINT FROM public.properties WHERE is_archived = false),
      'units', (SELECT count(*)::BIGINT FROM public.units),
      'occupied_units', (SELECT count(*)::BIGINT FROM public.units WHERE status = 'occupied'),
      'active_tenancies', (SELECT count(*)::BIGINT FROM public.tenancies WHERE status = 'active'),
      'payments_volume_paisa', (SELECT coalesce(sum(amount_paisa), 0)::BIGINT FROM public.payments),
      'closure_requests', (SELECT count(*)::BIGINT FROM public.profiles WHERE account_status = 'closure_requested')
    ),
    'plan_breakdown', jsonb_build_object(
      'free', (SELECT count(*)::BIGINT FROM public.profiles WHERE plan_tier = 'free'),
      'pro', (SELECT count(*)::BIGINT FROM public.profiles WHERE plan_tier = 'pro'),
      'multi_building', (SELECT count(*)::BIGINT FROM public.profiles WHERE plan_tier = 'multi_building')
    ),
    'applink_month', jsonb_build_object(
      'sms_total', (SELECT count(*)::BIGINT FROM public.notification_logs WHERE created_at >= v_month_start),
      'sms_s1000', (SELECT count(*)::BIGINT FROM public.notification_logs WHERE created_at >= v_month_start AND provider_status_code = 'S1000'),
      'sms_failed', (SELECT count(*)::BIGINT FROM public.notification_logs WHERE created_at >= v_month_start AND coalesce(provider_status_code, '') <> 'S1000'),
      'otp_month_total', (SELECT count(*)::BIGINT FROM public.otp_verifications WHERE created_at >= v_month_start),
      'fixie_monthly_limit', 500,
      'status_codes', v_status_breakdown
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_admin_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_overview() TO authenticated;

-- 4. Platform Admin Landlord Directory RPC (Sanitized metadata & PDPA queue; zero raw tenant PII)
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

-- 5. Platform Admin Plan Tier Update RPC (super_admin only; immutable ledger untouched)
CREATE OR REPLACE FUNCTION public.update_landlord_plan_admin(
  p_target_landlord_id UUID,
  p_plan_tier TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_prev_plan TEXT;
BEGIN
  SELECT role INTO v_role FROM public.platform_admins WHERE landlord_id = auth.uid();
  IF v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'forbidden: super_admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_plan_tier NOT IN ('free', 'pro', 'multi_building') THEN
    RAISE EXCEPTION 'invalid plan_tier' USING ERRCODE = '22023';
  END IF;

  SELECT plan_tier INTO v_prev_plan FROM public.profiles WHERE id = p_target_landlord_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'landlord not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.profiles
  SET plan_tier = p_plan_tier
  WHERE id = p_target_landlord_id;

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
    jsonb_build_object('plan_tier', v_prev_plan),
    jsonb_build_object('plan_tier', p_plan_tier)
  );

  RETURN jsonb_build_object(
    'id', p_target_landlord_id,
    'previous_plan_tier', v_prev_plan,
    'plan_tier', p_plan_tier
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_landlord_plan_admin(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_landlord_plan_admin(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
