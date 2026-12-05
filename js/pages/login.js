/**
 * CivicVote — Login & Two-Step Voter Verification Controller
 * File: js/pages/login.js
 * Backend: Firebase Auth & Firestore
 */
import { db } from '../firebase-config.js';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

(function () {
  'use strict';

  let pendingVoterChallenge = null;
  let isAdminSignupMode = false;

  function normalizeDigits(val) {
    return String(val || '').replace(/\D/g, '');
  }

  function maskMobile(mobile) {
    const digits = normalizeDigits(mobile);
    if (digits.length <= 4) return '****';
    return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
  }

  async function sha256Hex(text) {
    const data = new TextEncoder().encode(String(text));
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function showAlert(msg, type = 'danger') {
    const slot = document.getElementById('login-alert-slot');
    if (!slot) return;
    if (!msg) {
      slot.innerHTML = '';
      return;
    }
    slot.innerHTML = `<div class="alert alert-${type}">${window.UI.esc(msg)}</div>`;
  }

  function showRoleAssignmentNotice(ctx) {
    const slot = document.getElementById('login-alert-slot');
    if (!slot) return;

    const uid = ctx?.user?.uid || '';
    const email = ctx?.user?.email || '';
    const errMsg = ctx?.profileError ? window.UI.formatError(ctx.profileError) : '';
    const isPermissionErr =
      String(ctx?.profileError?.code || '').includes('permission-denied') ||
      errMsg.toLowerCase().includes('permission');

    const detailHtml = isPermissionErr
      ? `<p style="margin:0.4rem 0 0; font-size:0.86rem;">Firestore security rules denied reading your profile (<code>${window.UI.esc(errMsg)}</code>). Update your Firestore rules to allow authenticated users to read <code>profiles/{uid}</code>, and create document <code>profiles/${window.UI.esc(uid)}</code> with <code>role: "super_admin"</code> and <code>is_active: true</code>.</p>`
      : `<p style="margin:0.4rem 0 0; font-size:0.86rem;">Signed in as <strong>${window.UI.esc(email)}</strong> (UID: <code>${window.UI.esc(uid)}</code>), but no active administrator role exists in Firestore yet.</p>`;

    const bootstrapBtnHtml = ctx?.canBootstrapSuperAdmin
      ? `<div style="margin-top:0.75rem;">
           <button type="button" id="bootstrap-super-admin-btn" class="btn btn-primary btn-sm">
             Initialize Account as Platform Super Admin
           </button>
         </div>`
      : `<p style="margin:0.5rem 0 0; font-size:0.82rem;">Ask your Super Admin to assign your email, or add <code>profiles/${window.UI.esc(uid)}</code> in Firestore with <code>role: "super_admin"</code> and <code>is_active: true</code>.</p>`;

    slot.innerHTML = `
      <div class="alert alert-warning" style="display:block;">
        <strong>Administrator Role Required</strong>
        ${detailHtml}
        ${bootstrapBtnHtml}
      </div>
    `;

    const bootstrapBtn = document.getElementById('bootstrap-super-admin-btn');
    if (bootstrapBtn) {
      bootstrapBtn.addEventListener('click', async () => {
        bootstrapBtn.disabled = true;
        bootstrapBtn.textContent = 'Initializing...';
        try {
          const updatedCtx = await window.Auth.bootstrapSuperAdmin();
          if (updatedCtx?.isSuperAdmin) {
            window.location.href = './super-admin.html';
          } else {
            showAlert('Super Admin profile saved, please sign in again.', 'success');
          }
        } catch (err) {
          const msg = window.UI.formatError(err);
          slot.innerHTML = `
            <div class="alert alert-danger" style="display:block;">
              <strong>Could not auto-initialize Super Admin</strong>
              <p style="margin:0.4rem 0 0; font-size:0.85rem;">${window.UI.esc(msg)}</p>
              <p style="margin:0.4rem 0 0; font-size:0.82rem;">
                In Firebase Console &rarr; Firestore Database, create document
                <code>profiles/${window.UI.esc(uid)}</code> with fields:
                <code>email: "${window.UI.esc(email)}"</code>,
                <code>role: "super_admin"</code>,
                <code>is_active: true</code>.
              </p>
            </div>
          `;
        }
      });
    }
  }

  function switchTab(tab) {
    const isAdmin = tab === 'admin';
    document.getElementById('tab-btn-voter').classList.toggle('active', !isAdmin);
    document.getElementById('tab-btn-admin').classList.toggle('active', isAdmin);
    document.getElementById('panel-voter').classList.toggle('hidden', isAdmin);
    document.getElementById('panel-admin').classList.toggle('hidden', !isAdmin);
    showAlert('');
  }

  async function loadOrganizationsDropdown() {
    const sel = document.getElementById('voter-org-select');
    if (!sel) return;

    try {
      const orgsQuery = query(
        collection(db, 'organizations'),
        where('status', '==', 'active'),
        where('isPublic', '==', true)
      );
      const snapshot = await getDocs(orgsQuery);
      const data = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

      if (!data || data.length === 0) {
        sel.innerHTML = '<option value="">No active organizations available</option>';
        return;
      }

      const preselect = new URLSearchParams(window.location.search).get('org');
      sel.innerHTML =
        `<option value="">-- ${window.UI.esc(window.I18n.t('select_organization'))} --</option>` +
        data
          .map((o) => {
            const name = window.I18n.localizeField(o, 'name') || o.name || 'Organization';
            const orgType = o.org_type || o.orgType || 'other';
            return `<option value="${window.UI.esc(o.id)}" ${preselect === o.id ? 'selected' : ''}>${window.UI.esc(name)} (${window.UI.esc(window.UI.orgTypeLabel(orgType))})</option>`;
          })
          .join('');
    } catch (err) {
      sel.innerHTML = '<option value="">Failed to load organizations</option>';
      showAlert(window.UI.formatError(err));
    }
  }

  async function handleVoterStep1(e) {
    e.preventDefault();
    showAlert('');

    const orgId = document.getElementById('voter-org-select').value;
    const memberIdInput = document.getElementById('voter-member-id').value.trim();
    const memberIdUpper = memberIdInput.toUpperCase();

    if (!orgId || !memberIdInput) {
      showAlert('Please select an organization and enter your Member ID.');
      return;
    }

    const btn = document.getElementById('voter-step1-btn');
    btn.disabled = true;

    try {
      const [orgSnap, voterSnap] = await Promise.all([
        getDoc(doc(db, 'organizations', orgId)),
        getDocs(
          query(
            collection(db, 'voters'),
            where('organization_id', '==', orgId),
            where('member_id', '==', memberIdUpper)
          )
        )
      ]);

      let matchedDoc = voterSnap.docs[0] || null;

      // Fallback case-insensitive match if member_id was saved in mixed case
      if (!matchedDoc && memberIdInput !== memberIdUpper) {
        const altSnap = await getDocs(
          query(
            collection(db, 'voters'),
            where('organization_id', '==', orgId),
            where('member_id', '==', memberIdInput)
          )
        );
        matchedDoc = altSnap.docs[0] || null;
      }

      if (!matchedDoc) {
        throw new Error('VOTER_NOT_FOUND_OR_INACTIVE');
      }

      const voter = { id: matchedDoc.id, ...matchedDoc.data() };
      if (voter.is_active === false || voter.isActive === false) {
        throw new Error('VOTER_NOT_FOUND_OR_INACTIVE');
      }

      const org = orgSnap.exists() ? { id: orgSnap.id, ...orgSnap.data() } : { id: orgId, name: '' };
      const requiresPin = org.verification_mode === 'mobile_and_pin';
      const maskedMobile = maskMobile(voter.mobile_number || voter.mobileNumber);

      pendingVoterChallenge = {
        orgId,
        memberId: voter.member_id || memberIdUpper,
        voter,
        org,
        requiresPin,
        maskedMobile
      };

      document.getElementById('voter-step1-form').classList.add('hidden');
      document.getElementById('voter-step2-form').classList.remove('hidden');

      const orgDisplay =
        window.I18n.getLang() === 'gu' && org.name_gu ? org.name_gu : org.name || 'Organization';

      document.getElementById('voter-challenge-summary').textContent =
        `${orgDisplay} — Member ID: ${pendingVoterChallenge.memberId}`;
      document.getElementById('voter-masked-mobile-hint').textContent =
        `Registered mobile ending in ${maskedMobile}`;

      const pinGroup = document.getElementById('voter-pin-group');
      const pinInput = document.getElementById('voter-pin');
      if (requiresPin) {
        pinGroup.classList.remove('hidden');
        pinInput.required = true;
      } else {
        pinGroup.classList.add('hidden');
        pinInput.required = false;
        pinInput.value = '';
      }

      document.getElementById('voter-mobile').focus();
    } catch (err) {
      showAlert(window.UI.formatError(err));
    } finally {
      btn.disabled = false;
    }
  }

  async function handleVoterStep2(e) {
    e.preventDefault();
    showAlert('');
    if (!pendingVoterChallenge) return;

    const mobileInput = document.getElementById('voter-mobile').value.trim();
    const pinInput = document.getElementById('voter-pin').value.trim();
    const btn = document.getElementById('voter-step2-btn');
    btn.disabled = true;

    try {
      const { voter, org, orgId, requiresPin } = pendingVoterChallenge;
      const enteredDigits = normalizeDigits(mobileInput);
      const storedDigits = normalizeDigits(voter.mobile_number || voter.mobileNumber);

      if (!enteredDigits || !storedDigits) {
        throw new Error('VERIFICATION_FAILED');
      }

      const exactMatch = enteredDigits === storedDigits;
      const last10Match =
        enteredDigits.length >= 10 &&
        storedDigits.length >= 10 &&
        enteredDigits.slice(-10) === storedDigits.slice(-10);

      if (!exactMatch && !last10Match) {
        throw new Error('VERIFICATION_FAILED');
      }

      if (requiresPin) {
        if (!voter.pin_hash && !voter.pin) {
          throw new Error('VOTER_PIN_NOT_CONFIGURED');
        }
        if (!pinInput) {
          throw new Error('INVALID_PIN');
        }
        if (voter.pin_hash) {
          const enteredHash = await sha256Hex(pinInput);
          if (enteredHash !== voter.pin_hash) {
            throw new Error('INVALID_PIN');
          }
        } else if (String(voter.pin) !== pinInput) {
          throw new Error('INVALID_PIN');
        }
      }

      const sessionPayload = {
        session_token: crypto.randomUUID(),
        voter_id: voter.id,
        member_id: voter.member_id,
        full_name: voter.full_name || voter.fullName || 'Verified Member',
        organization_id: orgId,
        organization_name: org.name || '',
        organization_name_gu: org.name_gu || '',
        expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString()
      };

      window.Auth.setVoterSession(sessionPayload);
      window.location.href = './vote.html';
    } catch (err) {
      showAlert(window.UI.formatError(err));
    } finally {
      btn.disabled = false;
    }
  }

  async function handleAdminAuth(e) {
    e.preventDefault();
    showAlert('');

    const email = document.getElementById('admin-email').value.trim();
    const password = document.getElementById('admin-password').value;
    const fullName = document.getElementById('admin-fullname').value.trim();
    const btn = document.getElementById('admin-submit-btn');
    btn.disabled = true;

    try {
      if (isAdminSignupMode) {
        await window.Auth.signUpAdmin(email, password, fullName);
      } else {
        await window.Auth.signInAdmin(email, password);
      }

      let ctx = await window.Auth.getAdminContext();
      if (!ctx?.isSuperAdmin && ctx?.profile?.role !== 'org_admin' && ctx?.canBootstrapSuperAdmin) {
        try {
          ctx = await window.Auth.bootstrapSuperAdmin();
        } catch {
          // Non-owner accounts will be rejected by Firestore rules; fall through to notice
        }
      }

      if (ctx?.isSuperAdmin) {
        window.location.href = './super-admin.html';
      } else if (ctx?.profile?.role === 'org_admin' && ctx?.profile?.is_active !== false) {
        window.location.href = './organization-dashboard.html';
      } else {
        showRoleAssignmentNotice(ctx);
      }
    } catch (err) {
      showAlert(window.UI.formatError(err));
    } finally {
      btn.disabled = false;
    }
  }

  function toggleAdminMode() {
    isAdminSignupMode = !isAdminSignupMode;
    document.getElementById('admin-fullname-group').classList.toggle('hidden', !isAdminSignupMode);
    document.getElementById('admin-fullname').required = isAdminSignupMode;
    document.getElementById('admin-submit-btn').textContent = window.I18n.t(
      isAdminSignupMode ? 'btn_register_admin' : 'btn_sign_in'
    );
    document.getElementById('toggle-admin-mode-btn').textContent = window.I18n.t(
      isAdminSignupMode ? 'toggle_to_signin' : 'toggle_to_signup'
    );
    showAlert('');
  }

  document.addEventListener('DOMContentLoaded', async () => {
    window.I18n.renderSwitcher('lang-switcher-slot');
    window.I18n.applyTranslations();
    window.UI.renderSetupBanner('setup-banner-slot');

    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'admin') {
      switchTab('admin');
    }

    document.getElementById('tab-btn-voter').addEventListener('click', () => switchTab('voter'));
    document.getElementById('tab-btn-admin').addEventListener('click', () => switchTab('admin'));

    document.getElementById('voter-step1-form').addEventListener('submit', handleVoterStep1);
    document.getElementById('voter-step2-form').addEventListener('submit', handleVoterStep2);
    document.getElementById('voter-back-btn').addEventListener('click', () => {
      pendingVoterChallenge = null;
      document.getElementById('voter-step2-form').classList.add('hidden');
      document.getElementById('voter-step1-form').classList.remove('hidden');
      showAlert('');
    });

    document.getElementById('admin-auth-form').addEventListener('submit', handleAdminAuth);
    document.getElementById('toggle-admin-mode-btn').addEventListener('click', toggleAdminMode);

    await loadOrganizationsDropdown();
    window.addEventListener('civicvote:langchange', loadOrganizationsDropdown);
  });
})();
