# CivicVote — Generalized Multi-Organization Online Voting Management System

A static-hosted, multi-organization Online Voting Management System engineered for **Cooperative Banks, Cooperative Societies, Companies, Rotary Clubs, Housing Societies, Associations, and Institutional Elections**.

Built with **HTML5, CSS3, Vanilla JavaScript (ES6+)** and **Firebase** (`js/firebase-config.js`).

---

## Project Structure

```text
/
├── index.html                   # Public landing page & live platform status
├── login.html                   # Two-step Voter Verification & Admin Login/Signup
├── super-admin.html             # Super Admin KPI & organization statistics dashboard
├── organizations.html           # Create/edit/deactivate orgs & assign org admins
├── organization-dashboard.html  # Organization Admin dashboard & participation stats
├── elections.html               # Election & position management (single/multi-position/multi-seat)
├── candidates.html              # Candidate management & photo uploads
├── voters.html                  # Individual voter management, CSV import & election assignment
├── vote.html                    # Mobile-friendly voter ballot & anonymous receipt confirmation
├── results.html                 # Closed/published results, rankings, winners, CSV & PDF export
├── reports.html                 # Turnout roll (choices hidden), audit trail & exports
├── settings.html                # Organization profile & Super Admin platform settings
├── css/
│   ├── main.css                 # Core institutional theme (white/navy/grey/green)
│   ├── dashboard.css            # Responsive sidebar, KPI grid & admin tables
│   ├── voting.css               # Mobile-friendly ballot cards, confirmation & results bars
│   └── print.css                # Clean institutional print-to-PDF layout
├── js/
│   ├── firebase-config.js       # Firebase app, Auth, Firestore, and Storage initialization
│   ├── i18n.js                  # English & Gujarati translation dictionary & switcher
│   ├── auth.js                  # Admin Auth & voter session management
│   ├── ui.js                    # Sidebar shell, modals, toasts, XSS escaping & formatters
│   ├── csv.js                   # RFC-4180 CSV parser & downloader
│   └── pages/                   # Modular per-page ES6+ controllers
├── assets/
│   ├── logo.svg
│   ├── avatar-placeholder.svg
│   └── favicon.svg
└── server.js                    # Local Node.js static dev server (port 3000)
```

---

## Running Locally

```bash
npm install
npm run dev
```

The app will be available at `http://localhost:3000`.
