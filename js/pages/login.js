/**
 * CivicVote — Login & Two-Step Voter Verification Controller
 * File: js/pages/login.js
 */
(function () {
  'use strict';

  let pendingVoterChallenge = null;
  let isAdminSignupMode = false;

  function showAlert(msg, type = 'danger') {
    const slot = document.getElementById('login-alert-slot');
    if (!slot) return;
    if (!msg) {
      slot.innerHTML = '';
      return;
    }
    slot.innerHTML = `<div class="alert alert-${type}">${window.UI.esc(msg)}</div>`;
  }

  function switchTab(tab) {
    const isAdmin = tab === 'admin';
    document.getElementById('tab-btn-voter').classList.toggle('active', !isAdmin);
    document.getElementById('tab-btn-admin').classList.toggle('active', isAdmin);
    document.getElementById('panel-voter').classList.toggle('hidden', isAdmin);
    document.getElementById('panel-admin').classList.toggle('hidden', !isAdmin);
    showAlert('');
  }

  async function loadOrganizationsDropdown() {
    const sel = document.getElementById('voter-org-select');
    if (!window.SupaClient.isConfigured()) {
      sel.innerHTML = '<option value="">Supabase not configured</option>';
      return;
    }

    try {
      const sb = window.SupaClient.requireClient();
      const { data, error } = await sb.rpc('get_public_organizations');
      if (error) throw error;

      if (!data || data.length === 0) {
        sel.innerHTML = '<option value="">No active organizations available</option>';
        return;
      }

      const preselect = new URLSearchParams(window.location.search).get('org');
      sel.innerHTML = `<option value="">-- ${window.UI.esc(window.I18n.t('select_organization'))} --</option>` +
        data
          .map((o) => {
            const name = window.I18n.localizeField(o, 'name');
            return `<option value="${window.UI.esc(o.id)}" ${preselect === o.id ? 'selected' : ''}>${window.UI.esc(name)} (${window.UI.esc(window.UI.orgTypeLabel(o.org_type))})</option>`;
          })
          .join('');
    } catch (err) {
      sel.innerHTML = '<option value="">Failed to load organizations</option>';
      showAlert(window.SupaClient.formatError(err));
    }
  }

  async function handleVoterStep1(e) {
    e.preventDefault();
    showAlert('');
    if (!window.SupaClient.isConfigured()) {
      showAlert(window.I18n.t('setup_warning_body'), 'warning');
      return;
    }

    const orgId = document.getElementById('voter-org-select').value;
    const memberId = document.getElementById('voter-member-id').value.trim();
    if (!orgId || !memberId) {
      showAlert('Please select an organization and enter your Member ID.');
      return;
    }

    const btn = document.getElementById('voter-step1-btn');
    btn.disabled = true;
    try {
      const sb = window.SupaClient.requireClient();
      const { data, error } = await sb.rpc('voter_lookup_challenge', {
        p_org_id: orgId,
        p_member_id: memberId
      });
      if (error) throw error;

      pendingVoterChallenge = { orgId, memberId, ...data };
      document.getElementById('voter-step1-form').classList.add('hidden');
      document.getElementById('voter-step2-form').classList.remove('hidden');

      const orgDisplay = window.I18n.getLang() === 'gu' && data.organization_name_gu
        ? data.organization_name_gu
        : data.organization_name;

      document.getElementById('voter-challenge-summary').textContent =
        `${orgDisplay} — Member ID: ${memberId.toUpperCase()}`;
      document.getElementById('voter-masked-mobile-hint').textContent =
        `Registered mobile ending in ${data.masked_mobile}`;

      const pinGroup = document.getElementById('voter-pin-group');
      const pinInput = document.getElementById('voter-pin');
      if (data.requires_pin) {
        pinGroup.classList.remove('hidden');
        pinInput.required = true;
      } else {
        pinGroup.classList.add('hidden');
        pinInput.required = false;
        pinInput.value = '';
      }
      document.getElementById('voter-mobile').focus();
    } catch (err) {
      showAlert(window.SupaClient.formatError(err));
    } finally {
      btn.disabled = false;
    }
  }

  async function handleVoterStep2(e) {
    e.preventDefault();
    showAlert('');
    if (!pendingVoterChallenge) return;

    const mobile = document.getElementById('voter-mobile').value.trim();
    const pin = document.getElementById('voter-pin').value.trim() || null;
    const btn = document.getElementById('voter-step2-btn');
    btn.disabled = true;

    try {
      const sb = window.SupaClient.requireClient();
      const { data, error } = await sb.rpc('voter_verify_identity', {
        p_org_id: pendingVoterChallenge.orgId,
        p_member_id: pendingVoterChallenge.memberId,
        p_mobile_number: mobile,
        p_pin: pin
      });
      if (error) throw error;

      window.Auth.setVoterSession(data);
      window.location.href = './vote.html';
    } catch (err) {
      showAlert(window.SupaClient.formatError(err));
    } finally {
      btn.disabled = false;
    }
  }

  async function handleAdminAuth(e) {
    e.preventDefault();
    showAlert('');
    if (!window.SupaClient.isConfigured()) {
      showAlert(window.I18n.t('setup_warning_body'), 'warning');
      return;
    }

    const email = document.getElementById('admin-email').value.trim();
    const password = document.getElementById('admin-password').value;
    const fullName = document.getElementById('admin-fullname').value.trim();
    const btn = document.getElementById('admin-submit-btn');
    btn.disabled = true;

    try {
      if (isAdminSignupMode) {
        const res = await window.Auth.signUpAdmin(email, password, fullName);
        if (!res.session) {
          showAlert('Account created. Please check your email to confirm your address, then sign in.', 'success');
          toggleAdminMode();
          return;
        }
      } else {
        await window.Auth.signInAdmin(email, password);
      }

      const ctx = await window.Auth.getAdminContext();
      if (ctx?.isSuperAdmin) {
        window.location.href = './super-admin.html';
      } else if (ctx?.profile?.role === 'org_admin') {
        window.location.href = './organization-dashboard.html';
      } else {
        showAlert('Account signed in, but no active administrator role is assigned yet. Ask your Super Admin to assign your email to an organization (or run the Super Admin bootstrap SQL).', 'warning');
      }
    } catch (err) {
      showAlert(window.SupaClient.formatError(err));
    } finally {
      btn.disabled = false;
    }
  }

  function toggleAdminMode() {
    isAdminSignupMode = !isAdminSignupMode;
    document.getElementById('admin-fullname-group').classList.toggle('hidden', !isAdminSignupMode);
    document.getElementById('admin-fullname').required = isAdminSignupMode;
    document.getElementById('admin-submit-btn').textContent = window.I18n.t(
      isAdminSignupMode ? 'btn_register_admin' : 'btn_sign_in'
    );
    document.getElementById('toggle-admin-mode-btn').textContent = window.I18n.t(
      isAdminSignupMode ? 'toggle_to_signin' : 'toggle_to_signup'
    );
    showAlert('');
  }

  document.addEventListener('DOMContentLoaded', async () => {
    window.I18n.renderSwitcher('lang-switcher-slot');
    window.I18n.applyTranslations();
    window.UI.renderSetupBanner('setup-banner-slot');

    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'admin') {
      switchTab('admin');
    }

    document.getElementById('tab-btn-voter').addEventListener('click', () => switchTab('voter'));
    document.getElementById('tab-btn-admin').addEventListener('click', () => switchTab('admin'));

    document.getElementById('voter-step1-form').addEventListener('submit', handleVoterStep1);
    document.getElementById('voter-step2-form').addEventListener('submit', handleVoterStep2);
    document.getElementById('voter-back-btn').addEventListener('click', () => {
      pendingVoterChallenge = null;
      document.getElementById('voter-step2-form').classList.add('hidden');
      document.getElementById('voter-step1-form').classList.remove('hidden');
      showAlert('');
    });

    document.getElementById('admin-auth-form').addEventListener('submit', handleAdminAuth);
    document.getElementById('toggle-admin-mode-btn').addEventListener('click', toggleAdminMode);

    await loadOrganizationsDropdown();
    window.addEventListener('civicvote:langchange', loadOrganizationsDropdown);
  });
})();
