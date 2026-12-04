
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyAZWlJWIajgK6sAKyu4rbPsoezN6R5G8yY",
  authDomain: "signup-e827b.firebaseapp.com",
  projectId: "signup-e827b",
  storageBucket: "signup-e827b.firebasestorage.app",
  messagingSenderId: "658960191724",
  appId: "1:658960191724:web:48f64b1c60f7fbd45e95c9"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;
