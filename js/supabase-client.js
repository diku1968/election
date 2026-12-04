/**
 * CivicVote — Supabase Client Wrapper
 * File: js/supabase-client.js
 */
(function (global) {
  'use strict';

  let clientInstance = null;

  function getConfig() {
    return global.CIVICVOTE_CONFIG || {};
  }

  function isConfigured() {
    const cfg = getConfig();
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return false;
    if (cfg.SUPABASE_URL.includes('YOUR_PROJECT_REF')) return false;
    if (cfg.SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_PUBLIC_KEY')) return false;
    return /^https:\/\/[a-z0-9-]+\.supabase\.co/i.test(cfg.SUPABASE_URL.trim());
  }

  function getClient() {
    if (!isConfigured()) {
      return null;
    }
    if (!clientInstance) {
      if (!global.supabase || typeof global.supabase.createClient !== 'function') {
        throw new Error('Supabase JS SDK failed to load from CDN.');
      }
      const cfg = getConfig();
      clientInstance = global.supabase.createClient(cfg.SUPABASE_URL.trim(), cfg.SUPABASE_ANON_KEY.trim(), {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
    }
    return clientInstance;
  }

  function requireClient() {
    const client = getClient();
    if (!client) {
      throw new Error('SUPABASE_NOT_CONFIGURED: Please configure js/config.js with your Supabase URL and Anon Key.');
    }
    return client;
  }

  function formatError(err) {
    if (!err) return 'Unknown error';
    const msg = err.message || err.error_description || String(err);
    const map = {
      SUPABASE_NOT_CONFIGURED: 'Supabase is not configured. Update js/config.js before proceeding.',
      VOTER_NOT_FOUND_OR_INACTIVE: 'Member ID not found or inactive in the selected organization.',
      VERIFICATION_FAILED: 'Identity verification failed. Check your Member ID and registered mobile number.',
      INVALID_PIN: 'Invalid verification PIN.',
      VOTER_PIN_NOT_CONFIGURED: 'Voter PIN is required by this organization but has not been set by an administrator.',
      ALREADY_VOTED: 'Duplicate vote blocked: You have already voted in this election.',
      ELECTION_CLOSED_OR_NOT_STARTED: 'This election is not currently open for voting.',
      VOTER_NOT_ELIGIBLE: 'You are not assigned as an eligible voter for this election.',
      RESULTS_HIDDEN_UNTIL_CLOSED: 'Results remain hidden until the election is officially closed.',
      RESULTS_NOT_PUBLISHED: 'Results have not been published by the organization administrator yet.',
      CANNOT_REMOVE_CANDIDATE_AFTER_START: 'Candidates cannot be removed after voting has started.',
      INVALID_OR_EXPIRED_VOTER_SESSION: 'Your voter verification session has expired. Please verify your identity again.'
    };

    for (const [code, friendly] of Object.entries(map)) {
      if (msg.includes(code)) return friendly;
    }
    return msg;
  }

  global.SupaClient = {
    getConfig,
    isConfigured,
    getClient,
    requireClient,
    formatError
  };
})(window);
