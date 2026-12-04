-- ============================================================================
-- GENERALIZED MULTI-ORGANIZATION ONLINE VOTING MANAGEMENT SYSTEM
-- File: sql/04_storage_and_seed.sql
-- Purpose: Supabase Storage bucket for candidate photos & Super Admin bootstrap
-- ============================================================================

-- 1. Create public bucket for candidate photographs & organization logos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'voting-media',
    'voting-media',
    TRUE,
    2097152, -- 2 MB max per image
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
    public = TRUE,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 2. Storage RLS Policies (Files stored under `<organization_id>/<filename>`)
DROP POLICY IF EXISTS "voting_media_public_read" ON storage.objects;
CREATE POLICY "voting_media_public_read"
ON storage.objects FOR SELECT
USING (bucket_id = 'voting-media');

DROP POLICY IF EXISTS "voting_media_org_admin_insert" ON storage.objects;
CREATE POLICY "voting_media_org_admin_insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'voting-media'
    AND (
        public.is_super_admin()
        OR public.is_org_admin(((storage.foldername(name))[1])::uuid)
    )
);

DROP POLICY IF EXISTS "voting_media_org_admin_update" ON storage.objects;
CREATE POLICY "voting_media_org_admin_update"
ON storage.objects FOR UPDATE
TO authenticated
USING (
    bucket_id = 'voting-media'
    AND (
        public.is_super_admin()
        OR public.is_org_admin(((storage.foldername(name))[1])::uuid)
    )
);

DROP POLICY IF EXISTS "voting_media_org_admin_delete" ON storage.objects;
CREATE POLICY "voting_media_org_admin_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
    bucket_id = 'voting-media'
    AND (
        public.is_super_admin()
        OR public.is_org_admin(((storage.foldername(name))[1])::uuid)
    )
);

-- ============================================================================
-- FIRST SUPER ADMIN BOOTSTRAP (Run manually AFTER signing up in login.html)
-- Replace 'admin@yourorganization.org' with your registered Supabase Auth email:
--
-- UPDATE public.profiles
-- SET role = 'super_admin', is_active = TRUE
-- WHERE lower(email) = lower('admin@yourorganization.org');
-- ============================================================================
