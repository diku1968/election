/**
 * CivicVote — Organization Dashboard Controller
 * File: js/pages/organization-dashboard.js
 * Backend: Firebase Firestore
 */
import { db } from '../firebase-config.js';
import {
  collection,
  getDocs,
  query,
  where
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

(function () {
  'use strict';

  async function loadDashboard(ctx, orgId) {
    const org = ctx.organizations.find((o) => o.id === orgId);

    if (!org) {
      document.getElementById('org-header-name').textContent = 'No Organization Selected';
      return;
    }

    document.getElementById('org-header-name').textContent = window.I18n.localizeField(org, 'name') || org.name || '';
    document.getElementById('org-header-meta').textContent =
      `${window.UI.orgTypeLabel(org.org_type || org.orgType || 'other')} • Slug: ${org.slug || ''}${org.registration_no ? ' • Reg: ' + org.registration_no : ''}`;

    try {
      const [elSnap, vSnap, lSnap, entSnap] = await Promise.all([
        getDocs(query(collection(db, 'elections'), where('organization_id', '==', orgId))),
        getDocs(query(collection(db, 'voters'), where('organization_id', '==', orgId))),
        getDocs(query(collection(db, 'audit_logs'), where('organization_id', '==', orgId))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'voting_entitlements'), where('organization_id', '==', orgId))).catch(() => ({ docs: [] }))
      ]);

      const allElections = elSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      const allVoters = vSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const logs = lSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
        .slice(0, 10);
      const entitlements = entSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      document.getElementById('org-kpi-elections').textContent = allElections.length;
      document.getElementById('org-kpi-active').textContent = `${allElections.filter((e) => e.status === 'active').length} active`;
      document.getElementById('org-kpi-completed').textContent = allElections.filter((e) => e.status === 'completed').length;
      document.getElementById('org-kpi-voters').textContent = allVoters.length;
      document.getElementById('org-kpi-voters-active').textContent = `${allVoters.filter((v) => v.is_active !== false).length} active`;

      const tbody = document.getElementById('org-elections-tbody');
      if (allElections.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-muted">No elections created yet.</td></tr>';
      } else {
        tbody.innerHTML = allElections
          .slice(0, 12)
          .map((el) => {
            const elEnts = entitlements.filter((e) => e.election_id === el.id);
            const totalEligible = elEnts.length;
            const totalCast = elEnts.filter((e) => e.has_voted).length;
            const pct = totalEligible > 0 ? Math.round((totalCast / totalEligible) * 1000) / 10 : 0;

            return `
              <tr>
                <td><strong>${window.UI.esc(window.I18n.localizeField(el, 'title'))}</strong></td>
                <td>${window.UI.esc(window.UI.formatLabel(el.voting_format))}</td>
                <td>${window.UI.statusBadge(el.status)}</td>
                <td style="font-size:0.8rem;">
                  ${window.UI.esc(window.UI.formatDateTime(el.start_at))}<br/>
                  <span class="text-muted">to ${window.UI.esc(window.UI.formatDateTime(el.end_at))}</span>
                </td>
                <td>${totalEligible}</td>
                <td>${totalCast}</td>
                <td><strong>${pct}%</strong></td>
                <td>
                  ${el.status === 'completed'
                    ? `<a class="btn btn-primary btn-sm" href="./results.html?election=${encodeURIComponent(el.id)}">Results</a>`
                    : `<a class="btn btn-secondary btn-sm" href="./elections.html">Manage</a>`}
                </td>
              </tr>
            `;
          })
          .join('');
      }

      const auditBody = document.getElementById('org-audit-tbody');
      if (logs.length === 0) {
        auditBody.innerHTML = '<tr><td colspan="4" class="text-muted">No audit logs yet.</td></tr>';
      } else {
        auditBody.innerHTML = logs
          .map((l) => `
            <tr>
              <td>${window.UI.esc(window.UI.formatDateTime(l.created_at))}</td>
              <td><span class="badge badge-info">${window.UI.esc(l.action || '')}</span></td>
              <td class="mono">${window.UI.esc(l.entity_type || '')}</td>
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
    const ctx = await window.Auth.requireAdminPage();
    if (!ctx) return;
    window.UI.renderAdminShell(ctx, 'org-dashboard', (newOrgId) => {
      ctx.activeOrgId = newOrgId;
      loadDashboard(ctx, newOrgId);
    });
    if (ctx.activeOrgId) {
      await loadDashboard(ctx, ctx.activeOrgId);
    }
  });
})();
