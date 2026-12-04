
/**
 * CivicVote — Landing Page Controller
 * File: js/pages/index.js
 * Backend: Firebase Firestore
 */

import { db } from "../firebase-config.js";
import {
  collection,
  getDocs,
  query,
  where
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

(function () {
  "use strict";

  async function loadPublicOverview() {
    const orgsEl = document.getElementById("public-orgs-list");

    const showMessage = (message, className = "card text-secondary") => {
      if (orgsEl) {
        orgsEl.innerHTML = `<div class="${className}">${window.UI.esc(message)}</div>`;
      }
    };

    try {
      // Fetch only organizations explicitly marked as public and active.
      const orgsQuery = query(
        collection(db, "organizations"),
        where("status", "==", "active"),
        where("isPublic", "==", true)
      );

      const snapshot = await getDocs(orgsQuery);
      const orgs = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data()
      }));

      // Update public organization count.
      const orgsStat = document.getElementById("public-stat-orgs");
      if (orgsStat) {
        orgsStat.textContent = orgs.length;
      }

      // These statistics will remain zero until a trusted public
      // statistics endpoint is implemented.
      const activeStat = document.getElementById("public-stat-active");
      const publishedStat = document.getElementById("public-stat-published");

      if (activeStat) activeStat.textContent = "—";
      if (publishedStat) publishedStat.textContent = "—";

      if (!orgsEl) return;

      if (orgs.length === 0) {
        showMessage(
          window.I18n.t("common_no_data"),
          "card text-muted"
        );
        return;
      }

      orgsEl.innerHTML = orgs.map((org) => {
        const displayName =
          window.I18n.localizeField(org, "name") ||
          org.name ||
          "Organization";

        const typeLabel = window.UI.orgTypeLabel(org.org_type || org.orgType);

        return `
          <div class="card-white">
            <div class="flex items-center justify-between gap-1 mb-1">
              <span class="badge badge-info">
                ${window.UI.esc(typeLabel)}
              </span>
              <span class="badge badge-success">
                ${window.UI.esc(window.I18n.t("common_active"))}
              </span>
            </div>

            <h3 class="card-title">
              ${window.UI.esc(displayName)}
            </h3>

            <p class="text-muted mono"
               style="font-size:0.8rem; margin:0.35rem 0 1rem;">
              ${window.UI.esc(org.slug || "")}
            </p>

            <div class="flex gap-1 flex-wrap">
              <a class="btn btn-primary btn-sm"
                 href="./login.html?tab=voter&org=${encodeURIComponent(org.id)}">
                ${window.UI.esc(window.I18n.t("nav_vote"))}
              </a>

              <a class="btn btn-secondary btn-sm"
                 href="./results.html?org=${encodeURIComponent(org.id)}">
                ${window.UI.esc(window.I18n.t("nav_results"))}
              </a>
            </div>
          </div>
        `;
      }).join("");

    } catch (error) {
      console.error("CivicVote public overview error:", error);

      showMessage(
        "Organizations could not be loaded. Please try again later.",
        "alert alert-danger"
      );
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    window.I18n.renderSwitcher("lang-switcher-slot");
    window.I18n.applyTranslations();
    window.UI.renderSetupBanner("setup-banner-slot");

    loadPublicOverview();

    window.addEventListener("civicvote:langchange", loadPublicOverview);
  });
})();
