-- RentReady AI — Migration 006: Release B Schema (AppLink OTP Verification, Media Attachments & PDPA Closure Status)
-- Safe to apply on top of Migrations 001-005 without affecting any live financial ledger tables.
-- Invariants preserved:
-- - Integer-only columns (no floating-point types)
-- - 100% Row Level Security (landlord_id = auth.uid())
-- - Zero plaintext OTP storage (stores only AppLink reference_no & verification timestamp)

-- 1. Extend profiles with Banglalink OTP verification & PDPA account closure metadata
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'closure_requested')),
  ADD COLUMN IF NOT EXISTS closure_requested_at TIMESTAMPTZ;

-- 2. Short-lived AppLink OTP verification challenges (NEVER stores plaintext OTP codes)
CREATE TABLE IF NOT EXISTS public.otp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  phone_e164 TEXT NOT NULL CHECK (phone_e164 ~ '^\+8801[49][0-9]{8}$'),
  provider_reference_no TEXT NOT NULL CHECK (char_length(trim(provider_reference_no)) >= 3),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'expired', 'failed')),
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (landlord_id, provider_reference_no)
);

CREATE INDEX IF NOT EXISTS idx_otp_verifications_landlord
  ON public.otp_verifications(landlord_id, created_at DESC);

ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "otp_verifications_landlord_all" ON public.otp_verifications;
CREATE POLICY "otp_verifications_landlord_all" ON public.otp_verifications
  FOR ALL USING (landlord_id = auth.uid()) WITH CHECK (landlord_id = auth.uid());

-- 3. Private property, unit & maintenance photo attachments metadata (stored in private Supabase Storage bucket 'property-media')
CREATE TABLE IF NOT EXISTS public.media_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  landlord_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('property', 'unit', 'maintenance_request')),
  entity_id UUID NOT NULL,
  storage_path TEXT NOT NULL CHECK (char_length(trim(storage_path)) >= 5),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0 AND byte_size <= 5242880),
  caption TEXT CHECK (caption IS NULL OR char_length(caption) <= 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_attachments_entity
  ON public.media_attachments(landlord_id, entity_type, entity_id, created_at DESC);

ALTER TABLE public.media_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "media_attachments_landlord_all" ON public.media_attachments;
CREATE POLICY "media_attachments_landlord_all" ON public.media_attachments
  FOR ALL USING (landlord_id = auth.uid()) WITH CHECK (landlord_id = auth.uid());

-- Operator Note for Supabase Storage Activation (Phase 1.2):
-- Create private bucket 'property-media' in Supabase Dashboard (5 MB cap, image/jpeg, image/png, image/webp),
-- then enable Storage RLS policies restricting object name prefix to auth.uid()::text || '/%'.
