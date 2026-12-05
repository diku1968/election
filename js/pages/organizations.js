/**
 * CivicVote — Super Admin Organizations & Org Admins Management
 * File: js/pages/organizations.js
 * Backend: Firebase Firestore
 */
import { db } from '../firebase-config.js';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  updateDoc
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

(function () {
  'use strict';

  let organizationsList = [];
  let ctxRef = null;

  function renderOrganizationsTable(filterText = '') {
    const tbody = document.getElementById('orgs-tbody');
    const q = filterText.trim().toLowerCase();
    const filtered = organizationsList.filter(
      (o) =>
        !q ||
        (o.name || '').toLowerCase().includes(q) ||
        (o.slug || '').toLowerCase().includes(q)
    );

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-muted">No organizations found.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((o) => {
        const isActive = o.is_active !== false && o.status !== 'inactive';
        return `
          <tr>
            <td>
              <strong>${window.UI.esc(o.name || '')}</strong>
              ${o.name_gu ? `<div class="text-muted" style="font-size:0.82rem;">${window.UI.esc(o.name_gu)}</div>` : ''}
              <div class="text-muted mono" style="font-size:0.78rem;">${window.UI.esc(o.slug || '')}</div>
            </td>
            <td>${window.UI.esc(window.UI.orgTypeLabel(o.org_type || o.orgType || 'other'))}</td>
            <td>${window.UI.esc(o.registration_no || '—')}</td>
            <td><span class="badge badge-info">${window.UI.esc(o.verification_mode || 'mobile_match')}</span></td>
            <td>${isActive ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>'}</td>
            <td>
              <div class="flex gap-1 flex-wrap">
                <button type="button" class="btn btn-secondary btn-sm" data-edit-org="${window.UI.esc(o.id)}">Edit</button>
                <button type="button" class="btn ${isActive ? 'btn-outline-danger' : 'btn-success'} btn-sm" data-toggle-org="${window.UI.esc(o.id)}" data-next-active="${!isActive}">
                  ${isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  async function loadAllData() {
    try {
      const [orgSnap, admSnap, invSnap] = await Promise.all([
        getDocs(collection(db, 'organizations')),
        getDocs(collection(db, 'organization_admins')),
        getDocs(collection(db, 'organization_admin_invites'))
      ]);

      organizationsList = orgSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const orgMap = new Map(organizationsList.map((o) => [o.id, o]));
      const admins = admSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const invites = invSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((inv) => !inv.claimed_at);

      renderOrganizationsTable(document.getElementById('org-search-input').value);

      const assignSel = document.getElementById('assign-org-id');
      assignSel.innerHTML = organizationsList
        .filter((o) => o.is_active !== false && o.status !== 'inactive')
        .map((o) => `<option value="${window.UI.esc(o.id)}">${window.UI.esc(o.name)}</option>`)
        .join('');

      const admBody = document.getElementById('org-admins-tbody');
      const rows = [];

      admins.forEach((a) => {
        const orgName = orgMap.get(a.organization_id)?.name || '—';
        rows.push(`
          <tr>
            <td>${window.UI.esc(orgName)}</td>
            <td>
              <strong>${window.UI.esc(a.full_name || '—')}</strong>
              <div class="text-muted" style="font-size:0.8rem;">${window.UI.esc(a.email || '')}</div>
            </td>
            <td>${window.UI.esc(a.role_title || 'Election Officer')}</td>
            <td>${a.is_active !== false ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Disabled</span>'}</td>
            <td>
              <button type="button" class="btn btn-sm ${a.is_active !== false ? 'btn-outline-danger' : 'btn-success'}" data-toggle-admin="${window.UI.esc(a.id)}" data-next="${!(a.is_active !== false)}">
                ${a.is_active !== false ? 'Disable' : 'Enable'}
              </button>
            </td>
          </tr>
        `);
      });

      invites.forEach((inv) => {
        const orgName = orgMap.get(inv.organization_id)?.name || '—';
        rows.push(`
          <tr>
            <td>${window.UI.esc(orgName)}</td>
            <td>
              <strong>${window.UI.esc(inv.full_name || 'Pending Signup')}</strong>
              <div class="text-muted" style="font-size:0.8rem;">${window.UI.esc(inv.email || '')}</div>
            </td>
            <td>${window.UI.esc(inv.role_title || 'Election Officer')}</td>
            <td><span class="badge badge-warning">Pending Invite</span></td>
            <td>
              <button type="button" class="btn btn-outline-danger btn-sm" data-delete-invite="${window.UI.esc(inv.id)}">Revoke</button>
            </td>
          </tr>
        `);
      });

      admBody.innerHTML = rows.length
        ? rows.join('')
        : '<tr><td colspan="5" class="text-muted">No organization admins assigned yet.</td></tr>';
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
    }
  }

  function openOrgModal(org = null) {
    document.getElementById('org-id').value = org?.id || '';
    document.getElementById('org-name').value = org?.name || '';
    document.getElementById('org-name-gu').value = org?.name_gu || '';
    document.getElementById('org-slug').value = org?.slug || '';
    document.getElementById('org-slug').disabled = Boolean(org);
    document.getElementById('org-type').value = org?.org_type || org?.orgType || 'cooperative_bank';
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
    const id = document.getElementById('org-id').value;
    const payload = {
      name: document.getElementById('org-name').value.trim(),
      name_gu: document.getElementById('org-name-gu').value.trim() || null,
      org_type: document.getElementById('org-type').value,
      registration_no: document.getElementById('org-reg-no').value.trim() || null,
      verification_mode: document.getElementById('org-verif-mode').value,
      contact_email: document.getElementById('org-email').value.trim() || null,
      contact_phone: document.getElementById('org-phone').value.trim() || null,
      address: document.getElementById('org-address').value.trim() || null,
      updated_at: new Date().toISOString()
    };

    try {
      if (id) {
        await updateDoc(doc(db, 'organizations', id), payload);
        window.UI.toast('Organization updated.', 'success');
      } else {
        payload.slug = document.getElementById('org-slug').value.trim().toLowerCase();
        payload.created_by = ctxRef.user.uid;
        payload.is_active = true;
        payload.status = 'active';
        payload.isPublic = true;
        payload.created_at = new Date().toISOString();
        await addDoc(collection(db, 'organizations'), payload);
        window.UI.toast('Organization created.', 'success');
      }
      window.UI.closeModal('org-modal');
      await loadAllData();
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
    }
  }

  async function assignOrgAdmin(e) {
    e.preventDefault();
    try {
      const email = document.getElementById('assign-email').value.trim().toLowerCase();
      await addDoc(collection(db, 'organization_admin_invites'), {
        organization_id: document.getElementById('assign-org-id').value,
        email,
        full_name: document.getElementById('assign-full-name').value.trim() || null,
        role_title: document.getElementById('assign-role-title').value.trim() || 'Election Officer',
        created_by: ctxRef.user.uid,
        created_at: new Date().toISOString(),
        claimed_at: null
      });
      window.UI.toast(`Admin invite created for ${email}.`, 'success');
      window.UI.closeModal('admin-assign-modal');
      document.getElementById('admin-assign-form').reset();
      await loadAllData();
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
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
        try {
          await updateDoc(doc(db, 'organizations', toggleId), {
            is_active: nextActive,
            status: nextActive ? 'active' : 'inactive'
          });
          window.UI.toast(`Organization ${nextActive ? 'activated' : 'deactivated'}.`, 'success');
          await loadAllData();
        } catch (err) {
          window.UI.toast(window.UI.formatError(err), 'error');
        }
      }
    });

    document.getElementById('org-admins-tbody').addEventListener('click', async (e) => {
      try {
        const admId = e.target.dataset.toggleAdmin;
        if (admId) {
          const next = e.target.dataset.next === 'true';
          await updateDoc(doc(db, 'organization_admins', admId), { is_active: next });
          window.UI.toast('Administrator status updated.', 'success');
          await loadAllData();
        }
        const invId = e.target.dataset.deleteInvite;
        if (invId) {
          await deleteDoc(doc(db, 'organization_admin_invites', invId));
          window.UI.toast('Invite revoked.', 'success');
          await loadAllData();
        }
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    });

    await loadAllData();
  });
})();
