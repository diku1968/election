/**
 * CivicVote — Secure Anonymous Voting Portal Controller
 * File: js/pages/vote.js
 * Backend: Firebase Firestore
 */
import { db } from '../firebase-config.js';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

(function () {
  'use strict';

  let voterSession = null;
  let currentBallot = null;
  let selectionsMap = new Map();

  function showVoteAlert(msg, type = 'danger') {
    const slot = document.getElementById('vote-alert-slot');
    slot.innerHTML = msg ? `<div class="alert alert-${type}">${window.UI.esc(msg)}</div>` : '';
  }

  function showView(viewId) {
    ['view-elections-list', 'view-ballot', 'view-receipt'].forEach((id) => {
      document.getElementById(id).classList.toggle('hidden', id !== viewId);
    });
  }

  async function loadEligibleElections() {
    showVoteAlert('');
    showView('view-elections-list');
    const grid = document.getElementById('eligible-elections-grid');
    grid.innerHTML = `<div class="card text-muted">${window.UI.esc(window.I18n.t('common_loading'))}</div>`;

    try {
      document.getElementById('vb-voter-name').textContent = voterSession.full_name || 'Verified Voter';
      document.getElementById('vb-member-id').textContent = voterSession.member_id || '—';
      document.getElementById('vb-org-name').textContent =
        window.I18n.getLang() === 'gu' && voterSession.organization_name_gu
          ? voterSession.organization_name_gu
          : voterSession.organization_name || '';

      if (!voterSession.voter_id || !voterSession.organization_id) {
        grid.innerHTML = '<div class="card text-muted">No verified voter session found.</div>';
        return;
      }

      const [evSnap, entSnap, elSnap] = await Promise.all([
        getDocs(query(collection(db, 'election_voters'), where('voter_id', '==', voterSession.voter_id))),
        getDocs(query(collection(db, 'voting_entitlements'), where('voter_id', '==', voterSession.voter_id))),
        getDocs(query(collection(db, 'elections'), where('organization_id', '==', voterSession.organization_id)))
      ]);

      const eligibleIds = new Set(
        evSnap.docs.filter((d) => d.data().is_eligible).map((d) => d.data().election_id)
      );
      const entMap = new Map(entSnap.docs.map((d) => [d.data().election_id, d.data()]));
      const now = Date.now();

      const elections = elSnap.docs
        .map((d) => {
          const el = { id: d.id, ...d.data() };
          const ent = entMap.get(el.id);
          const startMs = el.start_at ? new Date(el.start_at).getTime() : 0;
          const endMs = el.end_at ? new Date(el.end_at).getTime() : Infinity;
          return {
            ...el,
            has_voted: Boolean(ent?.has_voted),
            receipt_hash: ent?.receipt_hash || '',
            is_open_now: el.status === 'active' && now >= startMs && now <= endMs
          };
        })
        .filter((el) => eligibleIds.has(el.id));

      if (elections.length === 0) {
        grid.innerHTML = '<div class="card text-muted">You are not currently assigned to any active or upcoming elections.</div>';
        return;
      }

      grid.innerHTML = elections
        .map((el) => {
          const title = window.I18n.localizeField(el, 'title');
          const desc = window.I18n.localizeField(el, 'description');

          let actionHtml = '';
          if (el.has_voted) {
            actionHtml = `
              <div class="alert alert-success" style="margin:0.75rem 0 0; padding:0.6rem 0.75rem;">
                <div>
                  <strong>${window.UI.esc(window.I18n.t('vote_already_voted'))}</strong>
                  <div class="mono" style="font-size:0.75rem;">${window.UI.esc(el.receipt_hash || '')}</div>
                </div>
              </div>
            `;
          } else if (el.is_open_now) {
            actionHtml = `
              <button type="button" class="btn btn-success mt-2" style="width:100%;" data-open-ballot="${window.UI.esc(el.id)}">
                ${window.UI.esc(window.I18n.t('vote_cast_now'))}
              </button>
            `;
          } else if (el.status === 'completed') {
            actionHtml = el.results_published
              ? `<a href="./results.html?election=${encodeURIComponent(el.id)}" class="btn btn-secondary mt-2" style="width:100%;">${window.UI.esc(window.I18n.t('nav_results'))}</a>`
              : `<button type="button" class="btn btn-secondary mt-2" style="width:100%;" disabled>${window.UI.esc(window.I18n.t('vote_closed'))}</button>`;
          } else {
            actionHtml = `<button type="button" class="btn btn-secondary mt-2" style="width:100%;" disabled>${window.UI.esc(window.I18n.t('vote_not_started'))}</button>`;
          }

          return `
            <div class="card-white" style="display:flex; flex-direction:column; justify-content:space-between;">
              <div>
                <div class="flex items-center justify-between gap-1 mb-1">
                  ${window.UI.statusBadge(el.status)}
                  <span class="badge badge-info">${window.UI.esc(window.UI.formatLabel(el.voting_format))}</span>
                </div>
                <h3 class="card-title">${window.UI.esc(title)}</h3>
                ${desc ? `<p class="text-secondary mt-1" style="font-size:0.86rem;">${window.UI.esc(desc)}</p>` : ''}
                <div class="text-muted mt-1" style="font-size:0.78rem;">
                  ${window.UI.esc(window.UI.formatDateTime(el.start_at))} &ndash; ${window.UI.esc(window.UI.formatDateTime(el.end_at))}
                </div>
              </div>
              ${actionHtml}
            </div>
          `;
        })
        .join('');
    } catch (err) {
      if (String(err?.message || '').includes('INVALID_OR_EXPIRED_VOTER_SESSION')) {
        await window.Auth.clearVoterSession();
        window.location.href = './login.html?tab=voter';
        return;
      }
      showVoteAlert(window.UI.formatError(err));
    }
  }

  async function openBallot(electionId) {
    showVoteAlert('');
    try {
      const [elSnap, posSnap, candSnap] = await Promise.all([
        getDoc(doc(db, 'elections', electionId)),
        getDocs(query(collection(db, 'election_positions'), where('election_id', '==', electionId))),
        getDocs(query(collection(db, 'candidates'), where('election_id', '==', electionId)))
      ]);

      if (!elSnap.exists()) throw new Error('Election not found.');

      const cands = candSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((c) => c.is_active !== false)
        .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

      const positions = posSnap.docs
        .map((d) => ({
          id: d.id,
          ...d.data(),
          candidates: cands.filter((c) => c.position_id === d.id)
        }))
        .sort((a, b) => (a.display_order || 0) - (b.display_order || 0));

      currentBallot = {
        election: { id: elSnap.id, ...elSnap.data() },
        positions
      };
      selectionsMap = new Map();
      renderBallot();
      showView('view-ballot');
    } catch (err) {
      showVoteAlert(window.UI.formatError(err));
    }
  }

  function updateSelectionCounter() {
    let total = 0;
    selectionsMap.forEach((set) => {
      total += set.size;
    });
    document.getElementById('ballot-selection-count').textContent = `${total} candidate(s) selected`;
  }

  function renderBallot() {
    const el = currentBallot.election;
    document.getElementById('ballot-election-title').textContent = window.I18n.localizeField(el, 'title');
    document.getElementById('ballot-election-desc').textContent = window.I18n.localizeField(el, 'description');
    document.getElementById('ballot-format-badge').textContent = window.UI.formatLabel(el.voting_format);

    const container = document.getElementById('ballot-positions-container');
    const positions = currentBallot.positions || [];

    if (positions.length === 0) {
      container.innerHTML = '<div class="alert alert-warning">No positions or candidates configured for this election yet.</div>';
      return;
    }

    container.innerHTML = positions
      .map((pos) => {
        const selectedSet = selectionsMap.get(pos.id) || new Set();
        const maxSeats = el.voting_format === 'multi_seat' ? pos.max_seats : 1;
        const posTitle = window.I18n.localizeField(pos, 'title');
        const cands = pos.candidates || [];

        return `
          <div class="position-block" data-position-id="${window.UI.esc(pos.id)}">
            <div class="position-header">
              <div>
                <h3 class="position-title">${window.UI.esc(posTitle)}</h3>
                ${pos.description ? `<div class="text-secondary" style="font-size:0.86rem;">${window.UI.esc(pos.description)}</div>` : ''}
              </div>
              <span class="badge badge-neutral">Select up to ${maxSeats} (${selectedSet.size}/${maxSeats})</span>
            </div>
            <div class="candidates-grid">
              ${cands.length === 0
                ? '<div class="text-muted">No active candidates for this position.</div>'
                : cands
                    .map((c) => {
                      const isSel = selectedSet.has(c.id);
                      const cname = window.I18n.localizeField(c, 'full_name');
                      const cbio = window.I18n.localizeField(c, 'bio');
                      return `
                        <div class="candidate-ballot-card ${isSel ? 'selected' : ''}" role="button" tabindex="0"
                             data-pick-pos="${window.UI.esc(pos.id)}" data-pick-cand="${window.UI.esc(c.id)}">
                          <img class="candidate-ballot-photo" src="${window.UI.esc(c.photo_url || './assets/avatar-placeholder.svg')}" alt="${window.UI.esc(cname)}" />
                          <div class="candidate-ballot-info">
                            <div class="candidate-ballot-name">${window.UI.esc(cname)}</div>
                            ${cbio ? `<p class="candidate-ballot-bio">${window.UI.esc(cbio)}</p>` : ''}
                            ${c.manifesto ? `<div class="text-muted mt-1" style="font-size:0.78rem;">${window.UI.esc(c.manifesto)}</div>` : ''}
                          </div>
                          <div class="candidate-select-indicator">${isSel ? '&#10003;' : ''}</div>
                        </div>
                      `;
                    })
                    .join('')}
            </div>
          </div>
        `;
      })
      .join('');

    updateSelectionCounter();
  }

  function toggleCandidateSelection(posId, candId) {
    const el = currentBallot.election;
    const pos = currentBallot.positions.find((p) => p.id === posId);
    if (!pos) return;

    if (el.voting_format === 'single_choice') {
      const already = selectionsMap.get(posId)?.has(candId);
      selectionsMap.clear();
      if (!already) {
        selectionsMap.set(posId, new Set([candId]));
      }
      renderBallot();
      return;
    }

    const maxSeats = el.voting_format === 'multi_seat' ? pos.max_seats : 1;
    const set = selectionsMap.get(posId) || new Set();

    if (set.has(candId)) {
      set.delete(candId);
    } else if (maxSeats === 1) {
      set.clear();
      set.add(candId);
    } else if (set.size >= maxSeats) {
      window.UI.toast(`You can select at most ${maxSeats} candidate(s) for ${pos.title}.`, 'warning');
      return;
    } else {
      set.add(candId);
    }

    if (set.size === 0) {
      selectionsMap.delete(posId);
    } else {
      selectionsMap.set(posId, set);
    }
    renderBallot();
  }

  function openConfirmModal() {
    const flatSelections = [];
    selectionsMap.forEach((set, posId) => {
      set.forEach((candId) => flatSelections.push({ position_id: posId, candidate_id: candId }));
    });

    if (flatSelections.length === 0) {
      window.UI.toast('Please select at least one candidate before submitting.', 'warning');
      return;
    }

    const summaryEl = document.getElementById('confirm-selections-summary');
    summaryEl.innerHTML = currentBallot.positions
      .map((pos) => {
        const pickedIds = Array.from(selectionsMap.get(pos.id) || []);
        if (pickedIds.length === 0) return '';
        const names = pickedIds
          .map((cid) => pos.candidates.find((c) => c.id === cid))
          .filter(Boolean)
          .map((c) => window.UI.esc(window.I18n.localizeField(c, 'full_name')));
        return `
          <div class="card mb-1" style="padding:0.75rem 1rem;">
            <div class="text-muted" style="font-size:0.8rem;">${window.UI.esc(window.I18n.localizeField(pos, 'title'))}</div>
            <div style="font-weight:700; color:var(--navy-900);">${names.join(', ')}</div>
          </div>
        `;
      })
      .join('');

    window.UI.openModal('confirm-vote-modal');
  }

  async function submitFinalVote() {
    const btn = document.getElementById('confirm-submit-vote-btn');
    btn.disabled = true;

    const flatSelections = [];
    selectionsMap.forEach((set, posId) => {
      set.forEach((candId) => flatSelections.push({ position_id: posId, candidate_id: candId }));
    });

    try {
      const entDocRef = doc(
        db,
        'voting_entitlements',
        `${currentBallot.election.id}_${voterSession.voter_id}`
      );
      const existingEnt = await getDoc(entDocRef);
      if (existingEnt.exists() && existingEnt.data().has_voted) {
        throw new Error('ALREADY_VOTED');
      }

      const receiptHash = `CV-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
      const consumedAt = new Date().toISOString();

      await addDoc(collection(db, 'anonymous_ballots'), {
        election_id: currentBallot.election.id,
        organization_id: currentBallot.election.organization_id,
        selections: flatSelections,
        submitted_at: consumedAt.slice(0, 16)
      });

      await setDoc(
        entDocRef,
        {
          election_id: currentBallot.election.id,
          organization_id: currentBallot.election.organization_id,
          voter_id: voterSession.voter_id,
          has_voted: true,
          consumed_at: consumedAt,
          receipt_hash: receiptHash
        },
        { merge: true }
      );

      window.UI.closeModal('confirm-vote-modal');
      selectionsMap.clear();
      currentBallot = null;

      document.getElementById('receipt-hash-val').textContent = receiptHash;
      document.getElementById('receipt-time-val').textContent =
        `Recorded at: ${window.UI.formatDateTime(consumedAt)}`;
      showView('view-receipt');
    } catch (err) {
      window.UI.closeModal('confirm-vote-modal');
      showVoteAlert(window.UI.formatError(err));
    } finally {
      btn.disabled = false;
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    window.I18n.renderSwitcher('lang-switcher-slot');
    window.I18n.applyTranslations();
    window.UI.renderSetupBanner('setup-banner-slot');

    document.querySelectorAll('[data-close-modal]').forEach((b) => {
      b.addEventListener('click', () => window.UI.closeModal(b.dataset.closeModal));
    });

    voterSession = window.Auth.getVoterSession();
    if (!voterSession) {
      document.getElementById('voter-unauth-section').classList.remove('hidden');
      return;
    }

    document.getElementById('voter-auth-section').classList.remove('hidden');
    document.getElementById('voter-logout-btn').classList.remove('hidden');

    document.getElementById('voter-logout-btn').addEventListener('click', async () => {
      await window.Auth.clearVoterSession();
      window.location.href = './login.html?tab=voter';
    });

    document.getElementById('eligible-elections-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-ballot]');
      if (btn) openBallot(btn.dataset.openBallot);
    });

    document.getElementById('ballot-positions-container').addEventListener('click', (e) => {
      const card = e.target.closest('[data-pick-cand]');
      if (card) {
        toggleCandidateSelection(card.dataset.pickPos, card.dataset.pickCand);
      }
    });

    document.getElementById('ballot-back-btn').addEventListener('click', () => {
      currentBallot = null;
      selectionsMap.clear();
      loadEligibleElections();
    });

    document.getElementById('receipt-back-btn').addEventListener('click', loadEligibleElections);
    document.getElementById('ballot-review-btn').addEventListener('click', openConfirmModal);
    document.getElementById('confirm-submit-vote-btn').addEventListener('click', submitFinalVote);

    window.addEventListener('civicvote:langchange', () => {
      if (currentBallot) renderBallot();
      else loadEligibleElections();
    });

    await loadEligibleElections();
  });
})();
