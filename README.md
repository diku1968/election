# CivicVote — Generalized Multi-Organization Online Voting Management System

A complete, static-hosted, multi-organization Online Voting Management System engineered for **Cooperative Banks, Cooperative Societies, Companies, Rotary Clubs, Housing Societies, Associations, and Institutional Elections**.

Built strictly with **HTML5, CSS3, Vanilla JavaScript (ES6+)**, **Supabase JS SDK (CDN)**, and **Supabase PostgreSQL** — with zero build tools, zero Node.js runtime dependencies, and full compatibility with **GitHub Pages**.

---

## Key Security & Architectural Guarantees

1. **Structural Ballot Anonymity**:
   - `voters`, `election_voters`, and `voting_entitlements` track identity and *whether* a member has voted (`has_voted`, `consumed_at`, `receipt_hash`).
   - `anonymous_ballots` and `ballot_selections` contain **zero** `voter_id`, `user_id`, or `entitlement_id` columns, and truncate `submitted_at` to the minute to prevent timing-correlation attacks.
   - `anonymous_ballots` and `ballot_selections` have RLS enabled with **zero direct `SELECT`, `INSERT`, `UPDATE`, or `DELETE` policies** for any client role.
2. **Atomic Duplicate-Vote Prevention**:
   - Vote submission executes inside a single PostgreSQL `SECURITY DEFINER` transaction (`cast_anonymous_vote`), using `UNIQUE (election_id, voter_id)` constraints and an atomic conditional `UPDATE ... WHERE has_voted = FALSE RETURNING id`.
   - Candidate selections are never returned on the post-submission confirmation receipt or shown in any admin dashboard.
3. **Server-Side Voter Identity Verification**:
   - Voters verify their `Member ID` + `Registered Mobile Number` (plus optional `PIN` when configured) via two-step RPCs (`voter_lookup_challenge` and `voter_verify_identity`).
   - PostgreSQL issues a 256-bit cryptographically random session token stored hashed (`SHA-256`) in `voter_sessions`. All ballot and vote RPCs resolve `voter_id` and `organization_id` exclusively from this server-side token — a voter cannot tamper with local state to impersonate another member.
4. **Organization-Level Data Isolation (RLS)**:
   - Every organization-scoped table enforces Row Level Security using `is_super_admin()` and `is_org_admin(organization_id)`.
5. **Hidden Interim Results & Election Closing Validation**:
   - `get_election_results(p_election_id)` enforces `status = 'completed'` on the database server. Interim candidate vote counts are inaccessible even to admins while voting is active; admins view only turnout participation counts via `get_election_participation_stats`.
6. **Immutable Audit Trail**:
   - Administrative and security actions are logged in `audit_logs`, protected by database triggers preventing `UPDATE` or `DELETE`.
7. **Bilingual Support (English & Gujarati)**:
   - Persistent `EN / ગુજરાતી` language switcher across all public, voting, and admin pages.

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
├── candidates.html              # Candidate management & Supabase Storage photo uploads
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
│   ├── config.example.js        # Configuration template
│   ├── config.js                # Active Supabase URL & public anon key
│   ├── supabase-client.js       # Supabase CDN wrapper & error formatter
│   ├── i18n.js                  # English & Gujarati translation dictionary & switcher
│   ├── auth.js                  # Admin Auth + opaque voter session management
│   ├── ui.js                    # Sidebar shell, modals, toasts, XSS escaping & formatters
│   ├── csv.js                   # RFC-4180 CSV parser & downloader
│   └── pages/                   # Modular per-page ES6+ controllers
├── assets/
│   ├── logo.svg
│   ├── avatar-placeholder.svg
│   └── favicon.svg
├── sql/
│   ├── 01_schema.sql            # Tables, constraints, indexes & integrity triggers
│   ├── 02_rls_policies.sql      # RLS policies & privilege escalation guards
│   ├── 03_functions.sql         # Secure RPCs (voter auth, atomic voting, results, CSV import)
│   ├── 04_storage_and_seed.sql  # Storage bucket ('voting-media') & Super Admin bootstrap SQL
│   └── setup_all.sql            # Combined single-file SQL setup script
└── README.md
```

---

## Supabase Backend Setup Instructions

### Step 1: Create a Supabase Project
1. Go to [https://supabase.com](https://supabase.com) and create a new project.
2. Wait for the PostgreSQL database to initialize.

### Step 2: Execute the Database SQL Scripts
1. Open the **SQL Editor** in your Supabase Dashboard.
2. Either run the combined script `sql/setup_all.sql` in one execution, **OR** run the modular files in exact order:
   1. `sql/01_schema.sql`
   2. `sql/02_rls_policies.sql`
   3. `sql/03_functions.sql`
   4. `sql/04_storage_and_seed.sql`
3. Verify that all tables, functions, and the `voting-media` storage bucket are created without errors.

### Step 3: Configure Authentication Settings
1. In Supabase Dashboard, go to **Authentication → Providers → Email**.
2. Ensure Email provider is enabled.
3. Under **Authentication → URL Configuration**, add your local/GitHub Pages URLs to **Site URL** and **Redirect URLs** (e.g., `https://<username>.github.io/<repo-name>/`).
   - *Tip for quick testing*: If you disable "Confirm email" in Email provider settings during initial setup, newly invited Organization Admins can sign in immediately after creating their password on `login.html`. Keep it enabled in production.

### Step 4: Configure Frontend Credentials
1. Open `js/config.js` (or copy `js/config.example.js` to `js/config.js`).
2. Replace `SUPABASE_URL` and `SUPABASE_ANON_KEY` with values from **Supabase Dashboard → Project Settings → API**:
   ```javascript
   window.CIVICVOTE_CONFIG = {
     SUPABASE_URL: 'https://your-project-ref.supabase.co',
     SUPABASE_ANON_KEY: 'your-public-anon-key',
     STORAGE_BUCKET: 'voting-media'
   };
   ```
3. **SECURITY WARNING**: **NEVER** put your `service_role` secret key in `js/config.js` or any frontend file. Only the public `anon` key is safe for browser apps.

### Step 5: Bootstrap the First Super Admin
1. Open `login.html?tab=admin`, click **"Invited as Organization Admin? Create password account"**, and sign up with your Super Admin email and password.
2. In the **Supabase SQL Editor**, run:
   ```sql
   UPDATE public.profiles
   SET role = 'super_admin', is_active = TRUE
   WHERE lower(email) = lower('your-super-admin@example.org');
   ```
3. Refresh `login.html?tab=admin` and sign in — you will be routed to `super-admin.html`.

---

## GitHub Pages Deployment Instructions

1. Push this repository (including `js/config.js` containing only your public `SUPABASE_URL` and `SUPABASE_ANON_KEY`) to GitHub.
2. Open your GitHub repository → **Settings → Pages**.
3. Under **Build and deployment**:
   - **Source**: Deploy from a branch
   - **Branch**: `main` (or `master`), folder: `/ (root)`
4. Click **Save**. Within 1–2 minutes, GitHub Pages will publish your site at:
   `https://<your-github-username>.github.io/<repository-name>/`
5. All asset, stylesheet, script, and navigation paths use relative `./` URLs, so the app works cleanly at both root domains and repository subpaths.

---

## CSV Voter Import Format

You can download a template directly inside `voters.html` (`Import CSV → Download Sample CSV Template`). Supported columns:

```csv
member_id,full_name,mobile_number,email,pin,is_active
MEM-1001,Rameshbhai Patel,9876543210,ramesh@example.org,,true
MEM-1002,Meenaben Shah,9825012345,,,true
```

- `member_id`, `full_name`, and `mobile_number` are required.
- `pin` is optional unless the organization uses `mobile_and_pin` verification mode (or platform-wide PIN enforcement is enabled).
- During import, you can also immediately assign all imported active voters to a chosen election.

---

## End-to-End Verification Checklist

1. **Super Admin Workflow**:
   - Create an organization in `organizations.html` (e.g., Cooperative Bank).
   - Assign an Organization Admin email in `organizations.html`.
   - Confirm organization statistics appear in `super-admin.html` and platform settings save in `settings.html`.
2. **Organization Admin Workflow**:
   - Sign in with the Organization Admin account on `login.html?tab=admin`.
   - Create an election in `elections.html`, add positions (`max_seats = 1` or `> 1` for multi-seat), and set status to `Active` with valid start/end timestamps.
   - Add candidates with photographs in `candidates.html`.
   - Add or CSV-import voters in `voters.html` and assign them to the active election.
3. **Voter Workflow**:
   - Visit `login.html?tab=voter`, select the organization, enter `Member ID`, and verify with registered `Mobile Number` (and `PIN` if configured).
   - Open the ballot in `vote.html`, select candidate(s), confirm in the modal, and submit.
   - Verify the receipt confirmation screen **does not** display selected candidate names, and attempting to vote again in the same election is blocked by the database.
4. **Results & Reports Workflow**:
   - Verify `results.html` blocks results while the election is still `Active`.
   - Close the election in `elections.html`, then inspect candidate counts, rankings, turnout percentage, and winners in `results.html`.
   - Publish results, export CSV, and test Print/PDF export (`results.html` and `reports.html`).
