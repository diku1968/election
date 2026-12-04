/**
 * CivicVote — Bilingual Internationalization (English & Gujarati)
 * File: js/i18n.js
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'civicvote_lang';

  const DICTIONARY = {
    en: {
      brand_name: 'CivicVote',
      brand_subtitle: 'Institutional E-Voting Platform',
      nav_home: 'Home',
      nav_vote: 'Cast Vote',
      nav_results: 'Results',
      nav_login: 'Portal Login',
      nav_super_admin: 'Super Admin',
      nav_org_dashboard: 'Org Dashboard',
      nav_organizations: 'Organizations',
      nav_elections: 'Elections',
      nav_candidates: 'Candidates',
      nav_voters: 'Voters',
      nav_reports: 'Reports & Audit',
      nav_settings: 'Settings',
      nav_logout: 'Logout',

      hero_badge: 'Bank-Grade Multi-Organization E-Voting',
      hero_title: 'Secure, Transparent & Anonymous Online Elections for Institutions',
      hero_desc: 'Built for Cooperative Banks, Cooperative Societies, Companies, Rotary Clubs, Housing Societies, and Associations with strict organization isolation and verifiable anonymous ballots.',
      hero_cta_vote: 'Voter Portal (Cast Vote)',
      hero_cta_admin: 'Administrator Login',
      hero_cta_results: 'Published Results',
      hero_panel_title: 'Platform Live Status',
      stat_active_orgs: 'Active Organizations',
      stat_active_elections: 'Active Elections',
      stat_published_results: 'Published Results',

      features_title: 'Institutional Security & Governance',
      features_subtitle: 'Engineered with PostgreSQL Row Level Security and strict ballot anonymity.',
      feat_1_title: 'Anonymous Ballot Separation',
      feat_1_desc: 'Voter identities and voting entitlements are structurally separated from anonymous ballot records.',
      feat_2_title: 'Atomic One-Vote Guarantee',
      feat_2_desc: 'Database transactions and unique constraints guarantee each eligible member can vote only once.',
      feat_3_title: 'Multi-Organization Isolation',
      feat_3_desc: 'Each bank, society, or association operates independently with strict Row Level Security.',
      feat_4_title: 'Hidden Interim Tallies',
      feat_4_desc: 'Candidate counts remain locked on the server until the election is officially closed.',
      feat_5_title: 'Flexible Election Formats',
      feat_5_desc: 'Supports single-candidate, multi-position, and multi-seat board elections.',
      feat_6_title: 'Audit & Official Reports',
      feat_6_desc: 'Immutable administrative audit logs with instant CSV and print-ready PDF exports.',

      setup_warning_title: 'Supabase Configuration Required',
      setup_warning_body: 'Supabase credentials are not configured yet. Update js/config.js with your Supabase Project URL and Anon Key, and execute the SQL scripts in sql/ before using live features.',

      login_title: 'Portal Authentication',
      login_tab_voter: 'Voter Verification',
      login_tab_admin: 'Administrator Login',
      voter_step1_title: 'Step 1: Identify Member',
      voter_step2_title: 'Step 2: Identity Verification',
      select_organization: 'Select Organization',
      member_id: 'Member ID',
      member_id_placeholder: 'e.g. MEM-1001',
      mobile_number: 'Registered Mobile Number',
      mobile_placeholder: 'Enter registered 10-digit mobile',
      verification_pin: 'Verification PIN',
      pin_placeholder: 'Enter your voter PIN',
      btn_verify_member: 'Continue to Verification',
      btn_verify_identity: 'Verify Identity & Enter Voting Portal',
      btn_back: 'Back',
      admin_email: 'Administrator Email',
      admin_password: 'Password',
      admin_full_name: 'Full Name',
      btn_sign_in: 'Sign In',
      btn_register_admin: 'Create Admin Account',
      toggle_to_signup: 'Invited as Organization Admin? Create password account',
      toggle_to_signin: 'Already registered? Sign In',

      status_draft: 'Draft',
      status_scheduled: 'Scheduled',
      status_active: 'Active',
      status_completed: 'Completed',
      status_eligible: 'Eligible',
      status_voted: 'Voted',
      status_pending: 'Not Voted',
      status_winner: 'Winner',

      format_single_choice: 'Single Candidate Selection',
      format_multi_position: 'Multiple Positions',
      format_multi_seat: 'Multiple-Seat Election',

      org_type_cooperative_bank: 'Cooperative Bank',
      org_type_cooperative_society: 'Cooperative Society',
      org_type_company: 'Company',
      org_type_rotary_club: 'Rotary Club',
      org_type_association: 'Association',
      org_type_housing_society: 'Housing Society',
      org_type_general_election: 'General Election',
      org_type_other: 'Other Institution',

      vote_portal_title: 'Voter Ballot Portal',
      vote_eligible_elections: 'Your Eligible Elections',
      vote_cast_now: 'Open Ballot & Vote',
      vote_already_voted: 'Vote Recorded',
      vote_not_started: 'Scheduled (Not Open Yet)',
      vote_closed: 'Election Closed',
      vote_review_btn: 'Review & Submit Ballot',
      vote_confirm_title: 'Confirm Anonymous Ballot Submission',
      vote_confirm_warning: 'Once submitted, your vote is final and cannot be changed. Your choices are recorded anonymously and cannot be linked back to your Member ID.',
      vote_submit_final: 'Confirm & Submit Secure Vote',
      vote_success_title: 'Vote Successfully Recorded',
      vote_success_desc: 'Your voting entitlement has been marked as consumed. For ballot secrecy, your selected candidate(s) are not displayed or stored with your identity.',
      vote_receipt_label: 'Verification Receipt Reference',
      vote_back_elections: 'Return to My Elections',

      results_title: 'Official Election Results',
      results_select_election: 'Select Completed Election',
      results_hidden_msg: 'Results remain strictly hidden until the election is officially closed.',
      results_not_published_msg: 'Election is closed. Results are awaiting official publication by the Organization Administrator.',
      results_eligible_voters: 'Total Eligible Voters',
      results_votes_cast: 'Total Votes Cast',
      results_turnout_pct: 'Voting Percentage',
      results_export_csv: 'Export CSV',
      results_export_pdf: 'Print / Export PDF',
      results_publish_btn: 'Publish Official Results',
      results_unpublish_btn: 'Unpublish Results',

      common_save: 'Save',
      common_cancel: 'Cancel',
      common_edit: 'Edit',
      common_delete: 'Delete',
      common_actions: 'Actions',
      common_status: 'Status',
      common_active: 'Active',
      common_inactive: 'Inactive',
      common_loading: 'Loading...',
      common_no_data: 'No records found.',
      common_search: 'Search...',
      common_all: 'All',
      common_close: 'Close'
    },

    gu: {
      brand_name: 'સિવિકવોટ (CivicVote)',
      brand_subtitle: 'સંસ્થાકીય ઓનલાઈન મતદાન પ્લેટફોર્મ',
      nav_home: 'મુખ્ય પૃષ્ઠ',
      nav_vote: 'મતદાન કરો',
      nav_results: 'પરિણામો',
      nav_login: 'પોર્ટલ લોગિન',
      nav_super_admin: 'સુપર એડમિન',
      nav_org_dashboard: 'સંસ્થા ડેશબોર્ડ',
      nav_organizations: 'સંસ્થાઓ',
      nav_elections: 'ચૂંટણીઓ',
      nav_candidates: 'ઉમેદવારો',
      nav_voters: 'મતદારો',
      nav_reports: 'રિપોર્ટ્સ અને ઓડિટ',
      nav_settings: 'સેટિંગ્સ',
      nav_logout: 'લોગઆઉટ',

      hero_badge: 'બેંક-ગ્રેડ બહુ-સંસ્થાકીય ઈ-વોટિંગ',
      hero_title: 'સંસ્થાઓ માટે સુરક્ષિત, પારદર્શક અને ગુપ્ત ઓનલાઈન ચૂંટણી વ્યવસ્થા',
      hero_desc: 'સહકારી બેંકો, સહકારી મંડળીઓ, કંપનીઓ, રોટરી ક્લબ્સ, હાઉસિંગ સોસાયટીઓ અને એસોસિએશન માટે સંપૂર્ણ સંસ્થાકીય અલગતા અને ગુપ્ત મતપત્ર સુરક્ષા સાથે નિર્મિત.',
      hero_cta_vote: 'મતદાર પોર્ટલ (મતદાન કરો)',
      hero_cta_admin: 'એડમિનિસ્ટ્રેટર લોગિન',
      hero_cta_results: 'જાહેર થયેલ પરિણામો',
      hero_panel_title: 'પ્લેટફોર્મની વર્તમાન સ્થિતિ',
      stat_active_orgs: 'સક્રિય સંસ્થાઓ',
      stat_active_elections: 'સક્રિય ચૂંટણીઓ',
      stat_published_results: 'જાહેર થયેલ પરિણામો',

      features_title: 'સંસ્થાકીય સુરક્ષા અને સંચાલન',
      features_subtitle: 'PostgreSQL Row Level Security અને સંપૂર્ણ મત ગુપ્તતા સાથે નિર્મિત.',
      feat_1_title: 'ગુપ્ત મતપત્ર અલગતા',
      feat_1_desc: 'મતદારની ઓળખ અને મતદાનનો અધિકાર ગુપ્ત મતપત્રના રેકોર્ડથી સંપૂર્ણપણે અલગ રાખવામાં આવે છે.',
      feat_2_title: 'એક મતદાનની અતૂટ ખાતરી',
      feat_2_desc: 'ડેટાબેઝ ટ્રાન્ઝેક્શન અને યુનિક નિયમો ખાતરી કરે છે કે દરેક લાયક સભ્ય માત્ર એક જ વાર મત આપી શકે.',
      feat_3_title: 'બહુ-સંસ્થાકીય અલગતા',
      feat_3_desc: 'દરેક બેંક, મંડળી કે સંસ્થા કડક સુરક્ષા નિયમો સાથે સ્વતંત્ર રીતે કાર્ય કરે છે.',
      feat_4_title: 'ચૂંટણી દરમિયાન ગુપ્ત ગણતરી',
      feat_4_desc: 'ચૂંટણી સત્તાવાર રીતે બંધ ન થાય ત્યાં સુધી ઉમેદવારના મતો સર્વર પર છુપાયેલા રહે છે.',
      feat_5_title: 'વિવિધ ચૂંટણી પદ્ધતિઓ',
      feat_5_desc: 'એક ઉમેદવાર, બહુ-હોદ્દા અને બહુ-બેઠક (Multi-seat) ચૂંટણીઓ માટે સંપૂર્ણ સમર્થન.',
      feat_6_title: 'ઓડિટ અને સત્તાવાર રિપોર્ટ્સ',
      feat_6_desc: 'અપરિવર્તનશીલ ઓડિટ લોગ અને CSV તથા પ્રિન્ટ-તૈયાર PDF રિપોર્ટ નિકાસ.',

      setup_warning_title: 'Supabase રૂપરેખાંકન જરૂરી છે',
      setup_warning_body: 'Supabase વિગતો હજુ સેટ કરેલ નથી. લાઈવ ઉપયોગ પહેલાં js/config.js માં Project URL અને Anon Key ઉમેરો અને sql/ ફોલ્ડરની SQL સ્ક્રિપ્ટ ચલાવો.',

      login_title: 'પોર્ટલ ઓળખ ચકાસણી',
      login_tab_voter: 'મતદાર ચકાસણી',
      login_tab_admin: 'એડમિનિસ્ટ્રેટર લોગિન',
      voter_step1_title: 'પગલું ૧: સભ્યની ઓળખ',
      voter_step2_title: 'પગલું ૨: ઓળખ ચકાસણી',
      select_organization: 'સંસ્થા પસંદ કરો',
      member_id: 'મેમ્બર આઈડી (Member ID)',
      member_id_placeholder: 'દા.ત. MEM-1001',
      mobile_number: 'રજિસ્ટર્ડ મોબાઈલ નંબર',
      mobile_placeholder: 'રજિસ્ટર્ડ ૧૦ અંકનો મોબાઈલ નંબર દાખલ કરો',
      verification_pin: 'વેરિફિકેશન પિન (PIN)',
      pin_placeholder: 'તમારો મતદાર PIN દાખલ કરો',
      btn_verify_member: 'ચકાસણી માટે આગળ વધો',
      btn_verify_identity: 'ઓળખ ચકાસો અને મતદાન પોર્ટલમાં પ્રવેશ કરો',
      btn_back: 'પાછા જાઓ',
      admin_email: 'એડમિનિસ્ટ્રેટર ઈમેઈલ',
      admin_password: 'પાસવર્ડ',
      admin_full_name: 'પૂરું નામ',
      btn_sign_in: 'સાઈન ઈન કરો',
      btn_register_admin: 'એડમિન એકાઉન્ટ બનાવો',
      toggle_to_signup: 'સંસ્થા એડમિન તરીકે આમંત્રિત છો? પાસવર્ડ એકાઉન્ટ બનાવો',
      toggle_to_signin: 'પહેલેથી રજિસ્ટર્ડ છો? સાઈન ઈન કરો',

      status_draft: 'ડ્રાફ્ટ',
      status_scheduled: 'નિર્ધારિત',
      status_active: 'સક્રિય',
      status_completed: 'પૂર્ણ',
      status_eligible: 'લાયક',
      status_voted: 'મતદાન પૂર્ણ',
      status_pending: 'મતદાન બાકી',
      status_winner: 'વિજેતા',

      format_single_choice: 'એક ઉમેદવાર પસંદગી',
      format_multi_position: 'બહુવિધ હોદ્દા',
      format_multi_seat: 'બહુ-બેઠક ચૂંટણી',

      org_type_cooperative_bank: 'સહકારી બેંક',
      org_type_cooperative_society: 'સહકારી મંડળી',
      org_type_company: 'કંપની',
      org_type_rotary_club: 'રોટરી ક્લબ',
      org_type_association: 'એસોસિએશન',
      org_type_housing_society: 'હાઉસિંગ સોસાયટી',
      org_type_general_election: 'સામાન્ય ચૂંટણી',
      org_type_other: 'અન્ય સંસ્થા',

      vote_portal_title: 'મતદાર મતપત્ર પોર્ટલ',
      vote_eligible_elections: 'તમારી લાયક ચૂંટણીઓ',
      vote_cast_now: 'મતપત્ર ખોલો અને મત આપો',
      vote_already_voted: 'મત નોંધાઈ ગયો છે',
      vote_not_started: 'નિર્ધારિત (હજુ શરૂ થઈ નથી)',
      vote_closed: 'ચૂંટણી બંધ',
      vote_review_btn: 'સમીક્ષા કરો અને મત સબમિટ કરો',
      vote_confirm_title: 'ગુપ્ત મતપત્ર સબમિટ કરવાની પુષ્ટિ કરો',
      vote_confirm_warning: 'એકવાર સબમિટ કર્યા પછી તમારો મત અંતિમ રહેશે અને બદલી શકાશે નહીં. તમારી પસંદગી સંપૂર્ણપણે ગુપ્ત રહેશે અને તમારા મેમ્બર આઈડી સાથે જોડી શકાશે નહીં.',
      vote_submit_final: 'પુષ્ટિ કરો અને સુરક્ષિત મત મોકલો',
      vote_success_title: 'મત સફળતાપૂર્વક નોંધાયો છે',
      vote_success_desc: 'તમારો મતદાન અધિકાર વપરાયેલ તરીકે નોંધાયો છે. મતદાનની ગુપ્તતા જાળવવા માટે, પસંદ કરેલ ઉમેદવારની વિગત અહીં કે એડમિન પેનલમાં બતાવવામાં આવતી નથી.',
      vote_receipt_label: 'ચકાસણી રસીદ નંબર',
      vote_back_elections: 'મારી ચૂંટણીઓ પર પાછા જાઓ',

      results_title: 'સત્તાવાર ચૂંટણી પરિણામો',
      results_select_election: 'પૂર્ણ થયેલ ચૂંટણી પસંદ કરો',
      results_hidden_msg: 'ચૂંટણી સત્તાવાર રીતે બંધ ન થાય ત્યાં સુધી પરિણામો સંપૂર્ણપણે ગુપ્ત રાખવામાં આવે છે.',
      results_not_published_msg: 'ચૂંટણી બંધ થઈ ગઈ છે. સંસ્થા એડમિન દ્વારા સત્તાવાર જાહેરાત બાકી છે.',
      results_eligible_voters: 'કુલ લાયક મતદારો',
      results_votes_cast: 'કુલ પડેલા મતો',
      results_turnout_pct: 'મતદાનની ટકાવારી',
      results_export_csv: 'CSV ડાઉનલોડ',
      results_export_pdf: 'પ્રિન્ટ / PDF નિકાસ',
      results_publish_btn: 'સત્તાવાર પરિણામ જાહેર કરો',
      results_unpublish_btn: 'પરિણામ અપ્રકાશિત કરો',

      common_save: 'સાચવો',
      common_cancel: 'રદ કરો',
      common_edit: 'સુધારો',
      common_delete: 'દૂર કરો',
      common_actions: 'ક્રિયાઓ',
      common_status: 'સ્થિતિ',
      common_active: 'સક્રિય',
      common_inactive: 'નિષ્ક્રિય',
      common_loading: 'લોડ થઈ રહ્યું છે...',
      common_no_data: 'કોઈ માહિતી ઉપલબ્ધ નથી.',
      common_search: 'શોધો...',
      common_all: 'બધા',
      common_close: 'બંધ કરો'
    }
  };

  function getLang() {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'gu' ? 'gu' : 'en';
  }

  function setLang(lang) {
    const valid = lang === 'gu' ? 'gu' : 'en';
    localStorage.setItem(STORAGE_KEY, valid);
    document.documentElement.lang = valid;
    applyTranslations();
    window.dispatchEvent(new CustomEvent('civicvote:langchange', { detail: { lang: valid } }));
  }

  function t(key, fallback) {
    const lang = getLang();
    return (DICTIONARY[lang] && DICTIONARY[lang][key]) || DICTIONARY.en[key] || fallback || key;
  }

  function localizeField(record, field) {
    if (!record) return '';
    const lang = getLang();
    if (lang === 'gu' && record[`${field}_gu`]) {
      return record[`${field}_gu`];
    }
    return record[field] || '';
  }

  function applyTranslations(root = document) {
    const lang = getLang();
    document.documentElement.lang = lang;

    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key, el.textContent);
    });

    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key, el.getAttribute('placeholder') || ''));
    });

    root.querySelectorAll('.lang-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === lang);
    });
  }

  function renderSwitcher(containerId = 'lang-switcher-slot') {
    const slot = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
    if (!slot) return;
    const lang = getLang();
    slot.innerHTML = `
      <div class="lang-switcher" role="group" aria-label="Language switcher">
        <button type="button" class="lang-btn ${lang === 'en' ? 'active' : ''}" data-lang="en">EN</button>
        <button type="button" class="lang-btn ${lang === 'gu' ? 'active' : ''}" data-lang="gu">ગુજરાતી</button>
      </div>
    `;
    slot.querySelectorAll('.lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => setLang(btn.dataset.lang));
    });
  }

  global.I18n = {
    getLang,
    setLang,
    t,
    localizeField,
    applyTranslations,
    renderSwitcher
  };
})(window);
