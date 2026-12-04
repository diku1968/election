-- ============================================================================
-- GENERALIZED MULTI-ORGANIZATION ONLINE VOTING MANAGEMENT SYSTEM
-- File: sql/02_rls_policies.sql
-- Purpose: Row Level Security (RLS) policies & privilege escalation guards
-- ============================================================================

-- ----------------------------------------------------------------------------
-- HELPER FUNCTIONS (SECURITY DEFINER to prevent recursive RLS evaluation)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'super_admin'
          AND is_active = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.is_super_admin()
    OR EXISTS (
        SELECT 1
        FROM public.organization_admins oa
        JOIN public.profiles p ON p.id = oa.user_id
        JOIN public.organizations o ON o.id = oa.organization_id
        WHERE oa.organization_id = p_org_id
          AND oa.user_id = auth.uid()
          AND oa.is_active = TRUE
          AND p.is_active = TRUE
          AND p.role IN ('org_admin', 'super_admin')
          AND o.is_active = TRUE
    );
$$;

-- Guard against profile privilege escalation by non-super-admins
CREATE OR REPLACE FUNCTION public.guard_profile_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        IF NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
            RAISE EXCEPTION 'FORBIDDEN_ROLE_CHANGE: Only a Super Admin can modify user roles or activation status.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_escalation ON public.profiles;
CREATE TRIGGER trg_guard_profile_escalation
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_escalation();

-- Guard against org admins activating/deactivating organizations themselves
CREATE OR REPLACE FUNCTION public.guard_org_privileged_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
        IF NEW.is_active IS DISTINCT FROM OLD.is_active OR NEW.slug IS DISTINCT FROM OLD.slug THEN
            RAISE EXCEPTION 'FORBIDDEN_ORG_CHANGE: Only a Super Admin can change organization active status or slug.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_org_privileged_fields ON public.organizations;
CREATE TRIGGER trg_guard_org_privileged_fields
BEFORE UPDATE ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.guard_org_privileged_fields();

-- ----------------------------------------------------------------------------
-- ENABLE RLS ON ALL TABLES
-- ----------------------------------------------------------------------------
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_admin_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.elections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.election_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.election_voters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voting_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voter_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anonymous_ballots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ballot_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 1. PLATFORM SETTINGS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "platform_settings_select_all" ON public.platform_settings;
CREATE POLICY "platform_settings_select_all" ON public.platform_settings
    FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "platform_settings_update_super_admin" ON public.platform_settings;
CREATE POLICY "platform_settings_update_super_admin" ON public.platform_settings
    FOR UPDATE USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 2. ORGANIZATIONS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "organizations_select_authorized" ON public.organizations;
CREATE POLICY "organizations_select_authorized" ON public.organizations
    FOR SELECT USING (
        public.is_super_admin()
        OR EXISTS (
            SELECT 1 FROM public.organization_admins oa
            WHERE oa.organization_id = organizations.id
              AND oa.user_id = auth.uid()
              AND oa.is_active = TRUE
        )
    );

DROP POLICY IF EXISTS "organizations_insert_super_admin" ON public.organizations;
CREATE POLICY "organizations_insert_super_admin" ON public.organizations
    FOR INSERT WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "organizations_update_authorized" ON public.organizations;
CREATE POLICY "organizations_update_authorized" ON public.organizations
    FOR UPDATE USING (public.is_super_admin() OR public.is_org_admin(id))
    WITH CHECK (public.is_super_admin() OR public.is_org_admin(id));

DROP POLICY IF EXISTS "organizations_delete_super_admin" ON public.organizations;
CREATE POLICY "organizations_delete_super_admin" ON public.organizations
    FOR DELETE USING (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 3. PROFILES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_self_or_super" ON public.profiles;
CREATE POLICY "profiles_select_self_or_super" ON public.profiles
    FOR SELECT USING (id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "profiles_update_self_or_super" ON public.profiles;
CREATE POLICY "profiles_update_self_or_super" ON public.profiles
    FOR UPDATE USING (id = auth.uid() OR public.is_super_admin())
    WITH CHECK (id = auth.uid() OR public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 4. ORGANIZATION ADMINS & INVITES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "org_admins_select_authorized" ON public.organization_admins;
CREATE POLICY "org_admins_select_authorized" ON public.organization_admins
    FOR SELECT USING (
        public.is_super_admin()
        OR user_id = auth.uid()
        OR public.is_org_admin(organization_id)
    );

DROP POLICY IF EXISTS "org_admins_manage_super_admin" ON public.organization_admins;
CREATE POLICY "org_admins_manage_super_admin" ON public.organization_admins
    FOR ALL USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "org_invites_manage_super_admin" ON public.organization_admin_invites;
CREATE POLICY "org_invites_manage_super_admin" ON public.organization_admin_invites
    FOR ALL USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 5. ELECTIONS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "elections_select_org_admin" ON public.elections;
CREATE POLICY "elections_select_org_admin" ON public.elections
    FOR SELECT USING (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "elections_insert_org_admin" ON public.elections;
CREATE POLICY "elections_insert_org_admin" ON public.elections
    FOR INSERT WITH CHECK (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "elections_update_org_admin" ON public.elections;
CREATE POLICY "elections_update_org_admin" ON public.elections
    FOR UPDATE USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS "elections_delete_org_admin" ON public.elections;
CREATE POLICY "elections_delete_org_admin" ON public.elections
    FOR DELETE USING (public.is_org_admin(organization_id) AND status = 'draft');

-- ----------------------------------------------------------------------------
-- 6. ELECTION POSITIONS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "positions_all_org_admin" ON public.election_positions;
CREATE POLICY "positions_all_org_admin" ON public.election_positions
    FOR ALL USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));

-- ----------------------------------------------------------------------------
-- 7. CANDIDATES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "candidates_all_org_admin" ON public.candidates;
CREATE POLICY "candidates_all_org_admin" ON public.candidates
    FOR ALL USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));

-- ----------------------------------------------------------------------------
-- 8. VOTERS (Strictly isolated per organization; no anonymous access)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "voters_all_org_admin" ON public.voters;
CREATE POLICY "voters_all_org_admin" ON public.voters
    FOR ALL USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));

-- ----------------------------------------------------------------------------
-- 9. ELECTION VOTERS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "election_voters_all_org_admin" ON public.election_voters;
CREATE POLICY "election_voters_all_org_admin" ON public.election_voters
    FOR ALL USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));

-- ----------------------------------------------------------------------------
-- 10. VOTING ENTITLEMENTS (Read-only for org admin turnout tracking; no client writes)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "entitlements_select_org_admin" ON public.voting_entitlements;
CREATE POLICY "entitlements_select_org_admin" ON public.voting_entitlements
    FOR SELECT USING (public.is_org_admin(organization_id));

-- ----------------------------------------------------------------------------
-- 11. VOTER SESSIONS, ANONYMOUS BALLOTS, BALLOT SELECTIONS
-- Zero policies = completely blocked from direct PostgREST / JS client access.
-- Only SECURITY DEFINER RPC functions can read/write as strictly designed.
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 12. AUDIT LOGS (Read-only for authorized admins; inserts via RPC/admin)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "audit_logs_select_authorized" ON public.audit_logs;
CREATE POLICY "audit_logs_select_authorized" ON public.audit_logs
    FOR SELECT USING (
        public.is_super_admin()
        OR (organization_id IS NOT NULL AND public.is_org_admin(organization_id))
    );

DROP POLICY IF EXISTS "audit_logs_insert_authenticated" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_authenticated" ON public.audit_logs
    FOR INSERT WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_super_admin()
            OR (organization_id IS NOT NULL AND public.is_org_admin(organization_id))
        )
    );
