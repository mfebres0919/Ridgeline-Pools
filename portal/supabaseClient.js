// ============================================================
// SUPABASE CLIENT — shared by login, signup, and dashboard
// ============================================================
// These two values are SAFE to expose in frontend code.
// The publishable (anon) key can only do what Row Level Security
// allows — it is NOT the secret/service_role key.
//
// Loaded AFTER the Supabase CDN <script>, which puts the library
// on window.supabase. We create a client from it and expose it
// to the page scripts as the global `sb`.
// ============================================================

const SUPABASE_URL = 'https://cyfixtpymoutnirvwiuk.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_RHtmf_h1JGQhhvPfT4qW3w_-3YyX7bo';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
