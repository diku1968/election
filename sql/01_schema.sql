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
    platform_name_gu TEXT NOT NULL DEFAULT 'સિવિકવોટ સંસ્થાકીય મતદાન પ્લેટફોર્મ',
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
-- 8. VOTERS (Identity Registry — strictly isolated per organization)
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
-- 10. VOTING ENTITLEMENTS (Tracks WHETHER a voter voted — NEVER WHAT they voted)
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
