/**
 * CivicVote — Organization Dashboard Controller
 * File: js/pages/organization-dashboard.js
 */
(function () {
  'use strict';

  async function loadDashboard(ctx, orgId) {
    const sb = window.SupaClient.requireClient();
    const org = ctx.organizations.find((o) => o.id === orgId);

    if (!org) {
      document.getElementById('org-header-name').textContent = 'No Organization Selected';
      return;
    }

    document.getElementById('org-header-name').textContent = window.I18n.localizeField(org, 'name');
    document.getElementById('org-header-meta').textContent =
      `${window.UI.orgTypeLabel(org.org_type)} • Slug: ${org.slug}${org.registration_no ? ' • Reg: ' + org.registration_no : ''}`;

    try {
      const [{ data: elections, error: elErr }, { data: voters, error: vErr }, { data: logs, error: lErr }] =
        await Promise.all([
          sb.from('elections').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }),
          sb.from('voters').select('id, is_active').eq('organization_id', orgId),
          sb.from('audit_logs').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(10)
        ]);

      if (elErr) throw elErr;
      if (vErr) throw vErr;
      if (lErr) throw lErr;

      const allElections = elections || [];
      const allVoters = voters || [];
      document.getElementById('org-kpi-elections').textContent = allElections.length;
      document.getElementById('org-kpi-active').textContent = `${allElections.filter((e) => e.status === 'active').length} active`;
      document.getElementById('org-kpi-completed').textContent = allElections.filter((e) => e.status === 'completed').length;
      document.getElementById('org-kpi-voters').textContent = allVoters.length;
      document.getElementById('org-kpi-voters-active').textContent = `${allVoters.filter((v) => v.is_active).length} active`;

      const tbody = document.getElementById('org-elections-tbody');
      if (allElections.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-muted">No elections created yet.</td></tr>';
      } else {
        const statsList = await Promise.all(
          allElections.slice(0, 12).map(async (el) => {
            const { data: st } = await sb.rpc('get_election_participation_stats', { p_election_id: el.id });
            return { el, st: st || { total_eligible_voters: 0, total_votes_cast: 0, voting_percentage: 0 } };
          })
        );

        tbody.innerHTML = statsList
          .map(({ el, st }) => `
            <tr>
              <td><strong>${window.UI.esc(window.I18n.localizeField(el, 'title'))}</strong></td>
              <td>${window.UI.esc(window.UI.formatLabel(el.voting_format))}</td>
              <td>${window.UI.statusBadge(el.status)}</td>
              <td style="font-size:0.8rem;">
                ${window.UI.esc(window.UI.formatDateTime(el.start_at))}<br/>
                <span class="text-muted">to ${window.UI.esc(window.UI.formatDateTime(el.end_at))}</span>
              </td>
              <td>${st.total_eligible_voters}</td>
              <td>${st.total_votes_cast}</td>
              <td><strong>${st.voting_percentage}%</strong></td>
              <td>
                ${el.status === 'completed'
                  ? `<a class="btn btn-primary btn-sm" href="./results.html?election=${encodeURIComponent(el.id)}">Results</a>`
                  : `<a class="btn btn-secondary btn-sm" href="./elections.html">Manage</a>`}
              </td>
            </tr>
          `)
          .join('');
      }

      const auditBody = document.getElementById('org-audit-tbody');
      if (!logs || logs.length === 0) {
        auditBody.innerHTML = '<tr><td colspan="4" class="text-muted">No audit logs yet.</td></tr>';
      } else {
        auditBody.innerHTML = logs
          .map((l) => `
            <tr>
              <td>${window.UI.esc(window.UI.formatDateTime(l.created_at))}</td>
              <td><span class="badge badge-info">${window.UI.esc(l.action)}</span></td>
              <td class="mono">${window.UI.esc(l.entity_type)}</td>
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
