-- Migration 011: RentReady Marketplace Discovery (Family Flats, Student Dorms/Messes,
-- Bachelor & Sublet Listings, Scaled Integer GPS Coordinates) & Tamper-Proof Featured Boost Queue.
-- Strictly preserves all invariants: BIGINT *_paisa only, zero floats, 100% RLS, zero service_role.

-- 1. Optional Area Tag & Integer Micro-Degree Coordinates on properties (zero floating-point columns)
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS area_name TEXT,
  ADD COLUMN IF NOT EXISTS lat_e6 INTEGER CHECK (lat_e6 IS NULL OR lat_e6 BETWEEN -90000000 AND 90000000),
  ADD COLUMN IF NOT EXISTS lng_e6 INTEGER CHECK (lng_e6 IS NULL OR lng_e6 BETWEEN -180000000 AND 180000000);

-- 2. Structured Marketplace Discovery & Featured Boost Columns on units
ALTER TABLE public.units
  ADD COLUMN IF NOT EXISTS listing_category TEXT NOT NULL DEFAULT 'family'
    CHECK (listing_category IN ('family', 'student_dorm', 'bachelor', 'sublet', 'commercial')),
  ADD COLUMN IF NOT EXISTS bedrooms SMALLINT CHECK (bedrooms IS NULL OR bedrooms BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS bathrooms SMALLINT CHECK (bathrooms IS NULL OR bathrooms BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS seats_available SMALLINT CHECK (seats_available IS NULL OR seats_available BETWEEN 1 AND 50),
  ADD COLUMN IF NOT EXISTS available_from DATE,
  ADD COLUMN IF NOT EXISTS amenities TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_units_public_marketplace
  ON public.units(is_listed_public, status, listing_category, is_featured DESC, updated_at DESC)
  WHERE is_listed_public = true AND status = 'vacant';

-- 3. RLS-Protected Featured Boost Requests Table (Landlords SELECT/INSERT own only; super_admin approves)
CREATE TABLE IF NOT EXISTS public.listing_boost_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  property_id UUID NOT NULL,
  unit_id UUID NOT NULL,
  package_code TEXT NOT NULL CHECK (package_code IN ('featured_7d', 'featured_30d', 'promo_pack_30d')),
  duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('bkash', 'nagad', 'bank')),
  reference_no TEXT NOT NULL CHECK (char_length(trim(reference_no)) >= 4),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT fk_boost_req_property_landlord
    FOREIGN KEY (property_id, landlord_id) REFERENCES public.properties(id, landlord_id) ON DELETE CASCADE,
  CONSTRAINT fk_boost_req_unit_landlord
    FOREIGN KEY (unit_id, landlord_id) REFERENCES public.units(id, landlord_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_boost_req_landlord_created
  ON public.listing_boost_requests(landlord_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_boost_req_status_created
  ON public.listing_boost_requests(status, created_at DESC);

ALTER TABLE public.listing_boost_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "boost_req_select_own" ON public.listing_boost_requests;
CREATE POLICY "boost_req_select_own"
  ON public.listing_boost_requests
  FOR SELECT
  USING (landlord_id = auth.uid());

DROP POLICY IF EXISTS "boost_req_insert_own" ON public.listing_boost_requests;
CREATE POLICY "boost_req_insert_own"
  ON public.listing_boost_requests
  FOR INSERT
  WITH CHECK (
    landlord_id = auth.uid()
    AND status = 'pending'
    AND reviewed_at IS NULL
    AND reviewed_by IS NULL
  );

-- Note: Deliberately NO UPDATE or DELETE policy on listing_boost_requests for landlords.

-- 4. Upgrade Public Zero-PII Marketplace Discovery RPC (Featured Active Listings First)
DROP FUNCTION IF EXISTS public.list_public_available_flats(TEXT);

CREATE OR REPLACE FUNCTION public.list_public_available_flats(
  p_city TEXT DEFAULT NULL,
  p_category TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_city TEXT := nullif(trim(coalesce(p_city, '')), '');
  v_category TEXT := nullif(trim(coalesce(p_category, '')), '');
  v_rows JSONB;
BEGIN
  SELECT coalesce(
    jsonb_agg(
      row_to_json(t)::jsonb
      ORDER BY t.is_featured_active DESC, t.updated_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT
      u.id AS unit_id,
      u.unit_code,
      u.floor_label,
      u.size_sqft,
      u.default_rent_paisa,
      u.listing_description,
      u.listing_category,
      u.bedrooms,
      u.bathrooms,
      u.seats_available,
      u.available_from,
      u.amenities,
      (u.is_featured AND (u.featured_until IS NULL OR u.featured_until > now())) AS is_featured_active,
      u.featured_until,
      u.updated_at,
      pr.name AS property_name,
      pr.address,
      pr.city,
      pr.area_name,
      pr.lat_e6,
      pr.lng_e6,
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
      AND (v_category IS NULL OR u.listing_category = v_category)
    ORDER BY
      (u.is_featured AND (u.featured_until IS NULL OR u.featured_until > now())) DESC,
      u.updated_at DESC
    LIMIT 100
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_public_available_flats(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_available_flats(TEXT, TEXT) TO anon, authenticated;

-- 5. Super-Admin RPC: List Marketplace Boost Verification Queue
CREATE OR REPLACE FUNCTION public.list_boost_requests_admin()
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

  SELECT coalesce(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.sort_rank ASC, t.created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      r.id,
      r.landlord_id,
      p.full_name AS landlord_name,
      pr.name AS property_name,
      pr.area_name,
      u.unit_code,
      u.listing_category,
      r.package_code,
      r.duration_days,
      r.amount_paisa,
      r.payment_method,
      r.reference_no,
      r.status,
      r.admin_note,
      r.created_at,
      r.reviewed_at,
      CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END AS sort_rank
    FROM public.listing_boost_requests r
    INNER JOIN public.profiles p ON p.id = r.landlord_id
    INNER JOIN public.properties pr ON pr.id = r.property_id AND pr.landlord_id = r.landlord_id
    INNER JOIN public.units u ON u.id = r.unit_id AND u.landlord_id = r.landlord_id
    ORDER BY sort_rank ASC, r.created_at DESC
    LIMIT 100
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_boost_requests_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_boost_requests_admin() TO authenticated;

-- 6. Super-Admin RPC: Atomically Approve (+Featured Window) or Reject a Boost Request
CREATE OR REPLACE FUNCTION public.review_boost_request_admin(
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
  v_prev_featured_until TIMESTAMPTZ;
  v_new_featured_until TIMESTAMPTZ := NULL;
BEGIN
  SELECT role INTO v_role FROM public.platform_admins WHERE landlord_id = auth.uid();
  IF v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'forbidden: super_admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'invalid decision' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_req
  FROM public.listing_boost_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'boost request not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'boost request already reviewed' USING ERRCODE = '23505';
  END IF;

  IF p_decision = 'approve' THEN
    SELECT featured_until INTO v_prev_featured_until
    FROM public.units
    WHERE id = v_req.unit_id AND landlord_id = v_req.landlord_id
    FOR UPDATE;

    v_new_featured_until := greatest(coalesce(v_prev_featured_until, now()), now()) + make_interval(days => v_req.duration_days);

    UPDATE public.units
    SET
      is_listed_public = true,
      is_featured = true,
      featured_until = v_new_featured_until
    WHERE id = v_req.unit_id AND landlord_id = v_req.landlord_id;

    UPDATE public.listing_boost_requests
    SET
      status = 'approved',
      admin_note = nullif(left(trim(coalesce(p_admin_note, '')), 300), ''),
      reviewed_at = now(),
      reviewed_by = auth.uid()
    WHERE id = v_req.id;
  ELSE
    UPDATE public.listing_boost_requests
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
    'listing_boost_request',
    v_req.id,
    CASE WHEN p_decision = 'approve' THEN 'admin_approve_boost' ELSE 'admin_reject_boost' END,
    'system',
    jsonb_build_object(
      'unit_id', v_req.unit_id,
      'package_code', v_req.package_code,
      'duration_days', v_req.duration_days,
      'amount_paisa', v_req.amount_paisa,
      'reference_no', v_req.reference_no,
      'decision', p_decision,
      'featured_until', v_new_featured_until
    )
  );

  RETURN jsonb_build_object(
    'id', v_req.id,
    'unit_id', v_req.unit_id,
    'status', CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
    'featured_until', v_new_featured_until
  );
END;
$$;

REVOKE ALL ON FUNCTION public.review_boost_request_admin(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_boost_request_admin(UUID, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
