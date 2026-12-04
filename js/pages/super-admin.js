/**
 * CivicVote — Super Admin Dashboard Controller
 * File: js/pages/super-admin.js
 */
(function () {
  'use strict';

  async function loadOverview() {
    const sb = window.SupaClient.requireClient();
    const tbody = document.getElementById('super-orgs-tbody');
    const auditBody = document.getElementById('super-audit-tbody');

    try {
      const { data, error } = await sb.rpc('super_admin_get_overview');
      if (error) throw error;

      document.getElementById('kpi-orgs').textContent = data.total_organizations ?? 0;
      document.getElementById('kpi-orgs-sub').textContent = `${data.active_organizations ?? 0} active`;
      document.getElementById('kpi-admins').textContent = data.total_org_admins ?? 0;
      document.getElementById('kpi-elections').textContent = data.total_elections ?? 0;
      document.getElementById('kpi-elections-sub').textContent = `${data.active_elections ?? 0} active`;
      document.getElementById('kpi-voters').textContent = data.total_voters ?? 0;
      document.getElementById('kpi-ballots-sub').textContent = `${data.total_ballots_cast ?? 0} anonymous ballots`;

      const orgs = data.organizations || [];
      if (orgs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-muted">No organizations created yet.</td></tr>';
      } else {
        tbody.innerHTML = orgs
          .map((o) => `
            <tr>
              <td>
                <strong>${window.UI.esc(o.name)}</strong>
                <div class="text-muted mono" style="font-size:0.78rem;">${window.UI.esc(o.slug)}</div>
              </td>
              <td>${window.UI.esc(window.UI.orgTypeLabel(o.org_type))}</td>
              <td>${o.is_active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>'}</td>
              <td>${o.admin_count}</td>
              <td>${o.election_count} (${o.active_election_count} active)</td>
              <td>${o.voter_count}</td>
              <td>${o.ballot_count}</td>
            </tr>
          `)
          .join('');
      }

      const { data: logs, error: logsErr } = await sb
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(12);
      if (logsErr) throw logsErr;

      if (!logs || logs.length === 0) {
        auditBody.innerHTML = '<tr><td colspan="5" class="text-muted">No audit events recorded yet.</td></tr>';
      } else {
        auditBody.innerHTML = logs
          .map((l) => `
            <tr>
              <td>${window.UI.esc(window.UI.formatDateTime(l.created_at))}</td>
              <td><span class="badge badge-info">${window.UI.esc(l.action)}</span></td>
              <td class="mono">${window.UI.esc(l.entity_type)}</td>
              <td>${window.UI.esc(l.actor_role)}</td>
              <td class="mono" style="font-size:0.78rem;">${window.UI.esc(JSON.stringify(l.details || {}))}</td>
            </tr>
          `)
          .join('');
      }
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const ctx = await window.Auth.requireAdminPage({ superAdminOnly: true });
    if (!ctx) return;
    window.UI.renderAdminShell(ctx, 'super-admin');
    await loadOverview();
  });
})();
