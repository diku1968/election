/**
 * CivicVote — Participation Reports & Immutable Audit Logs Controller
 * File: js/pages/reports.js
 */
(function () {
  'use strict';

  let ctxRef = null;
  let turnoutRows = [];
  let auditRows = [];

  async function loadReportsData() {
    if (!ctxRef?.activeOrgId && !ctxRef?.isSuperAdmin) return;
    const sb = window.SupaClient.requireClient();

    try {
      let elQuery = sb.from('elections').select('*').order('created_at', { ascending: false });
      if (ctxRef.activeOrgId) {
        elQuery = elQuery.eq('organization_id', ctxRef.activeOrgId);
      }

      let auditQuery = sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200);
      if (ctxRef.activeOrgId && !ctxRef.isSuperAdmin) {
        auditQuery = auditQuery.eq('organization_id', ctxRef.activeOrgId);
      } else if (ctxRef.activeOrgId) {
        auditQuery = auditQuery.eq('organization_id', ctxRef.activeOrgId);
      }

      const [{ data: elections, error: elErr }, { data: logs, error: lErr }] = await Promise.all([elQuery, auditQuery]);
      if (elErr) throw elErr;
      if (lErr) throw lErr;

      auditRows = logs || [];
      renderAuditTable();

      const sel = document.getElementById('rep-election-select');
      if (!elections || elections.length === 0) {
        sel.innerHTML = '<option value="">No elections available</option>';
        turnoutRows = [];
        renderTurnoutTable();
        return;
      }

      sel.innerHTML = elections
        .map((e) => `<option value="${window.UI.esc(e.id)}">${window.UI.esc(e.title)} (${window.UI.esc(e.status)})</option>`)
        .join('');

      await loadTurnout(elections[0].id);
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  async function loadTurnout(electionId) {
    if (!electionId) return;
    const sb = window.SupaClient.requireClient();
    try {
      const [{ data: stats }, { data: ents, error: entErr }] = await Promise.all([
        sb.rpc('get_election_participation_stats', { p_election_id: electionId }),
        sb.from('voting_entitlements')
          .select('has_voted, consumed_at, receipt_hash, voters(member_id, full_name)')
          .eq('election_id', electionId)
          .order('has_voted', { ascending: false })
      ]);
      if (entErr) throw entErr;

      turnoutRows = ents || [];
      if (stats) {
        document.getElementById('rep-turnout-summary').textContent =
          `${stats.total_votes_cast} / ${stats.total_eligible_voters} voted (${stats.voting_percentage}%)`;
      }
      renderTurnoutTable();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  function renderTurnoutTable() {
    const tbody = document.getElementById('rep-turnout-tbody');
    if (turnoutRows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-muted">No eligible voters assigned to this election yet.</td></tr>';
      return;
    }

    tbody.innerHTML = turnoutRows
      .map((r) => `
        <tr>
          <td class="mono"><strong>${window.UI.esc(r.voters?.member_id || '—')}</strong></td>
          <td>${window.UI.esc(r.voters?.full_name || '—')}</td>
          <td>${r.has_voted ? '<span class="badge badge-success">Voted</span>' : '<span class="badge badge-warning">Pending</span>'}</td>
          <td>${window.UI.esc(window.UI.formatDateTime(r.consumed_at))}</td>
          <td class="mono" style="font-size:0.8rem;">${window.UI.esc(r.receipt_hash || '—')}</td>
        </tr>
      `)
      .join('');
  }

  function renderAuditTable() {
    const tbody = document.getElementById('rep-audit-tbody');
    if (auditRows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-muted">No audit logs found.</td></tr>';
      return;
    }

    tbody.innerHTML = auditRows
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

  document.addEventListener('DOMContentLoaded', async () => {
    ctxRef = await window.Auth.requireAdminPage();
    if (!ctxRef) return;

    window.UI.renderAdminShell(ctxRef, 'reports', async (newOrgId) => {
      ctxRef.activeOrgId = newOrgId;
      await loadReportsData();
    });

    document.getElementById('rep-election-select').addEventListener('change', (e) => loadTurnout(e.target.value));

    document.getElementById('rep-export-turnout-csv').addEventListener('click', () => {
      window.CSVUtils.downloadCSV(
        'voter_participation_report.csv',
        ['Member ID', 'Full Name', 'Status', 'Voted At', 'Receipt Hash'],
        turnoutRows.map((r) => [
          r.voters?.member_id || '',
          r.voters?.full_name || '',
          r.has_voted ? 'Voted' : 'Pending',
          r.consumed_at || '',
          r.receipt_hash || ''
        ])
      );
    });

    document.getElementById('rep-export-audit-csv').addEventListener('click', () => {
      window.CSVUtils.downloadCSV(
        'audit_logs.csv',
        ['Timestamp', 'Action', 'Entity Type', 'Entity ID', 'Actor Role', 'Details'],
        auditRows.map((l) => [
          l.created_at,
          l.action,
          l.entity_type,
          l.entity_id || '',
          l.actor_role,
          JSON.stringify(l.details || {})
        ])
      );
    });

    document.getElementById('rep-print-pdf').addEventListener('click', () => {
      document.getElementById('rep-print-meta').textContent = `Generated: ${new Date().toLocaleString()}`;
      window.print();
    });

    await loadReportsData();
  });
})();
