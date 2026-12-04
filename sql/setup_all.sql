-- ============================================================================
-- GENERALIZED MULTI-ORGANIZATION ONLINE VOTING MANAGEMENT SYSTEM
-- File: sql/01_schema.sql
-- Purpose: Core database schema, constraints, indexes, and integrity triggers
-- ============================================================================

-- Enable required extensions in Supabase
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;

-- ----------------------------------------------------------------------------
-- 1. PLATFORM SETTINGS (Singleton configuration managed by Super Admin)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    platform_name TEXT NOT NULL DEFAULT 'CivicVote Institutional Voting Platform',
    platform_name_gu TEXT NOT NULL DEFAULT 'àª¸àª¿àªµàª¿àª•àªµà«‹àªŸ àª¸àª‚àª¸à«àª¥àª¾àª•à«€àª¯ àª®àª¤àª¦àª¾àª¨ àªªà«àª²à«‡àªŸàª«à«‹àª°à«àª®',
    default_language TEXT NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'gu')),
    require_pin_verification BOOLEAN NOT NULL DEFAULT FALSE,
    voter_session_ttl_minutes INTEGER NOT NULL DEFAULT 30 CHECK (voter_session_ttl_minutes BETWEEN 5 AND 180),
    maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
    support_email TEXT DEFAULT 'support@example.org',
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. ORGANIZATIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(trim(name)) >= 2),
    name_gu TEXT,
    slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
    org_type TEXT NOT NULL CHECK (org_type IN (
        'cooperative_bank',
        'cooperative_society',
        'company',
        'rotary_club',
        'association',
        'housing_society',
        'general_election',
        'other'
    )),
    registration_no TEXT,
    address TEXT,
    contact_email TEXT,
    contact_phone TEXT,
    logo_url TEXT,
    verification_mode TEXT NOT NULL DEFAULT 'mobile_match' CHECK (verification_mode IN ('mobile_match', 'mobile_and_pin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizations_active ON public.organizations (is_active);
CREATE INDEX IF NOT EXISTS idx_organizations_slug ON public.organizations (slug);

-- ----------------------------------------------------------------------------
-- 3. PROFILES (Linked to Supabase auth.users for Super Admins & Org Admins)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL DEFAULT '',
    phone TEXT,
    role TEXT NOT NULL DEFAULT 'pending' CHECK (role IN ('super_admin', 'org_admin', 'pending')),
    preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'gu')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (lower(email));

-- ----------------------------------------------------------------------------
-- 4. ORGANIZATION ADMINS & PENDING ADMIN INVITES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_admins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role_title TEXT NOT NULL DEFAULT 'Election Officer',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_admins_org ON public.organization_admins (organization_id) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_org_admins_user ON public.organization_admins (user_id) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS public.organization_admin_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    role_title TEXT NOT NULL DEFAULT 'Election Officer',
    invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    claimed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, email)
);

CREATE INDEX IF NOT EXISTS idx_org_admin_invites_email ON public.organization_admin_invites (lower(email)) WHERE claimed_at IS NULL;

-- ----------------------------------------------------------------------------
-- 5. ELECTIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.elections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
    title_gu TEXT,
    description TEXT,
    description_gu TEXT,
    voting_format TEXT NOT NULL DEFAULT 'single_choice' CHECK (voting_format IN ('single_choice', 'multi_position', 'multi_seat')),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'active', 'completed')),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    results_published BOOLEAN NOT NULL DEFAULT FALSE,
    results_published_at TIMESTAMPTZ,
    results_published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (end_at > start_at),
    CHECK (results_published = FALSE OR status = 'completed')
);

CREATE INDEX IF NOT EXISTS idx_elections_org_status ON public.elections (organization_id, status);
CREATE INDEX IF NOT EXISTS idx_elections_dates ON public.elections (start_at, end_at);

-- ----------------------------------------------------------------------------
-- 6. ELECTION POSITIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.election_positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    election_id UUID NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
    title_gu TEXT,
    description TEXT,
    max_seats INTEGER NOT NULL DEFAULT 1 CHECK (max_seats >= 1 AND max_seats <= 50),
    display_order INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_positions_election ON public.election_positions (election_id, display_order);
CREATE INDEX IF NOT EXISTS idx_positions_org ON public.election_positions (organization_id);

-- ----------------------------------------------------------------------------
-- 7. CANDIDATES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    election_id UUID NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
    position_id UUID NOT NULL REFERENCES public.election_positions(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    full_name_gu TEXT,
    bio TEXT,
    bio_gu TEXT,
    manifesto TEXT,
    photo_url TEXT,
    display_order INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_candidates_election ON public.candidates (election_id);
CREATE INDEX IF NOT EXISTS idx_candidates_position ON public.candidates (position_id, display_order);
CREATE INDEX IF NOT EXISTS idx_candidates_org ON public.candidates (organization_id);

-- ----------------------------------------------------------------------------
-- 8. VOTERS (Identity Registry â€” strictly isolated per organization)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.voters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    member_id TEXT NOT NULL CHECK (char_length(trim(member_id)) >= 1),
    full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    mobile_number TEXT NOT NULL CHECK (char_length(regexp_replace(mobile_number, '[^0-9]', '', 'g')) >= 8),
    verification_pin_hash TEXT,
    email TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_voters_org_active ON public.voters (organization_id, is_active);
CREATE INDEX IF NOT EXISTS idx_voters_org_member ON public.voters (organization_id, upper(member_id));

-- ----------------------------------------------------------------------------
-- 9. ELECTION VOTERS (Eligibility mapping per election)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.election_voters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    election_id UUID NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    voter_id UUID NOT NULL REFERENCES public.voters(id) ON DELETE CASCADE,
    is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (election_id, voter_id)
);

CREATE INDEX IF NOT EXISTS idx_election_voters_election ON public.election_voters (election_id) WHERE is_eligible = TRUE;
CREATE INDEX IF NOT EXISTS idx_election_voters_voter ON public.election_voters (voter_id);

-- ----------------------------------------------------------------------------
-- 10. VOTING ENTITLEMENTS (Tracks WHETHER a voter voted â€” NEVER WHAT they voted)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.voting_entitlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    election_id UUID NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    voter_id UUID NOT NULL REFERENCES public.voters(id) ON DELETE CASCADE,
    has_voted BOOLEAN NOT NULL DEFAULT FALSE,
    consumed_at TIMESTAMPTZ,
    receipt_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (election_id, voter_id)
);

CREATE INDEX IF NOT EXISTS idx_entitlements_election_voted ON public.voting_entitlements (election_id, has_voted);
CREATE INDEX IF NOT EXISTS idx_entitlements_voter ON public.voting_entitlements (voter_id);

-- ----------------------------------------------------------------------------
-- 11. VOTER SESSIONS (Server-side authenticated voter sessions; opaque tokens)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.voter_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    voter_id UUID NOT NULL REFERENCES public.voters(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_voter_sessions_hash ON public.voter_sessions (token_hash) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_voter_sessions_expires ON public.voter_sessions (expires_at);

-- ----------------------------------------------------------------------------
-- 12. ANONYMOUS BALLOTS (Completely decoupled from voter_id & entitlement_id)
-- Note: submitted_at is truncated to the minute to prevent timing correlation
-- attacks between voting_entitlements.consumed_at and anonymous_ballots.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.anonymous_ballots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    election_id UUID NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    ballot_hash TEXT NOT NULL UNIQUE,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('minute', NOW())
);

CREATE INDEX IF NOT EXISTS idx_anonymous_ballots_election ON public.anonymous_ballots (election_id);

-- ----------------------------------------------------------------------------
-- 13. BALLOT SELECTIONS (Zero voter identity columns)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ballot_selections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ballot_id UUID NOT NULL REFERENCES public.anonymous_ballots(id) ON DELETE CASCADE,
    election_id UUID NOT NULL REFERENCES public.elections(id) ON DELETE CASCADE,
    position_id UUID NOT NULL REFERENCES public.election_positions(id) ON DELETE CASCADE,
    candidate_id UUID NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
    UNIQUE (ballot_id, position_id, candidate_id)
);

CREATE INDEX IF NOT EXISTS idx_ballot_selections_election ON public.ballot_selections (election_id);
CREATE INDEX IF NOT EXISTS idx_ballot_selections_candidate ON public.ballot_selections (candidate_id);
CREATE INDEX IF NOT EXISTS idx_ballot_selections_position ON public.ballot_selections (position_id);

-- ----------------------------------------------------------------------------
-- 14. AUDIT LOGS (Immutable administrative & security audit trail)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    actor_role TEXT NOT NULL DEFAULT 'system',
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_time ON public.audit_logs (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_time ON public.audit_logs (created_at DESC);

-- ============================================================================
-- INTEGRITY TRIGGERS
-- ============================================================================

-- Generic updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_organizations_updated ON public.organizations;
CREATE TRIGGER trg_organizations_updated BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_org_admins_updated ON public.organization_admins;
CREATE TRIGGER trg_org_admins_updated BEFORE UPDATE ON public.organization_admins FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_elections_updated ON public.elections;
CREATE TRIGGER trg_elections_updated BEFORE UPDATE ON public.elections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_positions_updated ON public.election_positions;
CREATE TRIGGER trg_positions_updated BEFORE UPDATE ON public.election_positions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_candidates_updated ON public.candidates;
CREATE TRIGGER trg_candidates_updated BEFORE UPDATE ON public.candidates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_voters_updated ON public.voters;
CREATE TRIGGER trg_voters_updated BEFORE UPDATE ON public.voters FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Normalize voter mobile numbers & member_id on insert/update
CREATE OR REPLACE FUNCTION public.normalize_voter_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.member_id := upper(trim(NEW.member_id));
    NEW.full_name := trim(NEW.full_name);
    NEW.mobile_number := regexp_replace(NEW.mobile_number, '[^0-9]', '', 'g');
    IF char_length(NEW.mobile_number) < 8 THEN
        RAISE EXCEPTION 'INVALID_MOBILE_NUMBER: Registered mobile number must contain at least 8 digits.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_voters_normalize ON public.voters;
CREATE TRIGGER trg_voters_normalize BEFORE INSERT OR UPDATE ON public.voters FOR EACH ROW EXECUTE FUNCTION public.normalize_voter_fields();

-- Sync voting_entitlements automatically when election_voters is added/updated
CREATE OR REPLACE FUNCTION public.sync_voting_entitlement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.is_eligible = TRUE THEN
        INSERT INTO public.voting_entitlements (election_id, organization_id, voter_id, has_voted)
        VALUES (NEW.election_id, NEW.organization_id, NEW.voter_id, FALSE)
        ON CONFLICT (election_id, voter_id) DO NOTHING;
    ELSE
        -- Only remove unconsumed entitlements when marking ineligible
        DELETE FROM public.voting_entitlements
        WHERE election_id = NEW.election_id
          AND voter_id = NEW.voter_id
          AND has_voted = FALSE;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_voting_entitlement ON public.election_voters;
CREATE TRIGGER trg_sync_voting_entitlement
AFTER INSERT OR UPDATE OF is_eligible ON public.election_voters
FOR EACH ROW EXECUTE FUNCTION public.sync_voting_entitlement();

-- Prevent removing or modifying candidates after voting starts (or if election is active/completed)
CREATE OR REPLACE FUNCTION public.guard_candidate_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_status TEXT;
    v_ballot_count INTEGER;
    v_election_id UUID;
BEGIN
    v_election_id := COALESCE(NEW.election_id, OLD.election_id);
    SELECT status INTO v_status FROM public.elections WHERE id = v_election_id;

    IF TG_OP = 'DELETE' THEN
        IF v_status IN ('active', 'completed') THEN
            RAISE EXCEPTION 'CANNOT_REMOVE_CANDIDATE_AFTER_START: Candidates can only be removed before voting starts (draft or scheduled).';
        END IF;
        SELECT COUNT(*) INTO v_ballot_count FROM public.anonymous_ballots WHERE election_id = v_election_id;
        IF v_ballot_count > 0 THEN
            RAISE EXCEPTION 'CANNOT_REMOVE_CANDIDATE_WITH_VOTES: Ballots already exist for this election.';
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' AND v_status = 'completed' THEN
        RAISE EXCEPTION 'CANNOT_EDIT_COMPLETED_ELECTION_CANDIDATE: Completed elections are immutable.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_candidate_mutation ON public.candidates;
CREATE TRIGGER trg_guard_candidate_mutation
BEFORE UPDATE OR DELETE ON public.candidates
FOR EACH ROW EXECUTE FUNCTION public.guard_candidate_mutation();

-- Prevent tampering with immutable ballots, selections, and audit logs
CREATE OR REPLACE FUNCTION public.prevent_immutable_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'IMMUTABLE_RECORD: % records cannot be modified or deleted.', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_ballots ON public.anonymous_ballots;
CREATE TRIGGER trg_immutable_ballots BEFORE UPDATE OR DELETE ON public.anonymous_ballots FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_selections ON public.ballot_selections;
CREATE TRIGGER trg_immutable_selections BEFORE UPDATE OR DELETE ON public.ballot_selections FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON public.audit_logs;
CREATE TRIGGER trg_immutable_audit_logs BEFORE UPDATE OR DELETE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_mutation();

-- Automatically create profile and claim any pending org_admin invite on auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_invite RECORD;
    v_has_invite BOOLEAN := FALSE;
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role, is_active)
    VALUES (
        NEW.id,
        lower(NEW.email),
        COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1)),
        'pending',
        TRUE
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email;

    -- Claim any pending organization admin invitations matching this email
    FOR v_invite IN
        SELECT * FROM public.organization_admin_invites
        WHERE lower(email) = lower(NEW.email)
          AND claimed_at IS NULL
    LOOP
        v_has_invite := TRUE;

        UPDATE public.profiles
        SET role = CASE WHEN role = 'super_admin' THEN 'super_admin' ELSE 'org_admin' END,
            full_name = CASE WHEN full_name = '' OR full_name = split_part(NEW.email, '@', 1)
                             THEN COALESCE(NULLIF(v_invite.full_name, ''), full_name)
                             ELSE full_name END
        WHERE id = NEW.id;

        INSERT INTO public.organization_admins (organization_id, user_id, role_title, is_active, assigned_by)
        VALUES (v_invite.organization_id, NEW.id, v_invite.role_title, TRUE, v_invite.invited_by)
        ON CONFLICT (organization_id, user_id) DO UPDATE SET
            is_active = TRUE,
            role_title = EXCLUDED.role_title;

        UPDATE public.organization_admin_invites
        SET claimed_at = NOW()
        WHERE id = v_invite.id;
    END LOOP;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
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
-- ============================================================================
-- GENERALIZED MULTI-ORGANIZATION ONLINE VOTING MANAGEMENT SYSTEM
-- File: sql/03_functions.sql
-- Purpose: Secure RPC functions, voter verification, atomic voting, and results
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. AUDIT LOGGING HELPER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.write_audit_log(
    p_org_id UUID,
    p_action TEXT,
    p_entity_type TEXT,
    p_entity_id TEXT DEFAULT NULL,
    p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT := 'system';
BEGIN
    IF auth.uid() IS NOT NULL THEN
        IF NOT public.is_super_admin() AND (p_org_id IS NULL OR NOT public.is_org_admin(p_org_id)) THEN
            RAISE EXCEPTION 'UNAUTHORIZED_AUDIT_WRITE';
        END IF;
        SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();
    END IF;

    INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, entity_type, entity_id, details)
    VALUES (p_org_id, auth.uid(), COALESCE(v_role, 'system'), p_action, p_entity_type, p_entity_id, COALESCE(p_details, '{}'::jsonb));
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. PUBLIC DISCOVERY RPCs (Zero PII exposed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_organizations()
RETURNS TABLE (
    id UUID,
    name TEXT,
    name_gu TEXT,
    slug TEXT,
    org_type TEXT,
    logo_url TEXT,
    verification_mode TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT o.id, o.name, o.name_gu, o.slug, o.org_type, o.logo_url, o.verification_mode
    FROM public.organizations o
    WHERE o.is_active = TRUE
    ORDER BY o.name ASC;
$$;

CREATE OR REPLACE FUNCTION public.get_platform_public_stats()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'active_organizations', (SELECT COUNT(*) FROM public.organizations WHERE is_active = TRUE),
        'active_elections', (SELECT COUNT(*) FROM public.elections e JOIN public.organizations o ON o.id = e.organization_id WHERE o.is_active = TRUE AND e.status = 'active'),
        'completed_elections', (SELECT COUNT(*) FROM public.elections e JOIN public.organizations o ON o.id = e.organization_id WHERE o.is_active = TRUE AND e.status = 'completed' AND e.results_published = TRUE)
    );
$$;

-- ----------------------------------------------------------------------------
-- 3. SUPER ADMIN OVERVIEW & ADMIN INVITE ASSIGNMENT
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.super_admin_get_overview()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN: Super Admin privileges required.';
    END IF;

    RETURN (
        SELECT jsonb_build_object(
            'total_organizations', (SELECT COUNT(*) FROM public.organizations),
            'active_organizations', (SELECT COUNT(*) FROM public.organizations WHERE is_active = TRUE),
            'total_org_admins', (SELECT COUNT(*) FROM public.organization_admins WHERE is_active = TRUE),
            'total_elections', (SELECT COUNT(*) FROM public.elections),
            'active_elections', (SELECT COUNT(*) FROM public.elections WHERE status = 'active'),
            'total_voters', (SELECT COUNT(*) FROM public.voters WHERE is_active = TRUE),
            'total_ballots_cast', (SELECT COUNT(*) FROM public.anonymous_ballots),
            'organizations', COALESCE((
                SELECT jsonb_agg(org_row ORDER BY org_row->>'name')
                FROM (
                    SELECT jsonb_build_object(
                        'id', o.id,
                        'name', o.name,
                        'slug', o.slug,
                        'org_type', o.org_type,
                        'is_active', o.is_active,
                        'created_at', o.created_at,
                        'admin_count', (SELECT COUNT(*) FROM public.organization_admins oa WHERE oa.organization_id = o.id AND oa.is_active = TRUE),
                        'election_count', (SELECT COUNT(*) FROM public.elections e WHERE e.organization_id = o.id),
                        'active_election_count', (SELECT COUNT(*) FROM public.elections e WHERE e.organization_id = o.id AND e.status = 'active'),
                        'voter_count', (SELECT COUNT(*) FROM public.voters v WHERE v.organization_id = o.id AND v.is_active = TRUE),
                        'ballot_count', (SELECT COUNT(*) FROM public.anonymous_ballots b WHERE b.organization_id = o.id)
                    ) AS org_row
                    FROM public.organizations o
                ) sub
            ), '[]'::jsonb)
        )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.super_admin_assign_org_admin(
    p_org_id UUID,
    p_email TEXT,
    p_full_name TEXT DEFAULT NULL,
    p_role_title TEXT DEFAULT 'Election Officer'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email TEXT := lower(trim(p_email));
    v_profile RECORD;
BEGIN
    IF NOT public.is_super_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN: Super Admin privileges required.';
    END IF;

    IF v_email = '' OR position('@' IN v_email) = 0 THEN
        RAISE EXCEPTION 'INVALID_EMAIL';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE lower(email) = v_email;

    IF v_profile.id IS NOT NULL THEN
        IF v_profile.role <> 'super_admin' THEN
            UPDATE public.profiles
            SET role = 'org_admin',
                is_active = TRUE,
                full_name = CASE WHEN trim(full_name) = '' AND p_full_name IS NOT NULL THEN trim(p_full_name) ELSE full_name END
            WHERE id = v_profile.id;
        END IF;

        INSERT INTO public.organization_admins (organization_id, user_id, role_title, is_active, assigned_by)
        VALUES (p_org_id, v_profile.id, COALESCE(NULLIF(trim(p_role_title), ''), 'Election Officer'), TRUE, auth.uid())
        ON CONFLICT (organization_id, user_id) DO UPDATE SET
            is_active = TRUE,
            role_title = EXCLUDED.role_title;

        PERFORM public.write_audit_log(p_org_id, 'ORG_ADMIN_ASSIGNED', 'organization_admins', v_profile.id::text, jsonb_build_object('email', v_email, 'mode', 'direct'));

        RETURN jsonb_build_object('status', 'assigned', 'email', v_email, 'user_id', v_profile.id);
    ELSE
        INSERT INTO public.organization_admin_invites (organization_id, email, full_name, role_title, invited_by, claimed_at)
        VALUES (p_org_id, v_email, NULLIF(trim(p_full_name), ''), COALESCE(NULLIF(trim(p_role_title), ''), 'Election Officer'), auth.uid(), NULL)
        ON CONFLICT (organization_id, email) DO UPDATE SET
            full_name = COALESCE(EXCLUDED.full_name, organization_admin_invites.full_name),
            role_title = EXCLUDED.role_title,
            invited_by = auth.uid(),
            claimed_at = NULL;

        PERFORM public.write_audit_log(p_org_id, 'ORG_ADMIN_INVITED', 'organization_admin_invites', v_email, jsonb_build_object('email', v_email, 'mode', 'pending_signup'));

        RETURN jsonb_build_object('status', 'invited', 'email', v_email);
    END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. VOTER AUTHENTICATION & IDENTITY VERIFICATION (Two-Step Server-Side)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voter_lookup_challenge(
    p_org_id UUID,
    p_member_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org RECORD;
    v_voter RECORD;
    v_settings RECORD;
    v_masked_mobile TEXT;
    v_requires_pin BOOLEAN;
BEGIN
    SELECT * INTO v_settings FROM public.platform_settings WHERE id = 1;
    IF COALESCE(v_settings.maintenance_mode, FALSE) = TRUE THEN
        RAISE EXCEPTION 'PLATFORM_MAINTENANCE: Voting portal is currently under scheduled maintenance.';
    END IF;

    SELECT * INTO v_org FROM public.organizations WHERE id = p_org_id AND is_active = TRUE;
    IF v_org.id IS NULL THEN
        RAISE EXCEPTION 'ORG_NOT_FOUND_OR_INACTIVE';
    END IF;

    SELECT * INTO v_voter
    FROM public.voters
    WHERE organization_id = p_org_id
      AND upper(member_id) = upper(trim(p_member_id))
      AND is_active = TRUE;

    IF v_voter.id IS NULL THEN
        RAISE EXCEPTION 'VOTER_NOT_FOUND_OR_INACTIVE';
    END IF;

    v_masked_mobile := repeat('*', GREATEST(char_length(v_voter.mobile_number) - 4, 2))
        || right(v_voter.mobile_number, 4);

    v_requires_pin := (
        v_org.verification_mode = 'mobile_and_pin'
        OR COALESCE(v_settings.require_pin_verification, FALSE)
        OR v_voter.verification_pin_hash IS NOT NULL
    );

    RETURN jsonb_build_object(
        'found', TRUE,
        'organization_id', v_org.id,
        'organization_name', v_org.name,
        'organization_name_gu', v_org.name_gu,
        'verification_mode', v_org.verification_mode,
        'requires_pin', v_requires_pin,
        'masked_mobile', v_masked_mobile
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.voter_verify_identity(
    p_org_id UUID,
    p_member_id TEXT,
    p_mobile_number TEXT,
    p_pin TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_org RECORD;
    v_voter RECORD;
    v_settings RECORD;
    v_input_mobile TEXT := regexp_replace(COALESCE(p_mobile_number, ''), '[^0-9]', '', 'g');
    v_mobile_match BOOLEAN := FALSE;
    v_requires_pin BOOLEAN := FALSE;
    v_raw_token TEXT;
    v_token_hash TEXT;
    v_expires_at TIMESTAMPTZ;
    v_ttl INTEGER;
BEGIN
    SELECT * INTO v_settings FROM public.platform_settings WHERE id = 1;
    IF COALESCE(v_settings.maintenance_mode, FALSE) = TRUE THEN
        RAISE EXCEPTION 'PLATFORM_MAINTENANCE';
    END IF;

    SELECT * INTO v_org FROM public.organizations WHERE id = p_org_id AND is_active = TRUE;
    IF v_org.id IS NULL THEN
        RAISE EXCEPTION 'ORG_NOT_FOUND_OR_INACTIVE';
    END IF;

    SELECT * INTO v_voter
    FROM public.voters
    WHERE organization_id = p_org_id
      AND upper(member_id) = upper(trim(p_member_id))
      AND is_active = TRUE;

    IF v_voter.id IS NULL THEN
        RAISE EXCEPTION 'VERIFICATION_FAILED';
    END IF;

    IF char_length(v_input_mobile) < 8 THEN
        RAISE EXCEPTION 'VERIFICATION_FAILED';
    END IF;

    IF v_voter.mobile_number = v_input_mobile THEN
        v_mobile_match := TRUE;
    ELSIF char_length(v_voter.mobile_number) >= 10 AND char_length(v_input_mobile) >= 10
          AND right(v_voter.mobile_number, 10) = right(v_input_mobile, 10) THEN
        v_mobile_match := TRUE;
    END IF;

    IF NOT v_mobile_match THEN
        RAISE EXCEPTION 'VERIFICATION_FAILED';
    END IF;

    v_requires_pin := (
        v_org.verification_mode = 'mobile_and_pin'
        OR COALESCE(v_settings.require_pin_verification, FALSE)
        OR v_voter.verification_pin_hash IS NOT NULL
    );

    IF v_requires_pin THEN
        IF v_voter.verification_pin_hash IS NULL THEN
            RAISE EXCEPTION 'VOTER_PIN_NOT_CONFIGURED';
        END IF;
        IF COALESCE(trim(p_pin), '') = '' OR
           extensions.crypt(trim(p_pin), v_voter.verification_pin_hash) <> v_voter.verification_pin_hash THEN
            RAISE EXCEPTION 'INVALID_PIN';
        END IF;
    END IF;

    v_ttl := COALESCE(v_settings.voter_session_ttl_minutes, 30);
    v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
    v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');
    v_expires_at := NOW() + make_interval(mins => v_ttl);

    -- Clean up expired sessions for this voter
    DELETE FROM public.voter_sessions
    WHERE voter_id = v_voter.id AND expires_at < NOW();

    INSERT INTO public.voter_sessions (organization_id, voter_id, token_hash, expires_at)
    VALUES (v_org.id, v_voter.id, v_token_hash, v_expires_at);

    RETURN jsonb_build_object(
        'session_token', v_raw_token,
        'expires_at', v_expires_at,
        'voter', jsonb_build_object(
            'id', v_voter.id,
            'member_id', v_voter.member_id,
            'full_name', v_voter.full_name,
            'organization_id', v_org.id,
            'organization_name', v_org.name,
            'organization_name_gu', v_org.name_gu
        )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.voter_logout(p_session_token TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_token_hash TEXT;
BEGIN
    IF COALESCE(trim(p_session_token), '') = '' THEN
        RETURN;
    END IF;
    v_token_hash := encode(extensions.digest(p_session_token, 'sha256'), 'hex');
    UPDATE public.voter_sessions
    SET revoked_at = NOW()
    WHERE token_hash = v_token_hash AND revoked_at IS NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. VOTER PORTAL: ELIGIBLE ELECTIONS & BALLOT LOADING
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_voter_eligible_elections(p_session_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_session RECORD;
    v_token_hash TEXT;
BEGIN
    IF COALESCE(trim(p_session_token), '') = '' THEN
        RAISE EXCEPTION 'INVALID_VOTER_SESSION';
    END IF;

    v_token_hash := encode(extensions.digest(p_session_token, 'sha256'), 'hex');

    SELECT vs.*, v.member_id, v.full_name, o.name AS org_name, o.name_gu AS org_name_gu
    INTO v_session
    FROM public.voter_sessions vs
    JOIN public.voters v ON v.id = vs.voter_id
    JOIN public.organizations o ON o.id = vs.organization_id
    WHERE vs.token_hash = v_token_hash
      AND vs.revoked_at IS NULL
      AND vs.expires_at > NOW()
      AND v.is_active = TRUE
      AND o.is_active = TRUE;

    IF v_session.id IS NULL THEN
        RAISE EXCEPTION 'INVALID_OR_EXPIRED_VOTER_SESSION';
    END IF;

    RETURN jsonb_build_object(
        'voter', jsonb_build_object(
            'member_id', v_session.member_id,
            'full_name', v_session.full_name,
            'organization_id', v_session.organization_id,
            'organization_name', v_session.org_name,
            'organization_name_gu', v_session.org_name_gu
        ),
        'elections', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', e.id,
                    'title', e.title,
                    'title_gu', e.title_gu,
                    'description', e.description,
                    'description_gu', e.description_gu,
                    'voting_format', e.voting_format,
                    'status', e.status,
                    'start_at', e.start_at,
                    'end_at', e.end_at,
                    'results_published', e.results_published,
                    'is_open_now', (e.status = 'active' AND NOW() >= e.start_at AND NOW() <= e.end_at),
                    'has_voted', COALESCE(ve.has_voted, FALSE),
                    'consumed_at', ve.consumed_at,
                    'receipt_hash', ve.receipt_hash
                )
                ORDER BY
                    CASE WHEN e.status = 'active' THEN 0 WHEN e.status = 'scheduled' THEN 1 ELSE 2 END,
                    e.start_at DESC
            )
            FROM public.election_voters ev
            JOIN public.elections e ON e.id = ev.election_id
            LEFT JOIN public.voting_entitlements ve ON ve.election_id = e.id AND ve.voter_id = v_session.voter_id
            WHERE ev.voter_id = v_session.voter_id
              AND ev.organization_id = v_session.organization_id
              AND ev.is_eligible = TRUE
              AND e.status IN ('scheduled', 'active', 'completed')
        ), '[]'::jsonb)
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_election_ballot_data(
    p_session_token TEXT,
    p_election_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_session RECORD;
    v_token_hash TEXT;
    v_election RECORD;
    v_entitlement RECORD;
BEGIN
    IF COALESCE(trim(p_session_token), '') = '' THEN
        RAISE EXCEPTION 'INVALID_VOTER_SESSION';
    END IF;

    v_token_hash := encode(extensions.digest(p_session_token, 'sha256'), 'hex');

    SELECT vs.*, v.is_active AS voter_active, o.is_active AS org_active
    INTO v_session
    FROM public.voter_sessions vs
    JOIN public.voters v ON v.id = vs.voter_id
    JOIN public.organizations o ON o.id = vs.organization_id
    WHERE vs.token_hash = v_token_hash
      AND vs.revoked_at IS NULL
      AND vs.expires_at > NOW();

    IF v_session.id IS NULL OR NOT v_session.voter_active OR NOT v_session.org_active THEN
        RAISE EXCEPTION 'INVALID_OR_EXPIRED_VOTER_SESSION';
    END IF;

    SELECT * INTO v_election
    FROM public.elections
    WHERE id = p_election_id
      AND organization_id = v_session.organization_id;

    IF v_election.id IS NULL THEN
        RAISE EXCEPTION 'ELECTION_NOT_FOUND';
    END IF;

    IF v_election.status <> 'active' OR NOW() < v_election.start_at OR NOW() > v_election.end_at THEN
        RAISE EXCEPTION 'ELECTION_NOT_ACTIVE';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.election_voters
        WHERE election_id = p_election_id
          AND voter_id = v_session.voter_id
          AND is_eligible = TRUE
    ) THEN
        RAISE EXCEPTION 'VOTER_NOT_ELIGIBLE';
    END IF;

    SELECT * INTO v_entitlement
    FROM public.voting_entitlements
    WHERE election_id = p_election_id
      AND voter_id = v_session.voter_id;

    IF v_entitlement.has_voted = TRUE THEN
        RAISE EXCEPTION 'ALREADY_VOTED';
    END IF;

    RETURN jsonb_build_object(
        'election', jsonb_build_object(
            'id', v_election.id,
            'title', v_election.title,
            'title_gu', v_election.title_gu,
            'description', v_election.description,
            'description_gu', v_election.description_gu,
            'voting_format', v_election.voting_format,
            'start_at', v_election.start_at,
            'end_at', v_election.end_at
        ),
        'positions', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', p.id,
                    'title', p.title,
                    'title_gu', p.title_gu,
                    'description', p.description,
                    'max_seats', p.max_seats,
                    'display_order', p.display_order,
                    'candidates', COALESCE((
                        SELECT jsonb_agg(
                            jsonb_build_object(
                                'id', c.id,
                                'full_name', c.full_name,
                                'full_name_gu', c.full_name_gu,
                                'bio', c.bio,
                                'bio_gu', c.bio_gu,
                                'manifesto', c.manifesto,
                                'photo_url', c.photo_url,
                                'display_order', c.display_order
                            )
                            ORDER BY c.display_order ASC, c.full_name ASC
                        )
                        FROM public.candidates c
                        WHERE c.position_id = p.id
                          AND c.election_id = v_election.id
                          AND c.is_active = TRUE
                    ), '[]'::jsonb)
                )
                ORDER BY p.display_order ASC, p.created_at ASC
            )
            FROM public.election_positions p
            WHERE p.election_id = v_election.id
        ), '[]'::jsonb)
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. ATOMIC ANONYMOUS VOTE SUBMISSION
-- Guarantees:
--   * Server-side session & eligibility validation
--   * Atomic entitlement consumption (single SQL transaction + row lock)
--   * Zero foreign keys or correlation between voter_id and anonymous_ballots
--   * Confirmation returns ONLY receipt hash & timestamp (never selections)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cast_anonymous_vote(
    p_session_token TEXT,
    p_election_id UUID,
    p_selections JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_session RECORD;
    v_token_hash TEXT;
    v_election RECORD;
    v_entitlement_id UUID;
    v_receipt_hash TEXT;
    v_ballot_hash TEXT;
    v_ballot_id UUID;
    v_consumed_at TIMESTAMPTZ := NOW();
    v_total_selections INTEGER;
    v_pos_count RECORD;
    v_item JSONB;
    v_pos_id UUID;
    v_cand_id UUID;
BEGIN
    IF COALESCE(trim(p_session_token), '') = '' THEN
        RAISE EXCEPTION 'INVALID_VOTER_SESSION';
    END IF;

    IF p_selections IS NULL OR jsonb_typeof(p_selections) <> 'array' THEN
        RAISE EXCEPTION 'INVALID_SELECTIONS_FORMAT';
    END IF;

    v_total_selections := jsonb_array_length(p_selections);
    IF v_total_selections < 1 THEN
        RAISE EXCEPTION 'EMPTY_BALLOT_NOT_ALLOWED';
    END IF;

    v_token_hash := encode(extensions.digest(p_session_token, 'sha256'), 'hex');

    SELECT vs.*, v.is_active AS voter_active, o.is_active AS org_active
    INTO v_session
    FROM public.voter_sessions vs
    JOIN public.voters v ON v.id = vs.voter_id
    JOIN public.organizations o ON o.id = vs.organization_id
    WHERE vs.token_hash = v_token_hash
      AND vs.revoked_at IS NULL
      AND vs.expires_at > NOW();

    IF v_session.id IS NULL OR NOT v_session.voter_active OR NOT v_session.org_active THEN
        RAISE EXCEPTION 'INVALID_OR_EXPIRED_VOTER_SESSION';
    END IF;

    SELECT * INTO v_election
    FROM public.elections
    WHERE id = p_election_id
      AND organization_id = v_session.organization_id
    FOR SHARE;

    IF v_election.id IS NULL THEN
        RAISE EXCEPTION 'ELECTION_NOT_FOUND';
    END IF;

    IF v_election.status <> 'active' OR NOW() < v_election.start_at OR NOW() > v_election.end_at THEN
        RAISE EXCEPTION 'ELECTION_CLOSED_OR_NOT_STARTED';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.election_voters
        WHERE election_id = p_election_id
          AND voter_id = v_session.voter_id
          AND is_eligible = TRUE
    ) THEN
        RAISE EXCEPTION 'VOTER_NOT_ELIGIBLE';
    END IF;

    -- Ensure entitlement exists if eligible, then atomically consume it once
    INSERT INTO public.voting_entitlements (election_id, organization_id, voter_id, has_voted)
    VALUES (p_election_id, v_session.organization_id, v_session.voter_id, FALSE)
    ON CONFLICT (election_id, voter_id) DO NOTHING;

    v_receipt_hash := 'RCPT-' || upper(substr(encode(extensions.gen_random_bytes(12), 'hex'), 1, 16));

    UPDATE public.voting_entitlements
    SET has_voted = TRUE,
        consumed_at = v_consumed_at,
        receipt_hash = v_receipt_hash
    WHERE election_id = p_election_id
      AND voter_id = v_session.voter_id
      AND has_voted = FALSE
    RETURNING id INTO v_entitlement_id;

    IF v_entitlement_id IS NULL THEN
        RAISE EXCEPTION 'ALREADY_VOTED';
    END IF;

    -- Validate voting format constraints
    IF v_election.voting_format = 'single_choice' AND v_total_selections <> 1 THEN
        RAISE EXCEPTION 'SINGLE_CHOICE_VIOLATION: Exactly one candidate must be selected.';
    END IF;

    -- Validate no duplicate candidate selections & valid position/candidate ownership
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_selections)
    LOOP
        v_pos_id := (v_item->>'position_id')::uuid;
        v_cand_id := (v_item->>'candidate_id')::uuid;

        IF NOT EXISTS (
            SELECT 1
            FROM public.candidates c
            JOIN public.election_positions p ON p.id = c.position_id
            WHERE c.id = v_cand_id
              AND c.position_id = v_pos_id
              AND c.election_id = p_election_id
              AND c.organization_id = v_session.organization_id
              AND c.is_active = TRUE
              AND p.election_id = p_election_id
        ) THEN
            RAISE EXCEPTION 'INVALID_CANDIDATE_OR_POSITION';
        END IF;
    END LOOP;

    -- Validate per-position seat limits & duplicates
    FOR v_pos_count IN
        SELECT
            (elem->>'position_id')::uuid AS position_id,
            COUNT(*) AS selected_count,
            COUNT(DISTINCT (elem->>'candidate_id')::uuid) AS distinct_count,
            p.max_seats
        FROM jsonb_array_elements(p_selections) elem
        JOIN public.election_positions p ON p.id = (elem->>'position_id')::uuid
        GROUP BY (elem->>'position_id')::uuid, p.max_seats
    LOOP
        IF v_pos_count.selected_count <> v_pos_count.distinct_count THEN
            RAISE EXCEPTION 'DUPLICATE_CANDIDATE_SELECTION';
        END IF;
        IF v_pos_count.selected_count > v_pos_count.max_seats THEN
            RAISE EXCEPTION 'MAX_SEATS_EXCEEDED';
        END IF;
        IF v_election.voting_format IN ('single_choice', 'multi_position') AND v_pos_count.selected_count > 1 THEN
            RAISE EXCEPTION 'MAX_ONE_PER_POSITION_EXCEEDED';
        END IF;
    END LOOP;

    -- Create completely independent anonymous ballot record
    v_ballot_hash := encode(extensions.gen_random_bytes(24), 'hex');

    INSERT INTO public.anonymous_ballots (election_id, organization_id, ballot_hash, submitted_at)
    VALUES (p_election_id, v_session.organization_id, v_ballot_hash, date_trunc('minute', NOW()))
    RETURNING id INTO v_ballot_id;

    INSERT INTO public.ballot_selections (ballot_id, election_id, position_id, candidate_id)
    SELECT
        v_ballot_id,
        p_election_id,
        (elem->>'position_id')::uuid,
        (elem->>'candidate_id')::uuid
    FROM jsonb_array_elements(p_selections) elem;

    -- Log anonymized event (no voter_id, no ballot_id, no choices)
    INSERT INTO public.audit_logs (organization_id, actor_user_id, actor_role, action, entity_type, entity_id, details)
    VALUES (
        v_session.organization_id,
        NULL,
        'voter',
        'BALLOT_SUBMITTED',
        'elections',
        p_election_id::text,
        jsonb_build_object('anonymized', TRUE)
    );

    RETURN jsonb_build_object(
        'success', TRUE,
        'election_id', p_election_id,
        'receipt_hash', v_receipt_hash,
        'consumed_at', v_consumed_at
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. ADMIN ELECTION PARTICIPATION, CLOSURE & RESULTS PUBLICATION
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_election_participation_stats(p_election_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_election RECORD;
    v_eligible INTEGER;
    v_voted INTEGER;
BEGIN
    SELECT * INTO v_election FROM public.elections WHERE id = p_election_id;
    IF v_election.id IS NULL THEN
        RAISE EXCEPTION 'ELECTION_NOT_FOUND';
    END IF;

    IF NOT public.is_org_admin(v_election.organization_id) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    SELECT COUNT(*) INTO v_eligible
    FROM public.election_voters
    WHERE election_id = p_election_id AND is_eligible = TRUE;

    SELECT COUNT(*) INTO v_voted
    FROM public.voting_entitlements
    WHERE election_id = p_election_id AND has_voted = TRUE;

    RETURN jsonb_build_object(
        'election_id', p_election_id,
        'status', v_election.status,
        'start_at', v_election.start_at,
        'end_at', v_election.end_at,
        'total_eligible_voters', v_eligible,
        'total_votes_cast', v_voted,
        'voting_percentage', CASE WHEN v_eligible > 0 THEN ROUND((v_voted::numeric * 100.0) / v_eligible, 2) ELSE 0 END
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.close_election(p_election_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_election RECORD;
    v_new_end TIMESTAMPTZ;
BEGIN
    SELECT * INTO v_election FROM public.elections WHERE id = p_election_id;
    IF v_election.id IS NULL THEN
        RAISE EXCEPTION 'ELECTION_NOT_FOUND';
    END IF;

    IF NOT public.is_org_admin(v_election.organization_id) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    IF v_election.status = 'completed' THEN
        RETURN jsonb_build_object('id', v_election.id, 'status', 'completed', 'already_closed', TRUE);
    END IF;

    v_new_end := CASE
        WHEN NOW() > v_election.start_at THEN LEAST(v_election.end_at, NOW())
        ELSE v_election.end_at
    END;

    UPDATE public.elections
    SET status = 'completed',
        end_at = v_new_end
    WHERE id = p_election_id;

    PERFORM public.write_audit_log(
        v_election.organization_id,
        'ELECTION_CLOSED',
        'elections',
        p_election_id::text,
        jsonb_build_object('previous_status', v_election.status, 'closed_at', NOW())
    );

    RETURN jsonb_build_object('id', p_election_id, 'status', 'completed', 'end_at', v_new_end);
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_election_results(
    p_election_id UUID,
    p_publish BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_election RECORD;
BEGIN
    SELECT * INTO v_election FROM public.elections WHERE id = p_election_id;
    IF v_election.id IS NULL THEN
        RAISE EXCEPTION 'ELECTION_NOT_FOUND';
    END IF;

    IF NOT public.is_org_admin(v_election.organization_id) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    IF v_election.status <> 'completed' THEN
        RAISE EXCEPTION 'CANNOT_PUBLISH_UNCLOSED_ELECTION: Close the election before publishing results.';
    END IF;

    UPDATE public.elections
    SET results_published = p_publish,
        results_published_at = CASE WHEN p_publish THEN NOW() ELSE NULL END,
        results_published_by = CASE WHEN p_publish THEN auth.uid() ELSE NULL END
    WHERE id = p_election_id;

    PERFORM public.write_audit_log(
        v_election.organization_id,
        CASE WHEN p_publish THEN 'RESULTS_PUBLISHED' ELSE 'RESULTS_UNPUBLISHED' END,
        'elections',
        p_election_id::text,
        jsonb_build_object('published', p_publish)
    );

    RETURN jsonb_build_object('id', p_election_id, 'results_published', p_publish);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_published_elections(p_org_id UUID DEFAULT NULL)
RETURNS TABLE (
    id UUID,
    organization_id UUID,
    organization_name TEXT,
    organization_name_gu TEXT,
    title TEXT,
    title_gu TEXT,
    description TEXT,
    description_gu TEXT,
    voting_format TEXT,
    status TEXT,
    start_at TIMESTAMPTZ,
    end_at TIMESTAMPTZ,
    results_published BOOLEAN,
    results_published_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        e.id,
        e.organization_id,
        o.name AS organization_name,
        o.name_gu AS organization_name_gu,
        e.title,
        e.title_gu,
        e.description,
        e.description_gu,
        e.voting_format,
        e.status,
        e.start_at,
        e.end_at,
        e.results_published,
        e.results_published_at
    FROM public.elections e
    JOIN public.organizations o ON o.id = e.organization_id
    WHERE o.is_active = TRUE
      AND e.status = 'completed'
      AND e.results_published = TRUE
      AND (p_org_id IS NULL OR e.organization_id = p_org_id)
    ORDER BY e.results_published_at DESC NULLS LAST, e.end_at DESC;
$$;

-- ----------------------------------------------------------------------------
-- 8. ELECTION RESULTS TALLY & RANKING (Strictly blocked until closed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_election_results(p_election_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_election RECORD;
    v_org RECORD;
    v_is_admin BOOLEAN := FALSE;
    v_eligible INTEGER;
    v_votes_cast INTEGER;
BEGIN
    SELECT * INTO v_election FROM public.elections WHERE id = p_election_id;
    IF v_election.id IS NULL THEN
        RAISE EXCEPTION 'ELECTION_NOT_FOUND';
    END IF;

    SELECT * INTO v_org FROM public.organizations WHERE id = v_election.organization_id;

    IF auth.uid() IS NOT NULL THEN
        v_is_admin := public.is_org_admin(v_election.organization_id);
    END IF;

    IF v_election.status <> 'completed' THEN
        RAISE EXCEPTION 'RESULTS_HIDDEN_UNTIL_CLOSED';
    END IF;

    IF NOT v_is_admin AND v_election.results_published <> TRUE THEN
        RAISE EXCEPTION 'RESULTS_NOT_PUBLISHED';
    END IF;

    SELECT COUNT(*) INTO v_eligible
    FROM public.election_voters
    WHERE election_id = p_election_id AND is_eligible = TRUE;

    SELECT COUNT(*) INTO v_votes_cast
    FROM public.anonymous_ballots
    WHERE election_id = p_election_id;

    RETURN jsonb_build_object(
        'election', jsonb_build_object(
            'id', v_election.id,
            'organization_id', v_election.organization_id,
            'organization_name', v_org.name,
            'organization_name_gu', v_org.name_gu,
            'org_type', v_org.org_type,
            'title', v_election.title,
            'title_gu', v_election.title_gu,
            'description', v_election.description,
            'description_gu', v_election.description_gu,
            'voting_format', v_election.voting_format,
            'status', v_election.status,
            'start_at', v_election.start_at,
            'end_at', v_election.end_at,
            'results_published', v_election.results_published,
            'results_published_at', v_election.results_published_at
        ),
        'summary', jsonb_build_object(
            'total_eligible_voters', v_eligible,
            'total_votes_cast', v_votes_cast,
            'voting_percentage', CASE WHEN v_eligible > 0 THEN ROUND((v_votes_cast::numeric * 100.0) / v_eligible, 2) ELSE 0 END
        ),
        'positions', COALESCE((
            SELECT jsonb_agg(pos_json ORDER BY pos_order)
            FROM (
                SELECT
                    p.display_order AS pos_order,
                    jsonb_build_object(
                        'id', p.id,
                        'title', p.title,
                        'title_gu', p.title_gu,
                        'max_seats', p.max_seats,
                        'total_position_votes', (
                            SELECT COUNT(*)
                            FROM public.ballot_selections bs
                            WHERE bs.position_id = p.id AND bs.election_id = p_election_id
                        ),
                        'candidates', COALESCE((
                            SELECT jsonb_agg(cand_json ORDER BY vote_count DESC, display_order ASC, full_name ASC)
                            FROM (
                                SELECT
                                    c.display_order,
                                    c.full_name,
                                    COUNT(bs.id)::INTEGER AS vote_count,
                                    jsonb_build_object(
                                        'id', c.id,
                                        'full_name', c.full_name,
                                        'full_name_gu', c.full_name_gu,
                                        'photo_url', c.photo_url,
                                        'vote_count', COUNT(bs.id)::INTEGER,
                                        'rank', RANK() OVER (ORDER BY COUNT(bs.id) DESC),
                                        'is_winner', (
                                            COUNT(bs.id) > 0
                                            AND RANK() OVER (ORDER BY COUNT(bs.id) DESC) <= p.max_seats
                                        ),
                                        'vote_percentage', CASE
                                            WHEN SUM(COUNT(bs.id)) OVER () > 0
                                            THEN ROUND((COUNT(bs.id)::numeric * 100.0) / SUM(COUNT(bs.id)) OVER (), 2)
                                            ELSE 0
                                        END
                                    ) AS cand_json
                                FROM public.candidates c
                                LEFT JOIN public.ballot_selections bs
                                    ON bs.candidate_id = c.id AND bs.election_id = p_election_id
                                WHERE c.position_id = p.id AND c.election_id = p_election_id
                                GROUP BY c.id, c.full_name, c.full_name_gu, c.photo_url, c.display_order
                            ) ranked_cands
                        ), '[]'::jsonb)
                    ) AS pos_json
                FROM public.election_positions p
                WHERE p.election_id = p_election_id
            ) pos_sub
        ), '[]'::jsonb)
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. VOTER MANAGEMENT & BULK CSV IMPORT RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_voter_pin(
    p_voter_id UUID,
    p_pin TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_org_id UUID;
BEGIN
    SELECT organization_id INTO v_org_id FROM public.voters WHERE id = p_voter_id;
    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'VOTER_NOT_FOUND';
    END IF;
    IF NOT public.is_org_admin(v_org_id) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    UPDATE public.voters
    SET verification_pin_hash = CASE
        WHEN COALESCE(trim(p_pin), '') = '' THEN NULL
        ELSE extensions.crypt(trim(p_pin), extensions.gen_salt('bf'))
    END
    WHERE id = p_voter_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.bulk_upsert_voters(
    p_org_id UUID,
    p_voters JSONB,
    p_election_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_item JSONB;
    v_member_id TEXT;
    v_full_name TEXT;
    v_mobile TEXT;
    v_email TEXT;
    v_pin TEXT;
    v_is_active BOOLEAN;
    v_voter_id UUID;
    v_existing_id UUID;
    v_inserted INTEGER := 0;
    v_updated INTEGER := 0;
    v_errors JSONB := '[]'::jsonb;
    v_row_num INTEGER := 0;
BEGIN
    IF NOT public.is_org_admin(p_org_id) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    IF p_election_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.elections WHERE id = p_election_id AND organization_id = p_org_id
    ) THEN
        RAISE EXCEPTION 'INVALID_ELECTION_FOR_ORG';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_voters)
    LOOP
        v_row_num := v_row_num + 1;
        BEGIN
            v_member_id := upper(trim(COALESCE(v_item->>'member_id', '')));
            v_full_name := trim(COALESCE(v_item->>'full_name', ''));
            v_mobile := regexp_replace(COALESCE(v_item->>'mobile_number', ''), '[^0-9]', '', 'g');
            v_email := NULLIF(lower(trim(COALESCE(v_item->>'email', ''))), '');
            v_pin := NULLIF(trim(COALESCE(v_item->>'pin', '')), '');
            v_is_active := COALESCE((v_item->>'is_active')::boolean, TRUE);

            IF v_member_id = '' OR char_length(v_full_name) < 2 OR char_length(v_mobile) < 8 THEN
                v_errors := v_errors || jsonb_build_object('row', v_row_num, 'member_id', v_member_id, 'error', 'Invalid member_id, full_name, or mobile_number');
                CONTINUE;
            END IF;

            SELECT id INTO v_existing_id
            FROM public.voters
            WHERE organization_id = p_org_id AND member_id = v_member_id;

            IF v_existing_id IS NULL THEN
                INSERT INTO public.voters (
                    organization_id, member_id, full_name, mobile_number, email,
                    verification_pin_hash, is_active, created_by
                )
                VALUES (
                    p_org_id, v_member_id, v_full_name, v_mobile, v_email,
                    CASE WHEN v_pin IS NOT NULL THEN extensions.crypt(v_pin, extensions.gen_salt('bf')) ELSE NULL END,
                    v_is_active, auth.uid()
                )
                RETURNING id INTO v_voter_id;
                v_inserted := v_inserted + 1;
            ELSE
                UPDATE public.voters
                SET full_name = v_full_name,
                    mobile_number = v_mobile,
                    email = COALESCE(v_email, email),
                    is_active = v_is_active,
                    verification_pin_hash = CASE
                        WHEN v_pin IS NOT NULL THEN extensions.crypt(v_pin, extensions.gen_salt('bf'))
                        ELSE verification_pin_hash
                    END
                WHERE id = v_existing_id
                RETURNING id INTO v_voter_id;
                v_updated := v_updated + 1;
            END IF;

            IF p_election_id IS NOT NULL AND v_is_active THEN
                INSERT INTO public.election_voters (election_id, organization_id, voter_id, is_eligible, assigned_by)
                VALUES (p_election_id, p_org_id, v_voter_id, TRUE, auth.uid())
                ON CONFLICT (election_id, voter_id) DO UPDATE SET is_eligible = TRUE;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_errors := v_errors || jsonb_build_object('row', v_row_num, 'member_id', v_member_id, 'error', SQLERRM);
        END;
    END LOOP;

    PERFORM public.write_audit_log(
        p_org_id,
        'VOTERS_BULK_IMPORTED',
        'voters',
        p_org_id::text,
        jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'errors', jsonb_array_length(v_errors), 'election_id', p_election_id)
    );

    RETURN jsonb_build_object(
        'inserted_count', v_inserted,
        'updated_count', v_updated,
        'error_count', jsonb_array_length(v_errors),
        'errors', v_errors
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_all_active_voters_to_election(p_election_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org_id UUID;
    v_count INTEGER := 0;
BEGIN
    SELECT organization_id INTO v_org_id FROM public.elections WHERE id = p_election_id;
    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'ELECTION_NOT_FOUND';
    END IF;
    IF NOT public.is_org_admin(v_org_id) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    INSERT INTO public.election_voters (election_id, organization_id, voter_id, is_eligible, assigned_by)
    SELECT p_election_id, v_org_id, v.id, TRUE, auth.uid()
    FROM public.voters v
    WHERE v.organization_id = v_org_id
      AND v.is_active = TRUE
    ON CONFLICT (election_id, voter_id) DO UPDATE SET is_eligible = TRUE;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    PERFORM public.write_audit_log(
        v_org_id,
        'ELECTION_VOTERS_ASSIGNED_ALL',
        'election_voters',
        p_election_id::text,
        jsonb_build_object('assigned_count', v_count)
    );

    RETURN v_count;
END;
$$;

-- ----------------------------------------------------------------------------
-- GRANTS FOR PUBLIC & AUTHENTICATED EXECUTION
-- ----------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.get_public_organizations() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_platform_public_stats() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_published_elections(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_election_results(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voter_lookup_challenge(UUID, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voter_verify_identity(UUID, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voter_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_voter_eligible_elections(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_election_ballot_data(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cast_anonymous_vote(TEXT, UUID, JSONB) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.write_audit_log(UUID, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_get_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_assign_org_admin(UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_election_participation_stats(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_election(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.publish_election_results(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_voter_pin(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bulk_upsert_voters(UUID, JSONB, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_all_active_voters_to_election(UUID) TO authenticated;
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
