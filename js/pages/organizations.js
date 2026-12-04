/**
 * CivicVote — Super Admin Organizations & Org Admins Management
 * File: js/pages/organizations.js
 */
(function () {
  'use strict';

  let organizationsList = [];
  let ctxRef = null;

  function renderOrganizationsTable(filterText = '') {
    const tbody = document.getElementById('orgs-tbody');
    const q = filterText.trim().toLowerCase();
    const filtered = organizationsList.filter(
      (o) => !q || o.name.toLowerCase().includes(q) || o.slug.toLowerCase().includes(q)
    );

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-muted">No organizations found.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((o) => `
        <tr>
          <td>
            <strong>${window.UI.esc(o.name)}</strong>
            ${o.name_gu ? `<div class="text-muted" style="font-size:0.82rem;">${window.UI.esc(o.name_gu)}</div>` : ''}
            <div class="text-muted mono" style="font-size:0.78rem;">${window.UI.esc(o.slug)}</div>
          </td>
          <td>${window.UI.esc(window.UI.orgTypeLabel(o.org_type))}</td>
          <td>${window.UI.esc(o.registration_no || '—')}</td>
          <td><span class="badge badge-info">${window.UI.esc(o.verification_mode)}</span></td>
          <td>${o.is_active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>'}</td>
          <td>
            <div class="flex gap-1 flex-wrap">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-org="${window.UI.esc(o.id)}">Edit</button>
              <button type="button" class="btn ${o.is_active ? 'btn-outline-danger' : 'btn-success'} btn-sm" data-toggle-org="${window.UI.esc(o.id)}" data-next-active="${!o.is_active}">
                ${o.is_active ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </td>
        </tr>
      `)
      .join('');
  }

  async function loadAllData() {
    const sb = window.SupaClient.requireClient();
    const [{ data: orgs, error: orgErr }, { data: admins, error: admErr }, { data: invites, error: invErr }] =
      await Promise.all([
        sb.from('organizations').select('*').order('created_at', { ascending: false }),
        sb.from('organization_admins').select('*, organizations(name), profiles(email, full_name, is_active)').order('created_at', { ascending: false }),
        sb.from('organization_admin_invites').select('*, organizations(name)').is('claimed_at', null).order('created_at', { ascending: false })
      ]);

    if (orgErr) throw orgErr;
    if (admErr) throw admErr;
    if (invErr) throw invErr;

    organizationsList = orgs || [];
    renderOrganizationsTable(document.getElementById('org-search-input').value);

    const assignSel = document.getElementById('assign-org-id');
    assignSel.innerHTML = organizationsList
      .filter((o) => o.is_active)
      .map((o) => `<option value="${window.UI.esc(o.id)}">${window.UI.esc(o.name)}</option>`)
      .join('');

    const admBody = document.getElementById('org-admins-tbody');
    const rows = [];

    (admins || []).forEach((a) => {
      rows.push(`
        <tr>
          <td>${window.UI.esc(a.organizations?.name || '—')}</td>
          <td>
            <strong>${window.UI.esc(a.profiles?.full_name || '—')}</strong>
            <div class="text-muted" style="font-size:0.8rem;">${window.UI.esc(a.profiles?.email || '')}</div>
          </td>
          <td>${window.UI.esc(a.role_title)}</td>
          <td>${a.is_active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Disabled</span>'}</td>
          <td>
            <button type="button" class="btn btn-sm ${a.is_active ? 'btn-outline-danger' : 'btn-success'}" data-toggle-admin="${window.UI.esc(a.id)}" data-next="${!a.is_active}">
              ${a.is_active ? 'Disable' : 'Enable'}
            </button>
          </td>
        </tr>
      `);
    });

    (invites || []).forEach((inv) => {
      rows.push(`
        <tr>
          <td>${window.UI.esc(inv.organizations?.name || '—')}</td>
          <td>
            <strong>${window.UI.esc(inv.full_name || 'Pending Signup')}</strong>
            <div class="text-muted" style="font-size:0.8rem;">${window.UI.esc(inv.email)}</div>
          </td>
          <td>${window.UI.esc(inv.role_title)}</td>
          <td><span class="badge badge-warning">Pending Invite</span></td>
          <td>
            <button type="button" class="btn btn-outline-danger btn-sm" data-delete-invite="${window.UI.esc(inv.id)}">Revoke</button>
          </td>
        </tr>
      `);
    });

    admBody.innerHTML = rows.length ? rows.join('') : '<tr><td colspan="5" class="text-muted">No organization admins assigned yet.</td></tr>';
  }

  function openOrgModal(org = null) {
    document.getElementById('org-id').value = org?.id || '';
    document.getElementById('org-name').value = org?.name || '';
    document.getElementById('org-name-gu').value = org?.name_gu || '';
    document.getElementById('org-slug').value = org?.slug || '';
    document.getElementById('org-slug').disabled = Boolean(org);
    document.getElementById('org-type').value = org?.org_type || 'cooperative_bank';
    document.getElementById('org-reg-no').value = org?.registration_no || '';
    document.getElementById('org-verif-mode').value = org?.verification_mode || 'mobile_match';
    document.getElementById('org-email').value = org?.contact_email || '';
    document.getElementById('org-phone').value = org?.contact_phone || '';
    document.getElementById('org-address').value = org?.address || '';
    document.getElementById('org-modal-title').textContent = org ? 'Edit Organization' : 'Create Organization';
    window.UI.openModal('org-modal');
  }

  async function saveOrganization(e) {
    e.preventDefault();
    const sb = window.SupaClient.requireClient();
    const id = document.getElementById('org-id').value;
    const payload = {
      name: document.getElementById('org-name').value.trim(),
      name_gu: document.getElementById('org-name-gu').value.trim() || null,
      org_type: document.getElementById('org-type').value,
      registration_no: document.getElementById('org-reg-no').value.trim() || null,
      verification_mode: document.getElementById('org-verif-mode').value,
      contact_email: document.getElementById('org-email').value.trim() || null,
      contact_phone: document.getElementById('org-phone').value.trim() || null,
      address: document.getElementById('org-address').value.trim() || null
    };

    try {
      if (id) {
        const { error } = await sb.from('organizations').update(payload).eq('id', id);
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: id,
          p_action: 'ORG_UPDATED',
          p_entity_type: 'organizations',
          p_entity_id: id,
          p_details: { name: payload.name }
        });
        window.UI.toast('Organization updated.', 'success');
      } else {
        payload.slug = document.getElementById('org-slug').value.trim().toLowerCase();
        payload.created_by = ctxRef.user.id;
        const { data: created, error } = await sb.from('organizations').insert(payload).select().single();
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: created.id,
          p_action: 'ORG_CREATED',
          p_entity_type: 'organizations',
          p_entity_id: created.id,
          p_details: { name: payload.name, slug: payload.slug }
        });
        window.UI.toast('Organization created.', 'success');
      }
      window.UI.closeModal('org-modal');
      await loadAllData();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  async function assignOrgAdmin(e) {
    e.preventDefault();
    const sb = window.SupaClient.requireClient();
    try {
      const { data, error } = await sb.rpc('super_admin_assign_org_admin', {
        p_org_id: document.getElementById('assign-org-id').value,
        p_email: document.getElementById('assign-email').value.trim(),
        p_full_name: document.getElementById('assign-full-name').value.trim() || null,
        p_role_title: document.getElementById('assign-role-title').value.trim() || 'Election Officer'
      });
      if (error) throw error;
      window.UI.toast(
        data.status === 'assigned'
          ? `Assigned ${data.email} as Organization Admin.`
          : `Pending invite created for ${data.email}. They will be activated upon signup.`,
        'success'
      );
      window.UI.closeModal('admin-assign-modal');
      document.getElementById('admin-assign-form').reset();
      await loadAllData();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    ctxRef = await window.Auth.requireAdminPage({ superAdminOnly: true });
    if (!ctxRef) return;
    window.UI.renderAdminShell(ctxRef, 'organizations');

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => window.UI.closeModal(btn.dataset.closeModal));
    });

    document.getElementById('new-org-btn').addEventListener('click', () => openOrgModal(null));
    document.getElementById('assign-admin-btn').addEventListener('click', () => window.UI.openModal('admin-assign-modal'));
    document.getElementById('org-form').addEventListener('submit', saveOrganization);
    document.getElementById('admin-assign-form').addEventListener('submit', assignOrgAdmin);
    document.getElementById('org-search-input').addEventListener('input', (e) => renderOrganizationsTable(e.target.value));

    document.getElementById('orgs-tbody').addEventListener('click', async (e) => {
      const editId = e.target.dataset.editOrg;
      if (editId) {
        const org = organizationsList.find((o) => o.id === editId);
        if (org) openOrgModal(org);
        return;
      }

      const toggleId = e.target.dataset.toggleOrg;
      if (toggleId) {
        const nextActive = e.target.dataset.nextActive === 'true';
        const sb = window.SupaClient.requireClient();
        try {
          const { error } = await sb.from('organizations').update({ is_active: nextActive }).eq('id', toggleId);
          if (error) throw error;
          await sb.rpc('write_audit_log', {
            p_org_id: toggleId,
            p_action: nextActive ? 'ORG_ACTIVATED' : 'ORG_DEACTIVATED',
            p_entity_type: 'organizations',
            p_entity_id: toggleId
          });
          window.UI.toast(`Organization ${nextActive ? 'activated' : 'deactivated'}.`, 'success');
          await loadAllData();
        } catch (err) {
          window.UI.toast(window.SupaClient.formatError(err), 'error');
        }
      }
    });

    document.getElementById('org-admins-tbody').addEventListener('click', async (e) => {
      const sb = window.SupaClient.requireClient();
      const admId = e.target.dataset.toggleAdmin;
      if (admId) {
        const next = e.target.dataset.next === 'true';
        const { error } = await sb.from('organization_admins').update({ is_active: next }).eq('id', admId);
        if (error) return window.UI.toast(window.SupaClient.formatError(error), 'error');
        window.UI.toast('Administrator status updated.', 'success');
        await loadAllData();
      }
      const invId = e.target.dataset.deleteInvite;
      if (invId) {
        const { error } = await sb.from('organization_admin_invites').delete().eq('id', invId);
        if (error) return window.UI.toast(window.SupaClient.formatError(error), 'error');
        window.UI.toast('Invite revoked.', 'success');
        await loadAllData();
      }
    });

    await loadAllData();
  });
})();
