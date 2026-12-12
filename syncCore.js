// Pure sync logic (no network, no React) so it can be unit-tested.
//
// Personal sync: every contact / entry / invoice / settings object is one row on the
// server. We remember the JSON we last agreed with the server ("synced"); anything
// that differs locally is a pending local change and gets pushed. Pulled rows
// overwrite local copies unless the local copy has its own unsynced change.
//
// Shared-ledger entries (entry.shared) are NOT part of personal sync; they live in
// the shared ledger tables and are mapped per user's point of view.

const DEVICE_ONLY_SETTINGS = ['lock', 'notify', 'lastBackup'];

export const keyOf = (kind, id) => `${kind}:${id}`;

// same content regardless of key order (the database stores JSON with its own key order)
const sortDeep = (v) =>
  Array.isArray(v) ? v.map(sortDeep) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])])) : v;
const sameJSON = (a, b) => {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  try {
    return JSON.stringify(sortDeep(JSON.parse(a))) === JSON.stringify(sortDeep(JSON.parse(b)));
  } catch (e) {
    return false;
  }
};

export function serialize(kind, rec) {
  if (kind === 'entry') {
    const { photo, ...rest } = rec; // photos are files on this phone only
    return JSON.stringify(rest);
  }
  if (kind === 'settings') {
    const st = { ...rec };
    for (const k of DEVICE_ONLY_SETTINGS) delete st[k];
    return JSON.stringify(st);
  }
  return JSON.stringify(rec);
}

export function snapshot({ contacts, entries, invoices, settings }) {
  const snap = {};
  for (const c of contacts) snap[keyOf('contact', c.id)] = serialize('contact', c);
  for (const e of entries) if (!e.shared) snap[keyOf('entry', e.id)] = serialize('entry', e);
  for (const i of invoices) snap[keyOf('invoice', i.id)] = serialize('invoice', i);
  snap['settings:main'] = serialize('settings', settings);
  return snap;
}

export function diff(snap, synced) {
  const upserts = [];
  const deletes = [];
  for (const key in snap) if (snap[key] !== synced[key]) upserts.push(splitKey(key, snap[key]));
  for (const key in synced) if (!(key in snap)) deletes.push(splitKey(key));
  return { upserts, deletes };
}

function splitKey(key, json) {
  const i = key.indexOf(':');
  const out = { kind: key.slice(0, i), id: key.slice(i + 1) };
  if (json !== undefined) out.data = JSON.parse(json);
  return out;
}

// Apply rows pulled from the server. Returns new data and the updated synced map.
export function applyPulled(data, rows, synced) {
  const before = snapshot(data);
  let { contacts, entries, invoices, settings } = data;
  const next = { ...synced };
  const byKind = { contact: contacts, entry: entries, invoice: invoices };
  const maps = {
    contact: new Map(contacts.map((x) => [x.id, x])),
    entry: new Map(entries.map((x) => [x.id, x])),
    invoice: new Map(invoices.map((x) => [x.id, x])),
  };
  let changed = false;
  for (const r of rows) {
    const key = keyOf(r.kind, r.id);
    // settings on a device that has never synced: the server copy wins
    const localPending = r.kind === 'settings' && !(key in synced) ? false : before[key] !== synced[key];
    if (localPending) continue; // our unsynced edit wins; it will be pushed next
    // rows are re-pulled for a short overlap window; one we already hold is not a change
    // (treating it as one re-saved the data, which re-triggered sync in a loop)
    if (!r.deleted && r.data && before[key] !== undefined && before[key] === synced[key]) {
      const incoming = r.kind === 'settings' ? serialize('settings', { ...r.data, ...Object.fromEntries(DEVICE_ONLY_SETTINGS.map((k) => [k, settings[k]])) }) : serialize(r.kind, r.data);
      if (sameJSON(incoming, synced[key])) continue;
    }
    if (r.deleted && before[key] === undefined) {
      delete next[key];
      continue;
    }
    if (r.kind === 'settings') {
      if (r.deleted || !r.data) continue;
      settings = { ...r.data, ...Object.fromEntries(DEVICE_ONLY_SETTINGS.map((k) => [k, settings[k]])) };
      next[key] = serialize('settings', settings);
      changed = true;
      continue;
    }
    const m = maps[r.kind];
    if (!m) continue;
    if (r.deleted) {
      if (m.has(r.id)) (m.delete(r.id), (changed = true));
      delete next[key];
    } else {
      const local = m.get(r.id);
      const rec = r.kind === 'entry' ? { ...r.data, photo: local?.photo || null } : r.data;
      m.set(r.id, rec);
      next[key] = serialize(r.kind, rec);
      changed = true;
    }
  }
  if (changed) {
    contacts = [...maps.contact.values()];
    // keep shared-ledger entries (not part of personal sync) untouched
    entries = [...maps.entry.values()];
    invoices = [...maps.invoice.values()];
  }
  void byKind;
  return { data: { contacts, entries, invoices, settings }, synced: next, changed };
}

// ───────── Shared ledgers ─────────
export function ledgerEntryToLocal(row, ledger, myId, contactId, existing) {
  const iAmOwner = ledger.owner_id === myId;
  const iGave = iAmOwner ? row.owner_gave : !row.owner_gave;
  return {
    id: row.id,
    contactId,
    type: iGave ? 'gave' : 'got',
    amount: Number(row.amount),
    note: row.note || '',
    date: Date.parse(row.happened_at),
    photo: existing?.photo || null,
    shared: { ledgerId: row.ledger_id, by: row.created_by === myId ? 'me' : 'them', status: row.status },
  };
}

export function localToLedgerFields(e, role) {
  return {
    owner_gave: role === 'owner' ? e.type === 'gave' : e.type !== 'gave',
    amount: Math.round(e.amount * 100) / 100,
    note: (e.note || '').slice(0, 200),
    happened_at: new Date(e.date).toISOString(),
  };
}

export const sharedSig = (e) => JSON.stringify([e.type, Math.round(e.amount * 100) / 100, e.note || '', e.date]);

// Entries that count toward balances: unshared ones, confirmed shared ones, and my own
// pending claims (the other person's pending entries wait for my confirmation).
export const countsTowardBalance = (e) =>
  !e.shared || e.shared.status === 'confirmed' || (e.shared.by === 'me' && e.shared.status === 'pending');
