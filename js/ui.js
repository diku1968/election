
/**
 * CivicVote — Shared UI Components, Sidebar Shell, Modals, Toasts & XSS Safety
 * File: js/ui.js
 * Backend migration: Firebase
 */
(function (global) {
  'use strict';

  // HTML escaping — XSS protection
  function esc(str) {
    if (str === null || str === undefined) return '';

    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Toast notification
  function toast(message, type = 'info', duration = 4200) {
    let container = document.getElementById('toast-container');

    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }

    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;

    container.appendChild(el);

    setTimeout(() => {
      el.remove();
    }, duration);
  }

  // Firebase migration: old Supabase setup banner removed.
  function renderSetupBanner(slotId = 'setup-banner-slot') {
    const slot = document.getElementById(slotId);
    if (!slot) return;

    slot.innerHTML = '';
  }

  // Blocking notice
  function showBlockingNotice(title, message) {
    const main =
      document.querySelector('.app-content') || document.body;

    main.innerHTML = `
      <div class="card" style="max-width: 600px; margin: 3rem auto;">
        <h2 style="margin-top:0; color: var(--navy-900);">
          ${esc(title)}
        </h2>

        <p class="text-secondary">${esc(message)}</p>

        <div class="flex gap-1 mt-2">
          <a href="./index.html" class="btn btn-secondary">Home</a>
          <button
            type="button"
            class="btn btn-primary"
            id="blocking-logout-btn">
            Sign Out
          </button>
        </div>
      </div>
    `;

    document
      .getElementById('blocking-logout-btn')
      ?.addEventListener('click', () => {
        if (global.Auth?.signOutAdmin) {
          global.Auth.signOutAdmin();
        } else {
          global.location.href = './login.html';
        }
      });
  }

  // Status badge
  function statusBadge(status) {
    const map = {
      draft: 'badge-neutral',
      scheduled: 'badge-info',
      active: 'badge-success',
      completed: 'badge-warning'
    };

    const cls = map[status] || 'badge-neutral';

    return `
      <span class="badge ${cls}">
        ${esc(global.I18n.t(`status_${status}`, status))}
      </span>
    `;
  }

  // Format label
  function formatLabel(fmt) {
    return global.I18n.t(`format_${fmt}`, fmt);
  }

  // Organization type label
  function orgTypeLabel(type) {
    return global.I18n.t(`org_type_${type}`, type);
  }

  // Date and time formatting
  function formatDateTime(iso) {
    if (!iso) return '—';

    try {
      return new Date(iso).toLocaleString(
        global.I18n.getLang() === 'gu' ? 'gu-IN' : 'en-IN',
        {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }
      );
    } catch {
      return iso;
    }
  }

  // Convert date to local datetime input value
  function toLocalInputValue(iso) {
    if (!iso) return '';

    const d = new Date(iso);
    const offset = d.getTimezoneOffset();
    const local = new Date(d.getTime() - offset * 60000);

    return local.toISOString().slice(0, 16);
  }

  // Admin shell
  function renderAdminShell(ctx, activePage, onOrgChange) {
    const sidebar = document.getElementById('admin-sidebar');
    const topbarOrgSlot = document.getElementById('topbar-org-slot');
    const userNameEl = document.getElementById('sidebar-user-name');
    const userEmailEl = document.getElementById('sidebar-user-email');
    const roleLabelEl = document.getElementById('sidebar-role-label');

    if (sidebar) {
      const links = [];

      if (ctx.isSuperAdmin) {
        links.push({ section: 'Platform Administration' });
        links.push({
          href: './super-admin.html',
          id: 'super-admin',
          key: 'nav_super_admin'
        });
        links.push({
          href: './organizations.html',
          id: 'organizations',
          key: 'nav_organizations'
        });
      }

      links.push({ section: 'Organization Operations' });

      links.push({
        href: './organization-dashboard.html',
        id: 'org-dashboard',
        key: 'nav_org_dashboard'
      });

      links.push({
        href: './elections.html',
        id: 'elections',
        key: 'nav_elections'
      });

      links.push({
        href: './candidates.html',
        id: 'candidates',
        key: 'nav_candidates'
      });

      links.push({
        href: './voters.html',
        id: 'voters',
        key: 'nav_voters'
      });

      links.push({
        href: './results.html',
        id: 'results',
        key: 'nav_results'
      });

      links.push({
        href: './reports.html',
        id: 'reports',
        key: 'nav_reports'
      });

      links.push({
        href: './settings.html',
        id: 'settings',
        key: 'nav_settings'
      });

      const navContainer =
        sidebar.querySelector('.sidebar-nav');

      if (navContainer) {
        navContainer.innerHTML = links
          .map((item) => {
            if (item.section) {
              return `
                <div class="sidebar-section-label">
                  ${esc(item.section)}
                </div>
              `;
            }

            const isActive =
              item.id === activePage ? 'active' : '';

            return `
              <a
                class="sidebar-link ${isActive}"
                href="${item.href}"
                data-i18n="${item.key}">
                ${esc(global.I18n.t(item.key))}
              </a>
            `;
          })
          .join('');
      }
    }

    if (userNameEl) {
      userNameEl.textContent =
        ctx.profile?.full_name || ctx.user?.email || '';
    }

    if (userEmailEl) {
      userEmailEl.textContent = ctx.user?.email || '';
    }

    if (roleLabelEl) {
      roleLabelEl.textContent = ctx.isSuperAdmin
        ? 'Super Administrator'
        : 'Organization Admin';
    }

    if (
      topbarOrgSlot &&
      ctx.organizations &&
      ctx.organizations.length > 0
    ) {
      topbarOrgSlot.innerHTML = `
        <div class="org-selector-bar">
          <select
            id="global-org-select"
            class="form-control"
            aria-label="Active organization">

            ${ctx.organizations.map((org) => `
              <option
                value="${esc(org.id)}"
                ${org.id === ctx.activeOrgId ? 'selected' : ''}>
                ${esc(org.name)}
              </option>
            `).join('')}

          </select>
        </div>
      `;

      const sel =
        document.getElementById('global-org-select');

      sel?.addEventListener('change', () => {
        if (global.Auth?.setActiveOrgId) {
          global.Auth.setActiveOrgId(sel.value);
        }

        if (typeof onOrgChange === 'function') {
          onOrgChange(sel.value);
        } else {
          global.location.reload();
        }
      });
    }

    // Mobile drawer
    const toggleBtn =
      document.getElementById('sidebar-toggle-btn');

    const overlay =
      document.getElementById('sidebar-overlay');

    if (toggleBtn && sidebar && overlay) {
      toggleBtn.onclick = () => {
        sidebar.classList.toggle('open');
        overlay.classList.toggle('open');
      };

      overlay.onclick = () => {
        sidebar.classList.remove('open');
        overlay.classList.remove('open');
      };
    }

    document
      .getElementById('admin-logout-btn')
      ?.addEventListener('click', () => {
        if (global.Auth?.signOutAdmin) {
          global.Auth.signOutAdmin();
        } else {
          global.location.href = './login.html';
        }
      });

    global.I18n.renderSwitcher('lang-switcher-slot');
    global.I18n.applyTranslations();
  }

  // Modal functions
  function openModal(id) {
    document.getElementById(id)?.classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id)?.classList.add('hidden');
  }

  // Export shared UI functions
  global.UI = {
    esc,
    toast,
    renderSetupBanner,
    showBlockingNotice,
    statusBadge,
    formatLabel,
    orgTypeLabel,
    formatDateTime,
    toLocalInputValue,
    renderAdminShell,
    openModal,
    closeModal
  };

})(window);
