-- Migration 007: Banglalink AppLink Masked Subscriber ID Support
-- Per official hSenidMobileCPaaS/Applink-as-a-Skill:
-- Masked AppLink apps return an opaque subscriberId (e.g. tel:B%3D...) on /otp/verify
-- which must be stored as-is and passed to /sms/send instead of the raw MSISDN.
-- Strictly RLS-protected via existing profiles & tenants landlord_id policies.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS applink_subscriber_id TEXT NULL
    CHECK (applink_subscriber_id IS NULL OR applink_subscriber_id ~ '^tel:[^\s]{3,200}$');

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS applink_subscriber_id TEXT NULL
    CHECK (applink_subscriber_id IS NULL OR applink_subscriber_id ~ '^tel:[^\s]{3,200}$'),
  ADD COLUMN IF NOT EXISTS applink_verified_at TIMESTAMPTZ NULL;

NOTIFY pgrst, 'reload schema';
