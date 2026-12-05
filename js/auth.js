/**
 * CivicVote — Authentication & Organization Context Manager
 * File: js/auth.js
 * Backend: Firebase Auth & Firestore
 */
import { auth, db } from './firebase-config.js';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const VOTER_SESSION_KEY = 'civicvote_voter_session';
const ACTIVE_ORG_KEY = 'civicvote_active_org_id';

function waitForAuthReady() {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      resolve(user);
    });
  });
}

function normalizeRole(profile) {
  if (!profile) return null;
  if (profile.isSuperAdmin === true || profile.is_super_admin === true) {
    return 'super_admin';
  }
  const raw = String(profile.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (raw === 'super_admin' || raw === 'superadmin') return 'super_admin';
  if (raw === 'org_admin' || raw === 'orgadmin' || raw === 'organization_admin' || raw === 'admin') {
    return 'org_admin';
  }
  return raw || null;
}

function isProfileActive(profile) {
  if (!profile) return false;
  if (profile.is_active === false || profile.isActive === false) return false;
  if (String(profile.status || '').toLowerCase() === 'inactive' || String(profile.status || '').toLowerCase() === 'disabled') {
    return false;
  }
  return true;
}

async function tryGetDoc(colName, docId) {
  try {
    const snap = await getDoc(doc(db, colName, docId));
    if (snap.exists()) {
      return { data: { id: snap.id, ...snap.data(), _collection: colName }, error: null };
    }
    return { data: null, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

async function tryQueryByEmail(colName, email) {
  if (!email) return { data: null, error: null };
  const candidates = Array.from(new Set([email.trim(), email.trim().toLowerCase()]));
  let lastErr = null;
  for (const val of candidates) {
    try {
      const snap = await getDocs(query(collection(db, colName), where('email', '==', val), limit(1)));
      if (!snap.empty) {
        const first = snap.docs[0];
        return { data: { id: first.id, ...first.data(), _collection: colName }, error: null };
      }
    } catch (err) {
      lastErr = err;
    }
  }
  return { data: null, error: lastErr };
}

async function tryClaimAdminInvite(user) {
  const emailLower = (user.email || '').trim().toLowerCase();
  if (!emailLower) return null;

  try {
    const invSnap = await getDocs(
      query(collection(db, 'organization_admin_invites'), where('email', '==', emailLower))
    );
    const pendingInvites = invSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((inv) => !inv.claimed_at);

    if (pendingInvites.length === 0) return null;

    const orgIds = [];
    for (const inv of pendingInvites) {
      if (inv.organization_id) orgIds.push(inv.organization_id);
      await addDoc(collection(db, 'organization_admins'), {
        organization_id: inv.organization_id,
        user_id: user.uid,
        email: emailLower,
        full_name: user.displayName || inv.full_name || user.email,
        role_title: inv.role_title || 'Election Officer',
        is_active: true,
        created_at: new Date().toISOString()
      });
      await updateDoc(doc(db, 'organization_admin_invites', inv.id), {
        claimed_at: new Date().toISOString(),
        claimed_by: user.uid
      });
    }

    const profileData = {
      email: emailLower,
      full_name: user.displayName || pendingInvites[0].full_name || user.email,
      role: 'org_admin',
      is_active: true,
      organizationIds: Array.from(new Set(orgIds)),
      updated_at: new Date().toISOString()
    };
    await setDoc(doc(db, 'profiles', user.uid), profileData, { merge: true });
    return { id: user.uid, ...profileData, _collection: 'profiles' };
  } catch {
    return null;
  }
}

async function resolveAdminProfile(user) {
  // Primary check: profiles/{uid}
  const primaryRes = await tryGetDoc('profiles', user.uid);
  if (primaryRes.data) return { profile: primaryRes.data, error: null };
  const primaryError = primaryRes.error;

  // Optional fallback collections (ignore permission errors here if primary profiles read succeeded)
  for (const colName of ['users', 'admins']) {
    const res = await tryGetDoc(colName, user.uid);
    if (res.data) return { profile: res.data, error: null };
  }

  for (const colName of ['profiles', 'users', 'admins']) {
    const res = await tryQueryByEmail(colName, user.email);
    if (res.data) return { profile: res.data, error: null };
  }

  // Check if user is listed directly in organization_admins
  const orgAdminRes = await tryQueryByEmail('organization_admins', user.email);
  if (orgAdminRes.data && isProfileActive(orgAdminRes.data)) {
    return {
      profile: {
        id: user.uid,
        email: user.email,
        full_name: orgAdminRes.data.full_name || user.displayName || user.email,
        role: 'org_admin',
        is_active: true,
        organization_id: orgAdminRes.data.organization_id
      },
      error: null
    };
  }

  // Check if user has a pending organization_admin_invite to auto-claim
  const claimed = await tryClaimAdminInvite(user);
  if (claimed) {
    return { profile: claimed, error: null };
  }

  return { profile: null, error: primaryError };
}

async function hasAnySuperAdmin() {
  try {
    const snap = await getDocs(
      query(collection(db, 'profiles'), where('role', '==', 'super_admin'), limit(1))
    );
    return !snap.empty;
  } catch {
    return false;
  }
}

async function bootstrapSuperAdmin() {
  const user = auth.currentUser || (await waitForAuthReady());
  if (!user) {
    throw new Error('Please sign in first.');
  }

  const exists = await hasAnySuperAdmin();
  if (exists) {
    throw new Error(
      'A Platform Super Admin already exists. Ask your existing Super Admin to assign your role.'
    );
  }

  const profileData = {
    email: (user.email || '').toLowerCase(),
    full_name: user.displayName || user.email || 'Platform Super Admin',
    role: 'super_admin',
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  await setDoc(doc(db, 'profiles', user.uid), profileData, { merge: true });
  return getAdminContext();
}

async function signInAdmin(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return { user: credential.user, session: credential.user };
}

async function signUpAdmin(email, password, fullName) {
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = (fullName || '').trim();
  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName });
  }

  // Try to claim an invite or create a pending profile record in Firestore
  const claimed = await tryClaimAdminInvite(credential.user);
  if (!claimed) {
    try {
      await setDoc(
        doc(db, 'profiles', credential.user.uid),
        {
          email: email.trim().toLowerCase(),
          full_name: cleanName || email.trim(),
          role: 'pending',
          is_active: true,
          created_at: new Date().toISOString()
        },
        { merge: true }
      );
    } catch {
      // Firestore rules may restrict self-creation; handled after sign-in
    }
  }

  return { user: credential.user, session: credential.user };
}

async function signOutAdmin() {
  try {
    await signOut(auth);
  } catch {
    // Ignore sign-out errors during redirect cleanup
  }
  localStorage.removeItem(ACTIVE_ORG_KEY);
  window.location.href = './login.html';
}

async function getAdminContext() {
  const user = auth.currentUser || (await waitForAuthReady());
  if (!user) return null;

  const { profile, error: profileError } = await resolveAdminProfile(user);

  if (!profile) {
    const superAdminExists = await hasAnySuperAdmin();
    return {
      user,
      profile: null,
      profileError,
      canBootstrapSuperAdmin: !superAdminExists,
      organizations: [],
      activeOrgId: null,
      activeOrg: null,
      isSuperAdmin: false
    };
  }

  const normalizedRole = normalizeRole(profile);
  const active = isProfileActive(profile);
  const isSuperAdmin = normalizedRole === 'super_admin' && active;
  const normalizedProfile = { ...profile, role: normalizedRole || profile.role, is_active: active };

  let organizations = [];
  try {
    if (isSuperAdmin) {
      const orgSnap = await getDocs(collection(db, 'organizations'));
      organizations = orgSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } else if (normalizedRole === 'org_admin' && active) {
      const orgIds = new Set(
        Array.isArray(profile.organizationIds)
          ? profile.organizationIds
          : profile.organization_id
            ? [profile.organization_id]
            : []
      );

      // Also include any organization_admins records for this user
      try {
        const byUid = await getDocs(
          query(collection(db, 'organization_admins'), where('user_id', '==', user.uid))
        );
        byUid.docs.forEach((d) => {
          const data = d.data();
          if (data.is_active !== false && data.organization_id) orgIds.add(data.organization_id);
        });
      } catch {
        // Ignore if index/rules block query
      }

      try {
        const byEmail = await getDocs(
          query(
            collection(db, 'organization_admins'),
            where('email', '==', (user.email || '').toLowerCase())
          )
        );
        byEmail.docs.forEach((d) => {
          const data = d.data();
          if (data.is_active !== false && data.organization_id) orgIds.add(data.organization_id);
        });
      } catch {
        // Ignore if index/rules block query
      }

      if (orgIds.size > 0) {
        const docs = await Promise.all(Array.from(orgIds).map((oid) => getDoc(doc(db, 'organizations', oid))));
        organizations = docs
          .filter((d) => d.exists())
          .map((d) => ({ id: d.id, ...d.data() }));
      } else {
        const q = query(
          collection(db, 'organizations'),
          where('adminEmails', 'array-contains', (user.email || '').toLowerCase())
        );
        const orgSnap = await getDocs(q);
        organizations = orgSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
    }
  } catch {
    organizations = [];
  }

  let activeOrgId = localStorage.getItem(ACTIVE_ORG_KEY);
  if (!activeOrgId || !organizations.some((o) => o.id === activeOrgId)) {
    activeOrgId = organizations[0]?.id || null;
    if (activeOrgId) localStorage.setItem(ACTIVE_ORG_KEY, activeOrgId);
  }

  const superAdminExists = isSuperAdmin ? true : await hasAnySuperAdmin();

  return {
    user,
    profile: normalizedProfile,
    profileError: null,
    canBootstrapSuperAdmin: !superAdminExists,
    organizations,
    activeOrgId,
    activeOrg: organizations.find((o) => o.id === activeOrgId) || null,
    isSuperAdmin
  };
}

function setActiveOrgId(orgId) {
  if (orgId) {
    localStorage.setItem(ACTIVE_ORG_KEY, orgId);
  } else {
    localStorage.removeItem(ACTIVE_ORG_KEY);
  }
}

async function requireAdminPage(options = {}) {
  const ctx = await getAdminContext();
  if (!ctx || !ctx.user) {
    window.location.href = './login.html?tab=admin';
    return null;
  }

  const isActive = ctx.profile && ctx.profile.is_active !== false;
  if (!ctx.profile || !isActive || ctx.profile.role === 'pending') {
    window.UI.showBlockingNotice(
      'Administrator Access Pending',
      `Your account (${ctx.user.email || ctx.user.uid}) is signed in, but no active Super Admin or Organization Admin role was found in Firestore (profiles/${ctx.user.uid}).`
    );
    return null;
  }

  if (options.superAdminOnly && !ctx.isSuperAdmin) {
    window.location.href = './organization-dashboard.html';
    return null;
  }

  if (!options.superAdminOnly && !ctx.isSuperAdmin && ctx.organizations.length === 0) {
    window.UI.showBlockingNotice(
      'No Active Organization Assigned',
      'Your administrator profile has no active organization membership. Contact the Super Admin.'
    );
    return null;
  }

  return ctx;
}

function getVoterSession() {
  try {
    const raw = sessionStorage.getItem(VOTER_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.session_token) return null;
    if (parsed.expires_at && new Date(parsed.expires_at).getTime() <= Date.now()) {
      sessionStorage.removeItem(VOTER_SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function setVoterSession(payload) {
  sessionStorage.setItem(VOTER_SESSION_KEY, JSON.stringify(payload));
}

async function clearVoterSession() {
  sessionStorage.removeItem(VOTER_SESSION_KEY);
}

window.Auth = {
  signInAdmin,
  signUpAdmin,
  signOutAdmin,
  getAdminContext,
  bootstrapSuperAdmin,
  setActiveOrgId,
  requireAdminPage,
  getVoterSession,
  setVoterSession,
  clearVoterSession
};
