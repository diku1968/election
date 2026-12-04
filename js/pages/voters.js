/**
 * CivicVote — Voter Registry, CSV Import & Election Eligibility Controller
 * File: js/pages/voters.js
 */
(function () {
  'use strict';

  let ctxRef = null;
  let votersList = [];
  let electionsList = [];
  let electionEligibilityMap = new Map();
  let entitlementsMap = new Map();
  let parsedCsvRows = [];

  async function loadPageData() {
    if (!ctxRef?.activeOrgId) return;
    const sb = window.SupaClient.requireClient();

    try {
      const [{ data: vData, error: vErr }, { data: eData, error: eErr }] = await Promise.all([
        sb.from('voters').select('*').eq('organization_id', ctxRef.activeOrgId).order('member_id', { ascending: true }),
        sb.from('elections').select('*').eq('organization_id', ctxRef.activeOrgId).order('created_at', { ascending: false })
      ]);
      if (vErr) throw vErr;
      if (eErr) throw eErr;

      votersList = vData || [];
      electionsList = eData || [];

      const elSelect = document.getElementById('voter-election-select');
      const prevEl = elSelect.value;
      elSelect.innerHTML = '<option value="">All Organization Voters</option>' +
        electionsList.map((e) => `<option value="${window.UI.esc(e.id)}" ${e.id === prevEl ? 'selected' : ''}>${window.UI.esc(e.title)} (${window.UI.esc(e.status)})</option>`).join('');

      const csvElSelect = document.getElementById('csv-assign-election');
      csvElSelect.innerHTML = '<option value="">Do not assign to an election yet</option>' +
        electionsList.filter((e) => e.status !== 'completed')
          .map((e) => `<option value="${window.UI.esc(e.id)}">${window.UI.esc(e.title)}</option>`).join('');

      await loadElectionEligibility();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  async function loadElectionEligibility() {
    const electionId = document.getElementById('voter-election-select').value;
    const assignAllBtn = document.getElementById('assign-all-voters-btn');
    electionEligibilityMap = new Map();
    entitlementsMap = new Map();

    if (electionId) {
      assignAllBtn.classList.remove('hidden');
      const sb = window.SupaClient.requireClient();
      const [{ data: evData }, { data: entData }] = await Promise.all([
        sb.from('election_voters').select('*').eq('election_id', electionId),
        sb.from('voting_entitlements').select('voter_id, has_voted, consumed_at').eq('election_id', electionId)
      ]);
      (evData || []).forEach((r) => electionEligibilityMap.set(r.voter_id, r));
      (entData || []).forEach((r) => entitlementsMap.set(r.voter_id, r));
    } else {
      assignAllBtn.classList.add('hidden');
    }

    renderVotersTable();
  }

  function renderVotersTable() {
    const tbody = document.getElementById('voters-tbody');
    const q = document.getElementById('voter-search-input').value.trim().toLowerCase();
    const electionId = document.getElementById('voter-election-select').value;

    const filtered = votersList.filter((v) =>
      !q ||
      v.member_id.toLowerCase().includes(q) ||
      v.full_name.toLowerCase().includes(q) ||
      v.mobile_number.includes(q)
    );

    document.getElementById('voters-count-label').textContent = `${filtered.length} voter(s)`;

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-muted">No voters found.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((v) => {
        const ev = electionEligibilityMap.get(v.id);
        const ent = entitlementsMap.get(v.id);
        const isAssigned = Boolean(ev && ev.is_eligible);

        let eligCell = '<span class="text-muted">Select an election above</span>';
        let entCell = '<span class="text-muted">—</span>';

        if (electionId) {
          eligCell = isAssigned
            ? '<span class="badge badge-success">Assigned / Eligible</span>'
            : '<span class="badge badge-neutral">Not Assigned</span>';

          if (ent?.has_voted) {
            entCell = `<span class="badge badge-success">Voted</span> <span class="text-muted" style="font-size:0.75rem;">${window.UI.esc(window.UI.formatDateTime(ent.consumed_at))}</span>`;
          } else if (isAssigned) {
            entCell = '<span class="badge badge-warning">Pending</span>';
          }
        }

        return `
          <tr>
            <td class="mono"><strong>${window.UI.esc(v.member_id)}</strong></td>
            <td>
              ${window.UI.esc(v.full_name)}
              ${v.email ? `<div class="text-muted" style="font-size:0.78rem;">${window.UI.esc(v.email)}</div>` : ''}
            </td>
            <td class="mono">${window.UI.esc(v.mobile_number)}</td>
            <td>${v.is_active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>'}</td>
            <td>${eligCell}</td>
            <td>${entCell}</td>
            <td>
              <div class="flex gap-1 flex-wrap">
                <button type="button" class="btn btn-secondary btn-sm" data-edit-voter="${window.UI.esc(v.id)}">Edit</button>
                <button type="button" class="btn btn-sm ${v.is_active ? 'btn-outline-danger' : 'btn-success'}" data-toggle-voter="${window.UI.esc(v.id)}" data-next="${!v.is_active}">
                  ${v.is_active ? 'Deactivate' : 'Activate'}
                </button>
                ${electionId && !ent?.has_voted ? `
                  <button type="button" class="btn btn-sm ${isAssigned ? 'btn-outline-danger' : 'btn-primary'}" data-assign-voter="${window.UI.esc(v.id)}" data-assign-next="${!isAssigned}">
                    ${isAssigned ? 'Unassign' : 'Assign'}
                  </button>
                ` : ''}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function openVoterModal(voter = null) {
    document.getElementById('v-id').value = voter?.id || '';
    document.getElementById('v-member-id').value = voter?.member_id || '';
    document.getElementById('v-member-id').disabled = Boolean(voter);
    document.getElementById('v-full-name').value = voter?.full_name || '';
    document.getElementById('v-mobile').value = voter?.mobile_number || '';
    document.getElementById('v-email').value = voter?.email || '';
    document.getElementById('v-pin').value = '';
    document.getElementById('v-active').value = voter ? String(voter.is_active) : 'true';
    document.getElementById('voter-modal-title').textContent = voter ? 'Edit Voter' : 'Add Voter';
    window.UI.openModal('voter-modal');
  }

  async function saveVoter(e) {
    e.preventDefault();
    const sb = window.SupaClient.requireClient();
    const id = document.getElementById('v-id').value;
    const pin = document.getElementById('v-pin').value.trim();

    const payload = {
      organization_id: ctxRef.activeOrgId,
      member_id: document.getElementById('v-member-id').value.trim().toUpperCase(),
      full_name: document.getElementById('v-full-name').value.trim(),
      mobile_number: document.getElementById('v-mobile').value.trim(),
      email: document.getElementById('v-email').value.trim() || null,
      is_active: document.getElementById('v-active').value === 'true'
    };

    try {
      let targetVoterId = id;
      if (id) {
        const { error } = await sb.from('voters').update(payload).eq('id', id);
        if (error) throw error;
      } else {
        payload.created_by = ctxRef.user.id;
        const { data: created, error } = await sb.from('voters').insert(payload).select().single();
        if (error) throw error;
        targetVoterId = created.id;
      }

      if (pin) {
        const { error: pinErr } = await sb.rpc('set_voter_pin', { p_voter_id: targetVoterId, p_pin: pin });
        if (pinErr) throw pinErr;
      }

      await sb.rpc('write_audit_log', {
        p_org_id: ctxRef.activeOrgId,
        p_action: id ? 'VOTER_UPDATED' : 'VOTER_ADDED',
        p_entity_type: 'voters',
        p_entity_id: targetVoterId,
        p_details: { member_id: payload.member_id }
      });

      window.UI.toast(id ? 'Voter updated.' : 'Voter added.', 'success');
      window.UI.closeModal('voter-modal');
      await loadPageData();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  async function handleCsvImport(e) {
    e.preventDefault();
    if (!parsedCsvRows.length) {
      window.UI.toast('Please choose a valid CSV file with voter records.', 'warning');
      return;
    }

    const btn = document.getElementById('csv-submit-btn');
    btn.disabled = true;

    try {
      const sb = window.SupaClient.requireClient();
      const electionId = document.getElementById('csv-assign-election').value || null;
      const mapped = parsedCsvRows.map((r) => ({
        member_id: r.member_id || r.memberid || r.id || '',
        full_name: r.full_name || r.name || '',
        mobile_number: r.mobile_number || r.mobile || r.phone || '',
        email: r.email || '',
        pin: r.pin || '',
        is_active: r.is_active === '' || r.is_active === undefined ? true : String(r.is_active).toLowerCase() !== 'false'
      }));

      const { data, error } = await sb.rpc('bulk_upsert_voters', {
        p_org_id: ctxRef.activeOrgId,
        p_voters: mapped,
        p_election_id: electionId
      });
      if (error) throw error;

      window.UI.toast(
        `CSV Import complete: ${data.inserted_count} added, ${data.updated_count} updated, ${data.error_count} skipped.`,
        data.error_count > 0 ? 'warning' : 'success'
      );
      window.UI.closeModal('csv-modal');
      document.getElementById('csv-import-form').reset();
      document.getElementById('csv-preview-box').textContent = '';
      parsedCsvRows = [];
      await loadPageData();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    ctxRef = await window.Auth.requireAdminPage();
    if (!ctxRef) return;

    window.UI.renderAdminShell(ctxRef, 'voters', async (newOrgId) => {
      ctxRef.activeOrgId = newOrgId;
      await loadPageData();
    });

    document.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', () => window.UI.closeModal(b.dataset.closeModal));
    });

    document.getElementById('new-voter-btn').addEventListener('click', () => openVoterModal(null));
    document.getElementById('csv-import-btn').addEventListener('click', () => window.UI.openModal('csv-modal'));
    document.getElementById('voter-form').addEventListener('submit', saveVoter);
    document.getElementById('csv-import-form').addEventListener('submit', handleCsvImport);
    document.getElementById('voter-search-input').addEventListener('input', renderVotersTable);
    document.getElementById('voter-election-select').addEventListener('change', loadElectionEligibility);

    document.getElementById('download-sample-csv-btn').addEventListener('click', () => {
      window.CSVUtils.downloadCSV(
        'voters_template.csv',
        ['member_id', 'full_name', 'mobile_number', 'email', 'pin', 'is_active'],
        [
          ['MEM-1001', 'Rameshbhai Patel', '9876543210', 'ramesh@example.org', '', 'true'],
          ['MEM-1002', 'Meenaben Shah', '9825012345', '', '', 'true']
        ]
      );
    });

    document.getElementById('csv-file-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      parsedCsvRows = window.CSVUtils.parseCSV(text);
      document.getElementById('csv-preview-box').textContent =
        `Parsed ${parsedCsvRows.length} row(s) from ${file.name}.`;
    });

    document.getElementById('assign-all-voters-btn').addEventListener('click', async () => {
      const electionId = document.getElementById('voter-election-select').value;
      if (!electionId) return;
      if (!confirm('Assign all active organization voters as eligible for this election?')) return;
      const sb = window.SupaClient.requireClient();
      try {
        const { data, error } = await sb.rpc('assign_all_active_voters_to_election', { p_election_id: electionId });
        if (error) throw error;
        window.UI.toast(`Assigned ${data} active voters to the election.`, 'success');
        await loadElectionEligibility();
      } catch (err) {
        window.UI.toast(window.SupaClient.formatError(err), 'error');
      }
    });

    document.getElementById('voters-tbody').addEventListener('click', async (e) => {
      const sb = window.SupaClient.requireClient();
      const editId = e.target.dataset.editVoter;
      if (editId) {
        const voter = votersList.find((v) => v.id === editId);
        if (voter) openVoterModal(voter);
        return;
      }

      const toggleId = e.target.dataset.toggleVoter;
      if (toggleId) {
        const next = e.target.dataset.next === 'true';
        const { error } = await sb.from('voters').update({ is_active: next }).eq('id', toggleId);
        if (error) return window.UI.toast(window.SupaClient.formatError(error), 'error');
        window.UI.toast(`Voter ${next ? 'activated' : 'deactivated'}.`, 'success');
        await loadPageData();
        return;
      }

      const assignVoterId = e.target.dataset.assignVoter;
      if (assignVoterId) {
        const electionId = document.getElementById('voter-election-select').value;
        const assignNext = e.target.dataset.assignNext === 'true';
        const { error } = await sb.from('election_voters').upsert({
          election_id: electionId,
          organization_id: ctxRef.activeOrgId,
          voter_id: assignVoterId,
          is_eligible: assignNext,
          assigned_by: ctxRef.user.id
        }, { onConflict: 'election_id,voter_id' });
        if (error) return window.UI.toast(window.SupaClient.formatError(error), 'error');
        window.UI.toast(assignNext ? 'Voter assigned to election.' : 'Voter unassigned from election.', 'success');
        await loadElectionEligibility();
      }
    });

    await loadPageData();
  });
})();
