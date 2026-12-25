// Supabase connection: sign-in with email code, personal sync rows, shared ledgers.
import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Public, client-safe values (data is protected by row-level security on the server).
export const SUPABASE_URL = 'https://hfohbmfjkjaehwqbdarm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_0qfs0HAovaDizQ5WJSVPOA_8MIjlNae';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// Keep the session fresh only while the app is in the foreground (recommended for React Native).
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

// Turn server/network errors into messages people understand.
export function friendly(msg) {
  const m = String(msg || '');
  if (/failed to fetch|network request failed|load failed|timeout/i.test(m)) return "Can't reach Settle's server. Check your internet connection and try again.";
  if (/rate limit|too many|over_email_send_rate/i.test(m)) return 'Too many codes requested. Please wait a minute and try again.';
  if (/not authorized|email_address_not_authorized/i.test(m)) return "Sign-in emails can't be sent to this address yet. (The app owner needs to set up email sending.)";
  if (/token has expired|otp.*expired|invalid.*otp|token.*invalid/i.test(m)) return 'That code is wrong or has expired. Request a new one.';
  if (/JWT|session/i.test(m)) return 'Your session expired. Please sign in again.';
  return m;
}
const check = ({ data, error }) => {
  if (error) throw new Error(friendly(error.message || String(error)));
  return data;
};

// ───────── Auth ─────────
// Google Play's reviewers can't receive email codes or buy Pro, so this one account signs in
// with a password and has Pro unlocked. The password is set in Supabase and is never in the code.
export const REVIEW_EMAIL = 'sufyansadiq2008+review@gmail.com';
export const isReviewer = (email) => String(email || '').trim().toLowerCase() === REVIEW_EMAIL;
export async function reviewerSignIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? 'Wrong password.' : friendly(error.message));
  return data.session;
}
export async function sendCode(email) {
  check(await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } }));
}
export async function verifyCode(email, token) {
  const data = check(await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: 'email' }));
  return data.session;
}
export async function getSession() {
  return check(await supabase.auth.getSession()).session;
}
export function onAuthChange(cb) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => cb(session));
  return () => data.subscription.unsubscribe();
}
export async function signOut() {
  await supabase.auth.signOut();
}

// ───────── Personal sync ─────────
const PAGE = 1000;
export async function pullRecords(since) {
  const out = [];
  let cursor = since;
  for (;;) {
    const rows = check(
      await supabase.from('records').select('kind,id,data,deleted,updated_at').gt('updated_at', cursor).order('updated_at').limit(PAGE)
    );
    out.push(...rows);
    if (rows.length < PAGE) break;
    cursor = rows[rows.length - 1].updated_at;
  }
  return out;
}

export async function pushRecords(userId, upserts, deletes) {
  const rows = [
    ...upserts.map((u) => ({ user_id: userId, kind: u.kind, id: u.id, data: u.data, deleted: false })),
    ...deletes.map((d) => ({ user_id: userId, kind: d.kind, id: d.id, data: null, deleted: true })),
  ];
  let maxTs = null;
  for (let i = 0; i < rows.length; i += 500) {
    const res = check(await supabase.from('records').upsert(rows.slice(i, i + 500), { onConflict: 'user_id,kind,id' }).select('updated_at'));
    for (const r of res) if (!maxTs || r.updated_at > maxTs) maxTs = r.updated_at;
  }
  return maxTs;
}

// ───────── Shared ledgers ─────────
export async function createLedger(ownerName, currency) {
  return check(await supabase.from('ledgers').insert({ owner_name: ownerName.slice(0, 80) || 'Settle user', currency }).select().single());
}
export async function fetchLedgers() {
  return check(await supabase.from('ledgers').select('*'));
}
export async function joinLedger(code, displayName) {
  return check(await supabase.rpc('join_ledger', { code, display_name: displayName }));
}
export async function leaveLedger(id) {
  check(await supabase.rpc('leave_ledger', { lid: id }));
}
export async function deleteLedger(id) {
  check(await supabase.from('ledgers').delete().eq('id', id));
}
export async function pullLedgerEntries(since) {
  const out = [];
  let cursor = since;
  for (;;) {
    const rows = check(await supabase.from('ledger_entries').select('*').gt('updated_at', cursor).order('updated_at').limit(PAGE));
    out.push(...rows);
    if (rows.length < PAGE) break;
    cursor = rows[rows.length - 1].updated_at;
  }
  return out;
}
export async function insertLedgerEntries(rows) {
  if (!rows.length) return [];
  return check(await supabase.from('ledger_entries').insert(rows).select('id,updated_at'));
}
export async function updateLedgerEntry(id, patch) {
  return check(await supabase.from('ledger_entries').update(patch).eq('id', id).select('id,status,updated_at').single());
}

// ───────── Account deletion ─────────
export async function deleteAccount() {
  const { data } = await supabase.auth.getUser();
  const uidStr = data?.user?.id;
  if (!uidStr) throw new Error('Not signed in');
  // receipt photos first (storage files can't be removed from SQL)
  const files = check(await supabase.storage.from('receipts').list(uidStr, { limit: 1000 }));
  if (files?.length) check(await supabase.storage.from('receipts').remove(files.map((f) => `${uidStr}/${f.name}`)));
  check(await supabase.rpc('delete_my_account'));
  await supabase.auth.signOut();
}

// ───────── Crash reports (no ledger data is ever included) ─────────
export async function reportCrash(report) {
  try {
    await supabase.from('crash_reports').insert(report);
  } catch (e) {}
}

// ───────── Receipt photos in cloud storage ─────────
export async function uploadReceipt(userId, entryId, bytes) {
  const path = `${userId}/${entryId}.jpg`;
  check(await supabase.storage.from('receipts').upload(path, bytes.buffer, { contentType: 'image/jpeg', upsert: true }));
  return path;
}
export async function receiptUrl(path) {
  return check(await supabase.storage.from('receipts').createSignedUrl(path, 600)).signedUrl;
}
export async function removeReceipts(paths) {
  if (paths.length) check(await supabase.storage.from('receipts').remove(paths));
}

// Live updates for shared ledgers: the server pushes a signal the moment the other
// person adds, confirms or edits an entry. Row-level security limits it to my ledgers.
export function watchShared(onChange) {
  const ch = supabase
    .channel(`shared-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ledger_entries' }, () => onChange())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ledgers' }, () => onChange())
    .subscribe();
  return () => {
    supabase.removeChannel(ch);
  };
}
