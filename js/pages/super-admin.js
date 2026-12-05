/**
 * CivicVote — Super Admin Dashboard Controller
 * File: js/pages/super-admin.js
 * Backend: Firebase Firestore
 */
import { db } from '../firebase-config.js';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

(function () {
  'use strict';

  async function loadOverview() {
    const tbody = document.getElementById('super-orgs-tbody');
    const auditBody = document.getElementById('super-audit-tbody');

    try {
      const [orgSnap, electionSnap, voterSnap, ballotSnap, adminSnap, logSnap] = await Promise.all([
        getDocs(collection(db, 'organizations')),
        getDocs(collection(db, 'elections')),
        getDocs(collection(db, 'voters')),
        getDocs(collection(db, 'anonymous_ballots')),
        getDocs(collection(db, 'organization_admins')),
        getDocs(query(collection(db, 'audit_logs'), orderBy('created_at', 'desc'), limit(12))).catch(() => ({ docs: [] }))
      ]);

      const orgs = orgSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const elections = electionSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const voters = voterSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const ballots = ballotSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const admins = adminSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const logs = logSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      const activeOrgs = orgs.filter((o) => o.is_active !== false && o.status !== 'inactive');
      const activeElections = elections.filter((e) => e.status === 'active');

      document.getElementById('kpi-orgs').textContent = orgs.length;
      document.getElementById('kpi-orgs-sub').textContent = `${activeOrgs.length} active`;
      document.getElementById('kpi-admins').textContent = admins.filter((a) => a.is_active !== false).length;
      document.getElementById('kpi-elections').textContent = elections.length;
      document.getElementById('kpi-elections-sub').textContent = `${activeElections.length} active`;
      document.getElementById('kpi-voters').textContent = voters.length;
      document.getElementById('kpi-ballots-sub').textContent = `${ballots.length} anonymous ballots`;

      if (orgs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-muted">No organizations created yet.</td></tr>';
      } else {
        tbody.innerHTML = orgs
          .map((o) => {
            const isActive = o.is_active !== false && o.status !== 'inactive';
            const orgAdmins = admins.filter((a) => a.organization_id === o.id && a.is_active !== false).length;
            const orgElections = elections.filter((e) => e.organization_id === o.id);
            const orgActiveElections = orgElections.filter((e) => e.status === 'active').length;
            const orgVoters = voters.filter((v) => v.organization_id === o.id).length;
            const orgBallots = ballots.filter((b) => b.organization_id === o.id).length;

            return `
              <tr>
                <td>
                  <strong>${window.UI.esc(o.name || 'Organization')}</strong>
                  <div class="text-muted mono" style="font-size:0.78rem;">${window.UI.esc(o.slug || '')}</div>
                </td>
                <td>${window.UI.esc(window.UI.orgTypeLabel(o.org_type || o.orgType || 'other'))}</td>
                <td>${isActive ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>'}</td>
                <td>${orgAdmins}</td>
                <td>${orgElections.length} (${orgActiveElections} active)</td>
                <td>${orgVoters}</td>
                <td>${orgBallots}</td>
              </tr>
            `;
          })
          .join('');
      }

      if (logs.length === 0) {
        auditBody.innerHTML = '<tr><td colspan="5" class="text-muted">No audit events recorded yet.</td></tr>';
      } else {
        auditBody.innerHTML = logs
          .map((l) => `
            <tr>
              <td>${window.UI.esc(window.UI.formatDateTime(l.created_at))}</td>
              <td><span class="badge badge-info">${window.UI.esc(l.action || '')}</span></td>
              <td class="mono">${window.UI.esc(l.entity_type || '')}</td>
              <td>${window.UI.esc(l.actor_role || '')}</td>
              <td class="mono" style="font-size:0.78rem;">${window.UI.esc(JSON.stringify(l.details || {}))}</td>
            </tr>
          `)
          .join('');
      }
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await window.Auth.requireAdminPage({ superAdminOnly: true });
    if (!ctx) return;
    window.UI.renderAdminShell(ctx, 'super-admin');
    await loadOverview();
  });
})();
