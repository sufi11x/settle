// React hook that keeps local data in sync with Supabase and runs shared ledgers.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as api from './cloud';
import { snapshot, diff, applyPulled, ledgerEntryToLocal, localToLedgerFields, sharedSig } from './syncCore';
import { readReceiptBytes, downloadReceipt, receiptExists } from './features';

const META_KEY = 'settle:syncmeta';
const EPOCH = '1970-01-01T00:00:00Z';
const OVERLAP_MS = 5000; // re-read a few seconds back so late commits are never missed
const back = (iso) => new Date(Math.max(0, Date.parse(iso) - OVERLAP_MS)).toISOString();
const freshMeta = (userId) => ({ userId, cursor: EPOCH, synced: {}, ledgerCursor: EPOCH, shared: {} });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// `personal`: back up and sync my own contacts/entries/invoices/settings (Settle Pro).
// Shared ledgers always sync once signed in, free or Pro.
export function useCloud({ loaded, personal = true, data, setters, onIncoming }) {
  const personalRef = useRef(personal);
  personalRef.current = personal;
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState({ state: 'idle', last: null, error: null });
  const dataRef = useRef(data);
  dataRef.current = data;
  const metaRef = useRef(null);
  const running = useRef(false);
  const again = useRef(false);
  const sessionRef = useRef(null);
  sessionRef.current = session;
  const lastOk = useRef(false);

  // load sync bookkeeping + session
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(META_KEY);
        metaRef.current = raw ? JSON.parse(raw) : null;
        const st = await AsyncStorage.getItem('settle:lastsync');
        if (st) setStatus((x) => ({ ...x, last: Number(st) }));
      } catch (e) {}
      try {
        setSession(await api.getSession());
      } catch (e) {}
    })();
    return api.onAuthChange(setSession);
  }, []);

  const saveMeta = async () => {
    try {
      await AsyncStorage.setItem(META_KEY, JSON.stringify(metaRef.current));
    } catch (e) {}
  };

  const commit = (next) => {
    dataRef.current = next;
    setters.setContacts(next.contacts);
    setters.setEntries(next.entries);
    setters.setInvoices(next.invoices);
    setters.setSettings(next.settings);
  };

  const syncNow = useCallback(async () => {
    const sess = sessionRef.current;
    if (!sess || !loaded) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    setStatus((x) => ({ ...x, state: 'syncing', error: null }));
    const incoming = [];
    try {
      const myId = sess.user.id;
      if (!metaRef.current || metaRef.current.userId !== myId) metaRef.current = freshMeta(myId);
      const meta = metaRef.current;

      const personalOn = personalRef.current;
      // 1) pull my personal records (Pro only)
      const rows = personalOn ? await api.pullRecords(back(meta.cursor)) : [];
      let cursor = meta.cursor;
      for (const r of rows) if (r.updated_at > cursor) cursor = r.updated_at;
      const pulled = personalOn ? applyPulled(dataRef.current, rows, meta.synced) : { data: dataRef.current, synced: meta.synced, changed: false };
      let d = pulled.data;
      meta.synced = pulled.synced;

      // 2) shared ledgers: link / create / unlink contacts
      const ledgers = await api.fetchLedgers();
      const ledgerById = Object.fromEntries(ledgers.map((l) => [l.id, l]));
      let contacts = [...d.contacts];
      let entries = [...d.entries];
      for (const L of ledgers) {
        const role = L.owner_id === myId ? 'owner' : 'member';
        const i = contacts.findIndex((c) => c.ledger?.id === L.id);
        const info = {
          id: L.id,
          role,
          code: role === 'owner' ? L.invite_code : null,
          joined: !!L.member_id,
          otherName: role === 'owner' ? L.member_name : L.owner_name,
        };
        if (i >= 0) {
          if (JSON.stringify(contacts[i].ledger) !== JSON.stringify(info)) contacts[i] = { ...contacts[i], ledger: info };
        } else if (role === 'member') {
          contacts.unshift({
            id: uid(),
            name: L.owner_name,
            phone: '',
            currency: L.currency !== d.settings.currency ? L.currency : null,
            createdAt: Date.now(),
            ledger: info,
          });
        }
      }
      for (let i = 0; i < contacts.length; i++) {
        const lg = contacts[i].ledger;
        if (lg && !ledgerById[lg.id]) {
          // sharing ended: keep agreed history as normal entries, drop unconfirmed claims from them
          contacts[i] = { ...contacts[i], ledger: null };
          entries = entries
            .filter((e) => !(e.shared?.ledgerId === lg.id && e.shared.by === 'them' && e.shared.status !== 'confirmed'))
            .map((e) => (e.shared?.ledgerId === lg.id ? (({ shared, ...rest }) => rest)(e) : e));
          for (const id in meta.shared) if (meta.shared[id].ledgerId === lg.id) delete meta.shared[id];
        }
      }
      const contactByLedger = Object.fromEntries(contacts.filter((c) => c.ledger).map((c) => [c.ledger.id, c]));

      // 3) pull shared ledger entries
      const lrows = await api.pullLedgerEntries(back(meta.ledgerCursor));
      let lcursor = meta.ledgerCursor;
      const entryIdx = new Map(entries.map((e, i) => [e.id, i]));
      const removed = new Set();
      for (const r of lrows) {
        if (r.updated_at > lcursor) lcursor = r.updated_at;
        const L = ledgerById[r.ledger_id];
        const c = contactByLedger[r.ledger_id];
        if (!L || !c) continue;
        const i = entryIdx.get(r.id);
        const existing = i !== undefined ? entries[i] : null;
        if (r.deleted) {
          if (existing) removed.add(r.id);
          delete meta.shared[r.id];
          continue;
        }
        const local = ledgerEntryToLocal(r, L, myId, c.id, existing);
        const mine = local.shared.by === 'me';
        // keep my own unsynced edits (they get pushed below); always take the server's status
        if (existing && mine && meta.shared[r.id] && sharedSig(existing) !== meta.shared[r.id].sig) {
          entries[i] = { ...existing, shared: { ...existing.shared, status: r.status } };
          continue;
        }
        if (!existing && !mine && r.status === 'pending') incoming.push({ contact: c, entry: local });
        if (existing && mine && existing.shared?.status !== r.status && r.status !== 'pending') incoming.push({ contact: c, entry: local, statusChange: r.status });
        if (i !== undefined) entries[i] = local;
        else {
          entryIdx.set(local.id, entries.length);
          entries.push(local);
        }
        meta.shared[r.id] = { sig: sharedSig(local), mine, ledgerId: r.ledger_id };
      }
      if (removed.size) entries = entries.filter((e) => !removed.has(e.id));

      // 4) push my shared entries (new, edited, withdrawn)
      const toInsert = [];
      for (const e of entries) {
        if (!e.shared || e.shared.by !== 'me') continue;
        const c = contacts.find((x) => x.id === e.contactId);
        if (!c?.ledger || c.ledger.id !== e.shared.ledgerId) continue;
        const known = meta.shared[e.id];
        const fields = localToLedgerFields(e, c.ledger.role);
        if (!known) toInsert.push({ e, row: { id: e.id, ledger_id: e.shared.ledgerId, ...fields } });
        else if (known.sig !== sharedSig(e) && e.shared.status !== 'confirmed') {
          try {
            await api.updateLedgerEntry(e.id, fields);
            meta.shared[e.id] = { ...known, sig: sharedSig(e) };
          } catch (err) {}
        }
      }
      if (toInsert.length) {
        await api.insertLedgerEntries(toInsert.map((x) => x.row));
        for (const x of toInsert) meta.shared[x.e.id] = { sig: sharedSig(x.e), mine: true, ledgerId: x.e.shared.ledgerId };
      }
      const present = new Set(entries.map((e) => e.id));
      for (const id in meta.shared) {
        const k = meta.shared[id];
        if (k.mine && !present.has(id) && ledgerById[k.ledgerId]) {
          try {
            await api.updateLedgerEntry(id, { deleted: true });
          } catch (err) {}
          delete meta.shared[id];
        }
      }

      // 4b) receipt photos: upload new ones, fetch ones taken on another device, drop orphans
      const MAX_PER_SYNC = 8;
      let up = 0;
      let down = 0;
      for (let i = 0; personalOn && i < entries.length; i++) {
        const e = entries[i];
        if (e.shared) continue;
        if (e.photo && !e.photoKey && up < MAX_PER_SYNC && receiptExists(e.photo)) {
          try {
            const key = await api.uploadReceipt(myId, e.id, await readReceiptBytes(e.photo));
            entries[i] = { ...e, photoKey: key };
            up++;
          } catch (err) {}
        } else if (e.photoKey && (!e.photo || !receiptExists(e.photo)) && down < MAX_PER_SYNC) {
          try {
            const uri = await downloadReceipt(await api.receiptUrl(e.photoKey), e.id);
            entries[i] = { ...e, photo: uri };
            down++;
          } catch (err) {}
        }
      }
      const liveKeys = new Set(entries.map((e) => e.photoKey).filter(Boolean));
      const orphans = personalOn ? (meta.photoKeys || []).filter((k) => !liveKeys.has(k)) : [];
      if (orphans.length) {
        try {
          await api.removeReceipts(orphans);
        } catch (err) {}
      }
      if (personalOn) meta.photoKeys = [...liveKeys];

      d = { ...d, contacts, entries };
      // only touch app state when something really changed; committing an identical copy
      // re-triggered the change-debounced sync and looped every few seconds
      const cur = dataRef.current;
      const changed = pulled.changed || JSON.stringify(d.contacts) !== JSON.stringify(cur.contacts) || JSON.stringify(d.entries) !== JSON.stringify(cur.entries);
      if (changed) commit(d);
      else d = { ...d, contacts: cur.contacts, entries: cur.entries };

      // 5) push my personal changes (Pro only)
      const { upserts, deletes } = personalOn ? diff(snapshot(d), meta.synced) : { upserts: [], deletes: [] };
      if (upserts.length || deletes.length) {
        const ts = await api.pushRecords(myId, upserts, deletes);
        for (const u of upserts) meta.synced[`${u.kind}:${u.id}`] = JSON.stringify(u.data);
        for (const x of deletes) delete meta.synced[`${x.kind}:${x.id}`];
        if (ts && ts > cursor) cursor = ts;
      }
      meta.cursor = cursor;
      meta.ledgerCursor = lcursor;
      await saveMeta();
      const now = Date.now();
      AsyncStorage.setItem('settle:lastsync', String(now)).catch(() => {});
      lastOk.current = true;
      setStatus({ state: 'ok', last: now, error: null });
      if (incoming.length && onIncoming) onIncoming(incoming);
    } catch (e) {
      lastOk.current = false;
      setStatus((x) => ({ ...x, state: 'error', error: api.friendly(e?.message || e) }));
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        setTimeout(syncNow, 500);
      }
    }
  }, [loaded, setters, onIncoming]);

  // triggers: sign-in, data changes (debounced), app foreground, every minute
  useEffect(() => {
    if (session && loaded) syncNow();
  }, [session?.user?.id, loaded]);
  useEffect(() => {
    if (!session || !loaded) return;
    // short wait so a burst of edits goes up together, but the other phone sees it quickly
    const t = setTimeout(syncNow, 800);
    return () => clearTimeout(t);
  }, [data.contacts, data.entries, data.invoices, data.settings]);
  const syncRef = useRef(syncNow);
  syncRef.current = syncNow;
  useEffect(() => {
    if (personal && session && loaded) syncRef.current();
  }, [personal]);
  // instant: the server tells us when the other person changes a shared ledger
  useEffect(() => {
    if (!session || !loaded) return;
    let t = null;
    const stop = api.watchShared(() => {
      clearTimeout(t);
      t = setTimeout(() => syncRef.current(), 250);
    });
    return () => (clearTimeout(t), stop());
  }, [session?.user?.id, loaded]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && syncRef.current());
    const iv = setInterval(() => AppState.currentState === 'active' && syncRef.current(), 30000); // safety net if live updates drop
    return () => (sub.remove(), clearInterval(iv));
  }, []);

  // actions that must hit the server immediately
  const shareContact = async (contact, ownerName, currency) => {
    const L = await api.createLedger(ownerName, currency);
    const info = { id: L.id, role: 'owner', code: L.invite_code, joined: false, otherName: null };
    return info;
  };
  const join = async (code, myName) => {
    const L = await api.joinLedger(code, myName);
    await syncNow();
    return L;
  };
  const stopSharing = async (contact) => {
    if (contact.ledger.role === 'owner') await api.deleteLedger(contact.ledger.id);
    else await api.leaveLedger(contact.ledger.id);
    await syncNow();
  };
  const setEntryStatus = async (entry, newStatus) => {
    await api.updateLedgerEntry(entry.id, { status: newStatus });
  };
  const deleteAccount = async () => {
    await api.deleteAccount();
    metaRef.current = null;
    await AsyncStorage.multiRemove([META_KEY, 'settle:lastsync']).catch(() => {});
    setStatus({ state: 'idle', last: null, error: null });
  };
  // Push everything now and report whether the server holds all of it.
  const flush = async () => {
    const idle = async () => {
      for (let i = 0; i < 80 && running.current; i++) await new Promise((r) => setTimeout(r, 250));
    };
    await idle();
    lastOk.current = false;
    await syncNow();
    await idle();
    const meta = metaRef.current;
    if (!lastOk.current || !meta) return false;
    const d = dataRef.current;
    const { upserts, deletes } = personalRef.current ? diff(snapshot(d), meta.synced) : { upserts: [], deletes: [] };
    const sharedPending = d.entries.some((e) => e.shared?.by === 'me' && (!meta.shared[e.id] || meta.shared[e.id].sig !== sharedSig(e)));
    return !upserts.length && !deletes.length && !sharedPending;
  };

  const signOut = async () => {
    // stop syncing right away, so clearing the phone afterwards can never reach the server
    sessionRef.current = null;
    setSession(null);
    await api.signOut();
    metaRef.current = null;
    await AsyncStorage.multiRemove([META_KEY, 'settle:lastsync']).catch(() => {});
    setStatus({ state: 'idle', last: null, error: null });
  };

  const wrap = (fn) => async (...a) => {
    try {
      return await fn(...a);
    } catch (e) {
      throw new Error(api.friendly(e?.message || e));
    }
  };
  return {
    session,
    status,
    syncNow,
    flush,
    shareContact: wrap(shareContact),
    join: wrap(join),
    stopSharing: wrap(stopSharing),
    setEntryStatus: wrap(setEntryStatus),
    signOut,
    deleteAccount: wrap(deleteAccount),
    sendCode: wrap(api.sendCode),
    verifyCode: wrap(api.verifyCode),
    reviewerSignIn: wrap(api.reviewerSignIn),
  };
}
