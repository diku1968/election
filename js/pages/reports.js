/**
 * CivicVote — Participation Reports & Immutable Audit Logs Controller
 * File: js/pages/reports.js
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

  let ctxRef = null;
  let turnoutRows = [];
  let auditRows = [];

  async function loadReportsData() {
    if (!ctxRef?.activeOrgId && !ctxRef?.isSuperAdmin) return;

    try {
      const elQuery = ctxRef.activeOrgId
        ? query(collection(db, 'elections'), where('organization_id', '==', ctxRef.activeOrgId))
        : collection(db, 'elections');
      const auditQuery = ctxRef.activeOrgId
        ? query(collection(db, 'audit_logs'), where('organization_id', '==', ctxRef.activeOrgId))
        : collection(db, 'audit_logs');

      const [elSnap, logSnap] = await Promise.all([
        getDocs(elQuery),
        getDocs(auditQuery).catch(() => ({ docs: [] }))
      ]);

      const elections = elSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

      auditRows = logSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
        .slice(0, 200);
      renderAuditTable();

      const sel = document.getElementById('rep-election-select');
      if (elections.length === 0) {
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
      window.UI.toast(window.UI.formatError(err), 'error');
    }
  }

  async function loadTurnout(electionId) {
    if (!electionId) return;
    try {
      const [entSnap, voterSnap] = await Promise.all([
        getDocs(query(collection(db, 'voting_entitlements'), where('election_id', '==', electionId))),
        ctxRef.activeOrgId
          ? getDocs(query(collection(db, 'voters'), where('organization_id', '==', ctxRef.activeOrgId)))
          : getDocs(collection(db, 'voters'))
      ]);

      const voterMap = new Map(voterSnap.docs.map((d) => [d.id, d.data()]));
      turnoutRows = entSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            ...data,
            voters: voterMap.get(data.voter_id) || null
          };
        })
        .sort((a, b) => Number(Boolean(b.has_voted)) - Number(Boolean(a.has_voted)));

      const totalEligible = turnoutRows.length;
      const totalCast = turnoutRows.filter((r) => r.has_voted).length;
      const pct = totalEligible > 0 ? Math.round((totalCast / totalEligible) * 1000) / 10 : 0;
      document.getElementById('rep-turnout-summary').textContent =
        `${totalCast} / ${totalEligible} voted (${pct}%)`;

      renderTurnoutTable();
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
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
          <td><span class="badge badge-info">${window.UI.esc(l.action || '')}</span></td>
          <td class="mono">${window.UI.esc(l.entity_type || '')}</td>
          <td>${window.UI.esc(l.actor_role || '')}</td>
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
