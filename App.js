import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { statementHTML, invoiceHTML } from './pdf';
import DateTimePicker from '@react-native-community/datetimepicker';
import {
  isNative,
  exportBackup,
  pickBackup,
  canLock,
  authenticate,
  pickPhoneContact,
  openAndroidDatePicker,
  enableNotifications,
  rescheduleNotifications,
  disableNotifications,
} from './features';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Feather, FontAwesome } from '@expo/vector-icons';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

// ───────────────────────── Theme ─────────────────────────
const C = {
  bg: '#0C0C0E',
  surface: '#18181B',
  surface2: '#222226',
  line: '#2A2A2F',
  text: '#FFFFFF',
  sub: '#9A9AA3',
  faint: '#5C5C66',
  accent: '#AB9FF2',
  onAccent: '#0C0C0E',
  pos: '#1FE08C',
  neg: '#FF4D5E',
  posBg: 'rgba(31,224,140,0.13)',
  negBg: 'rgba(255,77,94,0.13)',
};
const F = {
  r: 'Inter_400Regular',
  m: 'Inter_500Medium',
  s: 'Inter_600SemiBold',
  b: 'Inter_700Bold',
  x: 'Inter_800ExtraBold',
};
const AVATAR = ['#AB9FF2', '#FFB86B', '#5BD1FF', '#FF7AC6', '#7CF5C8', '#FFD95A', '#9DB4FF', '#FF9E80'];

const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CHF', symbol: 'CHF ', name: 'Swiss Franc' },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham' },
  { code: 'SAR', symbol: 'SAR ', name: 'Saudi Riyal' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'PKR', symbol: 'Rs ', name: 'Pakistani Rupee' },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira' },
  { code: 'ZAR', symbol: 'R ', name: 'South African Rand' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', noDecimals: true },
];

// ───────────────────────── Helpers ─────────────────────────
const STORE_KEY = 'settle:v3';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const NUM = { fontVariant: ['tabular-nums'] };

function makeMoney(cur) {
  return (n, sign = false) => {
    const v = Math.abs(n);
    const fixed = cur.noDecimals ? Math.round(v).toString() : v.toFixed(2);
    const [i, d] = fixed.split('.');
    const body = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : '');
    const pre = sign && n < 0 ? '−' : sign && n > 0 ? '+' : '';
    return `${pre}${cur.symbol}${body}`;
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtTime = (ts) => {
  const d = new Date(ts);
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${d.getMinutes().toString().padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const dayKey = (ts) => {
  const d = new Date(ts);
  const today = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};
const fmtShort = (ts) => {
  const k = dayKey(ts);
  if (k === 'Today' || k === 'Yesterday') return `${k}, ${fmtTime(ts)}`;
  return new Date(ts).getFullYear() === new Date().getFullYear() ? `${k.replace(/, \d{4}$/, '')}, ${fmtTime(ts)}` : k;
};
const digits = (p) => (p || '').replace(/[^\d+]/g, '');
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');
const colorFor = (name) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
};
const fmtDay = (ts) => {
  const d = new Date(ts);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};
const DAY = 86400000;

// Statement periods
const PERIODS = [
  { key: '1M', months: 1, label: 'Last month' },
  { key: '3M', months: 3, label: 'Last 3 months' },
  { key: '6M', months: 6, label: 'Last 6 months' },
  { key: '9M', months: 9, label: 'Last 9 months' },
  { key: '1Y', months: 12, label: 'Last 12 months' },
];
function periodStart(months) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setMonth(d.getMonth() - months);
  return d.getTime();
}

// Interest: agreed per contact. Accrues daily on the unpaid balance once the
// start (due) date passes, in whichever direction the debt runs. Payments
// settle accrued interest first, then principal. Optional cap on total interest.
const INTEREST_PERIODS = [
  { key: 'day', label: 'per day', short: 'Day', days: 1 },
  { key: 'week', label: 'per week', short: 'Week', days: 7 },
  { key: 'month', label: 'per month', short: 'Month', days: 365 / 12 },
  { key: 'year', label: 'per year', short: 'Year', days: 365 },
];
const START_OPTIONS = [0, 7, 14, 30, 60, 90];
function computeInterest(list, cfg, now) {
  const per = INTEREST_PERIODS.find((p) => p.key === cfg.period) || INTEREST_PERIODS[2];
  const daily = (Number(cfg.rate) || 0) / 100 / per.days;
  const cap = cfg.cap > 0 ? cfg.cap : Infinity;
  let P = 0;
  let I = 0;
  let counted = 0;
  let accrued = 0;
  const accrueTo = (t) => {
    const elapsed = Math.max(0, Math.floor((t - cfg.startDate) / DAY));
    const n = elapsed - counted;
    if (n <= 0) return;
    counted = elapsed;
    if (Math.abs(P) < 0.005 && Math.abs(I) < 0.005) return;
    const dir = Math.sign(P + I) || Math.sign(P) || 1;
    let add = cfg.compound ? Math.abs(P + I) * (Math.pow(1 + daily, n) - 1) : Math.abs(P) * daily * n;
    add = Math.min(add, cap - accrued);
    if (add <= 0) return;
    accrued += add;
    I += dir * add;
  };
  for (const e of [...list].sort((a, b) => a.date - b.date)) {
    accrueTo(e.date);
    const amt = e.type === 'gave' ? e.amount : -e.amount;
    if (I !== 0 && Math.sign(amt) !== Math.sign(I)) {
      const toInterest = Math.min(Math.abs(amt), Math.abs(I));
      I -= Math.sign(I) * toInterest;
      P += Math.sign(amt) * (Math.abs(amt) - toInterest);
    } else P += amt;
    if (Math.abs(I) < 1e-9) I = 0;
  }
  accrueTo(now);
  const base = cfg.compound ? Math.abs(P + I) : Math.abs(P);
  const capped = accrued >= cap - 0.005;
  return {
    principal: P,
    interest: Math.round(I * 100) / 100,
    total: Math.round((P + I) * 100) / 100,
    accrued,
    capped,
    started: now >= cfg.startDate,
    perDay: capped || now < cfg.startDate ? 0 : base * daily,
    perDayIfStarted: base * daily,
  };
}
const interestLabel = (cfg) => {
  const per = INTEREST_PERIODS.find((p) => p.key === cfg.period) || INTEREST_PERIODS[2];
  return `${Number(cfg.rate)}% ${per.label} · ${cfg.compound ? 'compound' : 'simple'}`;
};

// Invoices
const DUE_OPTIONS = [
  { days: 0, label: 'On receipt' },
  { days: 7, label: '7 days' },
  { days: 14, label: '14 days' },
  { days: 30, label: '30 days' },
];
const invNumber = (n) => `INV-${String(n).padStart(4, '0')}`;
function invoiceTotals(inv) {
  const subtotal = inv.items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.price) || 0), 0);
  const tax = Math.round(subtotal * (Number(inv.taxRate) || 0)) / 100;
  return { subtotal, tax, total: Math.round((subtotal + tax) * 100) / 100 };
}
const dueDate = (inv) => inv.issueDate + inv.dueDays * DAY;
function invoiceStatus(inv) {
  if (inv.status === 'paid') return 'paid';
  const endOfDue = new Date(dueDate(inv));
  endOfDue.setHours(23, 59, 59, 999);
  return Date.now() > endOfDue.getTime() ? 'overdue' : 'unpaid';
}
const STATUS_UI = {
  paid: { label: 'Paid', color: '#1FE08C', bg: 'rgba(31,224,140,0.13)' },
  unpaid: { label: 'Unpaid', color: '#AB9FF2', bg: 'rgba(171,159,242,0.15)' },
  overdue: { label: 'Overdue', color: '#FF4D5E', bg: 'rgba(255,77,94,0.13)' },
};

// PDF: save via the system print dialog ("Save as PDF") or share the file.
const safeName = (s) => s.replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
async function sharePdf(html, filename) {
  const { uri } = await Print.printToFileAsync({ html });
  let out = uri;
  try {
    const src = new File(uri);
    const dest = new File(Paths.cache, filename);
    if (dest.exists) dest.delete();
    src.move(dest);
    out = dest.uri;
  } catch (e) {}
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(out, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: filename });
  } else {
    Alert.alert('PDF ready', 'Sharing is not available on this device.');
  }
}
function pdfActions(html, filename, setBusy) {
  const run = async (fn) => {
    try {
      setBusy && setBusy(true);
      await fn();
    } catch (e) {
      Alert.alert('Could not create PDF', String(e?.message || e));
    } finally {
      setBusy && setBusy(false);
    }
  };
  Alert.alert(filename.replace(/_/g, ' ').replace(/\.pdf$/, ''), 'Save the PDF to your device or share it.', [
    { text: 'Save as PDF', onPress: () => run(() => Print.printAsync({ html })) },
    { text: 'Share PDF', onPress: () => run(() => sharePdf(html, filename)) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

// ───────────────────────── Root ─────────────────────────
export default function App() {
  const [ready] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    ...Feather.font,
    ...FontAwesome.font,
  });
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {ready ? <Main /> : <View style={{ flex: 1, backgroundColor: C.bg }} />}
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [loaded, setLoaded] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [entries, setEntries] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [settings, setSettings] = useState({ currency: 'USD', name: '', email: '', address: '', nextInvoice: 1, lock: false, notify: false, lastBackup: null });
  const [locked, setLocked] = useState(false);

  const [tab, setTab] = useState('home');
  const [openId, setOpenId] = useState(null);
  const [flow, setFlow] = useState(null); // {type:'gave'|'got', contactId|null, fixed?}
  const [contactForm, setContactForm] = useState(null); // {mode, id?, then?}
  const [remind, setRemind] = useState(null); // {contactId|null}
  const [statement, setStatement] = useState(null); // {contactId|null}
  const [invoiceForm, setInvoiceForm] = useState(null); // {contactId|null}
  const [invoiceView, setInvoiceView] = useState(null); // invoice id
  const [interestFor, setInterestFor] = useState(null); // contact id

  const cur = CURRENCIES.find((c) => c.code === settings.currency) || CURRENCIES[0];
  const money = useMemo(() => makeMoney(cur), [cur]);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          setContacts(d.contacts || []);
          setEntries(d.entries || []);
          setInvoices(d.invoices || []);
          setSettings((s) => ({ ...s, ...(d.settings || {}) }));
          if (d.settings?.lock) setLocked(true);
        }
      } catch (e) {}
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(STORE_KEY, JSON.stringify({ contacts, entries, invoices, settings })).catch(() => {});
  }, [contacts, entries, invoices, settings, loaded]);

  const ref = useRef({});
  ref.current = { flow, contactForm, remind, openId, tab, statement, invoiceForm, invoiceView, interestFor };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const s = ref.current;
      if (s.contactForm) return setContactForm(null), true;
      if (s.interestFor) return setInterestFor(null), true;
      if (s.invoiceForm) return setInvoiceForm(null), true;
      if (s.invoiceView) return setInvoiceView(null), true;
      if (s.statement) return setStatement(null), true;
      if (s.flow) return setFlow(null), true;
      if (s.remind) return setRemind(null), true;
      if (s.openId) return setOpenId(null), true;
      if (s.tab !== 'home') return setTab('home'), true;
      return false;
    });
    return () => sub.remove();
  }, []);

  // re-evaluate interest every minute so accruals tick over at midnight
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const stats = useMemo(() => {
    const bal = {};
    const last = {};
    const byContact = {};
    for (const e of entries) {
      bal[e.contactId] = (bal[e.contactId] || 0) + (e.type === 'gave' ? e.amount : -e.amount);
      last[e.contactId] = Math.max(last[e.contactId] || 0, e.date);
      (byContact[e.contactId] = byContact[e.contactId] || []).push(e);
    }
    // balances include accrued interest where an interest agreement is on
    const interest = {};
    for (const c of contacts) {
      if (c.interest?.enabled && Number(c.interest.rate) > 0) {
        const r = computeInterest(byContact[c.id] || [], c.interest, now);
        interest[c.id] = r;
        bal[c.id] = r.total;
      }
    }
    let receive = 0;
    let pay = 0;
    for (const id in bal) bal[id] > 0 ? (receive += bal[id]) : (pay += -bal[id]);
    return { bal, last, receive, pay, interest };
  }, [entries, contacts, now]);

  const byId = useMemo(() => Object.fromEntries(contacts.map((c) => [c.id, c])), [contacts]);
  const sorted = useMemo(
    () => [...contacts].sort((a, b) => (stats.last[b.id] || b.createdAt) - (stats.last[a.id] || a.createdAt)),
    [contacts, stats]
  );

  useEffect(() => {
    if (!loaded || !settings.notify) return;
    const at9 = (ts, addDays = 0) => {
      const d = new Date(ts + addDays * DAY);
      d.setHours(9, 0, 0, 0);
      return d.getTime();
    };
    const items = [];
    for (const inv of invoices) {
      const c = byId[inv.contactId];
      if (!c || inv.status === 'paid') continue;
      const due = dueDate(inv);
      const body = `${c.name} · ${money(invoiceTotals(inv).total)}`;
      if (inv.dueDays > 0) items.push({ date: at9(due, -1), title: `${inv.number} is due tomorrow`, body });
      if (inv.dueDays > 0) items.push({ date: at9(due), title: `${inv.number} is due today`, body });
      items.push({ date: at9(due, 1), title: `${inv.number} is overdue`, body: `${body} · Send a reminder?` });
    }
    for (const c of contacts) {
      if (c.interest?.enabled && c.interest.startDate > Date.now()) {
        items.push({ date: at9(c.interest.startDate), title: `Interest starts today · ${c.name}`, body: interestLabel(c.interest) });
      }
    }
    const t = setTimeout(() => rescheduleNotifications(items).catch(() => {}), 800);
    return () => clearTimeout(t);
  }, [loaded, settings.notify, invoices, contacts, byId, money]);

  // actions
  const saveContact = (name, phone) => {
    if (contactForm?.mode === 'edit') {
      setContacts((cs) => cs.map((c) => (c.id === contactForm.id ? { ...c, name, phone } : c)));
    } else {
      const c = { id: uid(), name, phone, createdAt: Date.now() };
      setContacts((cs) => [c, ...cs]);
      if (contactForm?.then === 'flow') setFlow((f) => ({ ...f, contactId: c.id }));
      else if (contactForm?.then === 'invoice') setInvoiceForm({ contactId: c.id });
      else setOpenId(c.id);
    }
    setContactForm(null);
  };
  const saveEntry = (contactId, type, amount, note, date, editId) => {
    if (editId) setEntries((es) => es.map((e) => (e.id === editId ? { ...e, type, amount, note, date } : e)));
    else setEntries((es) => [...es, { id: uid(), contactId, type, amount, note, date }]);
    setFlow(null);
  };
  const deleteEntryFromFlow = (id) =>
    Alert.alert('Delete transaction?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => (setEntries((es) => es.filter((e) => e.id !== id)), setFlow(null)) },
    ]);

  // ── App lock: on launch and after 60s in the background
  const bgAt = useRef(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') bgAt.current = Date.now();
      if (st === 'active' && settingsRef.current.lock && bgAt.current && Date.now() - bgAt.current > 60000) setLocked(true);
    });
    return () => sub.remove();
  }, []);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const toggleLock = async (on) => {
    if (!on) {
      if (await authenticate('Confirm to turn off app lock')) setSettings((s) => ({ ...s, lock: false }));
      return;
    }
    if (!(await canLock())) {
      return Alert.alert('Set up a screen lock first', 'Add a fingerprint, face unlock or PIN in your phone settings, then turn on app lock.');
    }
    if (await authenticate('Confirm to turn on app lock')) setSettings((s) => ({ ...s, lock: true }));
  };

  // ── Backup & restore
  const backup = async () => {
    try {
      await exportBackup({ contacts, entries, invoices, settings: { ...settings, lock: false } });
      setSettings((s) => ({ ...s, lastBackup: Date.now() }));
    } catch (e) {
      Alert.alert('Backup failed', String(e?.message || e));
    }
  };
  const restore = async () => {
    try {
      const d = await pickBackup();
      if (!d) return;
      Alert.alert(
        'Restore this backup?',
        `${d.contacts.length} contacts, ${d.entries.length} transactions and ${d.invoices.length} invoices${
          d.exportedAt ? ` from ${fmtDay(d.exportedAt)}` : ''
        }.\n\nThis replaces everything currently in the app.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: () => {
              setContacts(d.contacts);
              setEntries(d.entries);
              setInvoices(d.invoices);
              setSettings((s) => ({ ...s, ...d.settings, lock: s.lock, notify: s.notify }));
              setOpenId(null);
              Alert.alert('Restored', 'Your data has been restored from the backup.');
            },
          },
        ]
      );
    } catch (e) {
      Alert.alert('Could not restore', String(e?.message || e));
    }
  };

  // ── Notifications
  const toggleNotify = async (on) => {
    if (!on) {
      setSettings((s) => ({ ...s, notify: false }));
      disableNotifications().catch(() => {});
      return;
    }
    const ok = await enableNotifications().catch(() => false);
    if (ok) setSettings((s) => ({ ...s, notify: true }));
    else Alert.alert('Notifications are off', 'Allow notifications for Settle in your phone settings to get reminders.');
  };
  const deleteEntry = (id) =>
    Alert.alert('Delete transaction?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => setEntries((es) => es.filter((e) => e.id !== id)) },
    ]);
  const deleteContact = (id) =>
    Alert.alert('Delete contact?', 'Their full history will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setOpenId(null);
          setContacts((cs) => cs.filter((c) => c.id !== id));
          setEntries((es) => es.filter((e) => e.contactId !== id));
          setInvoices((iv) => iv.filter((i) => i.contactId !== id));
        },
      },
    ]);
  const eraseAll = () =>
    Alert.alert('Erase all data?', 'Every contact, transaction and invoice on this device will be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Erase',
        style: 'destructive',
        onPress: () => (setContacts([]), setEntries([]), setInvoices([]), setSettings((s) => ({ ...s, nextInvoice: 1 }))),
      },
    ]);

  // invoices
  const createInvoice = (draft) => {
    const id = uid();
    const number = invNumber(settings.nextInvoice || 1);
    const inv = { ...draft, id, number, issueDate: Date.now(), status: 'unpaid' };
    const { total } = invoiceTotals(inv);
    if (inv.addToBalance && total > 0) {
      const entryId = uid();
      inv.entryId = entryId;
      setEntries((es) => [...es, { id: entryId, contactId: inv.contactId, type: 'gave', amount: total, note: `Invoice ${number}`, date: inv.issueDate, invoiceId: id }]);
    }
    setInvoices((iv) => [inv, ...iv]);
    setSettings((s) => ({ ...s, nextInvoice: (s.nextInvoice || 1) + 1 }));
    setInvoiceForm(null);
    setInvoiceView(id);
  };
  const toggleInvoicePaid = (inv) => {
    if (inv.status === 'paid') {
      if (inv.paidEntryId) setEntries((es) => es.filter((e) => e.id !== inv.paidEntryId));
      setInvoices((iv) => iv.map((i) => (i.id === inv.id ? { ...i, status: 'unpaid', paidDate: null, paidEntryId: null } : i)));
    } else {
      let paidEntryId = null;
      if (inv.addToBalance) {
        paidEntryId = uid();
        const { total } = invoiceTotals(inv);
        setEntries((es) => [...es, { id: paidEntryId, contactId: inv.contactId, type: 'got', amount: total, note: `Payment · ${inv.number}`, date: Date.now(), invoiceId: inv.id }]);
      }
      setInvoices((iv) => iv.map((i) => (i.id === inv.id ? { ...i, status: 'paid', paidDate: Date.now(), paidEntryId } : i)));
    }
  };
  const deleteInvoice = (inv) =>
    Alert.alert(`Delete ${inv.number}?`, inv.addToBalance ? 'Its transactions will also be removed from the balance.' : 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setInvoiceView(null);
          setEntries((es) => es.filter((e) => e.id !== inv.entryId && e.id !== inv.paidEntryId));
          setInvoices((iv) => iv.filter((i) => i.id !== inv.id));
        },
      },
    ]);
  const saveInterest = (id, cfg) => {
    setContacts((cs) => cs.map((c) => (c.id === id ? { ...c, interest: cfg } : c)));
    setInterestFor(null);
  };
  const business = { name: settings.name.trim(), email: (settings.email || '').trim(), address: (settings.address || '').trim() };

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const open = byId[openId];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {open ? (
        <ContactScreen
          insets={insets}
          money={money}
          contact={open}
          balance={stats.bal[open.id] || 0}
          entries={entries.filter((e) => e.contactId === open.id)}
          onBack={() => setOpenId(null)}
          onEdit={() => setContactForm({ mode: 'edit', id: open.id })}
          onDelete={() => deleteContact(open.id)}
          onDeleteEntry={deleteEntry}
          onEditEntry={(e) => setFlow({ type: e.type, contactId: e.contactId, fixed: true, editId: e.id })}
          onFlow={(type) => setFlow({ type, contactId: open.id, fixed: true })}
          onRemind={() => setRemind({ contactId: open.id })}
          onStatement={() => setStatement({ contactId: open.id })}
          onInvoice={() => setInvoiceForm({ contactId: open.id })}
          interest={stats.interest[open.id]}
          onInterest={() => setInterestFor(open.id)}
        />
      ) : (
        <>
          <View style={{ flex: 1 }}>
            {tab === 'home' && (
              <HomeTab
                insets={insets}
                money={money}
                stats={stats}
                contacts={sorted}
                profile={settings.name}
                onOpen={setOpenId}
                onFlow={(type) => setFlow({ type, contactId: null })}
                onAddContact={() => setContactForm({ mode: 'add' })}
                onRemind={() => setRemind({ contactId: null })}
                onSettings={() => setTab('settings')}
              />
            )}
            {tab === 'activity' && (
              <ActivityTab
                insets={insets}
                money={money}
                entries={entries}
                byId={byId}
                onOpen={setOpenId}
                onEditEntry={(e) => setFlow({ type: e.type, contactId: e.contactId, fixed: true, editId: e.id })}
                onDeleteEntry={deleteEntry}
                onStatement={() => setStatement({ contactId: null })}
              />
            )}
            {tab === 'invoices' && (
              <InvoicesTab
                insets={insets}
                money={money}
                invoices={invoices}
                byId={byId}
                onNew={() => setInvoiceForm({ contactId: null })}
                onOpen={setInvoiceView}
              />
            )}
            {tab === 'settings' && (
              <SettingsTab
                insets={insets}
                settings={settings}
                onChange={(p) => setSettings((s) => ({ ...s, ...p }))}
                counts={{ contacts: contacts.length, entries: entries.length, invoices: invoices.length }}
                onErase={eraseAll}
                onBackup={backup}
                onRestore={restore}
                onToggleLock={toggleLock}
                onToggleNotify={toggleNotify}
              />
            )}
          </View>
          <TabBar insets={insets} tab={tab} setTab={setTab} />
        </>
      )}

      <EntryFlow
        flow={flow}
        insets={insets}
        cur={cur}
        money={money}
        contacts={sorted}
        stats={stats}
        byId={byId}
        onClose={() => setFlow(null)}
        onPick={(contactId) => setFlow((f) => ({ ...f, contactId }))}
        onNewContact={() => setContactForm({ mode: 'add', then: 'flow' })}
        editing={flow?.editId ? entries.find((e) => e.id === flow.editId) : null}
        onSave={saveEntry}
        onDelete={deleteEntryFromFlow}
      />
      <InterestSheet
        contact={byId[interestFor]}
        cur={cur}
        money={money}
        principal={interestFor ? entries.filter((e) => e.contactId === interestFor).reduce((a, e) => a + (e.type === 'gave' ? e.amount : -e.amount), 0) : 0}
        onClose={() => setInterestFor(null)}
        onSave={(cfg) => saveInterest(interestFor, cfg)}
      />
      <StatementScreen
        state={statement}
        insets={insets}
        money={money}
        interest={stats.interest}
        entries={entries}
        byId={byId}
        business={business}
        onClose={() => setStatement(null)}
      />
      <InvoiceForm
        state={invoiceForm}
        insets={insets}
        cur={cur}
        money={money}
        contacts={sorted}
        byId={byId}
        nextNumber={invNumber(settings.nextInvoice || 1)}
        onPick={(contactId) => setInvoiceForm({ contactId })}
        onNewContact={() => setContactForm({ mode: 'add', then: 'invoice' })}
        onClose={() => setInvoiceForm(null)}
        onCreate={createInvoice}
      />
      <InvoiceView
        invoice={invoices.find((i) => i.id === invoiceView)}
        insets={insets}
        money={money}
        byId={byId}
        business={business}
        onClose={() => setInvoiceView(null)}
        onTogglePaid={toggleInvoicePaid}
        onDelete={deleteInvoice}
      />
      <ContactForm
        visible={!!contactForm}
        initial={contactForm?.mode === 'edit' ? byId[contactForm.id] : null}
        onCancel={() => setContactForm(null)}
        onSave={saveContact}
      />
      <RemindSheet
        state={remind}
        money={money}
        profile={settings.name}
        debtors={sorted.filter((c) => (stats.bal[c.id] || 0) > 0)}
        stats={stats}
        byId={byId}
        onPick={(contactId) => setRemind({ contactId })}
        onClose={() => setRemind(null)}
      />
      {locked && settings.lock && <LockScreen insets={insets} onUnlock={() => setLocked(false)} />}
    </View>
  );
}

// ───────────────────────── Shared UI ─────────────────────────
function Avatar({ name, size = 44 }) {
  const bg = colorFor(name);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: F.b, color: C.onAccent, fontSize: size * 0.36 }}>{initials(name)}</Text>
    </View>
  );
}

function ActionButton({ icon, label, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.action, pressed && { transform: [{ scale: 0.96 }], backgroundColor: C.surface2 }]}>
      <Feather name={icon} size={22} color={C.accent} />
      <Text style={s.actionLabel}>{label}</Text>
    </Pressable>
  );
}

function WideButton({ icon, label, onPress, active }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.wide, active && s.wideOn, pressed && { backgroundColor: C.surface2, transform: [{ scale: 0.98 }] }]}>
      <Feather name={icon} size={17} color={C.accent} />
      <Text style={s.wideTxt}>{label}</Text>
    </Pressable>
  );
}

function Segmented({ options, value, onChange }) {
  return (
    <View style={s.seg}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} style={[s.segItem, on && s.segOn]}>
            <Text style={[s.segTxt, on && { color: C.onAccent }]}>{o.short || o.key}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function StatusPill({ status }) {
  const u = STATUS_UI[status];
  return (
    <View style={[s.pill, { marginTop: 0, backgroundColor: u.bg }]}>
      <Text style={[s.pillTxt, { color: u.color }]}>{u.label}</Text>
    </View>
  );
}

function IconBtn({ icon, onPress, size = 20 }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={({ pressed }) => [s.iconBtn, pressed && { backgroundColor: C.surface2 }]}>
      <Feather name={icon} size={size} color={C.text} />
    </Pressable>
  );
}

function Pill({ text, positive }) {
  return (
    <View style={[s.pill, { backgroundColor: positive ? C.posBg : C.negBg }]}>
      <Text style={[s.pillTxt, { color: positive ? C.pos : C.neg }]}>{text}</Text>
    </View>
  );
}

function TabBar({ insets, tab, setTab }) {
  const items = [
    ['home', 'grid'],
    ['activity', 'activity'],
    ['invoices', 'file-text'],
    ['settings', 'settings'],
  ];
  return (
    <View style={[s.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {items.map(([key, icon]) => (
        <Pressable key={key} onPress={() => setTab(key)} style={s.tabItem} hitSlop={6}>
          <Feather name={icon} size={23} color={tab === key ? C.accent : C.faint} />
          <View style={[s.tabDot, { opacity: tab === key ? 1 : 0 }]} />
        </Pressable>
      ))}
    </View>
  );
}

// ───────────────────────── Home ─────────────────────────
function HomeTab({ insets, money, stats, contacts, profile, onOpen, onFlow, onAddContact, onRemind, onSettings }) {
  const [filter, setFilter] = useState('all');
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const net = stats.receive - stats.pay;

  const list = contacts.filter((c) => {
    const b = stats.bal[c.id] || 0;
    if (filter === 'owe' && !(b > 0)) return false;
    if (filter === 'owed' && !(b < 0)) return false;
    const qq = q.trim().toLowerCase();
    return !qq || c.name.toLowerCase().includes(qq);
  });

  const header = (
    <View>
      <View style={[s.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={onSettings} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={s.profileDot}>
            <Text style={s.profileDotTxt}>{((profile || '').trim()[0] || 'S').toUpperCase()}</Text>
          </View>
          <Text style={s.profileName} numberOfLines={1}>
            {profile.trim() || 'My Ledger'}
          </Text>
        </Pressable>
        <IconBtn icon={searching ? 'x' : 'search'} onPress={() => (setSearching(!searching), setQ(''))} />
      </View>

      {searching && (
        <View style={s.searchBox}>
          <Feather name="search" size={17} color={C.faint} />
          <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Search contacts" placeholderTextColor={C.faint} style={s.searchInput} />
        </View>
      )}

      <View style={s.balanceWrap}>
        <Text style={s.balanceLabel}>Net balance</Text>
        <Text style={[s.balance, NUM]} numberOfLines={1} adjustsFontSizeToFit>
          {money(net, net < 0)}
        </Text>
        <View style={s.balanceRow}>
          <Text style={[s.balanceSub, NUM, { color: stats.receive ? C.pos : C.sub }]}>{money(stats.receive, true)}</Text>
          <Text style={s.balanceSubMuted}> to receive</Text>
          <Text style={s.dotSep}>  ·  </Text>
          <Text style={[s.balanceSub, NUM, { color: stats.pay ? C.neg : C.sub }]}>{money(-stats.pay, true)}</Text>
          <Text style={s.balanceSubMuted}> to pay</Text>
        </View>
      </View>

      <View style={s.actionsRow}>
        <ActionButton icon="arrow-up-right" label="Gave" onPress={() => onFlow('gave')} />
        <ActionButton icon="arrow-down-left" label="Received" onPress={() => onFlow('got')} />
        <ActionButton icon="bell" label="Remind" onPress={onRemind} />
        <ActionButton icon="user-plus" label="Contact" onPress={onAddContact} />
      </View>

      <View style={s.filters}>
        {[
          ['all', 'All'],
          ['owe', 'Owes you'],
          ['owed', 'You owe'],
        ].map(([k, label]) => (
          <Pressable key={k} onPress={() => setFilter(k)} style={[s.filter, filter === k && s.filterOn]}>
            <Text style={[s.filterTxt, filter === k && { color: C.onAccent }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <FlatList
      data={list}
      keyExtractor={(c) => c.id}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: 24 }}
      ListEmptyComponent={
        contacts.length === 0 ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Feather name="users" size={26} color={C.accent} />
            </View>
            <Text style={s.emptyTitle}>No contacts yet</Text>
            <Text style={s.emptyHint}>Add someone you lend to or borrow from.{'\n'}Settle tracks every balance.</Text>
            <Pressable onPress={onAddContact} style={({ pressed }) => [s.primary, { marginTop: 22, paddingHorizontal: 28 }, pressed && { opacity: 0.85 }]}>
              <Text style={s.primaryTxt}>Add contact</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={s.noMatch}>Nothing here.</Text>
        )
      }
      renderItem={({ item }) => {
        const b = stats.bal[item.id] || 0;
        const last = stats.last[item.id];
        return (
          <Pressable onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
            <Avatar name={item.name} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={s.rowTitle} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={s.rowSub}>{last ? fmtShort(last) : 'No activity'}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[s.rowAmt, NUM]}>{money(b)}</Text>
              <Text style={[s.rowDelta, { color: b > 0 ? C.pos : b < 0 ? C.neg : C.faint }]}>
                {b > 0 ? 'Owes you' : b < 0 ? 'You owe' : 'Settled'}
              </Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

// ───────────────────────── Activity ─────────────────────────
function ActivityTab({ insets, money, entries, byId, onOpen, onEditEntry, onDeleteEntry, onStatement }) {
  const sections = useMemo(() => {
    const groups = {};
    const order = [];
    for (const e of [...entries].sort((a, b) => b.date - a.date)) {
      if (!byId[e.contactId]) continue;
      const k = dayKey(e.date);
      if (!groups[k]) (groups[k] = []), order.push(k);
      groups[k].push(e);
    }
    return order.map((k) => ({ title: k, data: groups[k] }));
  }, [entries, byId]);

  return (
    <SectionList
      sections={sections}
      keyExtractor={(e) => e.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingBottom: 24 }}
      ListHeaderComponent={
        <View>
          <View style={[s.pageHead, { paddingTop: insets.top + 14 }]}>
            <Text style={[s.pageTitle, { paddingHorizontal: 0, marginBottom: 0 }]}>Activity</Text>
            <Pressable onPress={onStatement} style={({ pressed }) => [s.chipBtn, pressed && { opacity: 0.8 }]}>
              <Feather name="file-text" size={15} color={C.onAccent} />
              <Text style={s.chipBtnTxt}>Statement</Text>
            </Pressable>
          </View>
        </View>
      }
      ListEmptyComponent={
        <View style={s.empty}>
          <View style={s.emptyIcon}>
            <Feather name="activity" size={26} color={C.accent} />
          </View>
          <Text style={s.emptyTitle}>No activity yet</Text>
          <Text style={s.emptyHint}>Your transactions will appear here.</Text>
        </View>
      }
      renderSectionHeader={({ section }) => <Text style={s.sectionHead}>{section.title}</Text>}
      renderItem={({ item }) => {
        const c = byId[item.contactId];
        return (
          <TxRow
            item={item}
            money={money}
            title={`${item.type === 'gave' ? 'Gave to' : 'Received from'} ${c.name.split(' ')[0]}`}
            onPress={() => onEditEntry(item)}
            onLongPress={() => onDeleteEntry(item.id)}
          />
        );
      }}
    />
  );
}

function TxRow({ item, money, title, sub, extra, onPress, onLongPress }) {
  const gave = item.type === 'gave';
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
      <View style={[s.txIcon, { backgroundColor: gave ? C.negBg : C.posBg }]}>
        <Feather name={gave ? 'arrow-up-right' : 'arrow-down-left'} size={20} color={gave ? C.neg : C.pos} />
      </View>
      <View style={{ flex: 1, marginLeft: 14 }}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={s.rowSub} numberOfLines={1}>
          {sub || item.note || fmtTime(item.date)}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', marginLeft: 10 }}>
        <Text style={[s.txAmt, NUM, { color: gave ? C.neg : C.pos }]}>
          {gave ? '−' : '+'}
          {money(item.amount)}
        </Text>
        {!!extra && <Text style={[s.rowSub, NUM]}>{extra}</Text>}
      </View>
    </Pressable>
  );
}

// ───────────────────────── Settings ─────────────────────────
function SettingsTab({ insets, settings, onChange, counts, onErase, onBackup, onRestore, onToggleLock, onToggleNotify }) {
  const sw = { trackColor: { true: C.accent, false: C.surface2 }, thumbColor: '#fff' };
  const [curOpen, setCurOpen] = useState(false);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
      <Text style={[s.pageTitle, { paddingTop: insets.top + 14 }]}>Settings</Text>

      <Text style={s.groupLabel}>PROFILE</Text>
      <View style={s.group}>
        <View style={s.groupRow}>
          <Feather name="user" size={18} color={C.sub} />
          <TextInput
            value={settings.name}
            onChangeText={(v) => onChange({ name: v })}
            placeholder="Your name or business"
            placeholderTextColor={C.faint}
            style={s.groupInput}
          />
        </View>
        <View style={[s.groupRow, s.groupDivider]}>
          <Feather name="mail" size={18} color={C.sub} />
          <TextInput
            value={settings.email}
            onChangeText={(v) => onChange({ email: v })}
            placeholder="Email (shown on invoices)"
            placeholderTextColor={C.faint}
            keyboardType="email-address"
            autoCapitalize="none"
            style={s.groupInput}
          />
        </View>
        <View style={[s.groupRow, s.groupDivider]}>
          <Feather name="map-pin" size={18} color={C.sub} />
          <TextInput
            value={settings.address}
            onChangeText={(v) => onChange({ address: v })}
            placeholder="Address (shown on invoices)"
            placeholderTextColor={C.faint}
            style={s.groupInput}
          />
        </View>
      </View>
      <Text style={s.groupHint}>Used in reminders, statements and invoices.</Text>

      <Text style={s.groupLabel}>CURRENCY</Text>
      <View style={s.group}>
        <Pressable onPress={() => setCurOpen(true)} style={({ pressed }) => [s.groupRow, pressed && { backgroundColor: C.surface2 }]}>
          <Text style={s.curSym}>{(CURRENCIES.find((c) => c.code === settings.currency) || CURRENCIES[0]).symbol.trim()}</Text>
          <Text style={s.groupText}>{(CURRENCIES.find((c) => c.code === settings.currency) || CURRENCIES[0]).name}</Text>
          <Text style={s.curCode}>{settings.currency}</Text>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
      </View>
      <Sheet visible={curOpen} onClose={() => setCurOpen(false)}>
        <Text style={s.sheetTitle}>Currency</Text>
        <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
          {CURRENCIES.map((c) => {
            const on = c.code === settings.currency;
            return (
              <Pressable
                key={c.code}
                onPress={() => (onChange({ currency: c.code }), setCurOpen(false))}
                style={({ pressed }) => [s.sheetRow, { paddingVertical: 13 }, pressed && { backgroundColor: C.surface2 }]}
              >
                <Text style={s.curSym}>{c.symbol.trim()}</Text>
                <Text style={s.groupText}>{c.name}</Text>
                {on ? <Feather name="check" size={18} color={C.accent} /> : <Text style={s.curCode}>{c.code}</Text>}
              </Pressable>
            );
          })}
        </ScrollView>
      </Sheet>

      <Text style={s.groupLabel}>SECURITY & ALERTS</Text>
      <View style={s.group}>
        <View style={s.groupRow}>
          <Feather name="lock" size={18} color={C.sub} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>App lock</Text>
            <Text style={s.groupSub}>Fingerprint, face or phone PIN</Text>
          </View>
          <Switch value={!!settings.lock} onValueChange={onToggleLock} {...sw} />
        </View>
        <View style={[s.groupRow, s.groupDivider]}>
          <Feather name="bell" size={18} color={C.sub} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Reminders</Text>
            <Text style={s.groupSub}>Invoices due & overdue, interest starting</Text>
          </View>
          <Switch value={!!settings.notify} onValueChange={onToggleNotify} {...sw} />
        </View>
      </View>

      <Text style={s.groupLabel}>BACKUP</Text>
      <View style={s.group}>
        <Pressable onPress={onBackup} style={({ pressed }) => [s.groupRow, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="upload-cloud" size={18} color={C.accent} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Back up now</Text>
            <Text style={[s.groupSub, !settings.lastBackup && counts.entries > 0 && { color: C.neg }]}>
              {settings.lastBackup ? `Last backup ${fmtShort(settings.lastBackup)}` : counts.entries > 0 ? 'Never backed up' : 'Save a backup file to Drive, email or Files'}
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
        <Pressable onPress={onRestore} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="download-cloud" size={18} color={C.sub} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Restore from backup</Text>
            <Text style={s.groupSub}>Choose a Settle backup file</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
      </View>
      <Text style={s.groupHint}>Your data lives only on this phone. Back up regularly and keep the file somewhere safe, like Google Drive.</Text>

      <Text style={s.groupLabel}>DATA</Text>
      <View style={s.group}>
        <View style={[s.groupRow, s.groupDivider]}>
          <Feather name="database" size={18} color={C.sub} />
          <Text style={s.groupText}>
            {counts.contacts} contacts · {counts.entries} transactions · {counts.invoices} invoices
          </Text>
        </View>
        <Pressable onPress={onErase} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="trash-2" size={18} color={C.neg} />
          <Text style={[s.groupText, { color: C.neg }]}>Erase all data</Text>
        </Pressable>
      </View>

      <Text style={s.version}>Settle · Version 1.0.0</Text>
    </ScrollView>
  );
}

// ───────────────────────── Contact ─────────────────────────
function ContactScreen({ insets, money, contact, balance, entries, onBack, onEdit, onDelete, onDeleteEntry, onEditEntry, onFlow, onRemind, onStatement, onInvoice, interest, onInterest }) {
  const rows = useMemo(() => {
    let run = 0;
    return [...entries]
      .sort((a, b) => a.date - b.date)
      .map((e) => ((run += e.type === 'gave' ? e.amount : -e.amount), { ...e, run }))
      .reverse();
  }, [entries]);
  const phone = digits(contact.phone);
  const first = contact.name.split(' ')[0];

  const more = () =>
    Alert.alert(contact.name, undefined, [
      { text: 'Edit contact', onPress: onEdit },
      { text: 'Delete contact', style: 'destructive', onPress: onDelete },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const header = (
    <View>
      <View style={[s.topBar, { paddingTop: insets.top + 8 }]}>
        <IconBtn icon="chevron-left" size={24} onPress={onBack} />
        <Text style={s.topTitle} numberOfLines={1}>
          {contact.name}
        </Text>
        <View style={{ flexDirection: 'row' }}>
          <IconBtn
            icon="phone"
            size={18}
            onPress={() => (phone ? Linking.openURL(`tel:${phone}`).catch(() => {}) : Alert.alert('No phone number', 'Edit this contact to add one.'))}
          />
          <IconBtn icon="more-horizontal" onPress={more} />
        </View>
      </View>

      <View style={[s.balanceWrap, { paddingTop: 18 }]}>
        <Avatar name={contact.name} size={64} />
        <Text style={[s.balance, NUM, { marginTop: 16 }]} numberOfLines={1} adjustsFontSizeToFit>
          {money(balance)}
        </Text>
        {balance === 0 ? (
          <View style={[s.pill, { backgroundColor: C.surface2 }]}>
            <Text style={[s.pillTxt, { color: C.sub }]}>All settled</Text>
          </View>
        ) : (
          <Pill positive={balance > 0} text={balance > 0 ? `${first} owes you` : `You owe ${first}`} />
        )}
      </View>

      <View style={s.actionsRow}>
        <ActionButton icon="arrow-up-right" label="Gave" onPress={() => onFlow('gave')} />
        <ActionButton icon="arrow-down-left" label="Received" onPress={() => onFlow('got')} />
        <ActionButton icon="bell" label="Remind" onPress={onRemind} />
      </View>
      <View style={[s.actionsRow, { marginTop: 10 }]}>
        <WideButton icon="file-text" label="Statement" onPress={onStatement} />
        <WideButton icon="file-plus" label="Invoice" onPress={onInvoice} />
        <WideButton icon="percent" label="Interest" onPress={onInterest} active={!!interest} />
      </View>

      {!!interest && <InterestCard cfg={contact.interest} r={interest} money={money} onPress={onInterest} />}

      <Text style={s.sectionHead}>Activity</Text>
    </View>
  );

  return (
    <FlatList
      data={rows}
      keyExtractor={(e) => e.id}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}
      ListEmptyComponent={<Text style={s.noMatch}>No transactions yet.</Text>}
      ListFooterComponent={rows.length ? <Text style={s.footHint}>Tap a transaction to edit · hold to delete</Text> : null}
      renderItem={({ item }) => (
        <TxRow
          item={item}
          money={money}
          title={item.note || (item.type === 'gave' ? 'Gave' : 'Received')}
          sub={fmtShort(item.date)}
          extra={`Bal. ${money(item.run, item.run < 0)}`}
          onPress={() => onEditEntry(item)}
          onLongPress={() => onDeleteEntry(item.id)}
        />
      )}
    />
  );
}

// ───────────────────────── Entry flow (wallet-style send screen) ─────────────────────────
function EntryFlow({ flow, insets, cur, money, contacts, stats, byId, editing, onClose, onPick, onNewContact, onSave, onDelete }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [q, setQ] = useState('');
  const [date, setDate] = useState(Date.now());
  const [type, setType] = useState('gave');
  const [iosPicker, setIosPicker] = useState(false);
  const active = !!flow;
  useEffect(() => {
    if (!active) return;
    setQ('');
    setIosPicker(false);
    if (editing) {
      setAmount(String(editing.amount));
      setNote(editing.note || '');
      setDate(editing.date);
      setType(editing.type);
    } else {
      setAmount('');
      setNote('');
      setDate(Date.now());
      setType(flow.type);
    }
  }, [active, flow?.type, flow?.editId]);

  if (!flow) return null;
  const gave = type === 'gave';
  const isToday = new Date(date).toDateString() === new Date().toDateString();
  const isYesterday = new Date(date).toDateString() === new Date(Date.now() - DAY).toDateString();
  // keep the current time of day when moving an entry to another date
  const withTime = (dayTs) => {
    const d = new Date(dayTs);
    const n = new Date();
    if (d.toDateString() === n.toDateString()) return n.getTime();
    d.setHours(12, 0, 0, 0);
    return d.getTime();
  };
  const pickDate = () => {
    if (Platform.OS === 'android') openAndroidDatePicker(date, (ts) => setDate(withTime(ts)));
    else if (Platform.OS === 'ios') setIosPicker(true);
  };
  const contact = flow.contactId ? byId[flow.contactId] : null;
  const color = gave ? C.neg : C.pos;

  const press = (k) => {
    setAmount((a) => {
      if (k === 'del') return a.slice(0, -1);
      if (k === '.') return cur.noDecimals || a.includes('.') ? a : (a || '0') + '.';
      if (a.includes('.') && a.split('.')[1].length >= 2) return a;
      if (a.replace('.', '').length >= 9) return a;
      if (a === '0') return k;
      return a + k;
    });
  };
  const value = parseFloat(amount || '0');
  const display = amount
    ? (() => {
        const [i, d] = amount.split('.');
        return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d !== undefined ? '.' + d : '');
      })()
    : '0';

  const filtered = contacts.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }}>
        <View style={s.topBar}>
          {contact && !flow.fixed ? <IconBtn icon="chevron-left" size={24} onPress={() => onPick(null)} /> : <View style={{ width: 40 }} />}
          <Text style={s.topTitle}>{editing ? 'Edit transaction' : gave ? 'You Gave' : 'You Received'}</Text>
          <IconBtn icon="x" onPress={onClose} />
        </View>

        {!contact ? (
          <View style={{ flex: 1 }}>
            <View style={[s.searchBox, { marginTop: 14 }]}>
              <Feather name="search" size={17} color={C.faint} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder={gave ? 'Who did you give to?' : 'Who paid you?'}
                placeholderTextColor={C.faint}
                style={s.searchInput}
              />
            </View>
            <FlatList
              data={filtered}
              keyExtractor={(c) => c.id}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingTop: 8 }}
              ListHeaderComponent={
                <Pressable onPress={onNewContact} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
                  <View style={[s.txIcon, { backgroundColor: 'rgba(171,159,242,0.15)' }]}>
                    <Feather name="plus" size={20} color={C.accent} />
                  </View>
                  <Text style={[s.rowTitle, { marginLeft: 14, color: C.accent }]}>New contact</Text>
                </Pressable>
              }
              renderItem={({ item }) => {
                const b = stats.bal[item.id] || 0;
                return (
                  <Pressable onPress={() => onPick(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
                    <Avatar name={item.name} />
                    <Text style={[s.rowTitle, { flex: 1, marginLeft: 14 }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={[s.rowSub, NUM, { color: b > 0 ? C.pos : b < 0 ? C.neg : C.faint }]}>{money(b)}</Text>
                  </Pressable>
                );
              }}
            />
          </View>
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {editing && (
              <View style={{ paddingHorizontal: 60, marginTop: 10 }}>
                <Segmented
                  options={[
                    { key: 'gave', short: 'Gave' },
                    { key: 'got', short: 'Received' },
                  ]}
                  value={type}
                  onChange={setType}
                />
              </View>
            )}
            <View style={s.toChip}>
              <Avatar name={contact.name} size={26} />
              <Text style={s.toChipTxt} numberOfLines={1}>
                {gave ? 'to' : 'from'} {contact.name}
              </Text>
            </View>

            <View style={s.amountArea}>
              <Text style={[s.amountBig, NUM, { color: amount ? C.text : C.faint }]} numberOfLines={1} adjustsFontSizeToFit>
                <Text style={{ color: amount ? color : C.faint }}>{cur.symbol.trim()}</Text>
                {display}
              </Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Add a note"
                placeholderTextColor={C.faint}
                style={s.noteInput}
                textAlign="center"
                maxLength={60}
              />
              <View style={s.dateRow}>
                <Pressable onPress={() => setDate(withTime(Date.now()))} style={[s.dateChip, isToday && s.dateChipOn]}>
                  <Text style={[s.dateChipTxt, isToday && { color: C.onAccent }]}>Today</Text>
                </Pressable>
                <Pressable onPress={() => setDate(withTime(Date.now() - DAY))} style={[s.dateChip, isYesterday && s.dateChipOn]}>
                  <Text style={[s.dateChipTxt, isYesterday && { color: C.onAccent }]}>Yesterday</Text>
                </Pressable>
                <Pressable onPress={pickDate} style={[s.dateChip, !isToday && !isYesterday && s.dateChipOn]}>
                  <Feather name="calendar" size={13} color={!isToday && !isYesterday ? C.onAccent : C.sub} />
                  <Text style={[s.dateChipTxt, !isToday && !isYesterday && { color: C.onAccent }]}>
                    {!isToday && !isYesterday ? fmtDay(date) : 'Pick date'}
                  </Text>
                </Pressable>
              </View>
              {iosPicker && (
                <DateTimePicker
                  value={new Date(date)}
                  mode="date"
                  display="inline"
                  maximumDate={new Date()}
                  themeVariant="dark"
                  onChange={(e, d) => {
                    if (d) setDate(withTime(d.getTime()));
                    setIosPicker(false);
                  }}
                />
              )}
            </View>

            <View style={s.keypad}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', cur.noDecimals ? '' : '.', '0', 'del'].map((k, i) => (
                <Pressable
                  key={i}
                  disabled={!k}
                  onPress={() => press(k)}
                  onLongPress={() => k === 'del' && setAmount('')}
                  style={({ pressed }) => [s.key, pressed && !!k && { backgroundColor: C.surface }]}
                >
                  {k === 'del' ? <Feather name="delete" size={24} color={C.text} /> : <Text style={s.keyTxt}>{k}</Text>}
                </Pressable>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 20 }}>
              {editing && (
                <Pressable onPress={() => onDelete(editing.id)} style={({ pressed }) => [s.secondary, { paddingHorizontal: 18 }, pressed && { opacity: 0.8 }]}>
                  <Feather name="trash-2" size={18} color={C.neg} />
                </Pressable>
              )}
              <Pressable
                disabled={!(value > 0)}
                onPress={() => onSave(contact.id, type, Math.round(value * 100) / 100, note.trim(), date, editing?.id)}
                style={({ pressed }) => [s.primary, { flex: 1 }, !(value > 0) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
              >
                <Text style={s.primaryTxt}>{editing ? 'Save changes' : 'Confirm'}</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </Modal>
  );
}

// ───────────────────────── Lock ─────────────────────────
function LockScreen({ insets, onUnlock }) {
  const [busy, setBusy] = useState(false);
  const tryUnlock = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (await authenticate()) onUnlock();
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const t = setTimeout(tryUnlock, 350);
    return () => clearTimeout(t);
  }, []);
  return (
    <Modal visible animationType="fade" onRequestClose={() => {}} statusBarTranslucent navigationBarTranslucent>
      <View style={[s.lock, { paddingTop: insets.top, paddingBottom: insets.bottom + 30 }]}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={s.lockLogo}>
            <Text style={s.lockLogoTxt}>S</Text>
          </View>
          <Text style={s.lockTitle}>Settle is locked</Text>
          <Text style={s.emptyHint}>Unlock with your fingerprint, face or PIN</Text>
        </View>
        <Pressable onPress={tryUnlock} style={({ pressed }) => [s.primary, s.primaryRow, { marginHorizontal: 24 }, pressed && { opacity: 0.85 }]}>
          <Feather name="unlock" size={18} color={C.onAccent} />
          <Text style={s.primaryTxt}>Unlock</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

// ───────────────────────── Interest ─────────────────────────
function InterestCard({ cfg, r, money, onPress }) {
  const daysToStart = Math.ceil((cfg.startDate - Date.now()) / DAY);
  const dirColor = r.total > 0 ? C.pos : r.total < 0 ? C.neg : C.sub;
  const status = !r.started
    ? `Starts ${fmtDay(cfg.startDate)} · in ${daysToStart} day${daysToStart === 1 ? '' : 's'}`
    : r.capped
    ? `Limit of ${money(cfg.cap)} reached`
    : r.perDay > 0
    ? `Growing ${money(r.perDay)} per day`
    : `Active since ${fmtDay(cfg.startDate)}`;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.intCard, pressed && { backgroundColor: C.surface2 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={[s.txIcon, { width: 34, height: 34, backgroundColor: 'rgba(171,159,242,0.15)' }]}>
          <Feather name="trending-up" size={16} color={C.accent} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[s.rowTitle, { fontSize: 15 }]}>{interestLabel(cfg)}</Text>
          <Text style={[s.rowSub, { marginTop: 2 }]}>{status}</Text>
        </View>
        <Feather name="chevron-right" size={18} color={C.faint} />
      </View>
      <View style={s.intSplit}>
        <View style={{ flex: 1 }}>
          <Text style={s.statLabel}>Principal</Text>
          <Text style={[s.intVal, NUM]}>{money(r.principal)}</Text>
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Text style={s.statLabel}>Interest</Text>
          <Text style={[s.intVal, NUM, { color: r.interest ? dirColor : C.sub }]}>{money(r.interest, r.interest !== 0)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function InterestSheet({ contact, cur, money, principal, onClose, onSave }) {
  const [rate, setRate] = useState('');
  const [period, setPeriod] = useState('month');
  const [compound, setCompound] = useState(false);
  const [startDays, setStartDays] = useState(30);
  const [cap, setCap] = useState('');
  const existing = contact?.interest;
  useEffect(() => {
    if (!contact) return;
    const e = contact.interest;
    setRate(e ? String(e.rate) : '');
    setPeriod(e?.period || 'month');
    setCompound(!!e?.compound);
    setStartDays(e ? null : 30); // null = keep the saved start date
    setCap(e?.cap ? String(e.cap) : '');
  }, [contact?.id]);
  if (!contact) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const startDate = startDays === null && existing ? existing.startDate : today.getTime() + (startDays || 0) * DAY;
  const r = parseFloat(rate) || 0;
  const per = INTEREST_PERIODS.find((p) => p.key === period);
  const daily = r / 100 / per.days;
  const capNum = parseFloat(cap) || 0;
  const clean = (v) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
  const first = contact.name.split(' ')[0];
  const owes = principal > 0 ? `${first} owes you` : principal < 0 ? `you owe ${first}` : null;

  const save = () => onSave({ enabled: true, rate: r, period, compound, startDate, cap: capNum > 0 ? capNum : null });

  return (
    <Sheet visible onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 560 }} showsVerticalScrollIndicator={false}>
        <Text style={s.sheetTitle}>Interest · {first}</Text>
        <Text style={[s.emptyHint, { textAlign: 'left', marginTop: -8, marginBottom: 14, paddingHorizontal: 4 }]}>
          Applies to whatever is unpaid after the start date, whichever way the balance runs.
        </Text>

        <Text style={s.formLabel}>RATE</Text>
        <View style={[s.card, s.cardRow, { paddingVertical: 2 }]}>
          <TextInput
            value={rate}
            onChangeText={(v) => setRate(clean(v))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={C.faint}
            style={[s.rateInput, NUM]}
            autoFocus={!existing}
          />
          <Text style={s.ratePct}>%</Text>
          <Text style={[s.rowSub, { marginTop: 0, marginLeft: 10, flex: 1 }]}>{per.label}</Text>
        </View>
        <View style={{ marginTop: 10 }}>
          <Segmented options={INTEREST_PERIODS.map((p) => ({ key: p.key, short: p.short }))} value={period} onChange={setPeriod} />
        </View>

        <Text style={s.formLabel}>TYPE</Text>
        <Segmented
          options={[
            { key: 'simple', short: 'Simple' },
            { key: 'compound', short: 'Compound' },
          ]}
          value={compound ? 'compound' : 'simple'}
          onChange={(k) => setCompound(k === 'compound')}
        />
        <Text style={s.fieldNote}>{compound ? 'Interest is charged on the balance plus interest already added.' : 'Interest is charged on the unpaid amount only.'}</Text>

        <Text style={s.formLabel}>STARTS IF UNPAID AFTER</Text>
        <View style={s.filters2}>
          {START_OPTIONS.map((d) => (
            <Pressable key={d} onPress={() => setStartDays(d)} style={[s.filter, startDays === d && s.filterOn]}>
              <Text style={[s.filterTxt, startDays === d && { color: C.onAccent }]}>{d === 0 ? 'Today' : `${d} days`}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.fieldNote}>Interest starts {fmtDay(startDate)}.</Text>

        <Text style={s.formLabel}>LIMIT (OPTIONAL)</Text>
        <View style={[s.card, s.cardRow, { paddingVertical: 2 }]}>
          <Text style={[s.groupText, { flex: 0, color: C.sub, marginRight: 6 }]}>{cur.symbol.trim()}</Text>
          <TextInput
            value={cap}
            onChangeText={(v) => setCap(clean(v))}
            keyboardType="decimal-pad"
            placeholder="No limit"
            placeholderTextColor={C.faint}
            style={[s.itemInput, NUM, { flex: 1 }]}
          />
        </View>
        <Text style={s.fieldNote}>Interest stops growing once it reaches this amount.</Text>

        {r > 0 && principal !== 0 && (
          <View style={s.preview}>
            <Text style={s.previewTxt}>
              Right now {owes} {money(principal)}. At {r}% {per.label} that adds about{' '}
              <Text style={{ color: C.text, fontFamily: F.b }}>{money(Math.abs(principal) * daily)}</Text> per day
              {' '}(<Text style={{ color: C.text, fontFamily: F.b }}>{money(Math.abs(principal) * daily * 30)}</Text> per 30 days)
              {capNum > 0 ? `, up to ${money(capNum)} in total` : ''}.
            </Text>
          </View>
        )}

        <Pressable
          disabled={!(r > 0)}
          onPress={save}
          style={({ pressed }) => [s.primary, { marginTop: 16 }, !(r > 0) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
        >
          <Text style={s.primaryTxt}>{existing?.enabled ? 'Save changes' : 'Apply interest'}</Text>
        </Pressable>
        {existing?.enabled && (
          <Pressable onPress={() => onSave({ ...existing, enabled: false })} style={({ pressed }) => [s.ghostBtn, pressed && { opacity: 0.7 }]}>
            <Text style={[s.secondaryTxt, { color: C.neg }]}>Turn off interest</Text>
          </Pressable>
        )}
      </ScrollView>
    </Sheet>
  );
}

// ───────────────────────── Statement ─────────────────────────
function StatementScreen({ state, insets, money, interest, entries, byId, business, onClose }) {
  const [period, setPeriod] = useState('3M');
  const [busy, setBusy] = useState(false);
  const active = !!state;
  useEffect(() => {
    if (active) setPeriod('3M');
  }, [active]);

  const data = useMemo(() => {
    if (!state) return null;
    const p = PERIODS.find((x) => x.key === period);
    const start = periodStart(p.months);
    const scoped = entries.filter((e) => byId[e.contactId] && (!state.contactId || e.contactId === state.contactId));
    const sign = (e) => (e.type === 'gave' ? e.amount : -e.amount);
    const opening = scoped.filter((e) => e.date < start).reduce((a, e) => a + sign(e), 0);
    let run = opening;
    let gave = 0;
    let got = 0;
    const rows = scoped
      .filter((e) => e.date >= start)
      .sort((a, b) => a.date - b.date)
      .map((e) => {
        run += sign(e);
        e.type === 'gave' ? (gave += e.amount) : (got += e.amount);
        return { ...e, run };
      });
    // interest accrued to date (computed, not a ledger entry)
    const ints = Object.entries(interest || {}).filter(([id]) => !state.contactId || id === state.contactId);
    const accrued = Math.round(ints.reduce((a, [, r]) => a + r.interest, 0) * 100) / 100;
    return { p, start, opening, closing: run + accrued, ledgerClosing: run, accrued, gave, got, rows };
  }, [state, period, entries, byId, interest]);

  if (!state || !data) return null;
  const contact = state.contactId ? byId[state.contactId] : null;
  const scopeName = contact ? contact.name : 'All contacts';
  const rangeLabel = `${fmtDay(data.start)} – ${fmtDay(Date.now())}`;

  const download = () => {
    const html = statementHTML({
      business,
      scopeName,
      rangeLabel,
      periodLabel: data.p.label,
      generatedLabel: `${fmtDay(Date.now())}, ${fmtTime(Date.now())}`,
      summary: { opening: data.opening, closing: data.closing, gave: data.gave, got: data.got, interest: data.accrued },
      rows: data.rows.map((r) => ({
        date: fmtDay(r.date),
        contact: byId[r.contactId]?.name,
        desc: r.note || (r.type === 'gave' ? 'Amount given' : 'Payment received'),
        type: r.type,
        amount: r.amount,
        run: r.run,
      })),
      isAll: !contact,
      money,
      interestNote: contact?.interest?.enabled ? interestLabel(contact.interest) : contact ? '' : 'Per each contact\'s agreed terms',
    });
    pdfActions(html, `Settle_Statement_${safeName(scopeName)}_${period}.pdf`, setBusy);
  };

  const header = (
    <View>
      <View style={s.toChip}>
        {contact ? (
          <Avatar name={contact.name} size={26} />
        ) : (
          <View style={[s.txIcon, { width: 26, height: 26, backgroundColor: C.accent }]}>
            <Feather name="users" size={13} color={C.onAccent} />
          </View>
        )}
        <Text style={s.toChipTxt} numberOfLines={1}>
          {scopeName}
        </Text>
      </View>

      <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
        <Segmented options={PERIODS} value={period} onChange={setPeriod} />
        <Text style={s.rangeTxt}>{rangeLabel}</Text>
      </View>

      <View style={s.statGrid}>
        <StatCard label="Opening balance" value={money(data.opening, data.opening < 0)} />
        <StatCard label="Closing balance" value={money(data.closing, data.closing < 0)} highlight />
        <StatCard label="Total given" value={money(data.gave)} color={C.neg} />
        <StatCard label="Total received" value={money(data.got)} color={C.pos} />
        {data.accrued !== 0 && <StatCard label="Interest accrued to date" value={money(data.accrued, true)} color={C.accent} wide />}
      </View>

      <Text style={s.sectionHead}>
        {data.rows.length} transaction{data.rows.length === 1 ? '' : 's'}
      </Text>
    </View>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }}>
        <View style={s.topBar}>
          <View style={{ width: 40 }} />
          <Text style={s.topTitle}>Statement</Text>
          <IconBtn icon="x" onPress={onClose} />
        </View>
        <FlatList
          data={[...data.rows].reverse()}
          keyExtractor={(e) => e.id}
          ListHeaderComponent={header}
          ListEmptyComponent={<Text style={s.noMatch}>No transactions in this period.</Text>}
          contentContainerStyle={{ paddingBottom: 16 }}
          renderItem={({ item }) => {
            const c = byId[item.contactId];
            const title = contact
              ? item.note || (item.type === 'gave' ? 'Gave' : 'Received')
              : `${item.type === 'gave' ? 'Gave to' : 'Received from'} ${c.name.split(' ')[0]}`;
            return <TxRow item={item} money={money} title={title} sub={contact ? fmtShort(item.date) : item.note || fmtShort(item.date)} extra={`Bal. ${money(item.run, item.run < 0)}`} />;
          }}
        />
        <Pressable disabled={busy} onPress={download} style={({ pressed }) => [s.primary, s.primaryRow, { marginHorizontal: 20 }, (pressed || busy) && { opacity: 0.8 }]}>
          <Feather name="download" size={18} color={C.onAccent} />
          <Text style={s.primaryTxt}>{busy ? 'Preparing PDF…' : 'Download PDF'}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function StatCard({ label, value, color, highlight, wide }) {
  return (
    <View style={[s.statCard, highlight && { backgroundColor: 'rgba(171,159,242,0.14)' }, wide && { flexBasis: '100%' }]}>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={[s.statValue, NUM, color && { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

// ───────────────────────── Invoices ─────────────────────────
function InvoicesTab({ insets, money, invoices, byId, onNew, onOpen }) {
  const [filter, setFilter] = useState('all');
  const list = invoices
    .filter((i) => byId[i.contactId])
    .map((i) => ({ ...i, st: invoiceStatus(i), t: invoiceTotals(i).total }))
    .filter((i) => filter === 'all' || (filter === 'paid' ? i.st === 'paid' : i.st !== 'paid'))
    .sort((a, b) => b.issueDate - a.issueDate);
  const all = invoices.filter((i) => byId[i.contactId]).map((i) => ({ st: invoiceStatus(i), t: invoiceTotals(i).total }));
  const outstanding = all.filter((i) => i.st !== 'paid').reduce((a, i) => a + i.t, 0);
  const paid = all.filter((i) => i.st === 'paid').reduce((a, i) => a + i.t, 0);
  const overdue = all.filter((i) => i.st === 'overdue').length;

  return (
    <FlatList
      data={list}
      keyExtractor={(i) => i.id}
      contentContainerStyle={{ paddingBottom: 24 }}
      ListHeaderComponent={
        <View>
          <View style={[s.pageHead, { paddingTop: insets.top + 14 }]}>
            <Text style={[s.pageTitle, { paddingHorizontal: 0, marginBottom: 0 }]}>Invoices</Text>
            <Pressable onPress={onNew} style={({ pressed }) => [s.chipBtn, pressed && { opacity: 0.8 }]}>
              <Feather name="plus" size={16} color={C.onAccent} />
              <Text style={s.chipBtnTxt}>New</Text>
            </Pressable>
          </View>
          <View style={s.statGrid}>
            <StatCard label="Outstanding" value={money(outstanding)} highlight />
            <StatCard label="Paid" value={money(paid)} color={C.pos} />
          </View>
          {overdue > 0 && (
            <View style={s.alertRow}>
              <Feather name="alert-circle" size={16} color={C.neg} />
              <Text style={s.alertTxt}>
                {overdue} invoice{overdue > 1 ? 's are' : ' is'} overdue
              </Text>
            </View>
          )}
          <View style={s.filters}>
            {[
              ['all', 'All'],
              ['unpaid', 'Unpaid'],
              ['paid', 'Paid'],
            ].map(([k, label]) => (
              <Pressable key={k} onPress={() => setFilter(k)} style={[s.filter, filter === k && s.filterOn]}>
                <Text style={[s.filterTxt, filter === k && { color: C.onAccent }]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      }
      ListEmptyComponent={
        invoices.length === 0 ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Feather name="file-text" size={26} color={C.accent} />
            </View>
            <Text style={s.emptyTitle}>No invoices yet</Text>
            <Text style={s.emptyHint}>Create a professional invoice in seconds{'\n'}and share it as a PDF.</Text>
            <Pressable onPress={onNew} style={({ pressed }) => [s.primary, { marginTop: 22, paddingHorizontal: 28 }, pressed && { opacity: 0.85 }]}>
              <Text style={s.primaryTxt}>Create invoice</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={s.noMatch}>Nothing here.</Text>
        )
      }
      renderItem={({ item }) => {
        const c = byId[item.contactId];
        const u = STATUS_UI[item.st];
        return (
          <Pressable onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
            <Avatar name={c.name} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={s.rowTitle} numberOfLines={1}>
                {c.name}
              </Text>
              <Text style={s.rowSub}>
                {item.number} · {item.st === 'paid' ? `Paid ${fmtDay(item.paidDate || item.issueDate)}` : `Due ${fmtDay(dueDate(item))}`}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[s.rowAmt, NUM]}>{money(item.t)}</Text>
              <Text style={[s.rowDelta, { color: u.color }]}>{u.label}</Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const blankItem = () => ({ key: uid(), desc: '', qty: '1', price: '' });

function InvoiceForm({ state, insets, cur, money, contacts, byId, nextNumber, onPick, onNewContact, onClose, onCreate }) {
  const [items, setItems] = useState([blankItem()]);
  const [dueDays, setDueDays] = useState(14);
  const [taxRate, setTaxRate] = useState('');
  const [notes, setNotes] = useState('');
  const [addToBalance, setAddToBalance] = useState(true);
  const [picking, setPicking] = useState(false);
  const active = !!state;
  useEffect(() => {
    if (active) {
      setItems([blankItem()]);
      setDueDays(14);
      setTaxRate('');
      setNotes('');
      setAddToBalance(true);
      setPicking(false);
    }
  }, [active]);
  useEffect(() => setPicking(false), [state?.contactId]);

  if (!state) return null;
  const contact = state.contactId ? byId[state.contactId] : null;
  const clean = (v) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
  const parsed = {
    items: items.map((it) => ({ desc: it.desc.trim(), qty: parseFloat(it.qty) || 0, price: parseFloat(it.price) || 0 })),
    taxRate: parseFloat(taxRate) || 0,
  };
  const totals = invoiceTotals(parsed);
  const valid = contact && totals.total > 0 && parsed.items.some((it) => it.qty * it.price > 0);
  const update = (key, patch) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const create = () =>
    onCreate({
      contactId: contact.id,
      items: parsed.items.filter((it) => it.qty * it.price > 0 || it.desc),
      taxRate: parsed.taxRate,
      dueDays,
      notes: notes.trim(),
      addToBalance,
    });

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }}>
          <View style={s.topBar}>
            <View style={{ width: 40 }} />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={[s.topTitle, { flex: 0 }]}>New invoice</Text>
              <Text style={[s.rowSub, { marginTop: 1 }]}>{nextNumber}</Text>
            </View>
            <IconBtn icon="x" onPress={onClose} />
          </View>

          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
            <Text style={s.formLabel}>BILL TO</Text>
            {contact && !picking ? (
              <Pressable onPress={() => setPicking(true)} style={({ pressed }) => [s.card, s.cardRow, pressed && { backgroundColor: C.surface2 }]}>
                <Avatar name={contact.name} size={38} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={s.rowTitle}>{contact.name}</Text>
                  {!!contact.phone && <Text style={s.rowSub}>{contact.phone}</Text>}
                </View>
                <Text style={s.linkTxt}>Change</Text>
              </Pressable>
            ) : (
              <View style={[s.card, { paddingVertical: 6 }]}>
                <Pressable onPress={onNewContact} style={({ pressed }) => [s.cardRow, { paddingVertical: 8 }, pressed && { opacity: 0.7 }]}>
                  <View style={[s.txIcon, { width: 38, height: 38, backgroundColor: 'rgba(171,159,242,0.15)' }]}>
                    <Feather name="plus" size={18} color={C.accent} />
                  </View>
                  <Text style={[s.rowTitle, { marginLeft: 12, color: C.accent }]}>New client</Text>
                </Pressable>
                {contacts.map((c) => (
                  <Pressable key={c.id} onPress={() => (onPick(c.id), setPicking(false))} style={({ pressed }) => [s.cardRow, { paddingVertical: 8 }, pressed && { opacity: 0.7 }]}>
                    <Avatar name={c.name} size={38} />
                    <Text style={[s.rowTitle, { marginLeft: 12, flex: 1 }]} numberOfLines={1}>
                      {c.name}
                    </Text>
                    {contact?.id === c.id && <Feather name="check" size={18} color={C.accent} />}
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={s.formLabel}>ITEMS</Text>
            {items.map((it, idx) => (
              <View key={it.key} style={[s.card, { marginBottom: 10 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TextInput
                    value={it.desc}
                    onChangeText={(v) => update(it.key, { desc: v })}
                    placeholder={`Item ${idx + 1} description`}
                    placeholderTextColor={C.faint}
                    style={[s.itemInput, { flex: 1, fontFamily: F.s }]}
                  />
                  {items.length > 1 && (
                    <Pressable hitSlop={10} onPress={() => setItems((xs) => xs.filter((x) => x.key !== it.key))} style={{ paddingLeft: 10 }}>
                      <Feather name="x" size={18} color={C.faint} />
                    </Pressable>
                  )}
                </View>
                <View style={s.itemRow}>
                  <View style={s.itemField}>
                    <Text style={s.itemLbl}>Qty</Text>
                    <TextInput value={it.qty} onChangeText={(v) => update(it.key, { qty: clean(v) })} keyboardType="decimal-pad" style={[s.itemInput, NUM]} />
                  </View>
                  <View style={[s.itemField, { flex: 1.6 }]}>
                    <Text style={s.itemLbl}>Price ({cur.symbol.trim()})</Text>
                    <TextInput
                      value={it.price}
                      onChangeText={(v) => update(it.key, { price: clean(v) })}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={C.faint}
                      style={[s.itemInput, NUM]}
                    />
                  </View>
                  <View style={[s.itemField, { flex: 1.6, alignItems: 'flex-end' }]}>
                    <Text style={s.itemLbl}>Amount</Text>
                    <Text style={[s.itemAmt, NUM]} numberOfLines={1}>
                      {money((parseFloat(it.qty) || 0) * (parseFloat(it.price) || 0))}
                    </Text>
                  </View>
                </View>
              </View>
            ))}
            <Pressable onPress={() => setItems((xs) => [...xs, blankItem()])} style={({ pressed }) => [s.addItem, pressed && { opacity: 0.7 }]}>
              <Feather name="plus" size={16} color={C.accent} />
              <Text style={s.linkTxt}>Add item</Text>
            </Pressable>

            <Text style={s.formLabel}>PAYMENT DUE</Text>
            <View style={s.filters2}>
              {DUE_OPTIONS.map((o) => (
                <Pressable key={o.days} onPress={() => setDueDays(o.days)} style={[s.filter, dueDays === o.days && s.filterOn]}>
                  <Text style={[s.filterTxt, dueDays === o.days && { color: C.onAccent }]}>{o.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={s.formLabel}>DETAILS</Text>
            <View style={s.card}>
              <View style={s.cardRow}>
                <Text style={[s.groupText, { flex: 1 }]}>Tax rate</Text>
                <TextInput
                  value={taxRate}
                  onChangeText={(v) => setTaxRate(clean(v))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={C.faint}
                  style={[s.itemInput, NUM, { width: 70, textAlign: 'right' }]}
                />
                <Text style={[s.groupText, { flex: 0, marginLeft: 6 }]}>%</Text>
              </View>
              <View style={[s.cardRow, s.groupDivider, { paddingVertical: 4 }]}>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Notes or payment details (optional)"
                  placeholderTextColor={C.faint}
                  multiline
                  style={[s.itemInput, { flex: 1, minHeight: 44 }]}
                />
              </View>
              <View style={[s.cardRow, s.groupDivider]}>
                <Text style={[s.groupText, { flex: 1 }]} numberOfLines={2}>
                  Add to {contact ? contact.name.split(' ')[0] + "'s" : 'client'} balance
                </Text>
                <Switch value={addToBalance} onValueChange={setAddToBalance} trackColor={{ true: C.accent, false: C.surface2 }} thumbColor="#fff" />
              </View>
            </View>

            <View style={[s.card, { marginTop: 18 }]}>
              <View style={s.sumRow}>
                <Text style={s.sumLbl}>Subtotal</Text>
                <Text style={[s.sumVal, NUM]}>{money(totals.subtotal)}</Text>
              </View>
              {parsed.taxRate > 0 && (
                <View style={s.sumRow}>
                  <Text style={s.sumLbl}>Tax ({parsed.taxRate}%)</Text>
                  <Text style={[s.sumVal, NUM]}>{money(totals.tax)}</Text>
                </View>
              )}
              <View style={[s.sumRow, s.groupDivider, { paddingTop: 12, marginTop: 4 }]}>
                <Text style={[s.sumLbl, { color: C.text, fontFamily: F.b }]}>Total</Text>
                <Text style={[s.sumVal, NUM, { fontSize: 20, fontFamily: F.x }]}>{money(totals.total)}</Text>
              </View>
            </View>
          </ScrollView>

          <Pressable
            disabled={!valid}
            onPress={create}
            style={({ pressed }) => [s.primary, { marginHorizontal: 20 }, !valid && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.primaryTxt}>{contact ? `Create invoice · ${money(totals.total)}` : 'Choose a client to continue'}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function InvoiceView({ invoice, insets, money, byId, business, onClose, onTogglePaid, onDelete }) {
  const [busy, setBusy] = useState(false);
  if (!invoice) return null;
  const contact = byId[invoice.contactId];
  if (!contact) return null;
  const st = invoiceStatus(invoice);
  const totals = invoiceTotals(invoice);

  const download = () => {
    const html = invoiceHTML({
      business,
      invoice,
      contact,
      totals,
      issueLabel: fmtDay(invoice.issueDate),
      dueLabel: invoice.dueDays === 0 ? 'on receipt' : fmtDay(dueDate(invoice)),
      statusLabel: STATUS_UI[st].label.toUpperCase(),
      money,
    });
    pdfActions(html, `Invoice_${invoice.number}_${safeName(contact.name)}.pdf`, setBusy);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }}>
        <View style={s.topBar}>
          <IconBtn icon="trash-2" size={18} onPress={() => onDelete(invoice)} />
          <Text style={s.topTitle}>{invoice.number}</Text>
          <IconBtn icon="x" onPress={onClose} />
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20 }}>
          <View style={[s.balanceWrap, { paddingTop: 22 }]}>
            <StatusPill status={st} />
            <Text style={[s.balance, NUM, { marginTop: 10 }]} numberOfLines={1} adjustsFontSizeToFit>
              {money(totals.total)}
            </Text>
            <Text style={s.balanceSubMuted}>
              {st === 'paid'
                ? `Paid on ${fmtDay(invoice.paidDate)}`
                : invoice.dueDays === 0
                ? 'Due on receipt'
                : `${st === 'overdue' ? 'Was due' : 'Due'} ${fmtDay(dueDate(invoice))}`}
            </Text>
          </View>

          <View style={[s.card, s.cardRow, { marginTop: 24 }]}>
            <Avatar name={contact.name} size={38} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={s.rowSub}>Billed to</Text>
              <Text style={[s.rowTitle, { marginTop: 2 }]}>{contact.name}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={s.rowSub}>Issued</Text>
              <Text style={[s.rowTitle, { marginTop: 2, fontSize: 14 }]}>{fmtDay(invoice.issueDate)}</Text>
            </View>
          </View>

          <View style={[s.card, { marginTop: 12 }]}>
            {invoice.items.map((it, i) => (
              <View key={i} style={[s.sumRow, i > 0 && s.groupDivider, { paddingVertical: 10 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle} numberOfLines={2}>
                    {it.desc || 'Item'}
                  </Text>
                  <Text style={[s.rowSub, NUM]}>
                    {it.qty} × {money(it.price)}
                  </Text>
                </View>
                <Text style={[s.sumVal, NUM]}>{money(it.qty * it.price)}</Text>
              </View>
            ))}
            <View style={[s.sumRow, s.groupDivider, { paddingTop: 12 }]}>
              <Text style={s.sumLbl}>Subtotal</Text>
              <Text style={[s.sumVal, NUM]}>{money(totals.subtotal)}</Text>
            </View>
            {invoice.taxRate > 0 && (
              <View style={s.sumRow}>
                <Text style={s.sumLbl}>Tax ({invoice.taxRate}%)</Text>
                <Text style={[s.sumVal, NUM]}>{money(totals.tax)}</Text>
              </View>
            )}
            <View style={s.sumRow}>
              <Text style={[s.sumLbl, { color: C.text, fontFamily: F.b }]}>Total</Text>
              <Text style={[s.sumVal, NUM, { fontFamily: F.x, fontSize: 18 }]}>{money(totals.total)}</Text>
            </View>
          </View>

          {!!invoice.notes && (
            <View style={[s.card, { marginTop: 12 }]}>
              <Text style={s.rowSub}>Notes</Text>
              <Text style={[s.groupText, { marginTop: 4, lineHeight: 21 }]}>{invoice.notes}</Text>
            </View>
          )}
        </ScrollView>

        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20 }}>
          <Pressable onPress={() => onTogglePaid(invoice)} style={({ pressed }) => [s.secondary, pressed && { opacity: 0.8 }]}>
            <Feather name={st === 'paid' ? 'rotate-ccw' : 'check-circle'} size={18} color={st === 'paid' ? C.sub : C.pos} />
            <Text style={[s.secondaryTxt, { color: st === 'paid' ? C.sub : C.pos }]}>{st === 'paid' ? 'Mark unpaid' : 'Mark paid'}</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={download} style={({ pressed }) => [s.primary, s.primaryRow, { flex: 1 }, (pressed || busy) && { opacity: 0.8 }]}>
            <Feather name="download" size={18} color={C.onAccent} />
            <Text style={s.primaryTxt}>{busy ? 'Preparing…' : 'PDF'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// ───────────────────────── Sheets ─────────────────────────
function Sheet({ visible, onClose, children }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
          <View style={s.grabber} />
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ContactForm({ visible, initial, onCancel, onSave }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => {
    if (visible) setName(initial?.name || ''), setPhone(initial?.phone || '');
  }, [visible]);
  const ok = name.trim().length > 0;
  return (
    <Sheet visible={visible} onClose={onCancel}>
      <Text style={s.sheetTitle}>{initial ? 'Edit contact' : 'New contact'}</Text>
      {!initial && isNative && (
        <Pressable
          onPress={async () => {
            try {
              const c = await pickPhoneContact();
              if (c) setName(c.name), setPhone(c.phone);
            } catch (e) {
              Alert.alert('Contacts unavailable', String(e?.message || e));
            }
          }}
          style={({ pressed }) => [s.importBtn, pressed && { opacity: 0.8 }]}
        >
          <Feather name="book-open" size={17} color={C.accent} />
          <Text style={s.linkTxt}>Import from phone contacts</Text>
        </Pressable>
      )}
      <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor={C.faint} style={s.input} autoFocus={!!initial || !isNative} autoCapitalize="words" />
      <TextInput
        value={phone}
        onChangeText={setPhone}
        placeholder="Phone, with country code (optional)"
        placeholderTextColor={C.faint}
        keyboardType="phone-pad"
        style={s.input}
      />
      <Pressable
        disabled={!ok}
        onPress={() => onSave(name.trim(), phone.trim())}
        style={({ pressed }) => [s.primary, { marginTop: 6 }, !ok && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
      >
        <Text style={s.primaryTxt}>{initial ? 'Save changes' : 'Add contact'}</Text>
      </Pressable>
    </Sheet>
  );
}

function RemindSheet({ state, money, profile, debtors, stats, byId, onPick, onClose }) {
  if (!state) return null;
  const c = state.contactId ? byId[state.contactId] : null;
  const bal = c ? stats.bal[c.id] || 0 : 0;
  const phone = digits(c?.phone);
  const int = c ? stats.interest[c.id] : null;
  const msg = c
    ? `Hi ${c.name.split(' ')[0]}, a friendly reminder that ${money(bal)} is outstanding${profile.trim() ? ` with ${profile.trim()}` : ''}${
        int && int.interest > 0 ? `, including ${money(int.interest)} interest (${interestLabel(c.interest)})` : ''
      }. Thank you!`
    : '';
  const go = async (url) => {
    try {
      await Linking.openURL(url);
      onClose();
    } catch (e) {
      Alert.alert('Unable to open', 'That app is not available on this device.');
    }
  };
  const needPhone = (fn) => () => (phone ? fn() : Alert.alert('No phone number', 'Add a phone number to this contact, or use Share.'));

  return (
    <Sheet visible onClose={onClose}>
      {!c ? (
        <>
          <Text style={s.sheetTitle}>Send a reminder</Text>
          {debtors.length === 0 ? (
            <Text style={[s.emptyHint, { textAlign: 'left', paddingHorizontal: 4, marginBottom: 10 }]}>Nobody owes you right now.</Text>
          ) : (
            <ScrollView style={{ maxHeight: 360 }}>
              {debtors.map((d) => (
                <Pressable key={d.id} onPress={() => onPick(d.id)} style={({ pressed }) => [s.sheetRow, pressed && { backgroundColor: C.surface2 }]}>
                  <Avatar name={d.name} size={38} />
                  <Text style={[s.rowTitle, { flex: 1, marginLeft: 12 }]} numberOfLines={1}>
                    {d.name}
                  </Text>
                  <Text style={[s.rowAmt, NUM, { color: C.pos }]}>{money(stats.bal[d.id])}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </>
      ) : bal <= 0 ? (
        <>
          <Text style={s.sheetTitle}>Nothing to remind</Text>
          <Text style={[s.emptyHint, { textAlign: 'left', paddingHorizontal: 4, marginBottom: 10 }]}>
            {c.name} doesn't owe you anything right now.
          </Text>
        </>
      ) : (
        <>
          <Text style={s.sheetTitle}>Remind {c.name.split(' ')[0]}</Text>
          <View style={s.preview}>
            <Text style={s.previewTxt}>{msg}</Text>
          </View>
          <SheetOption
            icon="message-circle"
            label="Text message"
            onPress={needPhone(() => go(`sms:${phone}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(msg)}`))}
          />
          <SheetOption icon="whatsapp" fa label="WhatsApp" onPress={needPhone(() => go(`https://wa.me/${phone.replace('+', '')}?text=${encodeURIComponent(msg)}`))} />
          <SheetOption icon="share" label="Share via…" onPress={() => Share.share({ message: msg }).then(onClose).catch(() => {})} />
        </>
      )}
    </Sheet>
  );
}

function SheetOption({ icon, label, onPress, fa }) {
  const I = fa ? FontAwesome : Feather;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.sheetRow, pressed && { backgroundColor: C.surface2 }]}>
      <View style={[s.txIcon, { width: 38, height: 38, backgroundColor: 'rgba(171,159,242,0.15)' }]}>
        <I name={icon} size={18} color={C.accent} />
      </View>
      <Text style={[s.rowTitle, { flex: 1, marginLeft: 12 }]}>{label}</Text>
      <Feather name="chevron-right" size={18} color={C.faint} />
    </Pressable>
  );
}

// ───────────────────────── Styles ─────────────────────────
const s = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  topTitle: { flex: 1, textAlign: 'center', fontFamily: F.s, fontSize: 17, color: C.text, marginHorizontal: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  profileDot: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  profileDotTxt: { fontFamily: F.x, color: C.onAccent, fontSize: 15 },
  profileName: { fontFamily: F.s, color: C.text, fontSize: 16, marginLeft: 10, maxWidth: 220 },

  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontFamily: F.m, fontSize: 15, color: C.text, paddingVertical: 12, marginLeft: 10 },

  balanceWrap: { alignItems: 'center', paddingTop: 34, paddingHorizontal: 20 },
  balanceLabel: { fontFamily: F.m, color: C.sub, fontSize: 14 },
  balance: { fontFamily: F.x, color: C.text, fontSize: 54, letterSpacing: -1.5, marginTop: 4 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' },
  balanceSub: { fontFamily: F.b, fontSize: 15 },
  balanceSubMuted: { fontFamily: F.m, fontSize: 14, color: C.sub },
  dotSep: { color: C.faint, fontSize: 14 },

  actionsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 28 },
  action: { flex: 1, backgroundColor: C.surface, borderRadius: 18, paddingVertical: 16, alignItems: 'center', gap: 8 },
  actionLabel: { fontFamily: F.s, color: C.sub, fontSize: 12.5 },

  filters: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 26, marginBottom: 6 },
  filter: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: C.surface },
  filterOn: { backgroundColor: C.accent },
  filterTxt: { fontFamily: F.s, fontSize: 13, color: C.sub },

  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, marginHorizontal: 8, borderRadius: 16 },
  rowTitle: { fontFamily: F.s, color: C.text, fontSize: 16 },
  rowSub: { fontFamily: F.m, color: C.sub, fontSize: 13, marginTop: 3 },
  rowAmt: { fontFamily: F.b, color: C.text, fontSize: 16 },
  rowDelta: { fontFamily: F.s, fontSize: 13, marginTop: 3 },
  txIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  txAmt: { fontFamily: F.b, fontSize: 16 },

  pill: { marginTop: 10, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  pillTxt: { fontFamily: F.b, fontSize: 13 },

  pageTitle: { fontFamily: F.x, fontSize: 30, color: C.text, letterSpacing: -0.6, paddingHorizontal: 20, marginBottom: 8 },
  sectionHead: { fontFamily: F.s, color: C.sub, fontSize: 13, paddingHorizontal: 24, marginTop: 22, marginBottom: 4 },

  empty: { alignItems: 'center', paddingTop: 40, paddingHorizontal: 30 },
  emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(171,159,242,0.13)', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: F.b, color: C.text, fontSize: 18, marginTop: 16 },
  emptyHint: { fontFamily: F.m, color: C.sub, fontSize: 14, textAlign: 'center', marginTop: 6, lineHeight: 21 },
  noMatch: { fontFamily: F.m, color: C.faint, textAlign: 'center', padding: 30 },
  footHint: { fontFamily: F.m, color: C.faint, textAlign: 'center', fontSize: 12, marginTop: 10 },

  primary: { backgroundColor: C.accent, borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  primaryTxt: { fontFamily: F.b, color: C.onAccent, fontSize: 16 },

  tabBar: { flexDirection: 'row', backgroundColor: C.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, paddingTop: 10 },
  tabItem: { flex: 1, alignItems: 'center', gap: 5 },
  tabDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: C.accent },

  group: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, overflow: 'hidden' },
  groupLabel: { fontFamily: F.s, color: C.faint, fontSize: 12, letterSpacing: 1, paddingHorizontal: 28, marginTop: 24, marginBottom: 8 },
  groupHint: { fontFamily: F.m, color: C.faint, fontSize: 12, paddingHorizontal: 28, marginTop: 8 },
  groupRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 52, gap: 12 },
  groupDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  groupText: { flex: 1, fontFamily: F.m, color: C.text, fontSize: 15 },
  groupInput: { flex: 1, fontFamily: F.m, color: C.text, fontSize: 15, paddingVertical: 14 },
  curSym: { width: 36, fontFamily: F.b, color: C.sub, fontSize: 15 },
  curCode: { fontFamily: F.s, color: C.faint, fontSize: 12 },
  version: { fontFamily: F.m, color: C.faint, fontSize: 12, textAlign: 'center', marginTop: 26 },

  toChip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', backgroundColor: C.surface, borderRadius: 24, paddingLeft: 6, paddingRight: 14, paddingVertical: 6, marginTop: 14, gap: 8, maxWidth: '80%' },
  toChipTxt: { fontFamily: F.s, color: C.text, fontSize: 14 },
  amountArea: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  amountBig: { fontFamily: F.x, fontSize: 68, letterSpacing: -2 },
  noteInput: { fontFamily: F.m, color: C.text, fontSize: 15, marginTop: 14, paddingVertical: 8, paddingHorizontal: 16, minWidth: 180, backgroundColor: C.surface, borderRadius: 20 },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, marginBottom: 12 },
  key: { width: '33.333%', height: 62, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  keyTxt: { fontFamily: F.s, fontSize: 28, color: C.text },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 18, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 18 },
  sheetTitle: { fontFamily: F.x, fontSize: 22, color: C.text, marginBottom: 16, paddingHorizontal: 4, letterSpacing: -0.4 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 6, borderRadius: 14 },
  input: { fontFamily: F.m, backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 15, fontSize: 15, color: C.text, marginBottom: 12 },
  preview: { backgroundColor: C.bg, borderRadius: 16, padding: 14, marginBottom: 12 },
  previewTxt: { fontFamily: F.m, color: C.sub, fontSize: 14, lineHeight: 20 },

  wide: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.surface, borderRadius: 16, paddingVertical: 13 },
  wideTxt: { fontFamily: F.s, color: C.text, fontSize: 14 },
  pageHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 8 },
  chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.accent, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  chipBtnTxt: { fontFamily: F.b, color: C.onAccent, fontSize: 13 },
  seg: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: 14, padding: 4 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10 },
  segOn: { backgroundColor: C.accent },
  segTxt: { fontFamily: F.b, color: C.sub, fontSize: 13 },
  rangeTxt: { fontFamily: F.m, color: C.sub, fontSize: 13, textAlign: 'center', marginTop: 12 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16, marginTop: 18 },
  statCard: { flexBasis: '47%', flexGrow: 1, backgroundColor: C.surface, borderRadius: 16, padding: 14 },
  statLabel: { fontFamily: F.m, color: C.sub, fontSize: 12.5 },
  statValue: { fontFamily: F.x, color: C.text, fontSize: 20, marginTop: 6, letterSpacing: -0.4 },
  primaryRow: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  secondary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.surface, borderRadius: 16, paddingHorizontal: 18 },
  secondaryTxt: { fontFamily: F.b, fontSize: 15 },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 12, backgroundColor: C.negBg, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  alertTxt: { fontFamily: F.s, color: C.neg, fontSize: 13 },
  formLabel: { fontFamily: F.s, color: C.faint, fontSize: 12, letterSpacing: 1, marginTop: 22, marginBottom: 8, paddingHorizontal: 4 },
  card: { backgroundColor: C.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  cardRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  linkTxt: { fontFamily: F.s, color: C.accent, fontSize: 14 },
  itemRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  itemField: { flex: 1 },
  itemLbl: { fontFamily: F.m, color: C.faint, fontSize: 11.5, marginBottom: 2 },
  itemInput: { fontFamily: F.m, color: C.text, fontSize: 15, paddingVertical: 8 },
  itemAmt: { fontFamily: F.b, color: C.text, fontSize: 15, paddingVertical: 8 },
  addItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed' },
  filters2: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sumRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  sumLbl: { fontFamily: F.m, color: C.sub, fontSize: 14 },
  sumVal: { fontFamily: F.b, color: C.text, fontSize: 15, marginLeft: 10 },
  wideOn: { backgroundColor: 'rgba(171,159,242,0.15)' },
  intCard: { backgroundColor: C.surface, borderRadius: 18, marginHorizontal: 16, marginTop: 10, padding: 14 },
  intSplit: { flexDirection: 'row', marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  intVal: { fontFamily: F.x, color: C.text, fontSize: 18, marginTop: 4 },
  rateInput: { fontFamily: F.x, color: C.text, fontSize: 30, paddingVertical: 8, minWidth: 60 },
  ratePct: { fontFamily: F.x, color: C.sub, fontSize: 24, marginLeft: 2 },
  fieldNote: { fontFamily: F.m, color: C.faint, fontSize: 12, marginTop: 8, paddingHorizontal: 4 },
  ghostBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 4 },
  dateRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  dateChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: C.surface },
  dateChipOn: { backgroundColor: C.accent },
  dateChipTxt: { fontFamily: F.s, color: C.sub, fontSize: 13 },
  groupSub: { fontFamily: F.m, color: C.faint, fontSize: 12.5, marginTop: 2 },
  importBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: 14, backgroundColor: 'rgba(171,159,242,0.12)', marginBottom: 12 },
  lock: { flex: 1, backgroundColor: C.bg },
  lockLogo: { width: 76, height: 76, borderRadius: 22, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  lockLogoTxt: { fontFamily: F.x, color: C.onAccent, fontSize: 38 },
  lockTitle: { fontFamily: F.x, color: C.text, fontSize: 22, marginTop: 20 },
});
