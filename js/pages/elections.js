/**
 * CivicVote — Elections & Positions Management Controller
 * File: js/pages/elections.js
 */
(function () {
  'use strict';

  let ctxRef = null;
  let electionsList = [];
  let selectedElectionId = null;
  let positionsList = [];

  async function loadElections() {
    if (!ctxRef?.activeOrgId) return;
    const sb = window.SupaClient.requireClient();
    const statusFilter = document.getElementById('filter-election-status').value;

    try {
      const { data, error } = await sb
        .from('elections')
        .select('*, election_positions(id)')
        .eq('organization_id', ctxRef.activeOrgId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      electionsList = data || [];
      const filtered = electionsList.filter((el) => !statusFilter || el.status === statusFilter);
      const tbody = document.getElementById('elections-tbody');

      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-muted">No elections found for this organization.</td></tr>';
      } else {
        tbody.innerHTML = filtered
          .map((el) => {
            const posCount = el.election_positions?.length || 0;
            return `
              <tr>
                <td>
                  <strong>${window.UI.esc(window.I18n.localizeField(el, 'title'))}</strong>
                  ${el.results_published ? '<div class="badge badge-success mt-1">Results Published</div>' : ''}
                </td>
                <td>${window.UI.esc(window.UI.formatLabel(el.voting_format))}</td>
                <td>${window.UI.statusBadge(el.status)}</td>
                <td style="font-size:0.84rem;">${window.UI.esc(window.UI.formatDateTime(el.start_at))}</td>
                <td style="font-size:0.84rem;">${window.UI.esc(window.UI.formatDateTime(el.end_at))}</td>
                <td>
                  <button type="button" class="btn btn-secondary btn-sm" data-manage-positions="${window.UI.esc(el.id)}">
                    Positions (${posCount})
                  </button>
                </td>
                <td>
                  <div class="flex gap-1 flex-wrap">
                    ${el.status !== 'completed' ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-election="${window.UI.esc(el.id)}">Edit</button>` : ''}
                    ${el.status === 'active' || el.status === 'scheduled' ? `<button type="button" class="btn btn-danger btn-sm" data-close-election="${window.UI.esc(el.id)}">Close Election</button>` : ''}
                    ${el.status === 'completed' ? `<a class="btn btn-primary btn-sm" href="./results.html?election=${encodeURIComponent(el.id)}">Results</a>` : ''}
                    ${el.status === 'draft' ? `<button type="button" class="btn btn-outline-danger btn-sm" data-delete-election="${window.UI.esc(el.id)}">Delete</button>` : ''}
                  </div>
                </td>
              </tr>
            `;
          })
          .join('');
      }

      if (selectedElectionId && electionsList.some((e) => e.id === selectedElectionId)) {
        await loadPositions(selectedElectionId);
      } else {
        document.getElementById('positions-panel').classList.add('hidden');
      }
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  async function loadPositions(electionId) {
    selectedElectionId = electionId;
    const election = electionsList.find((e) => e.id === electionId);
    if (!election) return;

    const sb = window.SupaClient.requireClient();
    const { data, error } = await sb
      .from('election_positions')
      .select('*')
      .eq('election_id', electionId)
      .order('display_order', { ascending: true });
    if (error) {
      window.UI.toast(window.SupaClient.formatError(error), 'error');
      return;
    }

    positionsList = data || [];
    document.getElementById('positions-panel').classList.remove('hidden');
    document.getElementById('positions-panel-title').textContent = `Positions — ${election.title}`;
    document.getElementById('add-position-btn').disabled = election.status === 'completed';

    const tbody = document.getElementById('positions-tbody');
    if (positionsList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-muted">No positions defined yet. Add at least one position before adding candidates.</td></tr>';
      return;
    }

    tbody.innerHTML = positionsList
      .map((p) => `
        <tr>
          <td>${p.display_order}</td>
          <td><strong>${window.UI.esc(window.I18n.localizeField(p, 'title'))}</strong></td>
          <td><span class="badge badge-info">${p.max_seats} seat(s)</span></td>
          <td>${window.UI.esc(p.description || '—')}</td>
          <td>
            <div class="flex gap-1">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-pos="${window.UI.esc(p.id)}" ${election.status === 'completed' ? 'disabled' : ''}>Edit</button>
              <button type="button" class="btn btn-outline-danger btn-sm" data-del-pos="${window.UI.esc(p.id)}" ${election.status !== 'draft' && election.status !== 'scheduled' ? 'disabled' : ''}>Delete</button>
            </div>
          </td>
        </tr>
      `)
      .join('');
  }

  function openElectionModal(el = null) {
    document.getElementById('el-id').value = el?.id || '';
    document.getElementById('el-title').value = el?.title || '';
    document.getElementById('el-title-gu').value = el?.title_gu || '';
    document.getElementById('el-format').value = el?.voting_format || 'single_choice';
    document.getElementById('el-status').value = el?.status || 'draft';
    document.getElementById('el-desc').value = el?.description || '';
    document.getElementById('el-desc-gu').value = el?.description_gu || '';

    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 3600 * 1000);
    document.getElementById('el-start').value = el ? window.UI.toLocalInputValue(el.start_at) : window.UI.toLocalInputValue(now.toISOString());
    document.getElementById('el-end').value = el ? window.UI.toLocalInputValue(el.end_at) : window.UI.toLocalInputValue(tomorrow.toISOString());
    document.getElementById('election-modal-title').textContent = el ? 'Edit Election' : 'Create Election';
    window.UI.openModal('election-modal');
  }

  async function saveElection(e) {
    e.preventDefault();
    const sb = window.SupaClient.requireClient();
    const id = document.getElementById('el-id').value;
    const startVal = document.getElementById('el-start').value;
    const endVal = document.getElementById('el-end').value;

    const startIso = new Date(startVal).toISOString();
    const endIso = new Date(endVal).toISOString();
    if (new Date(endIso) <= new Date(startIso)) {
      window.UI.toast('End date/time must be after start date/time.', 'warning');
      return;
    }

    const payload = {
      organization_id: ctxRef.activeOrgId,
      title: document.getElementById('el-title').value.trim(),
      title_gu: document.getElementById('el-title-gu').value.trim() || null,
      voting_format: document.getElementById('el-format').value,
      status: document.getElementById('el-status').value,
      start_at: startIso,
      end_at: endIso,
      description: document.getElementById('el-desc').value.trim() || null,
      description_gu: document.getElementById('el-desc-gu').value.trim() || null
    };

    try {
      if (id) {
        const { error } = await sb.from('elections').update(payload).eq('id', id);
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: ctxRef.activeOrgId,
          p_action: 'ELECTION_UPDATED',
          p_entity_type: 'elections',
          p_entity_id: id,
          p_details: { title: payload.title, status: payload.status }
        });
        window.UI.toast('Election updated.', 'success');
      } else {
        payload.created_by = ctxRef.user.id;
        const { data: created, error } = await sb.from('elections').insert(payload).select().single();
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: ctxRef.activeOrgId,
          p_action: 'ELECTION_CREATED',
          p_entity_type: 'elections',
          p_entity_id: created.id,
          p_details: { title: payload.title }
        });
        selectedElectionId = created.id;
        window.UI.toast('Election created. Now add voting positions below.', 'success');
      }
      window.UI.closeModal('election-modal');
      await loadElections();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  function openPositionModal(pos = null) {
    const election = electionsList.find((e) => e.id === selectedElectionId);
    document.getElementById('pos-id').value = pos?.id || '';
    document.getElementById('pos-title').value = pos?.title || '';
    document.getElementById('pos-title-gu').value = pos?.title_gu || '';
    document.getElementById('pos-max-seats').value = pos?.max_seats || 1;
    document.getElementById('pos-max-seats').disabled = election?.voting_format === 'single_choice';
    document.getElementById('pos-order').value = pos?.display_order || (positionsList.length + 1);
    document.getElementById('pos-desc').value = pos?.description || '';
    document.getElementById('position-modal-title').textContent = pos ? 'Edit Position' : 'Add Position';
    window.UI.openModal('position-modal');
  }

  async function savePosition(e) {
    e.preventDefault();
    if (!selectedElectionId) return;
    const sb = window.SupaClient.requireClient();
    const id = document.getElementById('pos-id').value;
    const payload = {
      election_id: selectedElectionId,
      organization_id: ctxRef.activeOrgId,
      title: document.getElementById('pos-title').value.trim(),
      title_gu: document.getElementById('pos-title-gu').value.trim() || null,
      max_seats: parseInt(document.getElementById('pos-max-seats').value, 10) || 1,
      display_order: parseInt(document.getElementById('pos-order').value, 10) || 1,
      description: document.getElementById('pos-desc').value.trim() || null
    };

    try {
      if (id) {
        const { error } = await sb.from('election_positions').update(payload).eq('id', id);
        if (error) throw error;
        window.UI.toast('Position updated.', 'success');
      } else {
        const { error } = await sb.from('election_positions').insert(payload);
        if (error) throw error;
        window.UI.toast('Position added.', 'success');
      }
      window.UI.closeModal('position-modal');
      await loadElections();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    ctxRef = await window.Auth.requireAdminPage();
    if (!ctxRef) return;

    window.UI.renderAdminShell(ctxRef, 'elections', async (newOrgId) => {
      ctxRef.activeOrgId = newOrgId;
      selectedElectionId = null;
      await loadElections();
    });

    document.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', () => window.UI.closeModal(b.dataset.closeModal));
    });

    document.getElementById('new-election-btn').addEventListener('click', () => openElectionModal(null));
    document.getElementById('add-position-btn').addEventListener('click', () => openPositionModal(null));
    document.getElementById('election-form').addEventListener('submit', saveElection);
    document.getElementById('position-form').addEventListener('submit', savePosition);
    document.getElementById('filter-election-status').addEventListener('change', loadElections);

    document.getElementById('elections-tbody').addEventListener('click', async (e) => {
      const sb = window.SupaClient.requireClient();
      const managePosId = e.target.dataset.managePositions;
      if (managePosId) return loadPositions(managePosId);

      const editId = e.target.dataset.editElection;
      if (editId) {
        const el = electionsList.find((x) => x.id === editId);
        if (el) openElectionModal(el);
        return;
      }

      const closeId = e.target.dataset.closeElection;
      if (closeId) {
        if (!confirm('Close this election now? Voting will stop immediately and results can then be tallied and published.')) return;
        try {
          const { error } = await sb.rpc('close_election', { p_election_id: closeId });
          if (error) throw error;
          window.UI.toast('Election closed successfully.', 'success');
          await loadElections();
        } catch (err) {
          window.UI.toast(window.SupaClient.formatError(err), 'error');
        }
        return;
      }

      const delId = e.target.dataset.deleteElection;
      if (delId) {
        if (!confirm('Delete this draft election permanently?')) return;
        try {
          const { error } = await sb.from('elections').delete().eq('id', delId);
          if (error) throw error;
          window.UI.toast('Draft election deleted.', 'success');
          await loadElections();
        } catch (err) {
          window.UI.toast(window.SupaClient.formatError(err), 'error');
        }
      }
    });

    document.getElementById('positions-tbody').addEventListener('click', async (e) => {
      const sb = window.SupaClient.requireClient();
      const editPos = e.target.dataset.editPos;
      if (editPos) {
        const pos = positionsList.find((p) => p.id === editPos);
        if (pos) openPositionModal(pos);
        return;
      }
      const delPos = e.target.dataset.delPos;
      if (delPos) {
        if (!confirm('Delete this position and its candidates?')) return;
        const { error } = await sb.from('election_positions').delete().eq('id', delPos);
        if (error) return window.UI.toast(window.SupaClient.formatError(error), 'error');
        window.UI.toast('Position removed.', 'success');
        await loadElections();
      }
    });

    await loadElections();
  });
})();
