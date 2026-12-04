/**
 * CivicVote — Authentication & Organization Context Manager
 * File: js/auth.js
 */
(function (global) {
  'use strict';

  const VOTER_SESSION_KEY = 'civicvote_voter_session';
  const ACTIVE_ORG_KEY = 'civicvote_active_org_id';

  async function signInAdmin(email, password) {
    const sb = global.SupaClient.requireClient();
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    return data;
  }

  async function signUpAdmin(email, password, fullName) {
    const sb = global.SupaClient.requireClient();
    const { data, error } = await sb.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() }
      }
    });
    if (error) throw error;
    return data;
  }

  async function signOutAdmin() {
    const sb = global.SupaClient.getClient();
    if (sb) {
      await sb.auth.signOut();
    }
    localStorage.removeItem(ACTIVE_ORG_KEY);
    window.location.href = './login.html';
  }

  async function getAdminContext() {
    const sb = global.SupaClient.getClient();
    if (!sb) return null;

    const { data: sessionRes, error: sessionErr } = await sb.auth.getSession();
    if (sessionErr || !sessionRes?.session?.user) return null;

    const user = sessionRes.session.user;

    const { data: profile, error: profErr } = await sb
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (profErr || !profile) {
      return { user, profile: null, organizations: [], activeOrgId: null, isSuperAdmin: false };
    }

    const isSuperAdmin = profile.role === 'super_admin' && profile.is_active;

    let organizations = [];
    if (isSuperAdmin) {
      const { data: orgs } = await sb
        .from('organizations')
        .select('*')
        .order('name', { ascending: true });
      organizations = orgs || [];
    } else if (profile.role === 'org_admin' && profile.is_active) {
      const { data: memberships } = await sb
        .from('organization_admins')
        .select('organization_id, role_title, is_active, organizations(*)')
        .eq('user_id', user.id)
        .eq('is_active', true);

      organizations = (memberships || [])
        .map((m) => m.organizations)
        .filter((o) => o && o.is_active);
    }

    let activeOrgId = localStorage.getItem(ACTIVE_ORG_KEY);
    if (!activeOrgId || !organizations.some((o) => o.id === activeOrgId)) {
      activeOrgId = organizations[0]?.id || null;
      if (activeOrgId) localStorage.setItem(ACTIVE_ORG_KEY, activeOrgId);
    }

    return {
      user,
      profile,
      organizations,
      activeOrgId,
      activeOrg: organizations.find((o) => o.id === activeOrgId) || null,
      isSuperAdmin
    };
  }

  function setActiveOrgId(orgId) {
    if (orgId) {
      localStorage.setItem(ACTIVE_ORG_KEY, orgId);
    } else {
      localStorage.removeItem(ACTIVE_ORG_KEY);
    }
  }

  async function requireAdminPage(options = {}) {
    if (!global.SupaClient.isConfigured()) {
      global.UI.renderSetupBanner('setup-banner-slot');
      return null;
    }

    const ctx = await getAdminContext();
    if (!ctx || !ctx.user) {
      window.location.href = './login.html?tab=admin';
      return null;
    }

    if (!ctx.profile || !ctx.profile.is_active || ctx.profile.role === 'pending') {
      global.UI.showBlockingNotice(
        'Administrator Access Pending',
        'Your account is registered, but it has not been assigned an active Super Admin or Organization Admin role yet. Contact your platform Super Admin.'
      );
      return null;
    }

    if (options.superAdminOnly && !ctx.isSuperAdmin) {
      window.location.href = './organization-dashboard.html';
      return null;
    }

    if (!options.superAdminOnly && !ctx.isSuperAdmin && ctx.organizations.length === 0) {
      global.UI.showBlockingNotice(
        'No Active Organization Assigned',
        'Your administrator profile has no active organization membership. Contact the Super Admin.'
      );
      return null;
    }

    return ctx;
  }

  // Voter session helpers (opaque random token; identity resolved server-side)
  function getVoterSession() {
    try {
      const raw = sessionStorage.getItem(VOTER_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.session_token) return null;
      if (parsed.expires_at && new Date(parsed.expires_at).getTime() <= Date.now()) {
        sessionStorage.removeItem(VOTER_SESSION_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function setVoterSession(payload) {
    sessionStorage.setItem(VOTER_SESSION_KEY, JSON.stringify(payload));
  }

  async function clearVoterSession() {
    const sess = getVoterSession();
    sessionStorage.removeItem(VOTER_SESSION_KEY);
    const sb = global.SupaClient.getClient();
    if (sb && sess?.session_token) {
      try {
        await sb.rpc('voter_logout', { p_session_token: sess.session_token });
      } catch {
        // Ignore network errors during local logout cleanup
      }
    }
  }

  global.Auth = {
    signInAdmin,
    signUpAdmin,
    signOutAdmin,
    getAdminContext,
    setActiveOrgId,
    requireAdminPage,
    getVoterSession,
    setVoterSession,
    clearVoterSession
  };
})(window);
