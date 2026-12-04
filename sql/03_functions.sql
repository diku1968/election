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
