/**
 * CivicVote — Official Election Results, Ranking, Winners & Export Controller
 * File: js/pages/results.js
 */
(function () {
  'use strict';

  let adminCtx = null;
  let availableElections = [];
  let currentResults = null;

  function showResultsAlert(msg, type = 'info') {
    const slot = document.getElementById('results-alert-slot');
    slot.innerHTML = msg ? `<div class="alert alert-${type}">${window.UI.esc(msg)}</div>` : '';
  }

  async function loadElectionsDropdown() {
    if (!window.SupaClient.isConfigured()) return;
    const sb = window.SupaClient.requireClient();
    const sel = document.getElementById('results-election-select');
    const urlParams = new URLSearchParams(window.location.search);
    const requestedElection = urlParams.get('election');
    const requestedOrg = urlParams.get('org');

    try {
      if (adminCtx && (adminCtx.isSuperAdmin || adminCtx.organizations.length > 0)) {
        document.getElementById('nav-back-admin-link').classList.remove('hidden');
        document.getElementById('nav-login-link').classList.add('hidden');

        let query = sb
          .from('elections')
          .select('*, organizations(name, name_gu)')
          .order('end_at', { ascending: false });

        if (!adminCtx.isSuperAdmin && adminCtx.activeOrgId) {
          query = query.eq('organization_id', adminCtx.activeOrgId);
        }

        const { data, error } = await query;
        if (error) throw error;
        availableElections = (data || []).map((e) => ({
          ...e,
          organization_name: e.organizations?.name || '',
          organization_name_gu: e.organizations?.name_gu || ''
        }));
      } else {
        const { data, error } = await sb.rpc('get_published_elections', {
          p_org_id: requestedOrg || null
        });
        if (error) throw error;
        availableElections = data || [];
      }

      if (availableElections.length === 0) {
        sel.innerHTML = '<option value="">No completed/published elections available</option>';
        document.getElementById('results-content').classList.add('hidden');
        showResultsAlert('No published election results are available yet.', 'info');
        return;
      }

      const defaultId = requestedElection && availableElections.some((e) => e.id === requestedElection)
        ? requestedElection
        : availableElections[0].id;

      sel.innerHTML = availableElections
        .map((e) => {
          const title = window.I18n.localizeField(e, 'title');
          const orgName = window.I18n.getLang() === 'gu' && e.organization_name_gu
            ? e.organization_name_gu
            : e.organization_name;
          return `<option value="${window.UI.esc(e.id)}" ${e.id === defaultId ? 'selected' : ''}>${window.UI.esc(orgName)} — ${window.UI.esc(title)} (${window.UI.esc(e.status)})</option>`;
        })
        .join('');

      await loadElectionResults(defaultId);
    } catch (err) {
      showResultsAlert(window.SupaClient.formatError(err), 'danger');
    }
  }

  async function loadElectionResults(electionId) {
    if (!electionId) return;
    showResultsAlert('');
    const sb = window.SupaClient.requireClient();
    const contentEl = document.getElementById('results-content');
    const csvBtn = document.getElementById('export-csv-btn');
    const pdfBtn = document.getElementById('export-pdf-btn');
    const pubBtn = document.getElementById('toggle-publish-btn');

    csvBtn.classList.add('hidden');
    pdfBtn.classList.add('hidden');
    pubBtn.classList.add('hidden');

    try {
      const { data, error } = await sb.rpc('get_election_results', { p_election_id: electionId });
      if (error) throw error;

      currentResults = data;
      contentEl.classList.remove('hidden');
      csvBtn.classList.remove('hidden');
      pdfBtn.classList.remove('hidden');

      const el = data.election;
      const sum = data.summary;

      document.getElementById('res-org-name').textContent =
        window.I18n.getLang() === 'gu' && el.organization_name_gu ? el.organization_name_gu : el.organization_name;
      document.getElementById('res-election-title').textContent = window.I18n.localizeField(el, 'title');
      document.getElementById('res-election-dates').textContent =
        `${window.UI.formatDateTime(el.start_at)} – ${window.UI.formatDateTime(el.end_at)}`;
      document.getElementById('res-format-badge').textContent = window.UI.formatLabel(el.voting_format);

      const pubBadge = document.getElementById('res-publish-badge');
      pubBadge.className = `badge ${el.results_published ? 'badge-success' : 'badge-warning'}`;
      pubBadge.textContent = el.results_published ? 'Published Officially' : 'Closed (Internal Draft)';

      const canPublish = adminCtx && (
        adminCtx.isSuperAdmin || adminCtx.organizations.some((o) => o.id === el.organization_id)
      );
      if (canPublish) {
        pubBtn.classList.remove('hidden');
        pubBtn.textContent = el.results_published
          ? window.I18n.t('results_unpublish_btn')
          : window.I18n.t('results_publish_btn');
        pubBtn.className = `btn btn-sm ${el.results_published ? 'btn-secondary' : 'btn-success'}`;
      }

      document.getElementById('res-eligible').textContent = sum.total_eligible_voters;
      document.getElementById('res-votes-cast').textContent = sum.total_votes_cast;
      document.getElementById('res-turnout').textContent = `${sum.voting_percentage}%`;

      const posContainer = document.getElementById('res-positions-container');
      const positions = data.positions || [];

      posContainer.innerHTML = positions
        .map((pos) => {
          const posTitle = window.I18n.localizeField(pos, 'title');
          const candidates = pos.candidates || [];
          return `
            <div class="card-white mb-3">
              <div class="card-header">
                <div>
                  <h3 class="card-title">${window.UI.esc(posTitle)}</h3>
                  <div class="text-muted" style="font-size:0.82rem;">Seats: ${pos.max_seats} &bull; Total Position Votes: ${pos.total_position_votes}</div>
                </div>
              </div>
              <div class="table-wrapper">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Candidate</th>
                      <th>Votes</th>
                      <th>Share %</th>
                      <th>Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${candidates.length === 0
                      ? '<tr><td colspan="5" class="text-muted">No candidates recorded.</td></tr>'
                      : candidates
                          .map((c) => {
                            const cname = window.I18n.localizeField(c, 'full_name');
                            return `
                              <tr>
                                <td><strong>#${c.rank}</strong></td>
                                <td>
                                  <div class="flex items-center gap-1">
                                    <img class="candidate-thumb" style="width:36px; height:36px;" src="${window.UI.esc(c.photo_url || './assets/avatar-placeholder.svg')}" alt="${window.UI.esc(cname)}" />
                                    <strong>${window.UI.esc(cname)}</strong>
                                  </div>
                                </td>
                                <td><strong>${c.vote_count}</strong></td>
                                <td style="min-width:160px;">
                                  <div>${c.vote_percentage}%</div>
                                  <div class="result-bar-track">
                                    <div class="result-bar-fill ${c.is_winner ? 'winner' : ''}" style="width:${Math.min(100, c.vote_percentage)}%;"></div>
                                  </div>
                                </td>
                                <td>
                                  ${c.is_winner
                                    ? `<span class="badge badge-success">${window.UI.esc(window.I18n.t('status_winner'))}</span>`
                                    : '<span class="badge badge-neutral">—</span>'}
                                </td>
                              </tr>
                            `;
                          })
                          .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `;
        })
        .join('');
    } catch (err) {
      contentEl.classList.add('hidden');
      currentResults = null;
      showResultsAlert(window.SupaClient.formatError(err), 'warning');
    }
  }

  function exportResultsCSV() {
    if (!currentResults) return;
    const el = currentResults.election;
    const sum = currentResults.summary;
    const rows = [];

    (currentResults.positions || []).forEach((pos) => {
      (pos.candidates || []).forEach((c) => {
        rows.push([
          el.organization_name,
          el.title,
          sum.total_eligible_voters,
          sum.total_votes_cast,
          `${sum.voting_percentage}%`,
          pos.title,
          pos.max_seats,
          c.rank,
          c.full_name,
          c.vote_count,
          `${c.vote_percentage}%`,
          c.is_winner ? 'WINNER' : ''
        ]);
      });
    });

    window.CSVUtils.downloadCSV(
      `election_results_${el.id.slice(0, 8)}.csv`,
      [
        'Organization',
        'Election',
        'Total Eligible Voters',
        'Total Votes Cast',
        'Voting Percentage',
        'Position',
        'Max Seats',
        'Rank',
        'Candidate',
        'Votes',
        'Vote Share %',
        'Outcome'
      ],
      rows
    );
  }

  async function togglePublish() {
    if (!currentResults) return;
    const el = currentResults.election;
    const nextPublish = !el.results_published;
    const sb = window.SupaClient.requireClient();

    try {
      const { error } = await sb.rpc('publish_election_results', {
        p_election_id: el.id,
        p_publish: nextPublish
      });
      if (error) throw error;
      window.UI.toast(nextPublish ? 'Official results published!' : 'Results unpublished.', 'success');
      await loadElectionResults(el.id);
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    window.I18n.renderSwitcher('lang-switcher-slot');
    window.I18n.applyTranslations();
    window.UI.renderSetupBanner('setup-banner-slot');

    if (!window.SupaClient.isConfigured()) return;

    adminCtx = await window.Auth.getAdminContext();
    await loadElectionsDropdown();

    document.getElementById('results-election-select').addEventListener('change', (e) => {
      loadElectionResults(e.target.value);
    });
    document.getElementById('export-csv-btn').addEventListener('click', exportResultsCSV);
    document.getElementById('export-pdf-btn').addEventListener('click', () => {
      document.getElementById('print-timestamp').textContent = `Generated: ${new Date().toLocaleString()}`;
      window.print();
    });
    document.getElementById('toggle-publish-btn').addEventListener('click', togglePublish);
    window.addEventListener('civicvote:langchange', () => {
      if (currentResults) loadElectionResults(currentResults.election.id);
    });
  });
})();
