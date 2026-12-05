/**
 * CivicVote — Voter Registry, CSV Import & Election Eligibility Controller
 * File: js/pages/voters.js
 * Backend: Firebase Firestore
 */
import { db } from '../firebase-config.js';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

(function () {
  'use strict';

  let ctxRef = null;
  let votersList = [];
  let electionsList = [];
  let electionEligibilityMap = new Map();
  let entitlementsMap = new Map();
  let parsedCsvRows = [];
  let hasInitializedElectionSelect = false;

  async function loadPageData() {
    if (!ctxRef?.activeOrgId) return;

    try {
      const [vSnap, eSnap] = await Promise.all([
        getDocs(query(collection(db, 'voters'), where('organization_id', '==', ctxRef.activeOrgId))),
        getDocs(query(collection(db, 'elections'), where('organization_id', '==', ctxRef.activeOrgId)))
      ]);

      votersList = vSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.member_id || '').localeCompare(b.member_id || ''));
      electionsList = eSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

      const elSelect = document.getElementById('voter-election-select');
      let selectedEl = elSelect.value;
      if (!hasInitializedElectionSelect && !selectedEl && electionsList.length > 0) {
        const defaultEl =
          electionsList.find((e) => e.status === 'active') ||
          electionsList.find((e) => e.status === 'scheduled') ||
          electionsList[0];
        selectedEl = defaultEl?.id || '';
        hasInitializedElectionSelect = true;
      }
      elSelect.innerHTML = '<option value="">All Organization Voters</option>' +
        electionsList.map((e) => `<option value="${window.UI.esc(e.id)}" ${e.id === selectedEl ? 'selected' : ''}>${window.UI.esc(e.title)} (${window.UI.esc(e.status)})</option>`).join('');

      const csvElSelect = document.getElementById('csv-assign-election');
      csvElSelect.innerHTML = '<option value="">Do not assign to an election yet</option>' +
        electionsList.filter((e) => e.status !== 'completed')
          .map((e) => `<option value="${window.UI.esc(e.id)}">${window.UI.esc(e.title)}</option>`).join('');

      await loadElectionEligibility();
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
    }
  }

  async function loadElectionEligibility() {
    const electionId = document.getElementById('voter-election-select').value;
    const assignAllBtn = document.getElementById('assign-all-voters-btn');
    electionEligibilityMap = new Map();
    entitlementsMap = new Map();

    if (electionId) {
      assignAllBtn.classList.remove('hidden');
      try {
        const [evSnap, entSnap] = await Promise.all([
          getDocs(query(collection(db, 'election_voters'), where('election_id', '==', electionId))),
          getDocs(query(collection(db, 'voting_entitlements'), where('election_id', '==', electionId)))
        ]);
        evSnap.docs.forEach((d) => {
          const r = d.data();
          electionEligibilityMap.set(r.voter_id, r);
        });
        entSnap.docs.forEach((d) => {
          const r = d.data();
          entitlementsMap.set(r.voter_id, r);
        });
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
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
      (v.member_id || '').toLowerCase().includes(q) ||
      (v.full_name || '').toLowerCase().includes(q) ||
      (v.mobile_number || '').includes(q)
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
        const isActive = v.is_active !== false;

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
            <td>${isActive ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-danger">Inactive</span>'}</td>
            <td>${eligCell}</td>
            <td>${entCell}</td>
            <td>
              <div class="flex gap-1 flex-wrap">
                <button type="button" class="btn btn-secondary btn-sm" data-edit-voter="${window.UI.esc(v.id)}">Edit</button>
                <button type="button" class="btn btn-sm ${isActive ? 'btn-outline-danger' : 'btn-success'}" data-toggle-voter="${window.UI.esc(v.id)}" data-next="${!isActive}">
                  ${isActive ? 'Deactivate' : 'Activate'}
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
    document.getElementById('v-active').value = voter ? String(voter.is_active !== false) : 'true';
    document.getElementById('voter-modal-title').textContent = voter ? 'Edit Voter' : 'Add Voter';
    window.UI.openModal('voter-modal');
  }

  async function sha256Hex(text) {
    const data = new TextEncoder().encode(String(text));
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async function saveVoter(e) {
    e.preventDefault();
    const id = document.getElementById('v-id').value;
    const pinVal = document.getElementById('v-pin').value.trim();

    const payload = {
      organization_id: ctxRef.activeOrgId,
      member_id: document.getElementById('v-member-id').value.trim().toUpperCase(),
      full_name: document.getElementById('v-full-name').value.trim(),
      mobile_number: document.getElementById('v-mobile').value.trim(),
      email: document.getElementById('v-email').value.trim() || null,
      is_active: document.getElementById('v-active').value === 'true',
      updated_at: new Date().toISOString()
    };

    try {
      if (pinVal) {
        payload.pin_hash = await sha256Hex(pinVal);
      }

      if (id) {
        await updateDoc(doc(db, 'voters', id), payload);
      } else {
        payload.created_by = ctxRef.user.uid;
        payload.created_at = new Date().toISOString();
        await addDoc(collection(db, 'voters'), payload);
      }

      window.UI.toast(id ? 'Voter updated.' : 'Voter added.', 'success');
      window.UI.closeModal('voter-modal');
      await loadPageData();
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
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
      const electionId = document.getElementById('csv-assign-election').value || null;
      const existingByMember = new Map(votersList.map((v) => [(v.member_id || '').toUpperCase(), v]));
      let insertedCount = 0;
      let updatedCount = 0;
      let errorCount = 0;

      for (const r of parsedCsvRows) {
        const memberId = (r.member_id || r.memberid || r.id || '').trim().toUpperCase();
        const fullName = (r.full_name || r.name || '').trim();
        const mobileNumber = (r.mobile_number || r.mobile || r.phone || '').trim();
        const pinVal = (r.pin || '').trim();
        if (!memberId || !fullName || !mobileNumber) {
          errorCount += 1;
          continue;
        }

        const isActive =
          r.is_active === '' || r.is_active === undefined
            ? true
            : String(r.is_active).toLowerCase() !== 'false';

        const existing = existingByMember.get(memberId);
        let voterId = existing?.id || null;
        const pinHash = pinVal ? await sha256Hex(pinVal) : null;

        if (existing) {
          const updatePayload = {
            full_name: fullName,
            mobile_number: mobileNumber,
            email: (r.email || '').trim() || null,
            is_active: isActive,
            updated_at: new Date().toISOString()
          };
          if (pinHash) updatePayload.pin_hash = pinHash;
          await updateDoc(doc(db, 'voters', existing.id), updatePayload);
          updatedCount += 1;
        } else {
          const createPayload = {
            organization_id: ctxRef.activeOrgId,
            member_id: memberId,
            full_name: fullName,
            mobile_number: mobileNumber,
            email: (r.email || '').trim() || null,
            is_active: isActive,
            created_by: ctxRef.user.uid,
            created_at: new Date().toISOString()
          };
          if (pinHash) createPayload.pin_hash = pinHash;
          const created = await addDoc(collection(db, 'voters'), createPayload);
          voterId = created.id;
          insertedCount += 1;
        }

        if (electionId && isActive && voterId) {
          await setDoc(doc(db, 'election_voters', `${electionId}_${voterId}`), {
            election_id: electionId,
            organization_id: ctxRef.activeOrgId,
            voter_id: voterId,
            is_eligible: true,
            assigned_by: ctxRef.user.uid
          });
        }
      }

      window.UI.toast(
        `CSV Import complete: ${insertedCount} added, ${updatedCount} updated, ${errorCount} skipped.`,
        errorCount > 0 ? 'warning' : 'success'
      );
      window.UI.closeModal('csv-modal');
      document.getElementById('csv-import-form').reset();
      document.getElementById('csv-preview-box').textContent = '';
      parsedCsvRows = [];
      await loadPageData();
    } catch (err) {
      window.UI.toast(window.UI.formatError(err), 'error');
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
      try {
        const activeVoters = votersList.filter((v) => v.is_active !== false);
        await Promise.all(
          activeVoters.map((v) =>
            setDoc(doc(db, 'election_voters', `${electionId}_${v.id}`), {
              election_id: electionId,
              organization_id: ctxRef.activeOrgId,
              voter_id: v.id,
              is_eligible: true,
              assigned_by: ctxRef.user.uid
            })
          )
        );
        window.UI.toast(`Assigned ${activeVoters.length} active voters to the election.`, 'success');
        await loadElectionEligibility();
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    });

    document.getElementById('voters-tbody').addEventListener('click', async (e) => {
      try {
        const editId = e.target.dataset.editVoter;
        if (editId) {
          const voter = votersList.find((v) => v.id === editId);
          if (voter) openVoterModal(voter);
          return;
        }

        const toggleId = e.target.dataset.toggleVoter;
        if (toggleId) {
          const next = e.target.dataset.next === 'true';
          await updateDoc(doc(db, 'voters', toggleId), { is_active: next });
          window.UI.toast(`Voter ${next ? 'activated' : 'deactivated'}.`, 'success');
          await loadPageData();
          return;
        }

        const assignVoterId = e.target.dataset.assignVoter;
        if (assignVoterId) {
          const electionId = document.getElementById('voter-election-select').value;
          const assignNext = e.target.dataset.assignNext === 'true';
          await setDoc(doc(db, 'election_voters', `${electionId}_${assignVoterId}`), {
            election_id: electionId,
            organization_id: ctxRef.activeOrgId,
            voter_id: assignVoterId,
            is_eligible: assignNext,
            assigned_by: ctxRef.user.uid
          });
          window.UI.toast(assignNext ? 'Voter assigned to election.' : 'Voter unassigned from election.', 'success');
          await loadElectionEligibility();
        }
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    });

    await loadPageData();
  });
})();
