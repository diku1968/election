/**
 * CivicVote — Candidates & Photo Upload Management Controller
 * File: js/pages/candidates.js
 */
(function () {
  'use strict';

  let ctxRef = null;
  let elections = [];
  let positions = [];
  let candidates = [];

  async function loadElectionsForOrg() {
    if (!ctxRef?.activeOrgId) return;
    const sb = window.SupaClient.requireClient();
    const sel = document.getElementById('cand-election-select');

    const { data, error } = await sb
      .from('elections')
      .select('*')
      .eq('organization_id', ctxRef.activeOrgId)
      .order('created_at', { ascending: false });
    if (error) {
      window.UI.toast(window.SupaClient.formatError(error), 'error');
      return;
    }

    elections = data || [];
    if (elections.length === 0) {
      sel.innerHTML = '<option value="">No elections found — create one first</option>';
      positions = [];
      candidates = [];
      renderCandidates();
      return;
    }

    sel.innerHTML = elections
      .map((e) => `<option value="${window.UI.esc(e.id)}">${window.UI.esc(e.title)} (${window.UI.esc(e.status)})</option>`)
      .join('');

    await loadPositionsAndCandidates();
  }

  async function loadPositionsAndCandidates() {
    const electionId = document.getElementById('cand-election-select').value;
    if (!electionId) return;

    const election = elections.find((e) => e.id === electionId);
    const noticeSlot = document.getElementById('cand-election-notice');
    const addBtn = document.getElementById('new-candidate-btn');

    if (election?.status === 'completed') {
      noticeSlot.innerHTML = '<div class="alert alert-warning">This election is completed. Candidate records are locked.</div>';
      addBtn.disabled = true;
    } else if (election?.status === 'active') {
      noticeSlot.innerHTML = '<div class="alert alert-info">Voting is currently active. Candidates cannot be removed once voting starts.</div>';
      addBtn.disabled = false;
    } else {
      noticeSlot.innerHTML = '';
      addBtn.disabled = false;
    }

    const sb = window.SupaClient.requireClient();
    const [{ data: posData, error: posErr }, { data: candData, error: candErr }] = await Promise.all([
      sb.from('election_positions').select('*').eq('election_id', electionId).order('display_order', { ascending: true }),
      sb.from('candidates').select('*, election_positions(title)').eq('election_id', electionId).order('display_order', { ascending: true })
    ]);

    if (posErr || candErr) {
      window.UI.toast(window.SupaClient.formatError(posErr || candErr), 'error');
      return;
    }

    positions = posData || [];
    candidates = candData || [];

    const posFilter = document.getElementById('cand-position-filter');
    posFilter.innerHTML = '<option value="">All Positions</option>' +
      positions.map((p) => `<option value="${window.UI.esc(p.id)}">${window.UI.esc(p.title)}</option>`).join('');

    const modalPosSel = document.getElementById('cand-position-id');
    modalPosSel.innerHTML = positions.length
      ? positions.map((p) => `<option value="${window.UI.esc(p.id)}">${window.UI.esc(p.title)}</option>`).join('')
      : '<option value="">No positions defined for this election</option>';

    renderCandidates();
  }

  function renderCandidates() {
    const tbody = document.getElementById('candidates-tbody');
    const electionId = document.getElementById('cand-election-select').value;
    const election = elections.find((e) => e.id === electionId);
    const posFilter = document.getElementById('cand-position-filter').value;

    const filtered = candidates.filter((c) => !posFilter || c.position_id === posFilter);

    if (!electionId || positions.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-muted">Define at least one position in Elections before adding candidates.</td></tr>';
      return;
    }

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-muted">No candidates added yet.</td></tr>';
      return;
    }

    const canRemove = election && (election.status === 'draft' || election.status === 'scheduled');
    const canEdit = election && election.status !== 'completed';

    tbody.innerHTML = filtered
      .map((c) => `
        <tr>
          <td><img class="candidate-thumb" src="${window.UI.esc(c.photo_url || './assets/avatar-placeholder.svg')}" alt="${window.UI.esc(c.full_name)}" /></td>
          <td>
            <strong>${window.UI.esc(window.I18n.localizeField(c, 'full_name'))}</strong>
            ${c.bio ? `<div class="text-muted" style="font-size:0.8rem;">${window.UI.esc(c.bio.slice(0, 80))}${c.bio.length > 80 ? '...' : ''}</div>` : ''}
          </td>
          <td>${window.UI.esc(c.election_positions?.title || '—')}</td>
          <td>${c.display_order}</td>
          <td>${c.is_active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-neutral">Inactive</span>'}</td>
          <td>
            <div class="flex gap-1">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-cand="${window.UI.esc(c.id)}" ${canEdit ? '' : 'disabled'}>Edit</button>
              <button type="button" class="btn btn-outline-danger btn-sm" data-del-cand="${window.UI.esc(c.id)}" ${canRemove ? '' : 'disabled title="Cannot remove after voting starts"'}>Remove</button>
            </div>
          </td>
        </tr>
      `)
      .join('');
  }

  function openCandidateModal(cand = null) {
    if (positions.length === 0) {
      window.UI.toast('Please add at least one position to this election first.', 'warning');
      return;
    }
    document.getElementById('cand-id').value = cand?.id || '';
    document.getElementById('cand-position-id').value = cand?.position_id || positions[0].id;
    document.getElementById('cand-name').value = cand?.full_name || '';
    document.getElementById('cand-name-gu').value = cand?.full_name_gu || '';
    document.getElementById('cand-order').value = cand?.display_order || (candidates.length + 1);
    document.getElementById('cand-active').value = cand ? String(cand.is_active) : 'true';
    document.getElementById('cand-bio').value = cand?.bio || '';
    document.getElementById('cand-bio-gu').value = cand?.bio_gu || '';
    document.getElementById('cand-manifesto').value = cand?.manifesto || '';
    document.getElementById('cand-photo-url').value = cand?.photo_url || '';
    document.getElementById('cand-photo-file').value = '';
    document.getElementById('cand-photo-preview').src = cand?.photo_url || './assets/avatar-placeholder.svg';
    document.getElementById('candidate-modal-title').textContent = cand ? 'Edit Candidate' : 'Add Candidate';
    window.UI.openModal('candidate-modal');
  }

  async function uploadPhotoIfSelected() {
    const fileInput = document.getElementById('cand-photo-file');
    const file = fileInput.files?.[0];
    if (!file) {
      return document.getElementById('cand-photo-url').value || null;
    }
    if (file.size > 2 * 1024 * 1024) {
      throw new Error('Photograph must be 2 MB or smaller.');
    }

    const sb = window.SupaClient.requireClient();
    const bucket = window.SupaClient.getConfig().STORAGE_BUCKET || 'voting-media';
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const filePath = `${ctxRef.activeOrgId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadErr } = await sb.storage.from(bucket).upload(filePath, file, {
      cacheControl: '3600',
      upsert: false
    });
    if (uploadErr) throw uploadErr;

    const { data: pubData } = sb.storage.from(bucket).getPublicUrl(filePath);
    return pubData.publicUrl;
  }

  async function saveCandidate(e) {
    e.preventDefault();
    const btn = document.getElementById('save-candidate-btn');
    btn.disabled = true;

    try {
      const sb = window.SupaClient.requireClient();
      const electionId = document.getElementById('cand-election-select').value;
      const candId = document.getElementById('cand-id').value;
      const photoUrl = await uploadPhotoIfSelected();

      const payload = {
        election_id: electionId,
        position_id: document.getElementById('cand-position-id').value,
        organization_id: ctxRef.activeOrgId,
        full_name: document.getElementById('cand-name').value.trim(),
        full_name_gu: document.getElementById('cand-name-gu').value.trim() || null,
        display_order: parseInt(document.getElementById('cand-order').value, 10) || 1,
        is_active: document.getElementById('cand-active').value === 'true',
        photo_url: photoUrl,
        bio: document.getElementById('cand-bio').value.trim() || null,
        bio_gu: document.getElementById('cand-bio-gu').value.trim() || null,
        manifesto: document.getElementById('cand-manifesto').value.trim() || null
      };

      if (candId) {
        const { error } = await sb.from('candidates').update(payload).eq('id', candId);
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: ctxRef.activeOrgId,
          p_action: 'CANDIDATE_UPDATED',
          p_entity_type: 'candidates',
          p_entity_id: candId,
          p_details: { name: payload.full_name }
        });
        window.UI.toast('Candidate updated.', 'success');
      } else {
        const { data: created, error } = await sb.from('candidates').insert(payload).select().single();
        if (error) throw error;
        await sb.rpc('write_audit_log', {
          p_org_id: ctxRef.activeOrgId,
          p_action: 'CANDIDATE_ADDED',
          p_entity_type: 'candidates',
          p_entity_id: created.id,
          p_details: { name: payload.full_name, election_id: electionId }
        });
        window.UI.toast('Candidate added.', 'success');
      }

      window.UI.closeModal('candidate-modal');
      await loadPositionsAndCandidates();
    } catch (err) {
      window.UI.toast(window.SupaClient.formatError(err), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    ctxRef = await window.Auth.requireAdminPage();
    if (!ctxRef) return;

    window.UI.renderAdminShell(ctxRef, 'candidates', async (newOrgId) => {
      ctxRef.activeOrgId = newOrgId;
      await loadElectionsForOrg();
    });

    document.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', () => window.UI.closeModal(b.dataset.closeModal));
    });

    document.getElementById('cand-election-select').addEventListener('change', loadPositionsAndCandidates);
    document.getElementById('cand-position-filter').addEventListener('change', renderCandidates);
    document.getElementById('new-candidate-btn').addEventListener('click', () => openCandidateModal(null));
    document.getElementById('candidate-form').addEventListener('submit', saveCandidate);

    document.getElementById('cand-photo-file').addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (f) {
        document.getElementById('cand-photo-preview').src = URL.createObjectURL(f);
      }
    });

    document.getElementById('candidates-tbody').addEventListener('click', async (e) => {
      const editId = e.target.dataset.editCand;
      if (editId) {
        const cand = candidates.find((c) => c.id === editId);
        if (cand) openCandidateModal(cand);
        return;
      }

      const delId = e.target.dataset.delCand;
      if (delId) {
        if (!confirm('Remove this candidate?')) return;
        const sb = window.SupaClient.requireClient();
        try {
          const { error } = await sb.from('candidates').delete().eq('id', delId);
          if (error) throw error;
          await sb.rpc('write_audit_log', {
            p_org_id: ctxRef.activeOrgId,
            p_action: 'CANDIDATE_REMOVED',
            p_entity_type: 'candidates',
            p_entity_id: delId
          });
          window.UI.toast('Candidate removed.', 'success');
          await loadPositionsAndCandidates();
        } catch (err) {
          window.UI.toast(window.SupaClient.formatError(err), 'error');
        }
      }
    });

    await loadElectionsForOrg();
  });
})();
