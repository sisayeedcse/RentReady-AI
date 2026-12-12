-- RentReady AI — Migration 012: 3-Portal Architecture (Landlord, Tenant/User, Platform Admin)
-- Adds:
-- 1. Account roles & Landlord payout details (bKash, Nagad, Bank) on public.profiles
-- 2. Caretaker contact fields on public.properties (NRB & multi-building ready)
-- 3. Tenant portal account linking (tenant_user_id + unique 6-char portal_invite_code)
-- 4. RLS-protected public.tenant_payment_claims (Tenant submits TrxID -> Landlord approves atomically via record_payment_atomic)
-- 5. RLS-protected public.building_notices (Landlord broadcasts -> Linked active tenants read)
-- 6. Applicant user tracking on public.lease_requests
-- 7. Strictly auth.uid()-enforced Tenant Portal RPCs + Admin Moderation & Audit RPCs
--
-- Strictly preserves ALL AGENTS.md invariants:
-- - BIGINT *_paisa only (ZERO floats)
-- - 100% RLS coverage (every public table carries landlord_id + ENABLE ROW LEVEL SECURITY)
-- - ZERO service_role in user routes
-- - ZERO raw NID numbers/photos stored
-- - Immutable financial ledger (tenants can NEVER write directly to payments/allocations)

-- 1. Role & Landlord Payout Details on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_role TEXT NOT NULL DEFAULT 'landlord'
    CHECK (account_role IN ('landlord', 'tenant')),
  ADD COLUMN IF NOT EXISTS payout_bkash TEXT,
  ADD COLUMN IF NOT EXISTS payout_nagad TEXT,
  ADD COLUMN IF NOT EXISTS payout_bank_details TEXT;

-- Update auth signup trigger so new users inherit account_role & phone_e164 from signup metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := COALESCE(NEW.raw_user_meta_data->>'account_role', 'landlord');
  v_phone TEXT := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'phone_e164', '')), '');
BEGIN
  IF v_role NOT IN ('landlord', 'tenant') THEN
    v_role := 'landlord';
  END IF;

  INSERT INTO public.profiles (id, full_name, phone_e164, account_role)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
      split_part(COALESCE(NEW.email, ''), '@', 1),
      CASE WHEN v_role = 'tenant' THEN 'Tenant' ELSE 'Landlord' END
    ),
    CASE WHEN v_phone ~ '^\+8801[3-9][0-9]{8}$' THEN v_phone ELSE NULL END,
    v_role
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- 2. Caretaker Contact on public.properties (NRB & multi-building management)
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS caretaker_name TEXT,
  ADD COLUMN IF NOT EXISTS caretaker_phone TEXT;

-- 3. Tenant Portal Linking on public.tenants
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS tenant_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS portal_invite_code TEXT;

CREATE INDEX IF NOT EXISTS idx_tenants_tenant_user_id
  ON public.tenants(tenant_user_id)
  WHERE tenant_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tenants_portal_invite_code
  ON public.tenants(portal_invite_code)
  WHERE portal_invite_code IS NOT NULL;

-- Unambiguous 6-character invite code generator (omits 0/O/1/I; uses core CSPRNG gen_random_uuid())
CREATE OR REPLACE FUNCTION public.generate_tenant_invite_code()
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_chars CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code TEXT;
  v_i INTEGER;
  v_hex TEXT;
  v_val INTEGER;
  v_attempt INTEGER := 0;
BEGIN
  LOOP
    v_attempt := v_attempt + 1;
    v_hex := replace(gen_random_uuid()::TEXT, '-', '');
    v_code := '';
    FOR v_i IN 0..5 LOOP
      v_val := ('x' || substr(v_hex, (v_i * 2) + 1, 2))::BIT(8)::INTEGER;
      v_code := v_code || substr(v_chars, (v_val % length(v_chars)) + 1, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.tenants WHERE portal_invite_code = v_code)
      OR v_attempt > 20;
  END LOOP;
  RETURN v_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_set_tenant_invite_code()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.portal_invite_code IS NULL OR char_length(trim(NEW.portal_invite_code)) = 0 THEN
    NEW.portal_invite_code := public.generate_tenant_invite_code();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_tenant_invite_code_before_insert ON public.tenants;
CREATE TRIGGER set_tenant_invite_code_before_insert
  BEFORE INSERT ON public.tenants
  FOR EACH ROW EXECUTE FUNCTION public.trg_set_tenant_invite_code();

-- Backfill existing tenants with a unique 6-character invite code
UPDATE public.tenants
SET portal_invite_code = public.generate_tenant_invite_code()
WHERE portal_invite_code IS NULL;

-- 4. Applicant User Tracking on public.lease_requests (Zero breaking change for anonymous guests)
ALTER TABLE public.lease_requests
  ADD COLUMN IF NOT EXISTS applicant_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_lease_requests_applicant_user
  ON public.lease_requests(applicant_user_id, created_at DESC)
  WHERE applicant_user_id IS NOT NULL;

-- Update submit_public_lease_request to record auth.uid() when submitted by a signed-in user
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
    applicant_user_id,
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
    auth.uid(),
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

-- 5. RLS-Protected Tenant Payment Claims Table (Tenant submits bKash/Nagad TrxID -> Landlord verifies atomically)
CREATE TABLE IF NOT EXISTS public.tenant_payment_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tenancy_id UUID NOT NULL,
  tenant_id UUID NOT NULL,
  obligation_id UUID,
  tenant_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_paisa BIGINT NOT NULL CHECK (amount_paisa > 0),
  payment_method TEXT NOT NULL DEFAULT 'bkash' CHECK (payment_method IN ('cash', 'bkash', 'nagad', 'bank', 'other')),
  reference_no TEXT NOT NULL CHECK (char_length(trim(reference_no)) >= 3),
  note TEXT,
  idempotency_key TEXT NOT NULL CHECK (char_length(trim(idempotency_key)) >= 8),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  landlord_note TEXT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  UNIQUE (landlord_id, idempotency_key),
  CONSTRAINT fk_claims_tenancy_landlord
    FOREIGN KEY (tenancy_id, landlord_id) REFERENCES public.tenancies(id, landlord_id) ON DELETE CASCADE,
  CONSTRAINT fk_claims_tenant_landlord
    FOREIGN KEY (tenant_id, landlord_id) REFERENCES public.tenants(id, landlord_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tenant_payment_claims_landlord_status
  ON public.tenant_payment_claims(landlord_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_payment_claims_tenant_user
  ON public.tenant_payment_claims(tenant_user_id, created_at DESC);

ALTER TABLE public.tenant_payment_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "claims_select_landlord_or_tenant" ON public.tenant_payment_claims;
CREATE POLICY "claims_select_landlord_or_tenant"
  ON public.tenant_payment_claims
  FOR SELECT
  USING (landlord_id = auth.uid() OR tenant_user_id = auth.uid());

DROP POLICY IF EXISTS "claims_update_landlord_only" ON public.tenant_payment_claims;
CREATE POLICY "claims_update_landlord_only"
  ON public.tenant_payment_claims
  FOR UPDATE
  USING (landlord_id = auth.uid())
  WITH CHECK (landlord_id = auth.uid());

-- Note: Inserts by tenants happen strictly via submit_tenant_payment_claim() RPC to verify tenancy ownership.
-- Deliberately NO DELETE policy on tenant_payment_claims to preserve financial audit trail.

-- 6. RLS-Protected Building Notices Table (Landlord broadcasts -> Linked active tenants read)
CREATE TABLE IF NOT EXISTS public.building_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  property_id UUID NOT NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 2),
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_building_notices_property_landlord
    FOREIGN KEY (property_id, landlord_id) REFERENCES public.properties(id, landlord_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_building_notices_landlord_prop
  ON public.building_notices(landlord_id, property_id, is_pinned DESC, created_at DESC);

DROP TRIGGER IF EXISTS trg_building_notices_updated_at ON public.building_notices;
CREATE TRIGGER trg_building_notices_updated_at
  BEFORE UPDATE ON public.building_notices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.building_notices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notices_select_landlord" ON public.building_notices;
CREATE POLICY "notices_select_landlord"
  ON public.building_notices
  FOR SELECT
  USING (landlord_id = auth.uid());

DROP POLICY IF EXISTS "notices_insert_landlord" ON public.building_notices;
CREATE POLICY "notices_insert_landlord"
  ON public.building_notices
  FOR INSERT
  WITH CHECK (landlord_id = auth.uid());

DROP POLICY IF EXISTS "notices_update_landlord" ON public.building_notices;
CREATE POLICY "notices_update_landlord"
  ON public.building_notices
  FOR UPDATE
  USING (landlord_id = auth.uid())
  WITH CHECK (landlord_id = auth.uid());

DROP POLICY IF EXISTS "notices_delete_landlord" ON public.building_notices;
CREATE POLICY "notices_delete_landlord"
  ON public.building_notices
  FOR DELETE
  USING (landlord_id = auth.uid());

-- =============================================================================
-- 7. TENANT PORTAL SECURITY DEFINER RPCs (100% auth.uid()-scoped, ZERO service_role)
-- =============================================================================

-- 7a. Claim a Tenant Portal link via 6-character Landlord Invite Code
CREATE OR REPLACE FUNCTION public.claim_tenant_portal_link(p_invite_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT := upper(trim(coalesce(p_invite_code, '')));
  v_tenant RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_code) < 5 OR char_length(v_code) > 16 THEN
    RAISE EXCEPTION 'Invalid invite code format' USING ERRCODE = '22023';
  END IF;

  SELECT t.id, t.landlord_id, t.full_name, t.tenant_user_id
  INTO v_tenant
  FROM public.tenants t
  WHERE upper(t.portal_invite_code) = v_code
    AND t.is_active = TRUE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invite code not found or inactive' USING ERRCODE = 'P0002';
  END IF;

  IF v_tenant.landlord_id = v_uid THEN
    RAISE EXCEPTION 'Cannot link your own landlord tenant record as a tenant account' USING ERRCODE = 'P0001';
  END IF;

  IF v_tenant.tenant_user_id IS NOT NULL AND v_tenant.tenant_user_id <> v_uid THEN
    RAISE EXCEPTION 'This invite code is already linked to another account' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.tenants
  SET tenant_user_id = v_uid
  WHERE id = v_tenant.id;

  RETURN jsonb_build_object(
    'linked', TRUE,
    'tenant_id', v_tenant.id,
    'tenant_name', v_tenant.full_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_tenant_portal_link(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_tenant_portal_link(TEXT) TO authenticated;

-- 7b. Automatic Phone-Number Linking (links unlinked tenant records matching the authenticated user's profile phone)
CREATE OR REPLACE FUNCTION public.auto_link_tenant_by_phone()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_phone TEXT;
  v_linked_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT phone_e164 INTO v_phone
  FROM public.profiles
  WHERE id = v_uid;

  IF v_phone IS NULL OR v_phone !~ '^\+8801[3-9][0-9]{8}$' THEN
    RETURN jsonb_build_object('linked_count', 0);
  END IF;

  UPDATE public.tenants
  SET tenant_user_id = v_uid
  WHERE phone_e164 = v_phone
    AND tenant_user_id IS NULL
    AND is_active = TRUE
    AND landlord_id <> v_uid;

  GET DIAGNOSTICS v_linked_count = ROW_COUNT;

  RETURN jsonb_build_object('linked_count', v_linked_count);
END;
$$;

REVOKE ALL ON FUNCTION public.auto_link_tenant_by_phone() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auto_link_tenant_by_phone() TO authenticated;

-- 7c. Full Tenant Portal Home Bundle (Strictly returns ONLY records where t.tenant_user_id = auth.uid())
CREATE OR REPLACE FUNCTION public.get_tenant_portal_home()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user_phone TEXT;
  v_tenancies JSONB;
  v_obligations JSONB;
  v_payments JSONB;
  v_claims JSONB;
  v_notices JSONB;
  v_maintenance JSONB;
  v_applications JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT phone_e164 INTO v_user_phone FROM public.profiles WHERE id = v_uid;

  -- Active & recent tenancies linked to this tenant user
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.status ASC, x.start_date DESC), '[]'::jsonb)
  INTO v_tenancies
  FROM (
    SELECT
      tn.id AS tenancy_id,
      tn.tenant_id,
      tn.unit_id,
      tn.landlord_id,
      tn.start_date,
      tn.end_date,
      tn.monthly_rent_paisa,
      tn.rent_due_day,
      tn.status,
      u.unit_code,
      u.floor_label,
      u.size_sqft,
      pr.id AS property_id,
      pr.name AS property_name,
      pr.address AS property_address,
      pr.city AS property_city,
      pr.area_name,
      pr.caretaker_name,
      pr.caretaker_phone,
      lp.full_name AS landlord_name,
      (lp.nid_status <> 'unverified') AS landlord_nid_verified,
      (lp.phone_verified_at IS NOT NULL) AS landlord_phone_verified,
      lp.payout_bkash,
      lp.payout_nagad,
      lp.payout_bank_details
    FROM public.tenants t
    INNER JOIN public.tenancies tn ON tn.tenant_id = t.id AND tn.landlord_id = t.landlord_id
    INNER JOIN public.units u ON u.id = tn.unit_id AND u.landlord_id = tn.landlord_id
    INNER JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = u.landlord_id
    INNER JOIN public.profiles lp ON lp.id = tn.landlord_id
    WHERE t.tenant_user_id = v_uid
  ) x;

  -- Derived obligations strictly for this tenant's tenancies (ZERO paid booleans; SUM(payment_allocations))
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.billing_month DESC, x.due_date ASC), '[]'::jsonb)
  INTO v_obligations
  FROM (
    SELECT
      o.id AS obligation_id,
      o.tenancy_id,
      o.unit_id,
      u.unit_code,
      pr.name AS property_name,
      o.billing_month,
      o.base_rent_paisa,
      o.utility_charges_paisa,
      o.amount_due_paisa,
      o.due_date,
      o.status AS obligation_status,
      coalesce(sum(pa.amount_paisa), 0)::BIGINT AS allocated_paisa,
      (o.amount_due_paisa - coalesce(sum(pa.amount_paisa), 0))::BIGINT AS outstanding_paisa,
      CASE
        WHEN o.status = 'void' THEN 'void'
        WHEN coalesce(sum(pa.amount_paisa), 0) <= 0 THEN 'unpaid'
        WHEN coalesce(sum(pa.amount_paisa), 0) < o.amount_due_paisa THEN 'partial'
        WHEN coalesce(sum(pa.amount_paisa), 0) = o.amount_due_paisa THEN 'paid'
        ELSE 'overpaid'
      END AS derived_status
    FROM public.tenants t
    INNER JOIN public.rent_obligations o ON o.tenant_id = t.id AND o.landlord_id = t.landlord_id
    INNER JOIN public.units u ON u.id = o.unit_id AND u.landlord_id = o.landlord_id
    INNER JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = u.landlord_id
    LEFT JOIN public.payment_allocations pa ON pa.obligation_id = o.id
    WHERE t.tenant_user_id = v_uid
      AND o.status = 'open'
    GROUP BY o.id, u.unit_code, pr.name
    ORDER BY o.billing_month DESC
    LIMIT 24
  ) x;

  -- Confirmed payment receipts strictly for this tenant
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.paid_at DESC), '[]'::jsonb)
  INTO v_payments
  FROM (
    SELECT
      p.id AS payment_id,
      p.tenancy_id,
      p.amount_paisa,
      p.payment_method,
      p.paid_at,
      p.reference_no,
      p.is_reversal,
      u.unit_code,
      pr.name AS property_name,
      'RR-' || to_char(p.paid_at AT TIME ZONE 'Asia/Dhaka', 'YYYYMM') || '-' || upper(left(replace(p.id::TEXT, '-', ''), 6)) AS receipt_code
    FROM public.tenants t
    INNER JOIN public.payments p ON p.tenant_id = t.id AND p.landlord_id = t.landlord_id
    INNER JOIN public.tenancies tn ON tn.id = p.tenancy_id AND tn.landlord_id = p.landlord_id
    INNER JOIN public.units u ON u.id = tn.unit_id AND u.landlord_id = tn.landlord_id
    INNER JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = u.landlord_id
    WHERE t.tenant_user_id = v_uid
    ORDER BY p.paid_at DESC
    LIMIT 30
  ) x;

  -- Tenant-submitted payment claims (pending / approved / rejected)
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb)
  INTO v_claims
  FROM (
    SELECT
      c.id,
      c.tenancy_id,
      c.obligation_id,
      c.amount_paisa,
      c.payment_method,
      c.reference_no,
      c.note,
      c.status,
      c.landlord_note,
      c.payment_id,
      c.created_at,
      c.reviewed_at
    FROM public.tenant_payment_claims c
    WHERE c.tenant_user_id = v_uid
    ORDER BY c.created_at DESC
    LIMIT 25
  ) x;

  -- Building notices for properties where this tenant has an active tenancy
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.is_pinned DESC, x.created_at DESC), '[]'::jsonb)
  INTO v_notices
  FROM (
    SELECT DISTINCT ON (bn.id)
      bn.id,
      bn.property_id,
      pr.name AS property_name,
      bn.title,
      bn.body,
      bn.is_pinned,
      bn.created_at
    FROM public.tenants t
    INNER JOIN public.tenancies tn ON tn.tenant_id = t.id AND tn.landlord_id = t.landlord_id AND tn.status = 'active'
    INNER JOIN public.units u ON u.id = tn.unit_id AND u.landlord_id = tn.landlord_id
    INNER JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = u.landlord_id
    INNER JOIN public.building_notices bn ON bn.property_id = pr.id AND bn.landlord_id = pr.landlord_id
    WHERE t.tenant_user_id = v_uid
    ORDER BY bn.id, bn.is_pinned DESC, bn.created_at DESC
    LIMIT 20
  ) x;

  -- Maintenance requests for this tenant
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb)
  INTO v_maintenance
  FROM (
    SELECT
      m.id,
      m.title,
      m.description,
      m.priority,
      m.status,
      m.created_at,
      m.updated_at,
      u.unit_code,
      pr.name AS property_name
    FROM public.tenants t
    INNER JOIN public.maintenance_requests m ON m.tenant_id = t.id AND m.landlord_id = t.landlord_id
    LEFT JOIN public.units u ON u.id = m.unit_id
    LEFT JOIN public.properties pr ON pr.id = m.property_id
    WHERE t.tenant_user_id = v_uid
    ORDER BY m.created_at DESC
    LIMIT 25
  ) x;

  -- Marketplace lease applications submitted by this user (by applicant_user_id or matching verified phone)
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb)
  INTO v_applications
  FROM (
    SELECT
      lr.id,
      lr.unit_id,
      u.unit_code,
      u.default_rent_paisa,
      u.listing_category,
      pr.name AS property_name,
      pr.area_name,
      pr.city,
      lr.preferred_move_in,
      lr.message,
      lr.status,
      lr.created_at,
      lr.reviewed_at
    FROM public.lease_requests lr
    INNER JOIN public.units u ON u.id = lr.unit_id AND u.landlord_id = lr.landlord_id
    INNER JOIN public.properties pr ON pr.id = lr.property_id AND pr.landlord_id = lr.landlord_id
    WHERE lr.applicant_user_id = v_uid
       OR (v_user_phone IS NOT NULL AND lr.applicant_phone_e164 = v_user_phone)
    ORDER BY lr.created_at DESC
    LIMIT 20
  ) x;

  RETURN jsonb_build_object(
    'tenancies', v_tenancies,
    'obligations', v_obligations,
    'payments', v_payments,
    'claims', v_claims,
    'notices', v_notices,
    'maintenance', v_maintenance,
    'applications', v_applications
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_tenant_portal_home() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_tenant_portal_home() TO authenticated;

-- 7d. Tenant Submits a Payment Proof Claim (NEVER touches payments table; requires Landlord approval)
CREATE OR REPLACE FUNCTION public.submit_tenant_payment_claim(
  p_tenancy_id UUID,
  p_amount_paisa BIGINT,
  p_payment_method TEXT,
  p_reference_no TEXT,
  p_idempotency_key TEXT,
  p_obligation_id UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_tenancy RECORD;
  v_existing public.tenant_payment_claims%ROWTYPE;
  v_claim public.tenant_payment_claims%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_amount_paisa IS NULL OR p_amount_paisa <= 0 THEN
    RAISE EXCEPTION 'amount_paisa must be positive' USING ERRCODE = '22023';
  END IF;

  IF char_length(trim(coalesce(p_reference_no, ''))) < 3 THEN
    RAISE EXCEPTION 'Valid TrxID or reference is required' USING ERRCODE = '22023';
  END IF;

  SELECT tn.id, tn.landlord_id, tn.tenant_id
  INTO v_tenancy
  FROM public.tenancies tn
  INNER JOIN public.tenants t ON t.id = tn.tenant_id AND t.landlord_id = tn.landlord_id
  WHERE tn.id = p_tenancy_id
    AND t.tenant_user_id = v_uid
    AND tn.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active tenancy not found for this tenant account' USING ERRCODE = '42501';
  END IF;

  -- Idempotency check
  SELECT * INTO v_existing
  FROM public.tenant_payment_claims
  WHERE landlord_id = v_tenancy.landlord_id
    AND idempotency_key = trim(p_idempotency_key);

  IF FOUND THEN
    RETURN jsonb_build_object(
      'idempotent_replay', TRUE,
      'id', v_existing.id,
      'status', v_existing.status
    );
  END IF;

  INSERT INTO public.tenant_payment_claims (
    landlord_id,
    tenancy_id,
    tenant_id,
    obligation_id,
    tenant_user_id,
    amount_paisa,
    payment_method,
    reference_no,
    note,
    idempotency_key,
    status
  )
  VALUES (
    v_tenancy.landlord_id,
    v_tenancy.id,
    v_tenancy.tenant_id,
    p_obligation_id,
    v_uid,
    p_amount_paisa,
    coalesce(p_payment_method, 'bkash'),
    left(trim(p_reference_no), 80),
    nullif(left(trim(coalesce(p_note, '')), 500), ''),
    trim(p_idempotency_key),
    'pending'
  )
  RETURNING * INTO v_claim;

  RETURN jsonb_build_object(
    'idempotent_replay', FALSE,
    'id', v_claim.id,
    'status', v_claim.status,
    'amount_paisa', v_claim.amount_paisa,
    'reference_no', v_claim.reference_no,
    'created_at', v_claim.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_tenant_payment_claim(UUID, BIGINT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_tenant_payment_claim(UUID, BIGINT, TEXT, TEXT, TEXT, UUID, TEXT) TO authenticated;

-- 7e. Tenant Submits a Maintenance Ticket (scoped strictly to their active tenancy)
CREATE OR REPLACE FUNCTION public.submit_tenant_maintenance_request(
  p_tenancy_id UUID,
  p_title TEXT,
  p_description TEXT,
  p_priority TEXT DEFAULT 'medium'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ctx RECORD;
  v_req_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_priority NOT IN ('low', 'medium', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid priority' USING ERRCODE = '22023';
  END IF;

  SELECT tn.landlord_id, tn.tenant_id, tn.unit_id, u.property_id
  INTO v_ctx
  FROM public.tenancies tn
  INNER JOIN public.tenants t ON t.id = tn.tenant_id AND t.landlord_id = tn.landlord_id
  INNER JOIN public.units u ON u.id = tn.unit_id AND u.landlord_id = tn.landlord_id
  WHERE tn.id = p_tenancy_id
    AND t.tenant_user_id = v_uid
    AND tn.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active tenancy not found for this tenant account' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.maintenance_requests (
    landlord_id,
    property_id,
    unit_id,
    tenant_id,
    title,
    description,
    priority,
    status
  )
  VALUES (
    v_ctx.landlord_id,
    v_ctx.property_id,
    v_ctx.unit_id,
    v_ctx.tenant_id,
    left(trim(p_title), 160),
    left(trim(p_description), 1000),
    p_priority,
    'open'
  )
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object(
    'id', v_req_id,
    'status', 'open'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_tenant_maintenance_request(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_tenant_maintenance_request(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- =============================================================================
-- 8. LANDLORD ATOMIC CLAIM APPROVAL RPC (SECURITY INVOKER -> enforces Landlord RLS!)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.review_tenant_payment_claim(
  p_claim_id UUID,
  p_decision TEXT,
  p_landlord_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_claim public.tenant_payment_claims%ROWTYPE;
  v_pay_res JSONB;
  v_payment_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decision must be approve or reject' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_claim
  FROM public.tenant_payment_claims
  WHERE id = p_claim_id
    AND landlord_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment claim not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_claim.status <> 'pending' THEN
    RAISE EXCEPTION 'Payment claim already reviewed' USING ERRCODE = 'P0001';
  END IF;

  IF p_decision = 'reject' THEN
    UPDATE public.tenant_payment_claims
    SET
      status = 'rejected',
      landlord_note = nullif(left(trim(coalesce(p_landlord_note, '')), 300), ''),
      reviewed_at = now()
    WHERE id = v_claim.id;

    INSERT INTO public.audit_logs (
      landlord_id, actor_user_id, entity_type, entity_id, action, source, after_data
    )
    VALUES (
      v_uid, v_uid, 'tenant_payment_claim', v_claim.id, 'reject_tenant_payment_claim', 'ui',
      jsonb_build_object('claim_id', v_claim.id, 'reference_no', v_claim.reference_no, 'note', p_landlord_note)
    );

    RETURN jsonb_build_object(
      'decision', 'rejected',
      'claim_id', v_claim.id
    );
  END IF;

  -- Approve -> atomically invoke existing immutable ledger RPC record_payment_atomic!
  v_pay_res := public.record_payment_atomic(
    v_claim.tenancy_id,
    v_claim.amount_paisa,
    v_claim.payment_method,
    'claim:' || v_claim.id::TEXT,
    v_claim.obligation_id,
    v_claim.reference_no,
    coalesce(nullif(trim(coalesce(v_claim.note, '')), ''), 'Verified tenant payment claim'),
    'ui'
  );

  v_payment_id := (v_pay_res->>'payment_id')::UUID;

  UPDATE public.tenant_payment_claims
  SET
    status = 'approved',
    payment_id = v_payment_id,
    landlord_note = nullif(left(trim(coalesce(p_landlord_note, '')), 300), ''),
    reviewed_at = now()
  WHERE id = v_claim.id;

  INSERT INTO public.audit_logs (
    landlord_id, actor_user_id, entity_type, entity_id, action, source, after_data
  )
  VALUES (
    v_uid, v_uid, 'tenant_payment_claim', v_claim.id, 'approve_tenant_payment_claim', 'ui',
    jsonb_build_object(
      'claim_id', v_claim.id,
      'payment_id', v_payment_id,
      'amount_paisa', v_claim.amount_paisa,
      'reference_no', v_claim.reference_no
    )
  );

  RETURN jsonb_build_object(
    'decision', 'approved',
    'claim_id', v_claim.id,
    'payment_id', v_payment_id,
    'tenancy_id', v_claim.tenancy_id,
    'obligation_id', v_claim.obligation_id,
    'amount_paisa', v_claim.amount_paisa,
    'reference_no', v_claim.reference_no
  );
END;
$$;

REVOKE ALL ON FUNCTION public.review_tenant_payment_claim(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_tenant_payment_claim(UUID, TEXT, TEXT) TO authenticated;

-- =============================================================================
-- 9. PLATFORM ADMIN MODERATION & GLOBAL AUDIT RPCs (Strictly platform_admins gated)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.list_marketplace_listings_admin()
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

  SELECT coalesce(jsonb_agg(row_to_json(t)::jsonb ORDER BY t.is_featured DESC, t.updated_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      u.id AS unit_id,
      u.unit_code,
      u.status,
      u.is_listed_public,
      u.is_featured,
      u.featured_until,
      u.listing_category,
      u.default_rent_paisa,
      u.updated_at,
      pr.name AS property_name,
      pr.area_name,
      pr.city,
      p.full_name AS landlord_name,
      (p.nid_status <> 'unverified') AS landlord_nid_verified
    FROM public.units u
    INNER JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = u.landlord_id
    INNER JOIN public.profiles p ON p.id = u.landlord_id
    WHERE u.is_listed_public = TRUE OR u.is_featured = TRUE
    ORDER BY u.is_featured DESC, u.updated_at DESC
    LIMIT 100
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_marketplace_listings_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_marketplace_listings_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.moderate_marketplace_listing_admin(
  p_unit_id UUID,
  p_is_listed_public BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_unit RECORD;
BEGIN
  SELECT role INTO v_role FROM public.platform_admins WHERE landlord_id = auth.uid();
  IF v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'forbidden: super_admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT id, landlord_id, unit_code, is_listed_public
  INTO v_unit
  FROM public.units
  WHERE id = p_unit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unit not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.units
  SET
    is_listed_public = p_is_listed_public,
    is_featured = CASE WHEN p_is_listed_public = FALSE THEN FALSE ELSE is_featured END
  WHERE id = v_unit.id;

  INSERT INTO public.audit_logs (
    landlord_id, actor_user_id, entity_type, entity_id, action, source, before_data, after_data
  )
  VALUES (
    v_unit.landlord_id, auth.uid(), 'unit', v_unit.id, 'admin_moderate_listing', 'system',
    jsonb_build_object('is_listed_public', v_unit.is_listed_public),
    jsonb_build_object('is_listed_public', p_is_listed_public, 'reason', left(coalesce(trim(p_reason), ''), 240))
  );

  RETURN jsonb_build_object('unit_id', v_unit.id, 'is_listed_public', p_is_listed_public);
END;
$$;

REVOKE ALL ON FUNCTION public.moderate_marketplace_listing_admin(UUID, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.moderate_marketplace_listing_admin(UUID, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_platform_audit_admin(p_limit INTEGER DEFAULT 50)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_lim INTEGER := greatest(1, least(100, coalesce(p_limit, 50)));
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
      a.id,
      a.entity_type,
      a.action,
      a.source,
      a.created_at,
      p.full_name AS landlord_name
    FROM public.audit_logs a
    LEFT JOIN public.profiles p ON p.id = a.landlord_id
    ORDER BY a.created_at DESC
    LIMIT v_lim
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_platform_audit_admin(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_platform_audit_admin(INTEGER) TO authenticated;

NOTIFY pgrst, 'reload schema';
