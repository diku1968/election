
/**
 * CivicVote - Firebase Configuration
 * Firebase Project: signup-e827b
 * Firebase SDK: 13.4.0
 */

import { initializeApp } from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import { getAuth } from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import { getFirestore } from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import { getStorage } from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";

// Firebase Project Configuration
const firebaseConfig = {
  apiKey: "AIzaSyAZWlJWIajgK6sAKyu4rbPsoezN6R5G8yY",
  authDomain: "signup-e827b.firebaseapp.com",
  projectId: "signup-e827b",
  storageBucket: "signup-e827b.firebasestorage.app",
  messagingSenderId: "658960191724",
  appId: "1:658960191724:web:48f64b1c60f7fbd45e95c9"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase Services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Export Firebase App
export default app;
