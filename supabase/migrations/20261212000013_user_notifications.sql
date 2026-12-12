-- RentReady AI — Migration 013: User / Tenant In-App Notification System
-- Adds:
-- 1. RLS-protected public.user_notifications table (bilingual EN + BN, integer BIGINT amount_paisa, TrxID & Receipt Code)
-- 2. Automatic Welcome notification on account signup (handle_new_user) + safe backfill for existing accounts
-- 3. Automatic Bill Paid notification trigger on public.payments (includes amount, payment method, TrxID, & QR receipt code)
-- 4. Claim Rejected notification inside review_tenant_payment_claim + Payment Proof Submitted notification
-- 5. Upgraded get_tenant_portal_home() returning notifications + unread_notifications_count
-- 6. auth.uid()-scoped mark_user_notification_read() RPC
--
-- Strictly preserves ALL AGENTS.md invariants:
-- - BIGINT *_paisa only (integer minor units only)
-- - 100% RLS coverage (landlord_id UUID NOT NULL + ENABLE ROW LEVEL SECURITY)
-- - Fixed SET search_path = public on all functions
-- - ZERO service_role in user routes

CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('welcome', 'bill_paid', 'claim_submitted', 'claim_rejected', 'system')),
  title_en TEXT NOT NULL,
  title_bn TEXT NOT NULL,
  body_en TEXT NOT NULL,
  body_bn TEXT NOT NULL,
  amount_paisa BIGINT CHECK (amount_paisa IS NULL OR amount_paisa >= 0),
  payment_method TEXT,
  reference_no TEXT,
  receipt_code TEXT,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created
  ON public.user_notifications(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread
  ON public.user_notifications(user_id, is_read)
  WHERE is_read = FALSE;

-- Guarantee at most 1 welcome notification per user and 1 bill_paid notification per payment
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_notifications_one_welcome
  ON public.user_notifications(user_id)
  WHERE type = 'welcome';

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_notifications_one_per_payment
  ON public.user_notifications(user_id, payment_id)
  WHERE type = 'bill_paid' AND payment_id IS NOT NULL;

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_notifications_select_own" ON public.user_notifications;
CREATE POLICY "user_notifications_select_own"
  ON public.user_notifications
  FOR SELECT
  USING (user_id = auth.uid() OR landlord_id = auth.uid());

DROP POLICY IF EXISTS "user_notifications_update_own" ON public.user_notifications;
CREATE POLICY "user_notifications_update_own"
  ON public.user_notifications
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Helper: Integer paisa to exact BDT text (ZERO floats)
CREATE OR REPLACE FUNCTION public.format_paisa_bdt_text(p_paisa BIGINT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_abs BIGINT := abs(coalesce(p_paisa, 0));
  v_taka BIGINT := v_abs / 100;
  v_rem BIGINT := v_abs % 100;
BEGIN
  IF v_rem = 0 THEN
    RETURN '৳' || v_taka::TEXT;
  END IF;
  RETURN '৳' || v_taka::TEXT || '.' || lpad(v_rem::TEXT, 2, '0');
END;
$$;

-- Helper: Idempotently insert a Welcome Notification for any user
CREATE OR REPLACE FUNCTION public.ensure_welcome_notification(p_user_id UUID, p_full_name TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := nullif(trim(coalesce(p_full_name, '')), '');
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.user_notifications (
    user_id,
    landlord_id,
    type,
    title_en,
    title_bn,
    body_en,
    body_bn
  )
  VALUES (
    p_user_id,
    p_user_id,
    'welcome',
    'Welcome to RentReady AI!',
    'RentReady AI-এ আপনাকে স্বাগতম!',
    coalesce(v_name || ', ', '') ||
      'Your account is ready. Link your flat using your landlord''s 6-character code (or browse 0% broker verified homes) to track monthly rent, submit TrxID proofs, and receive instant QR receipts.',
    coalesce(v_name || ', ', '') ||
      'আপনার অ্যাকাউন্ট তৈরি হয়েছে। বাড়িওয়ালার ৬-অক্ষরের কোড দিয়ে ফ্ল্যাট যুক্ত করুন অথবা ০% দালাল কমিশনে ভেরিফায়েড বাসা খুঁজুন — মাসিক ভাড়া, TrxID ও QR রসিদ সব এক জায়গায়!'
  )
  ON CONFLICT DO NOTHING;
END;
$$;

-- 1. Upgrade handle_new_user() to emit the Welcome notification automatically at account signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := COALESCE(NEW.raw_user_meta_data->>'account_role', 'landlord');
  v_phone TEXT := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'phone_e164', '')), '');
  v_name TEXT;
BEGIN
  IF v_role NOT IN ('landlord', 'tenant') THEN
    v_role := 'landlord';
  END IF;

  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, ''), '@', 1),
    CASE WHEN v_role = 'tenant' THEN 'Tenant' ELSE 'Landlord' END
  );

  INSERT INTO public.profiles (id, full_name, phone_e164, account_role)
  VALUES (
    NEW.id,
    v_name,
    CASE WHEN v_phone ~ '^\+8801[3-9][0-9]{8}$' THEN v_phone ELSE NULL END,
    v_role
  )
  ON CONFLICT (id) DO NOTHING;

  PERFORM public.ensure_welcome_notification(NEW.id, v_name);
  RETURN NEW;
END;
$$;

-- Backfill Welcome notification for existing accounts cleanly
INSERT INTO public.user_notifications (
  user_id,
  landlord_id,
  type,
  title_en,
  title_bn,
  body_en,
  body_bn
)
SELECT
  p.id,
  p.id,
  'welcome',
  'Welcome to RentReady AI!',
  'RentReady AI-এ আপনাকে স্বাগতম!',
  coalesce(nullif(trim(p.full_name), '') || ', ', '') ||
    'Your account is ready. Link your flat using your landlord''s 6-character code (or browse 0% broker verified homes) to track monthly rent, submit TrxID proofs, and receive instant QR receipts.',
  coalesce(nullif(trim(p.full_name), '') || ', ', '') ||
    'আপনার অ্যাকাউন্ট তৈরি হয়েছে। বাড়িওয়ালার ৬-অক্ষরের কোড দিয়ে ফ্ল্যাট যুক্ত করুন অথবা ০% দালাল কমিশনে ভেরিফায়েড বাসা খুঁজুন — মাসিক ভাড়া, TrxID ও QR রসিদ সব এক জায়গায়!'
FROM public.profiles p
ON CONFLICT DO NOTHING;

-- 2. Trigger: Automatic Bill Paid Notification whenever ANY confirmed rent payment is recorded
CREATE OR REPLACE FUNCTION public.trg_notify_tenant_on_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_user_id UUID;
  v_unit_code TEXT;
  v_prop_name TEXT;
  v_amt_text TEXT;
  v_method_label TEXT;
  v_receipt_code TEXT;
  v_trx_label TEXT;
BEGIN
  IF NEW.is_reversal = TRUE OR NEW.amount_paisa <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT t.tenant_user_id, u.unit_code, pr.name
  INTO v_tenant_user_id, v_unit_code, v_prop_name
  FROM public.tenants t
  INNER JOIN public.tenancies tn ON tn.id = NEW.tenancy_id AND tn.landlord_id = NEW.landlord_id
  INNER JOIN public.units u ON u.id = tn.unit_id AND u.landlord_id = NEW.landlord_id
  INNER JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = NEW.landlord_id
  WHERE t.id = NEW.tenant_id AND t.landlord_id = NEW.landlord_id;

  IF v_tenant_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_amt_text := public.format_paisa_bdt_text(NEW.amount_paisa);
  v_method_label := upper(coalesce(NEW.payment_method, 'CASH'));
  v_receipt_code :=
    'RR-' || to_char(NEW.paid_at AT TIME ZONE 'Asia/Dhaka', 'YYYYMM') || '-' ||
    upper(left(replace(NEW.id::TEXT, '-', ''), 6));
  v_trx_label := nullif(trim(coalesce(NEW.reference_no, '')), '');

  INSERT INTO public.user_notifications (
    user_id,
    landlord_id,
    type,
    title_en,
    title_bn,
    body_en,
    body_bn,
    amount_paisa,
    payment_method,
    reference_no,
    receipt_code,
    payment_id
  )
  VALUES (
    v_tenant_user_id,
    NEW.landlord_id,
    'bill_paid',
    'Monthly Rent Bill Paid — ' || v_amt_text,
    'মাসিক ভাড়ার বিল পরিশোধিত — ' || v_amt_text,
    'Your rent payment of ' || v_amt_text || ' via ' || v_method_label ||
      ' for Unit ' || coalesce(v_unit_code, '-') || ' (' || coalesce(v_prop_name, 'Property') || ') has been confirmed.' ||
      CASE WHEN v_trx_label IS NOT NULL THEN ' TrxID: ' || v_trx_label || '.' ELSE '' END ||
      ' Receipt ID: ' || v_receipt_code || '.',
    coalesce(v_prop_name, 'ভবন') || '-এর ফ্ল্যাট ' || coalesce(v_unit_code, '-') ||
      '-এর ' || v_amt_text || ' ভাড়া (' || v_method_label || ') সফলভাবে পরিশোধ নিশ্চিত হয়েছে।' ||
      CASE WHEN v_trx_label IS NOT NULL THEN ' TrxID: ' || v_trx_label || '।' ELSE '' END ||
      ' রসিদ নম্বর: ' || v_receipt_code || '।',
    NEW.amount_paisa,
    NEW.payment_method,
    v_trx_label,
    v_receipt_code,
    NEW.id
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_tenant_after_payment_insert ON public.payments;
CREATE TRIGGER notify_tenant_after_payment_insert
  AFTER INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_tenant_on_payment();

-- 3. Trigger: Notify Tenant when a submitted Payment Claim is created or rejected
CREATE OR REPLACE FUNCTION public.trg_notify_tenant_on_claim_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_amt_text TEXT := public.format_paisa_bdt_text(NEW.amount_paisa);
  v_method_label TEXT := upper(coalesce(NEW.payment_method, 'BKASH'));
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.user_notifications (
      user_id,
      landlord_id,
      type,
      title_en,
      title_bn,
      body_en,
      body_bn,
      amount_paisa,
      payment_method,
      reference_no
    )
    VALUES (
      NEW.tenant_user_id,
      NEW.landlord_id,
      'claim_submitted',
      'Payment Proof Submitted — ' || v_amt_text,
      'পেমেন্ট প্রুফ জমা হয়েছে — ' || v_amt_text,
      'Your ' || v_method_label || ' payment proof of ' || v_amt_text ||
        ' (TrxID: ' || NEW.reference_no || ') was sent to your landlord for verification.',
      'আপনার ' || v_amt_text || ' (' || v_method_label || ', TrxID: ' || NEW.reference_no ||
        ') পেমেন্ট প্রুফ যাচাইয়ের জন্য বাড়িওয়ালার কাছে পাঠানো হয়েছে।',
      NEW.amount_paisa,
      NEW.payment_method,
      NEW.reference_no
    );
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'rejected' THEN
    INSERT INTO public.user_notifications (
      user_id,
      landlord_id,
      type,
      title_en,
      title_bn,
      body_en,
      body_bn,
      amount_paisa,
      payment_method,
      reference_no
    )
    VALUES (
      NEW.tenant_user_id,
      NEW.landlord_id,
      'claim_rejected',
      'Payment Proof Needs Review — ' || v_amt_text,
      'পেমেন্ট প্রুফ যাচাই অসম্পূর্ণ — ' || v_amt_text,
      'Your ' || v_method_label || ' claim (TrxID: ' || NEW.reference_no || ') was not approved.' ||
        CASE WHEN nullif(trim(coalesce(NEW.landlord_note, '')), '') IS NOT NULL
          THEN ' Note: ' || trim(NEW.landlord_note)
          ELSE ' Please verify the TrxID and resubmit.'
        END,
      'আপনার ' || v_method_label || ' পেমেন্ট প্রুফ (TrxID: ' || NEW.reference_no || ') অনুমোদিত হয়নি।' ||
        CASE WHEN nullif(trim(coalesce(NEW.landlord_note, '')), '') IS NOT NULL
          THEN ' মন্তব্য: ' || trim(NEW.landlord_note)
          ELSE ' অনুগ্রহ করে TrxID যাচাই করে পুনরায় জমা দিন।'
        END,
      NEW.amount_paisa,
      NEW.payment_method,
      NEW.reference_no
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_tenant_on_claim_change ON public.tenant_payment_claims;
CREATE TRIGGER notify_tenant_on_claim_change
  AFTER INSERT OR UPDATE ON public.tenant_payment_claims
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_tenant_on_claim_event();

-- 4. Backfill recent Bill Paid notifications when a tenant links their flat (after payments already existed)
CREATE OR REPLACE FUNCTION public.backfill_tenant_payment_notifications(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.user_notifications (
    user_id,
    landlord_id,
    type,
    title_en,
    title_bn,
    body_en,
    body_bn,
    amount_paisa,
    payment_method,
    reference_no,
    receipt_code,
    payment_id,
    created_at
  )
  SELECT
    p_user_id,
    p.landlord_id,
    'bill_paid',
    'Monthly Rent Bill Paid — ' || public.format_paisa_bdt_text(p.amount_paisa),
    'মাসিক ভাড়ার বিল পরিশোধিত — ' || public.format_paisa_bdt_text(p.amount_paisa),
    'Your rent payment of ' || public.format_paisa_bdt_text(p.amount_paisa) || ' via ' ||
      upper(coalesce(p.payment_method, 'CASH')) || ' for Unit ' || coalesce(u.unit_code, '-') ||
      ' (' || coalesce(pr.name, 'Property') || ') is confirmed.' ||
      CASE WHEN nullif(trim(coalesce(p.reference_no, '')), '') IS NOT NULL
        THEN ' TrxID: ' || trim(p.reference_no) || '.'
        ELSE ''
      END ||
      ' Receipt ID: RR-' || to_char(p.paid_at AT TIME ZONE 'Asia/Dhaka', 'YYYYMM') || '-' ||
      upper(left(replace(p.id::TEXT, '-', ''), 6)) || '.',
    coalesce(pr.name, 'ভবন') || '-এর ফ্ল্যাট ' || coalesce(u.unit_code, '-') || '-এর ' ||
      public.format_paisa_bdt_text(p.amount_paisa) || ' ভাড়া (' ||
      upper(coalesce(p.payment_method, 'CASH')) || ') পরিশোধ নিশ্চিত হয়েছে।' ||
      CASE WHEN nullif(trim(coalesce(p.reference_no, '')), '') IS NOT NULL
        THEN ' TrxID: ' || trim(p.reference_no) || '।'
        ELSE ''
      END ||
      ' রসিদ নম্বর: RR-' || to_char(p.paid_at AT TIME ZONE 'Asia/Dhaka', 'YYYYMM') || '-' ||
      upper(left(replace(p.id::TEXT, '-', ''), 6)) || '।',
    p.amount_paisa,
    p.payment_method,
    nullif(trim(coalesce(p.reference_no, '')), ''),
    'RR-' || to_char(p.paid_at AT TIME ZONE 'Asia/Dhaka', 'YYYYMM') || '-' ||
      upper(left(replace(p.id::TEXT, '-', ''), 6)),
    p.id,
    p.paid_at
  FROM public.tenants t
  INNER JOIN public.payments p ON p.tenant_id = t.id AND p.landlord_id = t.landlord_id
  INNER JOIN public.tenancies tn ON tn.id = p.tenancy_id AND tn.landlord_id = p.landlord_id
  INNER JOIN public.units u ON u.id = tn.unit_id AND u.landlord_id = p.landlord_id
  INNER JOIN public.properties pr ON pr.id = u.property_id AND pr.landlord_id = p.landlord_id
  WHERE t.tenant_user_id = p_user_id
    AND p.is_reversal = FALSE
    AND p.amount_paisa > 0
  ORDER BY p.paid_at DESC
  LIMIT 10
  ON CONFLICT DO NOTHING;
END;
$$;

-- 5. Upgrade get_tenant_portal_home() to include notifications & unread_notifications_count
CREATE OR REPLACE FUNCTION public.get_tenant_portal_home()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user_phone TEXT;
  v_user_name TEXT;
  v_tenancies JSONB;
  v_obligations JSONB;
  v_payments JSONB;
  v_claims JSONB;
  v_notices JSONB;
  v_maintenance JSONB;
  v_applications JSONB;
  v_notifications JSONB;
  v_unread_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT phone_e164, full_name INTO v_user_phone, v_user_name
  FROM public.profiles
  WHERE id = v_uid;

  -- Idempotently ensure Welcome notification and recent confirmed bill_paid notifications exist
  PERFORM public.ensure_welcome_notification(v_uid, v_user_name);
  PERFORM public.backfill_tenant_payment_notifications(v_uid);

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

  -- Derived obligations strictly for this tenant's tenancies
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

  -- Tenant-submitted payment claims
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

  -- Building notices for active tenancies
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

  -- Marketplace lease applications submitted by this user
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

  -- User notifications (Welcome + Bill Paid with TrxID & Receipt Code + Claim updates)
  SELECT coalesce(jsonb_agg(row_to_json(x)::jsonb ORDER BY x.created_at DESC), '[]'::jsonb)
  INTO v_notifications
  FROM (
    SELECT
      un.id,
      un.type,
      un.title_en,
      un.title_bn,
      un.body_en,
      un.body_bn,
      un.amount_paisa,
      un.payment_method,
      un.reference_no,
      un.receipt_code,
      un.payment_id,
      un.is_read,
      un.read_at,
      un.created_at
    FROM public.user_notifications un
    WHERE un.user_id = v_uid
    ORDER BY un.created_at DESC
    LIMIT 30
  ) x;

  SELECT count(*)::INTEGER
  INTO v_unread_count
  FROM public.user_notifications
  WHERE user_id = v_uid AND is_read = FALSE;

  RETURN jsonb_build_object(
    'tenancies', v_tenancies,
    'obligations', v_obligations,
    'payments', v_payments,
    'claims', v_claims,
    'notices', v_notices,
    'maintenance', v_maintenance,
    'applications', v_applications,
    'notifications', v_notifications,
    'unread_notifications_count', v_unread_count
  );
END;
$$;

-- 6. Mark single notification or ALL unread notifications as read (strictly auth.uid()-scoped)
CREATE OR REPLACE FUNCTION public.mark_user_notification_read(p_notification_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_updated INTEGER := 0;
  v_remaining INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_notification_id IS NULL THEN
    UPDATE public.user_notifications
    SET is_read = TRUE, read_at = now()
    WHERE user_id = v_uid AND is_read = FALSE;
  ELSE
    UPDATE public.user_notifications
    SET is_read = TRUE, read_at = now()
    WHERE id = p_notification_id AND user_id = v_uid AND is_read = FALSE;
  END IF;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  SELECT count(*)::INTEGER INTO v_remaining
  FROM public.user_notifications
  WHERE user_id = v_uid AND is_read = FALSE;

  RETURN jsonb_build_object(
    'updated_count', v_updated,
    'unread_count', v_remaining
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_user_notification_read(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_user_notification_read(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
