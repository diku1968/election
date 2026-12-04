/**
 * CivicVote — Organization & Platform Settings Controller
 * File: js/pages/settings.js
 */
(function () {
  'use strict';

  let ctxRef = null;

  async function loadSettings() {
    const sb = window.SupaClient.requireClient();

    document.getElementById('my-full-name').value = ctxRef.profile?.full_name || '';
    document.getElementById('my-phone').value = ctxRef.profile?.phone || '';

    if (ctxRef.activeOrgId) {
      const { data: org, error } = await sb
        .from('organizations')
        .select('*')
        .eq('id', ctxRef.activeOrgId)
        .single();
      if (!error && org) {
        document.getElementById('org-settings-card').classList.remove('hidden');
        document.getElementById('set-org-name').value = org.name || '';
        document.getElementById('set-org-name-gu').value = org.name_gu || '';
        document.getElementById('set-org-type').value = org.org_type || 'cooperative_bank';
        document.getElementById('set-org-verif').value = org.verification_mode || 'mobile_match';
        document.getElementById('set-org-reg').value = org.registration_no || '';
        document.getElementById('set-org-phone').value = org.contact_phone || '';
        document.getElementById('set-org-email').value = org.contact_email || '';
        document.getElementById('set-org-address').value = org.address || '';
      }
    } else {
      document.getElementById('org-settings-card').classList.add('hidden');
    }

    if (ctxRef.isSuperAdmin) {
      document.getElementById('platform-settings-card').classList.remove('hidden');
      const { data: plat, error: platErr } = await sb
        .from('platform_settings')
        .select('*')
        .eq('id', 1)
        .single();
      if (!platErr && plat) {
        document.getElementById('plat-name').value = plat.platform_name || '';
        document.getElementById('plat-name-gu').value = plat.platform_name_gu || '';
        document.getElementById('plat-lang').value = plat.default_language || 'en';
        document.getElementById('plat-ttl').value = plat.voter_session_ttl_minutes || 30;
        document.getElementById('plat-require-pin').value = String(plat.require_pin_verification);
        document.getElementById('plat-maint').value = String(plat.maintenance_mode);
        document.getElementById('plat-email').value = plat.support_email || '';
      }
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    ctxRef = await window.Auth.requireAdminPage();
    if (!ctxRef) return;

    window.UI.renderAdminShell(ctxRef, 'settings', async (newOrgId) => {
      ctxRef.activeOrgId = newOrgId;
      await loadSettings();
    });

    document.getElementById('org-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ctxRef.activeOrgId) return;
      const sb = window.SupaClient.requireClient();
      const payload = {
        name: document.getElementById('set-org-name').value.trim(),
        name_gu: document.getElementById('set-org-name-gu').value.trim() || null,
        org_type: document.getElementById('set-org-type').value,
        verification_mode: document.getElementById('set-org-verif').value,
        registration_no: document.getElementById('set-org-reg').value.trim() || null,
        contact_phone: document.getElementById('set-org-phone').value.trim() || null,
        contact_email: document.getElementById('set-org-email').value.trim() || null,
        address: document.getElementById('set-org-address').value.trim() || null
      };
      try {
        const { error } = await sb.from('organizations').update(payload).eq('id', ctxRef.activeOrgId);
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: ctxRef.activeOrgId,
          p_action: 'ORG_PROFILE_UPDATED',
          p_entity_type: 'organizations',
          p_entity_id: ctxRef.activeOrgId,
          p_details: { name: payload.name }
        });
        window.UI.toast('Organization profile saved.', 'success');
      } catch (err) {
        window.UI.toast(window.SupaClient.formatError(err), 'error');
      }
    });

    document.getElementById('platform-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const sb = window.SupaClient.requireClient();
      const payload = {
        platform_name: document.getElementById('plat-name').value.trim(),
        platform_name_gu: document.getElementById('plat-name-gu').value.trim(),
        default_language: document.getElementById('plat-lang').value,
        voter_session_ttl_minutes: parseInt(document.getElementById('plat-ttl').value, 10) || 30,
        require_pin_verification: document.getElementById('plat-require-pin').value === 'true',
        maintenance_mode: document.getElementById('plat-maint').value === 'true',
        support_email: document.getElementById('plat-email').value.trim(),
        updated_by: ctxRef.user.id,
        updated_at: new Date().toISOString()
      };
      try {
        const { error } = await sb.from('platform_settings').update(payload).eq('id', 1);
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: null,
          p_action: 'PLATFORM_SETTINGS_UPDATED',
          p_entity_type: 'platform_settings',
          p_entity_id: '1',
          p_details: { maintenance_mode: payload.maintenance_mode }
        });
        window.UI.toast('Platform settings updated.', 'success');
      } catch (err) {
        window.UI.toast(window.SupaClient.formatError(err), 'error');
      }
    });

    document.getElementById('my-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const sb = window.SupaClient.requireClient();
      try {
        const { error } = await sb
          .from('profiles')
          .update({
            full_name: document.getElementById('my-full-name').value.trim(),
            phone: document.getElementById('my-phone').value.trim() || null
          })
          .eq('id', ctxRef.user.id);
        if (error) throw error;
        window.UI.toast('Profile updated.', 'success');
      } catch (err) {
        window.UI.toast(window.SupaClient.formatError(err), 'error');
      }
    });

    await loadSettings();
  });
})();
