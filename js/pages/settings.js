/**
 * CivicVote — Organization & Platform Settings Controller
 * File: js/pages/settings.js
 * Backend: Firebase Firestore
 */
import { db } from '../firebase-config.js';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

(function () {
  'use strict';

  let ctxRef = null;

  async function loadSettings() {
    document.getElementById('my-full-name').value = ctxRef.profile?.full_name || '';
    document.getElementById('my-phone').value = ctxRef.profile?.phone || '';

    if (ctxRef.activeOrgId) {
      try {
        const snap = await getDoc(doc(db, 'organizations', ctxRef.activeOrgId));
        if (snap.exists()) {
          const org = snap.data();
          document.getElementById('org-settings-card').classList.remove('hidden');
          document.getElementById('set-org-name').value = org.name || '';
          document.getElementById('set-org-name-gu').value = org.name_gu || '';
          document.getElementById('set-org-type').value = org.org_type || org.orgType || 'cooperative_bank';
          document.getElementById('set-org-verif').value = org.verification_mode || 'mobile_match';
          document.getElementById('set-org-reg').value = org.registration_no || '';
          document.getElementById('set-org-phone').value = org.contact_phone || '';
          document.getElementById('set-org-email').value = org.contact_email || '';
          document.getElementById('set-org-address').value = org.address || '';
        }
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    } else {
      document.getElementById('org-settings-card').classList.add('hidden');
    }

    if (ctxRef.isSuperAdmin) {
      document.getElementById('platform-settings-card').classList.remove('hidden');
      try {
        const snap = await getDoc(doc(db, 'platform_settings', 'global'));
        if (snap.exists()) {
          const plat = snap.data();
          document.getElementById('plat-name').value = plat.platform_name || '';
          document.getElementById('plat-name-gu').value = plat.platform_name_gu || '';
          document.getElementById('plat-lang').value = plat.default_language || 'en';
          document.getElementById('plat-ttl').value = plat.voter_session_ttl_minutes || 30;
          document.getElementById('plat-require-pin').value = String(Boolean(plat.require_pin_verification));
          document.getElementById('plat-maint').value = String(Boolean(plat.maintenance_mode));
          document.getElementById('plat-email').value = plat.support_email || '';
        }
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    ctxRef = await window.Auth.requireAdminPage();
    if (!ctxRef) return;

    window.UI.renderAdminShell(ctxRef, 'settings', async (newOrgId) => {
      ctxRef.activeOrgId = newOrgId;
      await loadSettings();
    });

    document.getElementById('org-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ctxRef.activeOrgId) return;
      const payload = {
        name: document.getElementById('set-org-name').value.trim(),
        name_gu: document.getElementById('set-org-name-gu').value.trim() || null,
        org_type: document.getElementById('set-org-type').value,
        verification_mode: document.getElementById('set-org-verif').value,
        registration_no: document.getElementById('set-org-reg').value.trim() || null,
        contact_phone: document.getElementById('set-org-phone').value.trim() || null,
        contact_email: document.getElementById('set-org-email').value.trim() || null,
        address: document.getElementById('set-org-address').value.trim() || null,
        updated_at: new Date().toISOString()
      };
      try {
        await updateDoc(doc(db, 'organizations', ctxRef.activeOrgId), payload);
        window.UI.toast('Organization profile saved.', 'success');
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    });

    document.getElementById('platform-settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        platform_name: document.getElementById('plat-name').value.trim(),
        platform_name_gu: document.getElementById('plat-name-gu').value.trim(),
        default_language: document.getElementById('plat-lang').value,
        voter_session_ttl_minutes: parseInt(document.getElementById('plat-ttl').value, 10) || 30,
        require_pin_verification: document.getElementById('plat-require-pin').value === 'true',
        maintenance_mode: document.getElementById('plat-maint').value === 'true',
        support_email: document.getElementById('plat-email').value.trim(),
        updated_by: ctxRef.user.uid,
        updated_at: new Date().toISOString()
      };
      try {
        await setDoc(doc(db, 'platform_settings', 'global'), payload, { merge: true });
        window.UI.toast('Platform settings updated.', 'success');
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    });

    document.getElementById('my-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await setDoc(
          doc(db, 'profiles', ctxRef.user.uid),
          {
            full_name: document.getElementById('my-full-name').value.trim(),
            phone: document.getElementById('my-phone').value.trim() || null,
            updated_at: new Date().toISOString()
          },
          { merge: true }
        );
        window.UI.toast('Profile updated.', 'success');
      } catch (err) {
        window.UI.toast(window.UI.formatError(err), 'error');
      }
    });

    await loadSettings();
  });
})();
