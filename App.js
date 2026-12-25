import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  BackHandler,
  useWindowDimensions,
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
  pickReceipt,
  deleteReceipt,
  pickLogo,
  shareWorkbook,
  notifyNow,
  autoBackupDue,
  runAutoBackup,
  listAutoBackups,
  readAutoBackup,
  pickBackupFolder,
  clearDeviceFiles,
} from './features';
import { useCloud } from './cloudSync';
import { usePro, PRO_FEATURES, FREE_INVOICES, FREE_SHARES } from './pro';
import { updateWidget } from './widget';
import { isReviewer, reportCrash } from './cloud';
import { Animated, FadeIn, FadeOut, FadeInDown, EASE, PressScale, SlidingSegmented, enterRow, rowLayout, useCountUp, usePop, useLift } from './motion';
import { SlideInRight, SlideOutRight, SlideInDown, ZoomIn } from 'react-native-reanimated';
import { AVATAR_CATEGORIES, AVATAR_COLORS } from './avatars';

// Animations are created once and reused (stable across renders).
const ANIM = {
  tabIn: FadeIn.duration(200).easing(EASE),
  screenIn: SlideInRight.duration(300).easing(EASE),
  screenOut: SlideOutRight.duration(240).easing(EASE),
  sheetIn: SlideInDown.duration(300).easing(EASE),
  rowOut: FadeOut.duration(160),
  // gentle: start at 94% and fade up, no overshoot
  // plain fades: calm, and they never shift layout
  zoomSoft: FadeIn.duration(240).easing(EASE),
  zoomBouncy: FadeIn.duration(260).easing(EASE),
  cardIn: FadeInDown.duration(300).easing(EASE).withInitialValues({ transform: [{ translateY: 8 }] }),
  cardOut: FadeOut.duration(180),
  heroIn: FadeInDown.duration(320).easing(EASE).withInitialValues({ transform: [{ translateY: 8 }] }),
};
import { countsTowardBalance } from './syncCore';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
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
import { AdNative, useRewarded, useCredits, spendCredit, creditFor, privacyOptionsRequired, openPrivacyOptions } from './ads';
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

const SITE = 'https://sufi11x.github.io/settle';
const STORE_URL = 'https://play.google.com/store/apps/details?id=app.settle.ledger';
const SUPPORT_EMAIL = 'sufyansadiq2008@gmail.com';
const DEFAULT_SETTINGS = { currency: 'USD', name: '', email: '', address: '', nextInvoice: 1, lock: false, notify: false, lastBackup: null, auto: { on: true, freq: 'daily' } };
const APP_VERSION = Constants.expoConfig?.version || '1.0.0';

// Per-contact currency: a contact may override the app's default currency.
const APP = { currency: 'USD' };
const MONEY_CACHE = {};
const curByCode = (code) => CURRENCIES.find((c) => c.code === code) || CURRENCIES[0];
const codeOf = (contact) => contact?.currency || APP.currency;
const curOf = (contact) => curByCode(codeOf(contact));
const moneyByCode = (code) => MONEY_CACHE[code] || (MONEY_CACHE[code] = makeMoney(curByCode(code)));
const moneyOf = (contact) => moneyByCode(codeOf(contact));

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
const invoicePaid = (inv) => Math.round((inv.payments || []).reduce((a, p) => a + p.amount, 0) * 100) / 100;
const invoiceDue = (inv) => Math.max(0, Math.round((invoiceTotals(inv).total - invoicePaid(inv)) * 100) / 100);
function invoiceStatus(inv) {
  if (invoiceDue(inv) <= 0) return 'paid';
  const endOfDue = new Date(dueDate(inv));
  endOfDue.setHours(23, 59, 59, 999);
  if (Date.now() > endOfDue.getTime()) return 'overdue';
  return invoicePaid(inv) > 0 ? 'partial' : 'unpaid';
}
const REPEAT_OPTIONS = [
  { key: 'none', label: 'Never' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'quarterly', label: 'Every 3 months' },
];
function nextIssue(ts, repeat) {
  const d = new Date(ts);
  if (repeat === 'weekly') return ts + 7 * DAY;
  if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (repeat === 'quarterly') d.setMonth(d.getMonth() + 3);
  else return Infinity;
  return d.getTime();
}
// older invoices stored a single paid flag; convert to the payments list
function migrateInvoice(inv) {
  if (inv.payments) return inv;
  const payments = inv.status === 'paid' ? [{ id: uid(), amount: invoiceTotals(inv).total, date: inv.paidDate || inv.issueDate, entryId: inv.paidEntryId || null }] : [];
  return { ...inv, payments };
}
const STATUS_UI = {
  partial: { label: 'Partly paid', color: '#FFB86B', bg: 'rgba(255,184,107,0.14)' },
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
    await src.move(dest);
    out = dest.uri;
  } catch (e) {}
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(out, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: filename });
  } else {
    Alert.alert('PDF ready', 'Sharing is not available on this device.');
  }
}
const isoDay = (ts) => {
  const d = new Date(ts);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
const r2 = (n) => Math.round(n * 100) / 100;
async function excelExport(sheets, filename, setBusy) {
  try {
    setBusy && setBusy(true);
    await shareWorkbook(sheets, filename);
  } catch (e) {
    Alert.alert('Could not create Excel file', String(e?.message || e));
  } finally {
    setBusy && setBusy(false);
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
      {ready ? (
        <CrashGuard>
          <Main />
        </CrashGuard>
      ) : (
        <View style={{ flex: 1, backgroundColor: C.bg }} />
      )}
    </SafeAreaProvider>
  );
}

// ───────────────────────── Crash reporting ─────────────────────────
// Sends only technical details (message, stack, version) — never ledger data.
function sendCrash(error, extra) {
  reportCrash({
    app_version: APP_VERSION,
    platform: `${Platform.OS} ${Platform.Version}`,
    message: String(error?.message || error).slice(0, 2000),
    stack: String(error?.stack || '').slice(0, 8000),
    context: extra || null,
  });
}
if (typeof ErrorUtils !== 'undefined' && ErrorUtils.getGlobalHandler) {
  const prev = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    sendCrash(error, { fatal: !!isFatal });
    prev && prev(error, isFatal);
  });
}

class CrashGuard extends Component {
  state = { error: null, key: 0 };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    sendCrash(error, { component: String(info?.componentStack || '').slice(0, 1500) });
  }
  render() {
    if (!this.state.error) return <View key={this.state.key} style={{ flex: 1 }}>{this.props.children}</View>;
    return (
      <View style={[s.lock, { alignItems: 'center', justifyContent: 'center', padding: 30 }]}>
        <View style={s.emptyIcon}>
          <Feather name="alert-triangle" size={26} color={C.accent} />
        </View>
        <Text style={s.emptyTitle}>Something went wrong</Text>
        <Text style={s.emptyHint}>Your data is safe on this phone. We've been sent a report so we can fix it.</Text>
        <Pressable onPress={() => this.setState((st) => ({ error: null, key: st.key + 1 }))} style={[s.primary, { marginTop: 22, paddingHorizontal: 32 }]}>
          <Text style={s.primaryTxt}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

function Main() {
  const insets = useSafeAreaInsets();
  const [loaded, setLoaded] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [entries, setEntries] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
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

  APP.currency = settings.currency;
  const cur = curByCode(settings.currency);
  const money = moneyByCode(settings.currency);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          setContacts(d.contacts || []);
          setEntries(d.entries || []);
          setInvoices((d.invoices || []).map(migrateInvoice));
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

  // shared-ledger entries waiting for my confirmation (or disputed) don't count yet
  const effEntries = useMemo(() => entries.filter(countsTowardBalance), [entries]);
  const stats = useMemo(() => {
    const bal = {};
    const last = {};
    const byContact = {};
    for (const e of effEntries) {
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
    // totals grouped by currency (contacts can use different currencies)
    const codeById = Object.fromEntries(contacts.map((c) => [c.id, c.currency || settings.currency]));
    const byCur = {};
    for (const id in bal) {
      const code = codeById[id];
      if (!code) continue;
      const t = (byCur[code] = byCur[code] || { receive: 0, pay: 0 });
      bal[id] > 0 ? (t.receive += bal[id]) : (t.pay += -bal[id]);
    }
    const main = byCur[settings.currency] || { receive: 0, pay: 0 };
    return { bal, last, receive: main.receive, pay: main.pay, byCur, interest };
  }, [effEntries, contacts, now, settings.currency]);

  // home-screen widget summary (Android)
  useEffect(() => {
    if (!loaded || Platform.OS !== 'android') return;
    const top = contacts
      .map((c) => ({ c, b: stats.bal[c.id] || 0 }))
      .filter((x) => Math.abs(x.b) >= 0.005)
      .sort((x, y) => Math.abs(y.b) - Math.abs(x.b))
      .slice(0, 4)
      .map(({ c, b }) => ({ name: c.name, amount: moneyOf(c)(b), owesYou: b > 0 }));
    const net = stats.receive - stats.pay;
    updateWidget({ locked: !!settings.lock, net, netText: moneyByCode(settings.currency)(net, net < 0), receiveText: moneyByCode(settings.currency)(stats.receive), payText: moneyByCode(settings.currency)(stats.pay), top });
  }, [loaded, stats, contacts, settings.lock, settings.currency]);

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
      const body = `${c.name} · ${moneyOf(c)(invoiceTotals(inv).total)}`;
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
  const saveContact = (name, phone, currency) => {
    if (contactForm?.mode === 'edit') {
      setContacts((cs) => cs.map((c) => (c.id === contactForm.id ? { ...c, name, phone, currency } : c)));
    } else {
      const c = { id: uid(), name, phone, currency, createdAt: Date.now() };
      setContacts((cs) => [c, ...cs]);
      if (contactForm?.then === 'flow') setFlow((f) => ({ ...f, contactId: c.id }));
      else if (contactForm?.then === 'invoice') setInvoiceForm({ contactId: c.id });
      else setOpenId(c.id);
    }
    setContactForm(null);
  };
  const saveEntry = (contactId, type, amount, note, date, editId, photo) => {
    const lg = contacts.find((c) => c.id === contactId)?.ledger;
    if (editId) {
      const old = entries.find((e) => e.id === editId);
      if (old?.photo && old.photo !== photo) deleteReceipt(old.photo);
      // editing my shared entry sends it back for confirmation
      const shared = old?.shared ? { ...old.shared, status: 'pending' } : undefined;
      const photoKey = old?.photo === photo ? old?.photoKey || null : null; // new photo -> upload again
      setEntries((es) => es.map((e) => (e.id === editId ? { ...e, type, amount, note, date, photo: photo || null, photoKey, ...(shared ? { shared } : {}) } : e)));
    } else {
      const shared = lg ? { shared: { ledgerId: lg.id, by: 'me', status: 'pending' } } : {};
      setEntries((es) => [...es, { id: uid(), contactId, type, amount, note, date, photo: photo || null, ...shared }]);
    }
    setFlow(null);
  };
  const lockedReason = (e) =>
    e?.shared && (e.shared.by === 'them' || e.shared.status === 'confirmed')
      ? e.shared.by === 'them'
        ? 'Only the person who added this entry can change it. You can confirm or dispute it.'
        : 'Confirmed shared entries are locked so both balances stay identical. Add a correcting entry instead.'
      : null;
  const dropEntries = (pred) =>
    setEntries((es) => {
      for (const e of es) if (pred(e) && e.photo) deleteReceipt(e.photo);
      return es.filter((e) => !pred(e));
    });
  const deleteEntryFromFlow = (id) =>
    Alert.alert('Delete transaction?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => (dropEntries((e) => e.id === id), setFlow(null)) },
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

  // ── Cloud sync & shared ledgers
  const setters = useMemo(() => ({ setContacts, setEntries, setInvoices, setSettings }), []);
  const onIncoming = useCallback((list) => {
    if (!settingsRef.current.notify) return;
    for (const x of list.slice(0, 5)) {
      const first = x.contact.name.split(' ')[0];
      const amt = moneyOf(x.contact)(x.entry.amount);
      if (x.statusChange === 'confirmed') notifyNow(`${first} confirmed ${amt}`, x.entry.note || 'Your entry is now part of the balance.');
      else if (x.statusChange === 'disputed') notifyNow(`${first} disputed ${amt}`, x.entry.note || 'Open Settle to review it.');
      else notifyNow(`${first} added ${amt}`, `${x.entry.type === 'got' ? 'They gave you' : 'You gave them'} · tap to confirm in Settle`);
    }
  }, []);
  const pro = usePro({ onMessage: (t, b) => Alert.alert(t, b) });
  const [proOpen, setProOpen] = useState(null); // reason key, or null
  const adCredits = useCredits();
  const onAdUnlock = (why) => {
    setProOpen(null);
    setTimeout(() => Alert.alert('Unlocked', why === 'invoices' ? 'You can create one more invoice now.' : 'Your next Excel export is unlocked. Tap export again.'), 450);
  };
  const needPro = (why) => (pro.active ? true : (setProOpen(why || 'general'), false));
  // cloud sync and shared ledgers are Pro features: sync pauses when Pro isn't active
  // shared ledgers sync for everyone who signs in; personal cloud backup is Pro
  const cloud = useCloud({ loaded, personal: pro.active, data: { contacts, entries, invoices, settings }, setters, onIncoming });
  const [authOpen, setAuthOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [onboarded, setOnboarded] = useState(null);
  useEffect(() => {
    AsyncStorage.getItem('settle:onboarded')
      .then((v) => setOnboarded(!!v))
      .catch(() => setOnboarded(true));
  }, []);
  const finishOnboarding = () => {
    setOnboarded(true);
    AsyncStorage.setItem('settle:onboarded', '1').catch(() => {});
  };
  const cloudRef = useRef(null);
  cloudRef.current = cloud;
  const proRef = useRef(pro);
  proRef.current = pro;
  // the ONLY way to join: Settings → "Join a shared ledger". If not signed in yet,
  // sign in first and then continue straight to the code screen.
  const [joinAfterSignIn, setJoinAfterSignIn] = useState(false);
  useEffect(() => {
    if (cloud.session && joinAfterSignIn) {
      setJoinAfterSignIn(false);
      setTimeout(() => setJoinOpen(true), 350);
    }
  }, [cloud.session]);
  const openJoin = () => (cloud.session ? setJoinOpen(true) : (setJoinAfterSignIn(true), setAuthOpen(true)));
  const needAccount = () => (cloud.session ? true : (setAuthOpen(true), false));
  const signIn = () => setAuthOpen(true); // free: needed for shared ledgers; backup itself is Pro

  // ── gentle Pro promotion on Home. Rules: free + not signed in, 5+ contacts, app used
  // for 3+ days, at most once every 30 days after a dismiss, and never after 3 dismisses.
  const [promoState, setPromoState] = useState(null);
  useEffect(() => {
    AsyncStorage.getItem('settle:promo')
      .then((v) => {
        const st = JSON.parse(v || 'null') || {};
        if (!st.firstSeen) {
          st.firstSeen = Date.now();
          AsyncStorage.setItem('settle:promo', JSON.stringify(st)).catch(() => {});
        }
        setPromoState(st);
      })
      .catch(() => setPromoState({ firstSeen: Date.now() }));
  }, []);
  const DAY = 86400000;
  const showPromo =
    !!promoState &&
    loaded &&
    !pro.active &&
    contacts.length >= 5 &&
    Date.now() - (promoState.firstSeen || Date.now()) >= 3 * DAY &&
    (promoState.dismissals || 0) < 3 &&
    Date.now() - (promoState.lastDismiss || 0) >= 30 * DAY;
  const dismissPromo = () => {
    const st = { ...promoState, dismissals: (promoState.dismissals || 0) + 1, lastDismiss: Date.now() };
    setPromoState(st);
    AsyncStorage.setItem('settle:promo', JSON.stringify(st)).catch(() => {});
  };
  useEffect(() => {
    if (pro.active && proOpen) {
      const why = proOpen;
      setProOpen(null);
      if (why === 'sync' && !cloud.session) setTimeout(() => setAuthOpen(true), 400);
    }
  }, [pro.active]);
  const openInvoiceForm = (st) => {
    // over the free limit: a credit from watching an ad allows one more
    if (invoices.length >= FREE_INVOICES && !pro.active && !creditFor('invoices')) return setProOpen('invoices');
    setInvoiceForm(st);
  };

  const shareLedger = async (contact) => {
    const sharing = contacts.filter((c) => c.ledger?.role === 'owner').length;
    if (!pro.active && sharing >= FREE_SHARES) return setProOpen('shared');
    if (!needAccount()) return;
    try {
      const info = await cloud.shareContact(contact, settings.name.trim() || cloud.session.user.email.split('@')[0], codeOf(contact));
      // existing history becomes my entries in the shared ledger, waiting for their confirmation
      setContacts((cs) => cs.map((c) => (c.id === contact.id ? { ...c, ledger: info } : c)));
      setEntries((es) => es.map((e) => (e.contactId === contact.id && !e.shared ? { ...e, shared: { ledgerId: info.id, by: 'me', status: 'pending' } } : e)));
      sendInvite({ ...contact, ledger: info });
    } catch (e) {
      Alert.alert('Could not share', String(e?.message || e));
    }
  };
  const sendInvite = (contact) => {
    const me = settings.name.trim() || 'I';
    Share.share({
      // code only: no links to any personal site; the code is all the other person needs
      message: `Hi! ${me === 'I' ? "I've" : `${me} has`} invited you to a shared ledger on Settle, so we both see the same balance and confirm every entry.\n\nInvite code: ${contact.ledger.code}\n\nHow to join:\n1. Open Settle (free on Google Play: ${STORE_URL})\n2. Tap your profile picture at the top left\n3. Tap "Join a shared ledger" and enter the code\n\nYou don't need to add me as a contact first; Settle does that for you.`,
    }).catch(() => {});
  };
  const stopSharing = (contact) =>
    Alert.alert(
      contact.ledger.role === 'owner' ? 'Stop sharing?' : 'Leave shared ledger?',
      'Confirmed history stays on your phone. Unconfirmed entries from the other person are removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: contact.ledger.role === 'owner' ? 'Stop sharing' : 'Leave',
          style: 'destructive',
          onPress: () => cloud.stopSharing(contact).catch((e) => Alert.alert('Could not stop sharing', String(e?.message || e))),
        },
      ]
    );
  const deleteAccount = () =>
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your Settle account and everything stored in the cloud: synced data, receipt photos, and shared ledgers you created. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            try {
              await cloud.deleteAccount();
              Alert.alert('Account deleted', 'Your account and cloud data are gone. Keep the data on this phone?', [
                { text: 'Keep it', style: 'cancel' },
                {
                  text: 'Erase phone data',
                  style: 'destructive',
                  onPress: () => {
                    setOpenId(null);
                    setContacts([]);
                    dropEntries(() => true);
                    setInvoices([]);
                    setSettings((s) => ({ ...DEFAULT_SETTINGS, lock: s.lock, auto: { on: s.auto?.on !== false, freq: s.auto?.freq || 'daily' } }));
                    clearDeviceFiles();
                  },
                },
              ]);
            } catch (e) {
              Alert.alert('Could not delete account', String(e?.message || e));
            }
          },
        },
      ]
    );
  const reviewEntry = (entry) => {
    const c = byId[entry.contactId];
    const first = c?.name.split(' ')[0] || 'They';
    const setStatus = async (st) => {
      try {
        await cloud.setEntryStatus(entry, st);
        setEntries((es) => es.map((e) => (e.id === entry.id ? { ...e, shared: { ...e.shared, status: st } } : e)));
      } catch (e) {
        Alert.alert('Could not update', `${String(e?.message || e)}\n\nCheck your internet connection and try again.`);
      }
    };
    Alert.alert(
      `${first} added ${moneyOf(c)(entry.amount)}`,
      `${entry.type === 'got' ? `${first} says they gave you this` : `${first} says you gave them this`}${entry.note ? ` · ${entry.note}` : ''} · ${fmtDay(entry.date)}`,
      [
        { text: 'Dispute', style: 'destructive', onPress: () => setStatus('disputed') },
        { text: 'Confirm', onPress: () => setStatus('confirmed') },
        { text: 'Later', style: 'cancel' },
      ]
    );
  };
  // shared entries the other person added that are waiting for my confirmation, per contact
  const pendingBy = useMemo(() => {
    const m = {};
    for (const e of entries) if (e.shared?.by === 'them' && e.shared.status === 'pending') (m[e.contactId] = m[e.contactId] || []).push(e);
    return m;
  }, [entries]);
  const confirmAll = (contact) => {
    const list = entries.filter((e) => e.contactId === contact.id && e.shared?.by === 'them' && e.shared.status === 'pending');
    if (!list.length) return;
    if (list.length === 1) return reviewEntry(list[0]);
    const first = contact.name.split(' ')[0];
    const lines = list
      .slice(0, 6)
      .map((e) => `• ${e.type === 'got' ? `${first} gave you` : `You gave ${first}`} ${moneyOf(contact)(e.amount)}${e.note ? ` · ${e.note}` : ''}`)
      .join('\n');
    Alert.alert(`Confirm ${list.length} entries from ${first}?`, `${lines}${list.length > 6 ? `\n…and ${list.length - 6} more` : ''}\n\nThey will be added to your shared balance.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm all',
        onPress: async () => {
          for (const e of list) {
            try {
              await cloud.setEntryStatus(e, 'confirmed');
              setEntries((es) => es.map((x) => (x.id === e.id ? { ...x, shared: { ...x.shared, status: 'confirmed' } } : x)));
            } catch (err) {
              return Alert.alert('Stopped', 'Could not reach the server. Try again when you are online.');
            }
          }
        },
      },
    ]);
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
  const applyRestore = (d, then) =>
    Alert.alert(
      'Restore this backup?',
      `${d.contacts.length} contacts, ${d.entries.length} transactions and ${d.invoices.length} invoices${d.exportedAt ? ` from ${fmtDay(d.exportedAt)}` : ''}.\n\nThis replaces everything currently in the app.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => {
            setContacts(d.contacts);
            setEntries(d.entries);
            setInvoices(d.invoices);
            setSettings((s) => ({ ...s, ...d.settings, lock: s.lock, notify: s.notify, auto: s.auto }));
            setOpenId(null);
            then?.();
            Alert.alert('Restored', 'Your data has been restored from the backup.');
          },
        },
      ]
    );
  const restore = async () => {
    try {
      const d = await pickBackup();
      if (d) applyRestore(d, () => setRestoreOpen(false));
    } catch (e) {
      Alert.alert('Could not restore', String(e?.message || e));
    }
  };
  const restoreAuto = async (uri) => {
    try {
      applyRestore(await readAutoBackup(uri), () => setRestoreOpen(false));
    } catch (e) {
      Alert.alert('Could not restore', String(e?.message || e));
    }
  };
  const [restoreOpen, setRestoreOpen] = useState(false);

  // ── automatic backups: checked when the app opens and when it goes to the background
  const autoRef = useRef({});
  autoRef.current = { contacts, entries, invoices, settings };
  const autoRunning = useRef(false);
  const maybeAutoBackup = useCallback(async (force = false) => {
    const d = autoRef.current;
    if (!isNative || autoRunning.current || (!d.contacts.length && !force)) return;
    const cfg = d.settings.auto || { on: true, freq: 'daily' };
    if (!force && !autoBackupDue(cfg, cfg.last)) return;
    autoRunning.current = true;
    try {
      const r = await runAutoBackup({ contacts: d.contacts, entries: d.entries, invoices: d.invoices, settings: { ...d.settings, lock: false } }, cfg);
      setSettings((st) => ({ ...st, auto: { ...(st.auto || { on: true, freq: 'daily' }), last: r.at, folderError: r.folderOk === false } }));
      return r;
    } catch (e) {
      if (force) Alert.alert('Backup failed', String(e?.message || e));
    } finally {
      autoRunning.current = false;
    }
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => maybeAutoBackup(), 4000);
    const sub = AppState.addEventListener('change', (st) => st === 'background' && maybeAutoBackup());
    return () => (clearTimeout(t), sub.remove());
  }, [loaded]);
  const chooseBackupFolder = async () => {
    try {
      const f = await pickBackupFolder();
      if (!f) return;
      setSettings((st) => ({ ...st, auto: { ...(st.auto || { on: true, freq: 'daily' }), folderUri: f.uri, folderName: f.name, folderError: false } }));
      setTimeout(() => maybeAutoBackup(true), 300);
    } catch (e) {
      Alert.alert('Folder not available', String(e?.message || e));
    }
  };

  // ── Excel export of everything
  const exportAll = () => {
    if (!pro.active && !spendCredit('excel')) return void setProOpen('excel');
    const name = (id) => byId[id]?.name || '';
    const sortedEntries = [...effEntries].filter((e) => byId[e.contactId]).sort((a, b) => a.date - b.date);
    excelExport(
      [
        {
          name: 'Transactions',
          widths: [12, 22, 10, 12, 9, 34, 9],
          rows: [
            ['Date', 'Contact', 'Type', 'Amount', 'Currency', 'Note', 'Receipt'],
            ...sortedEntries.map((e) => [isoDay(e.date), name(e.contactId), e.type === 'gave' ? 'Gave' : 'Received', r2(e.amount), codeOf(byId[e.contactId]), e.note || '', e.photo ? 'Yes' : '']),
          ],
        },
        {
          name: 'Contacts',
          widths: [22, 18, 9, 14, 12, 14, 30],
          rows: [
            ['Name', 'Phone', 'Currency', 'Balance', 'Status', 'Interest so far', 'Interest terms'],
            ...contacts.map((c) => {
              const b = stats.bal[c.id] || 0;
              const it = stats.interest[c.id];
              return [c.name, c.phone || '', codeOf(c), r2(b), b > 0 ? 'Owes you' : b < 0 ? 'You owe' : 'Settled', it ? r2(it.interest) : '', c.interest?.enabled ? interestLabel(c.interest) : ''];
            }),
          ],
        },
        {
          name: 'Invoices',
          widths: [11, 22, 12, 12, 9, 12, 12, 12, 12, 10],
          rows: [
            ['Number', 'Client', 'Issued', 'Due', 'Currency', 'Total', 'Paid', 'Balance due', 'Status', 'Repeats'],
            ...invoices
              .filter((i) => byId[i.contactId])
              .sort((a, b) => a.issueDate - b.issueDate)
              .map((i) => [
                i.number,
                name(i.contactId),
                isoDay(i.issueDate),
                isoDay(dueDate(i)),
                codeOf(byId[i.contactId]),
                r2(invoiceTotals(i).total),
                r2(invoicePaid(i)),
                r2(invoiceDue(i)),
                STATUS_UI[invoiceStatus(i)].label,
                i.repeat && i.repeat !== 'none' ? i.repeat : '',
              ]),
          ],
        },
      ],
      `Settle_Export_${isoDay(Date.now())}.xlsx`
    );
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
    lockedReason(entries.find((e) => e.id === id))
      ? Alert.alert("Can't delete", lockedReason(entries.find((e) => e.id === id)))
      : Alert.alert(entries.find((e) => e.id === id)?.shared ? 'Withdraw this entry?' : 'Delete transaction?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => dropEntries((e) => e.id === id) },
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
          dropEntries((e) => e.contactId === id);
          setInvoices((iv) => iv.filter((i) => i.contactId !== id));
        },
      },
    ]);
  // ── sign out: save everything to the account first, then remove it all from this phone
  const [signingOut, setSigningOut] = useState(false);
  const doSignOut = async (force = false) => {
    setSigningOut(true);
    const saved = force || (await cloud.flush().catch(() => false));
    if (!saved) {
      setSigningOut(false);
      return Alert.alert(
        "Couldn't save your latest changes",
        'Check your internet connection and try again. If you sign out anyway, changes not yet saved to your account will be lost.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign out anyway', style: 'destructive', onPress: () => doSignOut(true) },
          { text: 'Try again', onPress: () => doSignOut() },
        ]
      );
    }
    try {
      await cloud.signOut();
    } catch (e) {}
    setOpenId(null);
    setContacts([]);
    dropEntries(() => true);
    setInvoices([]);
    setSettings((s) => ({ ...DEFAULT_SETTINGS, lock: s.lock, auto: { on: s.auto?.on !== false, freq: s.auto?.freq || 'daily' } }));
    await clearDeviceFiles();
    setSigningOut(false);
    Alert.alert('Signed out', 'Your data was removed from this phone. Sign in again to get it all back.');
  };
  const signOut = () =>
    !pro.active
      ? // free: contacts aren't backed up online, so they must stay on the phone
        Alert.alert('Sign out?', 'Your contacts stay on this phone, because cloud backup is part of Settle Pro. Shared ledgers stop updating until you sign in again.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign out', style: 'destructive', onPress: () => cloud.signOut().catch(() => {}) },
        ])
      : Alert.alert('Sign out?', 'Everything is saved to your account first, then removed from this phone. Sign in again to get it all back.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => doSignOut() },
    ]);

  const eraseAll = () =>
    Alert.alert('Erase all data?', 'Every contact, transaction and invoice on this device will be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Erase',
        style: 'destructive',
        onPress: () => (setContacts([]), dropEntries(() => true), setInvoices([]), setSettings((s) => ({ ...s, nextInvoice: 1 }))),
      },
    ]);

  // invoices
  const createInvoice = (draft) => {
    if (!pro.active && invoices.length >= FREE_INVOICES && !spendCredit('invoices')) return setProOpen('invoices');
    const id = uid();
    const number = invNumber(settings.nextInvoice || 1);
    const inv = { ...draft, id, number, issueDate: Date.now(), payments: [], seriesId: draft.repeat && draft.repeat !== 'none' ? id : null };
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
  const recordPayment = (inv, amount, date) => {
    const payId = uid();
    let entryId = null;
    if (inv.addToBalance) {
      entryId = uid();
      setEntries((es) => [...es, { id: entryId, contactId: inv.contactId, type: 'got', amount, note: `Payment · ${inv.number}`, date, invoiceId: inv.id }]);
    }
    setInvoices((iv) => iv.map((i) => (i.id === inv.id ? { ...i, payments: [...(i.payments || []), { id: payId, amount, date, entryId }] } : i)));
  };
  const removePayment = (inv, pay) =>
    Alert.alert('Remove this payment?', `${moneyOf(byId[inv.contactId])(pay.amount)} on ${fmtDay(pay.date)}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          if (pay.entryId) setEntries((es) => es.filter((e) => e.id !== pay.entryId));
          setInvoices((iv) => iv.map((i) => (i.id === inv.id ? { ...i, payments: i.payments.filter((p) => p.id !== pay.id) } : i)));
        },
      },
    ]);
  const stopRepeating = (inv) =>
    setInvoices((iv) => iv.map((i) => (i.seriesId && i.seriesId === inv.seriesId ? { ...i, repeat: 'none' } : i)));
  const deleteInvoice = (inv) =>
    Alert.alert(`Delete ${inv.number}?`, inv.addToBalance ? 'Its transactions will also be removed from the balance.' : 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setInvoiceView(null);
          const ids = new Set([inv.entryId, ...(inv.payments || []).map((p) => p.entryId)].filter(Boolean));
          setEntries((es) => es.filter((e) => !ids.has(e.id)));
          setInvoices((iv) => iv.filter((i) => i.id !== inv.id));
        },
      },
    ]);
  const saveInterest = (id, cfg) => {
    setContacts((cs) => cs.map((c) => (c.id === id ? { ...c, interest: cfg } : c)));
    setInterestFor(null);
  };
  const business = {
    name: settings.name.trim(),
    email: (settings.email || '').trim(),
    address: (settings.address || '').trim(),
    logo: (pro.active && settings.logo) || null,
  };

  // recurring invoices: issue the next one in each series once its date arrives
  useEffect(() => {
    if (!loaded) return;
    const latest = {};
    for (const inv of invoices) {
      if (!inv.seriesId) continue;
      if (!latest[inv.seriesId] || inv.issueDate > latest[inv.seriesId].issueDate) latest[inv.seriesId] = inv;
    }
    const made = [];
    const madeEntries = [];
    let n = settings.nextInvoice || 1;
    for (const last of Object.values(latest)) {
      if (!last.repeat || last.repeat === 'none' || !byId[last.contactId]) continue;
      let prev = last;
      for (let guard = 0; guard < 24; guard++) {
        const at = nextIssue(prev.issueDate, prev.repeat);
        if (!(at <= Date.now())) break;
        // free plan: recurring invoices count toward the free invoice limit too
        if (!pro.active && invoices.length + made.length >= FREE_INVOICES) break;
        const id = uid();
        const number = invNumber(n++);
        const inv = { ...prev, id, number, issueDate: at, payments: [], entryId: null };
        const { total } = invoiceTotals(inv);
        if (inv.addToBalance && total > 0) {
          inv.entryId = uid();
          madeEntries.push({ id: inv.entryId, contactId: inv.contactId, type: 'gave', amount: total, note: `Invoice ${number}`, date: at, invoiceId: id });
        }
        made.push(inv);
        prev = inv;
      }
    }
    if (made.length) {
      setInvoices((iv) => [...made, ...iv]);
      if (madeEntries.length) setEntries((es) => [...es, ...madeEntries]);
      setSettings((st) => ({ ...st, nextInvoice: n }));
    }
  }, [loaded, now, invoices.length, pro.active]);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const open = byId[openId];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Animated.View key={tab} entering={ANIM.tabIn} style={{ flex: 1 }}>
          <View style={{ flex: 1 }}>
            {tab === 'home' && (
              <HomeTab
                insets={insets}
                money={money}
                stats={stats}
                contacts={sorted}
                profile={settings.name}
                avatar={settings.avatar}
                onOpen={setOpenId}
                onFlow={(type) => setFlow({ type, contactId: null })}
                onAddContact={() => setContactForm({ mode: 'add' })}
                onRemind={() => setRemind({ contactId: null })}
                onSettings={() => setTab('settings')}
                promo={showPromo ? { onOpen: () => setProOpen('backup'), onDismiss: dismissPromo } : null}
                pending={pendingBy}
                onConfirm={(c) => confirmAll(c)}
                showAd={!pro.active}
              />
            )}
            {tab === 'activity' && (
              <ActivityTab
                insets={insets}
                money={money}
                entries={entries}
                byId={byId}
                onOpen={setOpenId}
                onEditEntry={(e) =>
                  e.shared?.by === 'them' && e.shared.status !== 'confirmed'
                    ? reviewEntry(e)
                    : lockedReason(e)
                    ? Alert.alert('Locked', lockedReason(e))
                    : setFlow({ type: e.type, contactId: e.contactId, fixed: true, editId: e.id })
                }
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
                onNew={() => openInvoiceForm({ contactId: null })}
                onOpen={setInvoiceView}
                freeLeft={!pro.active && invoices.length > 0 ? Math.max(0, FREE_INVOICES - invoices.length) : null}
                onPro={() => setProOpen('invoices')}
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
                onExportExcel={exportAll}
                cloud={cloud}
                onEditAvatar={() => setAvatarOpen(true)}
                onSignIn={signIn}
                pro={pro}
                onPro={(why) => setProOpen(why || 'general')}
                onBackupNow={() => maybeAutoBackup(true).then((r) => r && Alert.alert('Backed up', r.folderOk === false ? 'Saved on this phone, but the backup folder could not be reached. Choose it again.' : 'Your data was saved.'))}
                onChooseFolder={chooseBackupFolder}
                onJoin={openJoin}
                onDeleteAccount={deleteAccount}
                onSignOut={signOut}
                signingOut={signingOut}
                onRestore={() => setRestoreOpen(true)}
                onToggleLock={toggleLock}
                onToggleNotify={toggleNotify}
              />
            )}
          </View>
      </Animated.View>
      <TabBar insets={insets} tab={tab} setTab={setTab} />
      {open && (
        <Animated.View
          key={open.id}
          entering={ANIM.screenIn}
          exiting={ANIM.screenOut}
          style={[StyleSheet.absoluteFill, s.screenLayer]}
        >
        <ContactScreen
          shareNote={
            pro.active
              ? null
              : (() => {
                  const used = contacts.filter((c) => c.ledger?.role === 'owner').length;
                  return used >= FREE_SHARES ? `You've shared with ${FREE_SHARES} people · more with Pro` : `Free plan: ${used} of ${FREE_SHARES} shares used`;
                })()
          }
          insets={insets}
          money={moneyOf(open)}
          contact={open}
          balance={stats.bal[open.id] || 0}
          entries={entries.filter((e) => e.contactId === open.id)}
          onBack={() => setOpenId(null)}
          onEdit={() => setContactForm({ mode: 'edit', id: open.id })}
          onDelete={() => deleteContact(open.id)}
          onDeleteEntry={deleteEntry}
          onEditEntry={(e) =>
            e.shared?.by === 'them' && e.shared.status !== 'confirmed'
              ? reviewEntry(e)
              : lockedReason(e)
              ? Alert.alert('Locked', lockedReason(e))
              : setFlow({ type: e.type, contactId: e.contactId, fixed: true, editId: e.id })
          }
          onFlow={(type) => setFlow({ type, contactId: open.id, fixed: true })}
          signedIn={!!cloud.session}
          onShare={() => shareLedger(open)}
          onInvite={() => sendInvite(open)}
          onStopSharing={() => stopSharing(open)}
          onConfirmAll={() => confirmAll(open)}
          onRemind={() => setRemind({ contactId: open.id })}
          onStatement={() => setStatement({ contactId: open.id })}
          onInvoice={() => openInvoiceForm({ contactId: open.id })}
          interest={stats.interest[open.id]}
          onInterest={() => setInterestFor(open.id)}
        />
        </Animated.View>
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
        cur={curOf(byId[interestFor])}
        money={moneyOf(byId[interestFor])}
        principal={interestFor ? entries.filter((e) => e.contactId === interestFor).reduce((a, e) => a + (e.type === 'gave' ? e.amount : -e.amount), 0) : 0}
        onClose={() => setInterestFor(null)}
        onSave={(cfg) => saveInterest(interestFor, cfg)}
      />
      <StatementScreen
        state={statement}
        insets={insets}
        money={money}
        interest={stats.interest}
        entries={effEntries}
        byId={byId}
        business={business}
        canExcel={pro.active || adCredits.excel > 0}
        onExcelUsed={() => !pro.active && spendCredit('excel')}
        onNeedPro={() => setProOpen('excel')}
        onClose={() => setStatement(null)}
      />
      <InvoiceForm
        state={invoiceForm}
        defaultPayLink={settings.payLink || ''}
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
        onRecordPayment={recordPayment}
        onRemovePayment={removePayment}
        onStopRepeating={stopRepeating}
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
        payLink={settings.payLink || ''}
        debtors={sorted.filter((c) => (stats.bal[c.id] || 0) > 0)}
        stats={stats}
        byId={byId}
        onPick={(contactId) => setRemind({ contactId })}
        onClose={() => setRemind(null)}
      />
      <AuthSheet visible={authOpen} cloud={cloud} onClose={() => setAuthOpen(false)} />
      <ProSheet reason={proOpen} pro={pro} onClose={() => setProOpen(null)} onUnlocked={onAdUnlock} />
      <RestoreSheet visible={restoreOpen} onClose={() => setRestoreOpen(false)} onPickAuto={restoreAuto} onPickFile={restore} />
      <AvatarSheet
        visible={avatarOpen}
        current={settings.avatar}
        name={settings.name}
        onClose={() => setAvatarOpen(false)}
        onSave={(avatar) => (setSettings((st) => ({ ...st, avatar })), setAvatarOpen(false))}
      />
      <JoinSheet
        visible={joinOpen}
        defaultName={settings.name}
        onClose={() => setJoinOpen(false)}
        onJoin={async (code, name) => {
          const L = await cloud.join(code, name);
          setJoinOpen(false);
          setTab('home');
          Alert.alert('Joined', `You're now sharing a ledger with ${L.owner_name}. New entries from either of you need the other's confirmation.`);
        }}
      />
      {locked && settings.lock && <LockScreen insets={insets} onUnlock={() => setLocked(false)} />}
      {onboarded === false && <Welcome insets={insets} onDone={finishOnboarding} />}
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

function ProfileAvatar({ avatar, name, size = 34 }) {
  const initial = ((name || '').trim()[0] || 'S').toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: avatar?.bg || C.accent, alignItems: 'center', justifyContent: 'center' }}>
      {avatar?.emoji ? (
        <Text style={{ fontSize: size * 0.56, lineHeight: size * 0.72, textAlign: 'center' }} allowFontScaling={false}>
          {avatar.emoji}
        </Text>
      ) : (
        <Text style={{ fontFamily: F.x, color: C.onAccent, fontSize: size * 0.44 }}>{initial}</Text>
      )}
    </View>
  );
}

function ActionButton({ icon, label, onPress }) {
  return (
    <PressScale onPress={onPress} scaleTo={0.92} style={({ pressed }) => [s.action, pressed && { backgroundColor: C.surface2 }]}>
      <Feather name={icon} size={22} color={C.accent} />
      <Text style={s.actionLabel}>{label}</Text>
    </PressScale>
  );
}

function WideButton({ icon, label, onPress, active }) {
  return (
    <PressScale onPress={onPress} scaleTo={0.95} style={({ pressed }) => [s.wide, active && s.wideOn, pressed && { backgroundColor: C.surface2 }]}>
      <Feather name={icon} size={17} color={C.accent} />
      <Text style={s.wideTxt}>{label}</Text>
    </PressScale>
  );
}

function Segmented({ options, value, onChange }) {
  return <SlidingSegmented options={options} value={value} onChange={onChange} styles={s} colors={C} />;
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
        <TabItem key={key} icon={icon} active={tab === key} onPress={() => setTab(key)} />
      ))}
    </View>
  );
}

function TabItem({ icon, active, onPress }) {
  const lift = useLift(active);
  return (
    <PressScale onPress={onPress} scaleTo={0.85} style={s.tabItem} hitSlop={6}>
      <Animated.View style={lift.icon}>
        <Feather name={icon} size={23} color={active ? C.accent : C.faint} />
      </Animated.View>
      <Animated.View style={[s.tabDot, lift.dot]} />
    </PressScale>
  );
}

// ───────────────────────── Home ─────────────────────────
function HomeTab({ insets, money, stats, contacts, profile, avatar, onOpen, onFlow, onAddContact, onRemind, onSettings, promo, pending = {}, onConfirm, showAd }) {
  const others = Object.entries(stats.byCur || {}).filter(([code, t]) => code !== APP.currency && (t.receive || t.pay));
  const [filter, setFilter] = useState('all');
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const net = stats.receive - stats.pay;
  const netShown = useCountUp(net);
  const recvShown = useCountUp(stats.receive);
  const payShown = useCountUp(stats.pay);

  const list = contacts.filter((c) => {
    const b = stats.bal[c.id] || 0;
    if (filter === 'owe' && !(b > 0)) return false;
    if (filter === 'owed' && !(b < 0)) return false;
    const qq = q.trim().toLowerCase();
    return !qq || c.name.toLowerCase().includes(qq);
  });
  // people waiting on my confirmation come first
  const waiting = (c) => (pending[c.id] ? 1 : 0);
  list.sort((x, y) => waiting(y) - waiting(x));

  const header = (
    <View>
      <View style={[s.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={onSettings} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ProfileAvatar avatar={avatar} name={profile} size={34} />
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
          {money(netShown, net < 0)}
        </Text>
        <View style={s.balanceRow}>
          <Text style={[s.balanceSub, NUM, { color: stats.receive ? C.pos : C.sub }]}>{money(recvShown, true)}</Text>
          <Text style={s.balanceSubMuted}> to receive</Text>
          <Text style={s.dotSep}>  ·  </Text>
          <Text style={[s.balanceSub, NUM, { color: stats.pay ? C.neg : C.sub }]}>{money(-payShown, true)}</Text>
          <Text style={s.balanceSubMuted}> to pay</Text>
        </View>
        {others.length > 0 && (
          <View style={s.otherCurRow}>
            {others.map(([code, t]) => {
              const m = moneyByCode(code);
              const net = t.receive - t.pay;
              return (
                <View key={code} style={s.otherCur}>
                  <Text style={[s.otherCurTxt, NUM, { color: net > 0 ? C.pos : net < 0 ? C.neg : C.sub }]}>{m(net, true)}</Text>
                </View>
              );
            })}
          </View>
        )}
      </View>

      <View style={s.actionsRow}>
        <ActionButton icon="arrow-up-right" label="Gave" onPress={() => onFlow('gave')} />
        <ActionButton icon="arrow-down-left" label="Received" onPress={() => onFlow('got')} />
        <ActionButton icon="bell" label="Remind" onPress={onRemind} />
        <ActionButton icon="user-plus" label="Contact" onPress={onAddContact} />
      </View>

      {!!promo && (
        <View style={s.promo}>
          <View style={s.promoIcon}>
            <Feather name="cloud" size={18} color={C.accent} />
          </View>
          <Pressable onPress={promo.onOpen} style={{ flex: 1 }}>
            <Text style={s.promoTitle}>Keep your ledger safe</Text>
            <Text style={s.promoBody}>Back it up to the cloud and use it on every phone with Settle Pro.</Text>
            <Text style={s.promoLink}>See Settle Pro</Text>
          </Pressable>
          <Pressable onPress={promo.onDismiss} hitSlop={10} style={{ padding: 2 }}>
            <Feather name="x" size={18} color={C.faint} />
          </Pressable>
        </View>
      )}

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
      ListFooterComponent={showAd && contacts.length > 0 ? <AdNative /> : null}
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
      renderItem={({ item, index }) => {
        const b = stats.bal[item.id] || 0;
        const last = stats.last[item.id];
        const pend = pending[item.id] || [];
        const waitN = pend.length;
        return (
          <PressScale scaleTo={0.98} entering={enterRow(index)} layout={rowLayout} onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
            <Avatar name={item.name} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={s.rowTitle} numberOfLines={1}>
                {item.name}
              </Text>
              {waitN > 0 ? (
                <Text style={[s.rowSub, { color: '#FFB86B' }]} numberOfLines={1}>
                  {waitN === 1 ? `Added ${moneyOf(item)(pend[0].amount)} · needs your OK` : `${waitN} new entries · need your OK`}
                </Text>
              ) : (
                <Text style={s.rowSub}>{last ? fmtShort(last) : 'No activity'}</Text>
              )}
            </View>
            {waitN > 0 ? (
              <Pressable onPress={() => onConfirm(item)} hitSlop={8} style={({ pressed }) => [s.confirmChip, pressed && { opacity: 0.8 }]}>
                <Text style={s.confirmChipTxt}>{waitN > 1 ? `Confirm ${waitN}` : 'Confirm'}</Text>
              </Pressable>
            ) : (
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[s.rowAmt, NUM]}>{moneyOf(item)(b)}</Text>
                <Text style={[s.rowDelta, { color: b > 0 ? C.pos : b < 0 ? C.neg : C.faint }]}>
                  {b > 0 ? 'Owes you' : b < 0 ? 'You owe' : 'Settled'}
                </Text>
              </View>
            )}
          </PressScale>
        );
      }}
    />
  );
}

// ───────────────────────── Activity ─────────────────────────
function ActivityTab({ insets, money, entries, byId, onOpen, onEditEntry, onDeleteEntry, onStatement }) {
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const sections = useMemo(() => {
    const groups = {};
    const order = [];
    const qq = q.trim().toLowerCase().replace(/[,$£€₹¥]/g, '');
    for (const e of [...entries].sort((a, b) => b.date - a.date)) {
      if (!byId[e.contactId]) continue;
      if (qq) {
        const hay = `${e.note || ''} ${byId[e.contactId].name} ${e.amount} ${e.amount.toFixed(2)} ${e.type === 'gave' ? 'gave' : 'received'}`.toLowerCase();
        if (!hay.includes(qq)) continue;
      }
      const k = dayKey(e.date);
      if (!groups[k]) (groups[k] = []), order.push(k);
      groups[k].push(e);
    }
    return order.map((k) => ({ title: k, data: groups[k] }));
  }, [entries, byId, q]);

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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <IconBtn icon={searching ? 'x' : 'search'} onPress={() => (setSearching(!searching), setQ(''))} />
              <Pressable onPress={onStatement} style={({ pressed }) => [s.chipBtn, pressed && { opacity: 0.8 }]}>
                <Feather name="file-text" size={15} color={C.onAccent} />
                <Text style={s.chipBtnTxt}>Statement</Text>
              </Pressable>
            </View>
          </View>
          {searching && (
            <Animated.View entering={ANIM.cardIn} style={[s.searchBox, { marginTop: 2, marginBottom: 6 }]}>
              <Feather name="search" size={17} color={C.faint} />
              <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Search notes, names or amounts" placeholderTextColor={C.faint} style={s.searchInput} />
            </Animated.View>
          )}
        </View>
      }
      ListEmptyComponent={
        <View style={s.empty}>
          <View style={s.emptyIcon}>
            <Feather name="activity" size={26} color={C.accent} />
          </View>
          <Text style={s.emptyTitle}>{q ? 'No matches' : 'No activity yet'}</Text>
          <Text style={s.emptyHint}>{q ? `Nothing matches “${q}”.` : 'Your transactions will appear here.'}</Text>
        </View>
      }
      renderSectionHeader={({ section }) => <Text style={s.sectionHead}>{section.title}</Text>}
      renderItem={({ item, index }) => {
        const c = byId[item.contactId];
        return (
          <TxRow index={index}
            item={item}
            money={moneyOf(c)}
            title={`${item.type === 'gave' ? 'Gave to' : 'Received from'} ${c.name.split(' ')[0]}`}
            onPress={() => onEditEntry(item)}
            onLongPress={() => onDeleteEntry(item.id)}
          />
        );
      }}
    />
  );
}

const SHARED_UI = (e) =>
  e.shared.status === 'disputed'
    ? { label: 'Disputed', color: C.neg }
    : e.shared.by === 'them'
    ? { label: 'Tap to confirm', color: '#FFB86B' }
    : { label: 'Awaiting OK', color: C.accent };

function TxRow({ item, money, title, sub, extra, onPress, onLongPress, index = 0 }) {
  const gave = item.type === 'gave';
  return (
    <PressScale
      scaleTo={0.98}
      entering={enterRow(index)}
      layout={rowLayout}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}
    >
      <View style={[s.txIcon, { backgroundColor: gave ? C.negBg : C.posBg }]}>
        <Feather name={gave ? 'arrow-up-right' : 'arrow-down-left'} size={20} color={gave ? C.neg : C.pos} />
      </View>
      <View style={{ flex: 1, marginLeft: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[s.rowTitle, { flexShrink: 1 }]} numberOfLines={1}>
            {title}
          </Text>
          {!!item.photo && <Feather name="paperclip" size={13} color={C.sub} />}
        </View>
        <Text style={s.rowSub} numberOfLines={1}>
          {sub || item.note || fmtTime(item.date)}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', marginLeft: 10 }}>
        <Text style={[s.txAmt, NUM, { color: gave ? C.neg : C.pos }, item.shared && !countsTowardBalance(item) && { opacity: 0.5 }]}>
          {gave ? '−' : '+'}
          {money(item.amount)}
        </Text>
        {item.shared && item.shared.status !== 'confirmed' ? (
          <Text style={[s.rowSub, { color: SHARED_UI(item).color }]}>{SHARED_UI(item).label}</Text>
        ) : (
          !!extra && <Text style={[s.rowSub, NUM]}>{extra}</Text>
        )}
      </View>
    </PressScale>
  );
}

// ───────────────────────── Settings ─────────────────────────
function HeroName({ value, onChange }) {
  const [editing, setEditing] = useState(false);
  const empty = !value.trim();
  if (editing)
    return (
      <TextInput
        value={value}
        onChangeText={onChange}
        onBlur={() => setEditing(false)}
        onSubmitEditing={() => setEditing(false)}
        autoFocus
        returnKeyType="done"
        placeholder="Your name or business"
        placeholderTextColor={C.faint}
        maxLength={60}
        style={[s.heroName, s.heroNameInput]}
      />
    );
  return (
    <Pressable onPress={() => setEditing(true)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
      <Text style={[s.heroName, { marginTop: 0 }, empty && { color: C.accent }]} numberOfLines={1}>
        {empty ? 'Add your name' : value.trim()}
      </Text>
      <Feather name="edit-2" size={14} color={empty ? C.accent : C.faint} />
    </Pressable>
  );
}

function SettingsTab({ insets, settings, onChange, onEditAvatar, onDeleteAccount, counts, onErase, onBackup, onExportExcel, onRestore, onToggleLock, onToggleNotify, cloud, onSignIn, onJoin, pro, onPro, onBackupNow, onChooseFolder, onSignOut, signingOut }) {
  const auto = settings.auto || { on: true, freq: 'daily' };
  const setAuto = (p) => onChange({ auto: { ...auto, ...p } });
  const sw = { trackColor: { true: C.accent, false: C.surface2 }, thumbColor: '#fff' };
  const [curOpen, setCurOpen] = useState(false);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
      <Text style={[s.pageTitle, { paddingTop: insets.top + 14 }]}>Settings</Text>

      <Animated.View entering={ANIM.heroIn} style={s.profileHero}>
        <PressScale onPress={onEditAvatar} scaleTo={0.94}>
          <ProfileAvatar avatar={settings.avatar} name={settings.name} size={104} />
          <View style={s.pencil}>
            <Feather name="edit-2" size={15} color={C.onAccent} />
          </View>
        </PressScale>
        <HeroName value={settings.name} onChange={(v) => onChange({ name: v })} />
        {!!cloud.session && <Text style={s.rowSub}>{cloud.session.user.email}</Text>}
      </Animated.View>

      {pro.active ? (
        <View style={[s.proCard, s.proCardOn]}>
          <Image source={require('./assets/logo-mark.png')} style={s.proMark} />
          <View style={{ flex: 1 }}>
            <Text style={s.proTitle}>Settle Pro</Text>
            <Text style={s.proSub}>{pro.test ? 'Test build · every Pro feature is on' : pro.productId === 'settle_pro_lifetime' ? 'Lifetime · thank you!' : 'Active · thank you!'}</Text>
          </View>
          {!pro.test && pro.productId !== 'settle_pro_lifetime' && (
            <Pressable onPress={pro.manage} hitSlop={8}>
              <Text style={s.linkTxt}>Manage</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <PressScale onPress={() => onPro('general')} scaleTo={0.98} style={s.proCard}>
          <Image source={require('./assets/logo-mark.png')} style={s.proMark} />
          <View style={{ flex: 1 }}>
            <Text style={s.proTitle}>Upgrade to Settle Pro</Text>
            <Text style={s.proSub}>Cloud backup, unlimited sharing and invoices, Excel and your logo</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.accent} />
        </PressScale>
      )}
      {!pro.active && (
        <Pressable onPress={pro.restore} hitSlop={6} style={{ alignSelf: 'center', paddingTop: 10 }}>
          <Text style={[s.linkTxt, { fontSize: 13, color: C.sub }]}>Restore purchase</Text>
        </Pressable>
      )}

      <Text style={s.groupLabel}>SHARED LEDGERS</Text>
      <View style={s.group}>
        <Pressable onPress={onJoin} style={({ pressed }) => [s.groupRow, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="user-plus" size={18} color={C.accent} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Join a shared ledger</Text>
            <Text style={s.groupSub}>Got an invite code? Enter it here · free</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
      </View>

      <Text style={s.groupLabel}>ACCOUNT & SYNC</Text>
      <View style={s.group}>
        {cloud.session ? (
          <>
            <View style={s.groupRow}>
              <Feather name="cloud" size={18} color={C.pos} />
              <View style={{ flex: 1, paddingVertical: 10 }}>
                <Text style={s.groupText} numberOfLines={1}>
                  {cloud.session.user.email}
                </Text>
                <Text style={[s.groupSub, cloud.status.state === 'error' && { color: C.neg }]} numberOfLines={2}>
                  {cloud.status.state === 'syncing'
                    ? 'Syncing…'
                    : cloud.status.state === 'error'
                    ? `Sync paused: ${cloud.status.error}`
                    : !pro.active
                    ? 'Shared ledgers on · backup needs Pro'
                    : cloud.status.last
                    ? `Synced ${fmtShort(cloud.status.last)}`
                    : 'Signed in'}
                </Text>
              </View>
              <Pressable onPress={cloud.syncNow} hitSlop={8} style={s.iconBtn}>
                <Feather name="refresh-cw" size={17} color={C.accent} />
              </Pressable>
            </View>
            {!pro.active && (
              <Pressable onPress={() => onPro('sync')} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
                <Feather name="upload-cloud" size={18} color={C.accent} />
                <Text style={s.groupText}>Back up all my contacts</Text>
                <Text style={s.proTag}>PRO</Text>
                <Feather name="chevron-right" size={18} color={C.faint} />
              </Pressable>
            )}
            <Pressable
              onPress={onSignOut}
              disabled={signingOut}
              style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}
            >
              <Feather name="log-out" size={18} color={C.sub} />
              <Text style={s.groupText}>{signingOut ? 'Saving and signing out…' : 'Sign out'}</Text>
            </Pressable>
            <Pressable onPress={onDeleteAccount} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
              <Feather name="user-x" size={18} color={C.neg} />
              <Text style={[s.groupText, { color: C.neg }]}>Delete account</Text>
            </Pressable>
          </>
        ) : (
          <Pressable onPress={onSignIn} style={({ pressed }) => [s.groupRow, pressed && { backgroundColor: C.surface2 }]}>
            <Feather name="cloud" size={18} color={C.accent} />
            <View style={{ flex: 1, paddingVertical: 10 }}>
              <Text style={s.groupText}>Sign in to sync & share</Text>
              <Text style={s.groupSub}>{pro.active ? 'Use Settle on all your devices and share ledgers' : 'Free · share balances with friends'}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={C.faint} />
          </Pressable>
        )}
      </View>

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
        <View style={[s.groupRow, s.groupDivider]}>
          <Feather name="link" size={18} color={C.sub} />
          <TextInput
            value={settings.payLink || ''}
            onChangeText={(v) => onChange({ payLink: v })}
            placeholder="Payment link (PayPal, Stripe, Venmo…)"
            placeholderTextColor={C.faint}
            autoCapitalize="none"
            keyboardType="url"
            style={s.groupInput}
          />
        </View>
        <Pressable
          onPress={async () => {
            if (!isNative) return;
            if (!pro.active) return onPro('logo');
            try {
              const logo = await pickLogo();
              if (logo) onChange({ logo });
            } catch (e) {
              Alert.alert('Photos unavailable', String(e?.message || e));
            }
          }}
          onLongPress={() => settings.logo && onChange({ logo: null })}
          style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}
        >
          {settings.logo ? <Image source={{ uri: settings.logo }} style={s.logoThumb} /> : <Feather name="image" size={18} color={C.sub} />}
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={s.groupTextInline}>{settings.logo ? 'Business logo' : 'Add business logo'}</Text>
              {!pro.active && <Text style={s.proTag}>PRO</Text>}
            </View>
            <Text style={s.groupSub}>{settings.logo ? 'Shown on invoices & statements · hold to remove' : 'Shown on invoices and statements'}</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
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
        <View style={s.groupRow}>
          <Feather name="shield" size={18} color={auto.on !== false ? C.pos : C.sub} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Automatic backup</Text>
            <Text style={[s.groupSub, auto.folderError && { color: C.neg }]} numberOfLines={2}>
              {auto.on === false
                ? 'Off'
                : auto.folderError
                ? 'Backup folder not reachable · choose it again'
                : auto.last
                ? `${auto.freq === 'weekly' ? 'Weekly' : 'Daily'} · last ${fmtShort(auto.last)}`
                : `${auto.freq === 'weekly' ? 'Weekly' : 'Daily'} · first backup soon`}
            </Text>
          </View>
          <Switch value={auto.on !== false} onValueChange={(v) => setAuto({ on: v })} {...sw} />
        </View>
        {auto.on !== false && (
          <>
            <Pressable
              onPress={() => setAuto({ freq: auto.freq === 'weekly' ? 'daily' : 'weekly' })}
              style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}
            >
              <Feather name="clock" size={18} color={C.sub} />
              <Text style={s.groupText}>How often</Text>
              <Text style={s.curCode}>{auto.freq === 'weekly' ? 'Every week' : 'Every day'}</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                auto.folderUri
                  ? Alert.alert('Backup folder', auto.folderName || 'Chosen folder', [
                      { text: 'Choose another', onPress: onChooseFolder },
                      { text: 'Stop using it', style: 'destructive', onPress: () => setAuto({ folderUri: null, folderName: null, folderError: false }) },
                      { text: 'Cancel', style: 'cancel' },
                    ])
                  : onChooseFolder()
              }
              style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}
            >
              <Feather name="folder" size={18} color={C.sub} />
              <View style={{ flex: 1, paddingVertical: 10 }}>
                <Text style={s.groupText}>{auto.folderUri ? 'Extra copy folder' : 'Also save to a folder'}</Text>
                <Text style={s.groupSub} numberOfLines={1}>
                  {auto.folderUri ? auto.folderName || 'Chosen folder' : 'Optional · e.g. Documents, or a USB / SD card'}
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={C.faint} />
            </Pressable>
            <Pressable onPress={onBackupNow} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
              <Feather name="save" size={18} color={C.sub} />
              <Text style={s.groupText}>Back up now</Text>
            </Pressable>
          </>
        )}
        <Pressable onPress={onBackup} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="upload-cloud" size={18} color={C.accent} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Send a backup file</Text>
            <Text style={s.groupSub}>{settings.lastBackup ? `Last sent ${fmtShort(settings.lastBackup)}` : 'Save a copy to Drive, email or Files'}</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
        <Pressable onPress={onRestore} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="download-cloud" size={18} color={C.sub} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Restore from backup</Text>
            <Text style={s.groupSub}>An automatic backup or a backup file</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
      </View>
      <Text style={s.groupHint}>
        Settle keeps the last 10 automatic backups on this phone, and Android's own backup can copy them to your Google account. For extra safety, send a backup file to Drive now and then. Receipt photos aren't included.
      </Text>

      <Text style={s.groupLabel}>DATA</Text>
      <View style={s.group}>
        <View style={[s.groupRow, s.groupDivider]}>
          <Feather name="database" size={18} color={C.sub} />
          <Text style={s.groupText}>
            {counts.contacts} contacts · {counts.entries} transactions · {counts.invoices} invoices
          </Text>
        </View>
        <Pressable onPress={onExportExcel} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="grid" size={18} color={C.pos} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={s.groupTextInline}>Export to Excel</Text>
              {!pro.active && <Text style={s.proTag}>PRO</Text>}
            </View>
            <Text style={s.groupSub}>Transactions, contacts and invoices in one .xlsx</Text>
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
        <Pressable onPress={onErase} style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="trash-2" size={18} color={C.neg} />
          <Text style={[s.groupText, { color: C.neg }]}>Erase all data</Text>
        </Pressable>
      </View>

      <Text style={s.groupLabel}>ABOUT</Text>
      <View style={s.group}>
        <Pressable onPress={() => Linking.openURL(SITE + '/privacy.html')} style={({ pressed }) => [s.groupRow, pressed && { backgroundColor: C.surface2 }]}>
          <Feather name="shield" size={18} color={C.sub} />
          <Text style={s.groupText}>Privacy policy</Text>
          <Feather name="external-link" size={16} color={C.faint} />
        </Pressable>
        <AdChoicesRow />
        <Pressable
          onPress={() =>
            Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Settle support (v${APP_VERSION})`)}`).catch(() =>
              Alert.alert('Contact support', `Email us at ${SUPPORT_EMAIL}`)
            )
          }
          style={({ pressed }) => [s.groupRow, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}
        >
          <Feather name="life-buoy" size={18} color={C.sub} />
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={s.groupText}>Contact support</Text>
            <Text style={s.groupSub}>{SUPPORT_EMAIL}</Text>
          </View>
          <Feather name="external-link" size={16} color={C.faint} />
        </Pressable>
      </View>
      <Text style={s.version}>Settle · Version {APP_VERSION}</Text>
    </ScrollView>
  );
}

// ───────────────────────── Contact ─────────────────────────
function ContactScreen({ insets, money, contact, balance, entries, onBack, onEdit, onDelete, onDeleteEntry, onEditEntry, onFlow, onRemind, onStatement, onInvoice, interest, onInterest, signedIn, onShare, onInvite, onStopSharing, onConfirmAll, shareNote }) {
  const first = contact.name.split(' ')[0];
  const rows = useMemo(() => {
    let run = 0;
    return [...entries]
      .sort((a, b) => a.date - b.date)
      .map((e) => (countsTowardBalance(e) && (run += e.type === 'gave' ? e.amount : -e.amount), { ...e, run }))
      .reverse();
  }, [entries]);
  const lg = contact.ledger;
  const balShown = useCountUp(balance);
  const waitingMine = entries.filter((e) => e.shared?.by === 'them' && e.shared.status === 'pending');
  const phone = digits(contact.phone);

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
        <Animated.View entering={ANIM.zoomSoft}>
          <Avatar name={contact.name} size={64} />
        </Animated.View>
        <Text style={[s.balance, NUM, { marginTop: 16 }]} numberOfLines={1} adjustsFontSizeToFit>
          {money(balShown)}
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

      {!lg ? (
        <Pressable onPress={onShare} style={({ pressed }) => [s.shareCard, pressed && { backgroundColor: C.surface2 }]}>
          <View style={[s.txIcon, { width: 36, height: 36, backgroundColor: 'rgba(171,159,242,0.15)' }]}>
            <Feather name="users" size={17} color={C.accent} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[s.rowTitle, { fontSize: 15 }]}>Share this ledger with {first}</Text>
            <Text style={[s.rowSub, { marginTop: 2 }]}>{signedIn ? 'You both see one balance. Each entry needs the other’s OK.' : 'Sign in (free) to share a live balance with them.'}</Text>
            {!!shareNote && <Text style={[s.rowSub, { marginTop: 4, color: C.accent }]}>{shareNote}</Text>}
          </View>
          <Feather name="chevron-right" size={18} color={C.faint} />
        </Pressable>
      ) : !lg.joined ? (
        <View style={s.shareCard}>
          <View style={{ flex: 1 }}>
            <Text style={[s.rowTitle, { fontSize: 15 }]}>Waiting for {first} to join</Text>
            <Text style={[s.rowSub, { marginTop: 2 }]}>
              Invite code <Text style={{ color: C.accent, fontFamily: F.b, letterSpacing: 1 }}>{lg.code}</Text>
            </Text>
          </View>
          <Pressable onPress={onInvite} style={[s.chipBtn, { marginRight: 8 }]}>
            <Feather name="send" size={14} color={C.onAccent} />
            <Text style={s.chipBtnTxt}>Invite</Text>
          </Pressable>
          <Pressable onPress={onStopSharing} hitSlop={8}>
            <Feather name="x" size={18} color={C.faint} />
          </Pressable>
        </View>
      ) : (
        <View style={s.shareCard}>
          <Feather name="link-2" size={17} color={C.pos} />
          <Text style={[s.groupText, { marginLeft: 10 }]} numberOfLines={1}>
            Shared live with {lg.otherName || first}
          </Text>
          <Pressable onPress={onStopSharing} hitSlop={8}>
            <Text style={[s.linkTxt, { color: C.sub, fontSize: 13 }]}>{lg.role === 'owner' ? 'Stop' : 'Leave'}</Text>
          </Pressable>
        </View>
      )}
      {waitingMine.length > 0 && (
        <Animated.View entering={ANIM.cardIn} exiting={ANIM.cardOut}>
        <Pressable onPress={onConfirmAll} style={({ pressed }) => [s.pendingBanner, pressed && { opacity: 0.85 }]}>
          <Feather name="inbox" size={17} color="#FFB86B" />
          <Text style={s.pendingTxt}>
            {waitingMine.length} entr{waitingMine.length === 1 ? 'y needs' : 'ies need'} your confirmation
          </Text>
          <Text style={[s.linkTxt, { color: '#FFB86B' }]}>Confirm all</Text>
        </Pressable>
        </Animated.View>
      )}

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
      renderItem={({ item, index }) => (
        <TxRow index={index}
          item={item}
          money={money}
          title={item.note || (item.type === 'gave' ? 'Gave' : 'Received')}
          sub={fmtShort(item.date)}
          extra={item.shared && item.shared.status !== 'confirmed' ? null : `Bal. ${money(item.run, item.run < 0)}`}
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
  const [photo, setPhoto] = useState(null);
  const [viewing, setViewing] = useState(false);
  const pop = usePop(amount);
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
      setPhoto(editing.photo || null);
    } else {
      setPhoto(null);
      setAmount('');
      setNote('');
      setDate(Date.now());
      setType(flow.type);
    }
  }, [active, flow?.type, flow?.editId]);

  if (!flow) return null;
  const contact = flow.contactId ? byId[flow.contactId] : null;
  cur = curOf(contact);
  money = moneyOf(contact);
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
  const attach = () => {
    if (!isNative) return;
    const run = async (src) => {
      try {
        const uri = await pickReceipt(src);
        if (uri) {
          if (photo && photo !== editing?.photo) deleteReceipt(photo);
          setPhoto(uri);
        }
      } catch (e) {
        Alert.alert('Could not add photo', String(e?.message || e));
      }
    };
    Alert.alert('Attach receipt', undefined, [
      { text: 'Take photo', onPress: () => run('camera') },
      { text: 'Choose from gallery', onPress: () => run('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  const closeFlow = () => {
    if (photo && photo !== editing?.photo) deleteReceipt(photo); // discard unsaved photo
    onClose();
  };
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
          <IconBtn icon="x" onPress={closeFlow} />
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
              renderItem={({ item, index }) => {
                const b = stats.bal[item.id] || 0;
                return (
                  <PressScale scaleTo={0.98} entering={enterRow(index)} layout={rowLayout} onPress={() => onPick(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
                    <Avatar name={item.name} />
                    <Text style={[s.rowTitle, { flex: 1, marginLeft: 14 }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={[s.rowSub, NUM, { color: b > 0 ? C.pos : b < 0 ? C.neg : C.faint }]}>{moneyOf(item)(b)}</Text>
                  </PressScale>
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
              <Animated.View style={pop}>
                <Text style={[s.amountBig, NUM, { color: amount ? C.text : C.faint }]} numberOfLines={1} adjustsFontSizeToFit>
                  <Text style={{ color: amount ? color : C.faint }}>{cur.symbol.trim()}</Text>
                  {display}
                </Text>
              </Animated.View>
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
              <View style={[s.dateRow, { marginTop: 10 }]}>
                {photo ? (
                  <View style={s.receiptChip}>
                    <Pressable onPress={() => setViewing(true)}>
                      <Image source={{ uri: photo }} style={s.receiptThumb} />
                    </Pressable>
                    <Text style={s.dateChipTxt}>Receipt</Text>
                    <Pressable hitSlop={8} onPress={() => (photo !== editing?.photo && deleteReceipt(photo), setPhoto(null))}>
                      <Feather name="x" size={15} color={C.sub} />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable onPress={attach} style={s.dateChip}>
                    <Feather name="paperclip" size={13} color={C.sub} />
                    <Text style={s.dateChipTxt}>Attach receipt</Text>
                  </Pressable>
                )}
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
                onPress={() => onSave(contact.id, type, Math.round(value * 100) / 100, note.trim(), date, editing?.id, photo)}
                style={({ pressed }) => [s.primary, { flex: 1 }, !(value > 0) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
              >
                <Text style={s.primaryTxt}>{editing ? 'Save changes' : 'Confirm'}</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
      <ReceiptViewer uri={viewing ? photo : null} onClose={() => setViewing(false)} />
    </Modal>
  );
}

function ReceiptViewer({ uri, onClose }) {
  if (!uri) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} style={s.viewer}>
        <Image source={{ uri }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />
        <Text style={[s.footHint, { marginTop: 16 }]}>Tap anywhere to close</Text>
      </Pressable>
    </Modal>
  );
}

// ───────────────────────── Welcome ─────────────────────────
const SLIDES = [
  { icon: 'book-open', title: 'Every balance,\nbeautifully kept', body: 'Record what you give and receive. Settle keeps a running balance for every person, client or friend.' },
  { icon: 'file-text', title: 'Statements, invoices\n& interest', body: 'Download PDF or Excel statements for any period, send invoices, and add interest when payments are late.' },
  { icon: 'shield', title: 'Private\nby default', body: 'Your data stays on your phone. Sign in only if you want sync across devices or a shared ledger.' },
];

function Welcome({ insets, onDone }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const ref = useRef(null);
  const last = page === SLIDES.length - 1;
  const go = (i) => {
    ref.current?.scrollTo({ x: i * width, animated: true });
    setPage(i);
  };
  return (
    <Modal visible animationType="fade" onRequestClose={onDone} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 20 }}>
        <View style={[s.topBar, { justifyContent: 'flex-end' }]}>
          {!last && (
            <Pressable onPress={onDone} hitSlop={10} style={{ padding: 8 }}>
              <Text style={[s.linkTxt, { color: C.sub }]}>Skip</Text>
            </Pressable>
          )}
        </View>
        <ScrollView
          ref={ref}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
          style={{ flex: 1 }}
        >
          {SLIDES.map((sl, i) => (
            <View key={i} style={{ width, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 36 }}>
              {page === i ? (
                <Animated.View key={'i' + i + page} entering={ANIM.zoomBouncy} style={s.welcomeIcon}>
                  <Feather name={sl.icon} size={44} color={C.onAccent} />
                </Animated.View>
              ) : (
                <View style={s.welcomeIcon}>
                  <Feather name={sl.icon} size={44} color={C.onAccent} />
                </View>
              )}
              <Text style={s.welcomeTitle}>{sl.title}</Text>
              <Text style={s.welcomeBody}>{sl.body}</Text>
            </View>
          ))}
        </ScrollView>
        <View style={s.dots}>
          {SLIDES.map((_, i) => (
            <Animated.View key={i} layout={rowLayout} style={[s.dot, page === i && s.dotOn]} />
          ))}
        </View>
        <PressScale onPress={() => (last ? onDone() : go(page + 1))} style={[s.primary, { marginHorizontal: 24 }]}>
          <Text style={s.primaryTxt}>{last ? 'Get started' : 'Next'}</Text>
        </PressScale>
      </View>
    </Modal>
  );
}

// ───────────────────────── Avatar picker ─────────────────────────
function AvatarSheet({ visible, current, name, onClose, onSave }) {
  const [emoji, setEmoji] = useState(null);
  const [bg, setBg] = useState(AVATAR_COLORS[0]);
  const [cat, setCat] = useState(AVATAR_CATEGORIES[0].key);
  const { width } = useWindowDimensions();
  useEffect(() => {
    if (visible) {
      setEmoji(current?.emoji || null);
      setBg(current?.bg || AVATAR_COLORS[0]);
      setCat(AVATAR_CATEGORIES[0].key);
    }
  }, [visible]);
  const cols = 8;
  const cell = Math.floor((Math.min(width, 520) - 36) / cols);
  const list = AVATAR_CATEGORIES.find((c) => c.key === cat).emojis;
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ alignItems: 'center', marginBottom: 12 }}>
        <Animated.View key={(emoji || '') + bg} entering={ANIM.zoomBouncy}>
          <ProfileAvatar avatar={emoji ? { emoji, bg } : null} name={name} size={86} />
        </Animated.View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 4, paddingBottom: 12 }}>
        {AVATAR_COLORS.map((c) => (
          <Pressable key={c} onPress={() => setBg(c)} style={[s.swatch, { backgroundColor: c }, bg === c && s.swatchOn]}>
            {bg === c && <Feather name="check" size={14} color={c === '#2A2A30' ? '#fff' : C.onAccent} />}
          </Pressable>
        ))}
      </ScrollView>
      <View style={s.catRow}>
        {AVATAR_CATEGORIES.map((c) => (
          <Pressable key={c.key} onPress={() => setCat(c.key)} style={[s.catTab, cat === c.key && s.catTabOn]} hitSlop={4}>
            <Text style={{ fontSize: 19 }} allowFontScaling={false}>
              {c.icon}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={[s.fieldLabel2, { marginTop: 10 }]}>{AVATAR_CATEGORIES.find((c) => c.key === cat).label.toUpperCase()}</Text>
      <FlatList
        key={cat}
        data={list}
        numColumns={cols}
        keyExtractor={(e, i) => e + i}
        style={{ height: Math.min(300, cell * 5.2) }}
        initialNumToRender={48}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <Pressable onPress={() => setEmoji(item)} style={[s.emojiCell, { width: cell, height: cell }, emoji === item && { backgroundColor: 'rgba(171,159,242,0.22)' }]}>
            <Text style={{ fontSize: cell * 0.6 }} allowFontScaling={false}>
              {item}
            </Text>
          </Pressable>
        )}
      />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        {!!current?.emoji && (
          <Pressable onPress={() => onSave(null)} style={({ pressed }) => [s.secondary, { paddingHorizontal: 18 }, pressed && { opacity: 0.8 }]}>
            <Text style={[s.secondaryTxt, { color: C.sub }]}>Remove</Text>
          </Pressable>
        )}
        <PressScale
          disabled={!emoji}
          onPress={() => onSave({ emoji, bg })}
          style={[s.primary, { flex: 1 }, !emoji && { opacity: 0.35 }]}
        >
          <Text style={s.primaryTxt}>{emoji ? 'Save avatar' : 'Pick an emoji'}</Text>
        </PressScale>
      </View>
    </Sheet>
  );
}

// ───────────────────────── Account ─────────────────────────
function AuthSheet({ visible, cloud, onClose }) {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (visible) setStep('email'), setCode(''), setPassword(''), setErr('');
  }, [visible]);
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const run = async (fn) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      {step === 'email' ? (
        <>
          <Text style={s.sheetTitle}>Sign in to Settle</Text>
          <Text style={[s.emptyHint, { textAlign: 'left', marginTop: -8, marginBottom: 14, paddingHorizontal: 4 }]}>
            We'll email you a 6-digit code. No password needed. Your data on this phone is kept and synced.
          </Text>
          <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.faint} keyboardType="email-address" autoCapitalize="none" autoComplete="email" style={s.input} autoFocus />
          {!!err && <Text style={[s.fieldNote, { color: C.neg, marginTop: -4, marginBottom: 8 }]}>{err}</Text>}
          <Pressable
            disabled={!validEmail || busy}
            onPress={() => (isReviewer(email) ? (setErr(''), setStep('password')) : run(async () => (await cloud.sendCode(email), setStep('code'))))}
            style={({ pressed }) => [s.primary, (!validEmail || busy) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.primaryTxt}>{busy ? 'Sending…' : 'Send code'}</Text>
          </Pressable>
        </>
      ) : step === 'password' ? (
        <>
          <Text style={s.sheetTitle}>App review sign-in</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor={C.faint}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={s.input}
            autoFocus
          />
          {!!err && <Text style={[s.fieldNote, { color: C.neg, marginTop: -4, marginBottom: 8 }]}>{err}</Text>}
          <Pressable
            disabled={!password || busy}
            onPress={() => run(async () => (await cloud.reviewerSignIn(email, password), onClose()))}
            style={({ pressed }) => [s.primary, (!password || busy) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.primaryTxt}>{busy ? 'Checking…' : 'Sign in'}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={s.sheetTitle}>Enter your code</Text>
          <Text style={[s.emptyHint, { textAlign: 'left', marginTop: -8, marginBottom: 14, paddingHorizontal: 4 }]}>Sent to {email.trim()}. Check spam if you don't see it.</Text>
          <TextInput
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            placeholderTextColor={C.faint}
            keyboardType="number-pad"
            style={[s.input, s.codeInput]}
            autoFocus
            textAlign="center"
          />
          {!!err && <Text style={[s.fieldNote, { color: C.neg, marginTop: -4, marginBottom: 8 }]}>{err}</Text>}
          <Pressable
            disabled={code.length !== 6 || busy}
            onPress={() => run(async () => (await cloud.verifyCode(email, code), onClose()))}
            style={({ pressed }) => [s.primary, (code.length !== 6 || busy) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.primaryTxt}>{busy ? 'Checking…' : 'Sign in'}</Text>
          </Pressable>
          <Pressable onPress={() => setStep('email')} style={{ alignItems: 'center', paddingVertical: 12 }}>
            <Text style={[s.linkTxt, { fontSize: 13 }]}>Use a different email</Text>
          </Pressable>
        </>
      )}
    </Sheet>
  );
}

function JoinSheet({ visible, defaultName, initialCode, onClose, onJoin }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (visible) setCode(initialCode || ''), setName(defaultName || ''), setErr('');
  }, [visible]);
  const ok = code.length === 8 && name.trim().length > 0;
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={s.sheetTitle}>Join a shared ledger</Text>
      <Text style={[s.emptyHint, { textAlign: 'left', marginTop: -8, marginBottom: 14, paddingHorizontal: 4 }]}>
        Enter the 8-character code you were sent. Settle adds the person to your contacts for you, and you'll both see the same balance.
      </Text>
      <TextInput
        value={code}
        onChangeText={(v) => setCode(v.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 8))}
        placeholder="ABCD1234"
        placeholderTextColor={C.faint}
        autoCapitalize="characters"
        style={[s.input, s.codeInput]}
        autoFocus
        textAlign="center"
      />
      <TextInput value={name} onChangeText={setName} placeholder="Your name (they'll see this)" placeholderTextColor={C.faint} style={s.input} />
      {!!err && <Text style={[s.fieldNote, { color: C.neg, marginTop: -4, marginBottom: 8 }]}>{err}</Text>}
      <Pressable
        disabled={!ok || busy}
        onPress={async () => {
          setBusy(true);
          setErr('');
          try {
            await onJoin(code, name.trim());
          } catch (e) {
            setErr(String(e?.message || e));
          } finally {
            setBusy(false);
          }
        }}
        style={({ pressed }) => [s.primary, (!ok || busy) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
      >
        <Text style={s.primaryTxt}>{busy ? 'Joining…' : 'Join'}</Text>
      </Pressable>
    </Sheet>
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
            <Image source={require('./assets/logo-mark.png')} style={s.lockLogoImg} />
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
function StatementScreen({ state, insets, money, interest, entries, byId, business, canExcel, onExcelUsed, onNeedPro, onClose }) {
  const [period, setPeriod] = useState('3M');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(APP.currency);
  const active = !!state;
  useEffect(() => {
    if (active) setPeriod('3M'), setCode(APP.currency);
  }, [active]);
  // currencies in use (an all-contacts statement covers one currency at a time)
  const codes = useMemo(() => {
    const set = new Set([APP.currency]);
    for (const id in byId) set.add(codeOf(byId[id]));
    return [...set];
  }, [byId]);

  const data = useMemo(() => {
    if (!state) return null;
    const p = PERIODS.find((x) => x.key === period);
    const start = periodStart(p.months);
    const inScope = (id) => byId[id] && (state.contactId ? id === state.contactId : codeOf(byId[id]) === code);
    const scoped = entries.filter((e) => inScope(e.contactId));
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
    const ints = Object.entries(interest || {}).filter(([id]) => inScope(id));
    const accrued = Math.round(ints.reduce((a, [, r]) => a + r.interest, 0) * 100) / 100;
    return { p, start, opening, closing: run + accrued, ledgerClosing: run, accrued, gave, got, rows, code };
  }, [state, period, entries, byId, interest, code]);

  if (!state || !data) return null;
  const contact = state.contactId ? byId[state.contactId] : null;
  money = contact ? moneyOf(contact) : moneyByCode(code);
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
    pdfActions(html, `Settle_Statement_${safeName(scopeName)}${contact ? '' : '_' + code}_${period}.pdf`, setBusy);
  };

  const downloadExcel = () => {
    if (!canExcel) return onNeedPro();
    onExcelUsed && onExcelUsed();
    const code = contact ? codeOf(contact) : data.code;
    const rows = [
      ['Statement', scopeName],
      ['Period', `${data.p.label} (${rangeLabel})`],
      ['Currency', code],
      [],
      ['Opening balance', r2(data.opening)],
      ['Total given', r2(data.gave)],
      ['Total received', r2(data.got)],
      ...(data.accrued ? [['Interest accrued to date', r2(data.accrued)]] : []),
      ['Closing balance', r2(data.closing)],
      [],
      ['Date', ...(contact ? [] : ['Contact']), 'Description', 'Given', 'Received', 'Balance', 'Receipt'],
      ...data.rows.map((r) => [
        isoDay(r.date),
        ...(contact ? [] : [byId[r.contactId]?.name || '']),
        r.note || (r.type === 'gave' ? 'Amount given' : 'Payment received'),
        r.type === 'gave' ? r2(r.amount) : '',
        r.type === 'got' ? r2(r.amount) : '',
        r2(r.run),
        r.photo ? 'Yes' : '',
      ]),
    ];
    excelExport(
      [{ name: 'Statement', rows, widths: contact ? [14, 34, 12, 12, 14, 9] : [14, 22, 34, 12, 12, 14, 9] }],
      `Settle_Statement_${safeName(scopeName)}${contact ? '' : '_' + code}_${period}.xlsx`,
      setBusy
    );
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

      {!contact && codes.length > 1 && (
        <View style={[s.filters, { justifyContent: 'center', marginTop: 14, marginBottom: 0 }]}>
          {codes.map((c) => (
            <Pressable key={c} onPress={() => setCode(c)} style={[s.filter, code === c && s.filterOn]}>
              <Text style={[s.filterTxt, code === c && { color: C.onAccent }]}>{c}</Text>
            </Pressable>
          ))}
        </View>
      )}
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
          renderItem={({ item, index }) => {
            const c = byId[item.contactId];
            const title = contact
              ? item.note || (item.type === 'gave' ? 'Gave' : 'Received')
              : `${item.type === 'gave' ? 'Gave to' : 'Received from'} ${c.name.split(' ')[0]}`;
            return <TxRow index={index} item={item} money={money} title={title} sub={contact ? fmtShort(item.date) : item.note || fmtShort(item.date)} extra={`Bal. ${money(item.run, item.run < 0)}`} />;
          }}
        />
        <View style={{ flexDirection: 'row', gap: 10, marginHorizontal: 20 }}>
          <Pressable disabled={busy} onPress={downloadExcel} style={({ pressed }) => [s.secondary, { flex: 1 }, (pressed || busy) && { opacity: 0.8 }]}>
            <Feather name="grid" size={17} color={C.pos} />
            <Text style={[s.secondaryTxt, { color: C.pos }]}>Excel</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={download} style={({ pressed }) => [s.primary, s.primaryRow, { flex: 1.4 }, (pressed || busy) && { opacity: 0.8 }]}>
            <Feather name="download" size={18} color={C.onAccent} />
            <Text style={s.primaryTxt}>{busy ? 'Preparing…' : 'PDF'}</Text>
          </Pressable>
        </View>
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
function InvoicesTab({ insets, money, invoices, byId, onNew, onOpen, freeLeft, onPro }) {
  const [filter, setFilter] = useState('all');
  const rows = invoices
    .filter((i) => byId[i.contactId])
    .map((i) => ({ ...i, st: invoiceStatus(i), t: invoiceTotals(i).total, due: invoiceDue(i), c: byId[i.contactId] }));
  const list = rows.filter((i) => filter === 'all' || (filter === 'paid' ? i.st === 'paid' : i.st !== 'paid')).sort((a, b) => b.issueDate - a.issueDate);
  // headline totals in the main currency; other currencies listed underneath
  const totals = {};
  for (const i of rows) {
    const code = codeOf(i.c);
    const t = (totals[code] = totals[code] || { out: 0, paid: 0 });
    t.out += i.due;
    t.paid += invoicePaid(i);
  }
  const main = totals[APP.currency] || { out: 0, paid: 0 };
  const others = Object.entries(totals).filter(([code, t]) => code !== APP.currency && (t.out || t.paid));
  const overdue = rows.filter((i) => i.st === 'overdue').length;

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
          {freeLeft !== null && (
            <Pressable onPress={onPro} style={s.freeLine}>
              <Text style={s.freeLineTxt}>
                {freeLeft > 0 ? `${freeLeft} of ${FREE_INVOICES} free invoices left` : `You've used your ${FREE_INVOICES} free invoices`}
              </Text>
              <Text style={[s.freeLineTxt, { color: C.accent }]}>Unlimited with Pro</Text>
            </Pressable>
          )}
          <View style={s.statGrid}>
            <StatCard label="Outstanding" value={money(main.out)} highlight />
            <StatCard label="Collected" value={money(main.paid)} color={C.pos} />
          </View>
          {others.length > 0 && (
            <Text style={[s.rangeTxt, { marginTop: 10 }]}>
              {others.map(([code, t]) => `${moneyByCode(code)(t.out)} outstanding`).join('  ·  ')}
            </Text>
          )}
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
              ['unpaid', 'Open'],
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
      renderItem={({ item, index }) => {
        const u = STATUS_UI[item.st];
        const m = moneyOf(item.c);
        return (
          <PressScale scaleTo={0.98} entering={enterRow(index)} layout={rowLayout} onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
            <Avatar name={item.c.name} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={s.rowTitle} numberOfLines={1}>
                {item.c.name}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 }}>
                {item.repeat && item.repeat !== 'none' && <Feather name="repeat" size={12} color={C.sub} />}
                <Text style={[s.rowSub, { marginTop: 0 }]} numberOfLines={1}>
                  {item.number} · {item.st === 'paid' ? 'Paid in full' : item.st === 'partial' || (item.st === 'overdue' && invoicePaid(item) > 0) ? `${m(item.due)} left` : `Due ${fmtDay(dueDate(item))}`}
                </Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[s.rowAmt, NUM]}>{m(item.t)}</Text>
              <Text style={[s.rowDelta, { color: u.color }]}>{u.label}</Text>
            </View>
          </PressScale>
        );
      }}
    />
  );
}

const blankItem = () => ({ key: uid(), desc: '', qty: '1', price: '' });

function InvoiceForm({ state, defaultPayLink, insets, cur, money, contacts, byId, nextNumber, onPick, onNewContact, onClose, onCreate }) {
  const [repeat, setRepeat] = useState('none');
  const [payLink, setPayLink] = useState('');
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
      setRepeat('none');
      setPayLink(defaultPayLink || '');
    }
  }, [active]);
  useEffect(() => setPicking(false), [state?.contactId]);

  if (!state) return null;
  const contact = state.contactId ? byId[state.contactId] : null;
  cur = curOf(contact);
  money = moneyOf(contact);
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
      repeat,
      payLink: payLink.trim(),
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

            <Text style={s.formLabel}>REPEAT</Text>
            <View style={s.filters2}>
              {REPEAT_OPTIONS.map((o) => (
                <Pressable key={o.key} onPress={() => setRepeat(o.key)} style={[s.filter, repeat === o.key && s.filterOn]}>
                  <Text style={[s.filterTxt, repeat === o.key && { color: C.onAccent }]}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
            {repeat !== 'none' && (
              <Text style={s.fieldNote}>A new invoice is created automatically {REPEAT_OPTIONS.find((o) => o.key === repeat).label.toLowerCase()}, starting {fmtDay(nextIssue(Date.now(), repeat))}.</Text>
            )}

            <Text style={s.formLabel}>DETAILS</Text>
            <View style={s.card}>
              <View style={[s.cardRow, { paddingVertical: 2 }]}>
                <Feather name="link" size={16} color={C.sub} />
                <TextInput
                  value={payLink}
                  onChangeText={setPayLink}
                  placeholder="Payment link (PayPal, Stripe, Venmo…)"
                  placeholderTextColor={C.faint}
                  autoCapitalize="none"
                  keyboardType="url"
                  style={[s.itemInput, { flex: 1, marginLeft: 10 }]}
                />
              </View>
              <View style={[s.cardRow, s.groupDivider]}>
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

function InvoiceView({ invoice, insets, byId, business, onClose, onRecordPayment, onRemovePayment, onStopRepeating, onDelete }) {
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  if (!invoice) return null;
  const contact = byId[invoice.contactId];
  if (!contact) return null;
  const money = moneyOf(contact);
  const st = invoiceStatus(invoice);
  const totals = invoiceTotals(invoice);
  const paid = invoicePaid(invoice);
  const due = invoiceDue(invoice);
  const repeating = invoice.repeat && invoice.repeat !== 'none';

  const download = () => {
    const html = invoiceHTML({
      business,
      invoice,
      contact,
      totals,
      paid,
      due,
      issueLabel: fmtDay(invoice.issueDate),
      dueLabel: invoice.dueDays === 0 ? 'on receipt' : fmtDay(dueDate(invoice)),
      statusLabel: STATUS_UI[st].label.toUpperCase(),
      status: st,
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
              {money(st === 'paid' ? totals.total : due)}
            </Text>
            <Text style={s.balanceSubMuted}>
              {st === 'paid'
                ? 'Paid in full'
                : `${paid > 0 ? `of ${money(totals.total)} · ` : ''}${invoice.dueDays === 0 ? 'Due on receipt' : `${st === 'overdue' ? 'Was due' : 'Due'} ${fmtDay(dueDate(invoice))}`}`}
            </Text>
            {paid > 0 && st !== 'paid' && (
              <View style={s.progress}>
                <View style={[s.progressFill, { width: `${Math.min(100, (paid / totals.total) * 100)}%` }]} />
              </View>
            )}
          </View>

          {repeating && (
            <View style={[s.card, s.cardRow, { marginTop: 22 }]}>
              <Feather name="repeat" size={17} color={C.accent} />
              <Text style={[s.groupText, { marginLeft: 10 }]}>
                Repeats {REPEAT_OPTIONS.find((r) => r.key === invoice.repeat)?.label.toLowerCase()} · next {fmtDay(nextIssue(invoice.issueDate, invoice.repeat))}
              </Text>
              <Pressable onPress={() => onStopRepeating(invoice)} hitSlop={8}>
                <Text style={[s.linkTxt, { color: C.neg }]}>Stop</Text>
              </Pressable>
            </View>
          )}

          <View style={[s.card, s.cardRow, { marginTop: repeating ? 10 : 24 }]}>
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

          <Text style={s.formLabel}>PAYMENTS</Text>
          <View style={s.card}>
            {(invoice.payments || []).length === 0 ? (
              <Text style={[s.rowSub, { paddingVertical: 8 }]}>No payments recorded yet.</Text>
            ) : (
              [...invoice.payments]
                .sort((a, b) => a.date - b.date)
                .map((p, i) => (
                  <Pressable key={p.id} onLongPress={() => onRemovePayment(invoice, p)} style={[s.sumRow, i > 0 && s.groupDivider, { paddingVertical: 10 }]}>
                    <View style={[s.txIcon, { width: 32, height: 32, backgroundColor: C.posBg }]}>
                      <Feather name="check" size={15} color={C.pos} />
                    </View>
                    <Text style={[s.groupText, { marginLeft: 10 }]}>{fmtDay(p.date)}</Text>
                    <Text style={[s.sumVal, NUM, { color: C.pos }]}>{money(p.amount)}</Text>
                  </Pressable>
                ))
            )}
            {paid > 0 && <Text style={[s.footHint, { textAlign: 'left', marginTop: 6 }]}>Hold a payment to remove it</Text>}
          </View>

          {!!invoice.payLink && (
            <View style={[s.card, s.cardRow, { marginTop: 12 }]}>
              <Feather name="link" size={16} color={C.accent} />
              <Text style={[s.rowSub, { flex: 1, marginLeft: 10, marginTop: 0 }]} numberOfLines={1}>
                {invoice.payLink}
              </Text>
            </View>
          )}

          {!!invoice.notes && (
            <View style={[s.card, { marginTop: 12 }]}>
              <Text style={s.rowSub}>Notes</Text>
              <Text style={[s.groupText, { marginTop: 4, lineHeight: 21 }]}>{invoice.notes}</Text>
            </View>
          )}
        </ScrollView>

        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20 }}>
          {st !== 'paid' && (
            <Pressable onPress={() => setPaying(true)} style={({ pressed }) => [s.secondary, { flex: 1 }, pressed && { opacity: 0.8 }]}>
              <Feather name="plus-circle" size={18} color={C.pos} />
              <Text style={[s.secondaryTxt, { color: C.pos }]}>Payment</Text>
            </Pressable>
          )}
          <Pressable disabled={busy} onPress={download} style={({ pressed }) => [s.primary, s.primaryRow, { flex: 1 }, (pressed || busy) && { opacity: 0.8 }]}>
            <Feather name="download" size={18} color={C.onAccent} />
            <Text style={s.primaryTxt}>{busy ? 'Preparing…' : 'PDF'}</Text>
          </Pressable>
        </View>
      </View>
      <PaymentSheet
        visible={paying}
        cur={curOf(contact)}
        money={money}
        due={due}
        onClose={() => setPaying(false)}
        onSave={(amount, date) => (onRecordPayment(invoice, amount, date), setPaying(false))}
      />
    </Modal>
  );
}

function PaymentSheet({ visible, cur, money, due, onClose, onSave }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(Date.now());
  useEffect(() => {
    if (visible) setAmount(String(due)), setDate(Date.now());
  }, [visible]);
  const v = Math.round((parseFloat(amount) || 0) * 100) / 100;
  const ok = v > 0 && v <= due + 0.005;
  const isToday = new Date(date).toDateString() === new Date().toDateString();
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={s.sheetTitle}>Record payment</Text>
      <View style={[s.card, s.cardRow, { paddingVertical: 2, backgroundColor: C.bg }]}>
        <Text style={[s.ratePct, { color: C.pos, marginRight: 4 }]}>{cur.symbol.trim()}</Text>
        <TextInput
          value={amount}
          onChangeText={(t) => setAmount(t.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
          keyboardType="decimal-pad"
          style={[s.rateInput, NUM, { flex: 1, color: C.pos }]}
          autoFocus
        />
      </View>
      <View style={[s.filters2, { marginTop: 12 }]}>
        <Pressable onPress={() => setAmount(String(due))} style={s.filter}>
          <Text style={s.filterTxt}>Full {money(due)}</Text>
        </Pressable>
        <Pressable onPress={() => setAmount(String(Math.round(due * 50) / 100))} style={s.filter}>
          <Text style={s.filterTxt}>Half</Text>
        </Pressable>
        <Pressable onPress={() => setDate(isToday ? Date.now() - DAY : Date.now())} style={[s.filter, { flexDirection: 'row', gap: 5, alignItems: 'center' }]}>
          <Feather name="calendar" size={13} color={C.sub} />
          <Text style={s.filterTxt}>{isToday ? 'Today' : fmtDay(date)}</Text>
        </Pressable>
        {isNative && (
          <Pressable
            onPress={() => (Platform.OS === 'android' ? openAndroidDatePicker(date, (ts) => setDate(ts + 12 * 3600000)) : null)}
            style={s.filter}
          >
            <Text style={s.filterTxt}>Pick date</Text>
          </Pressable>
        )}
      </View>
      {v > due + 0.005 && <Text style={[s.fieldNote, { color: C.neg }]}>That's more than the {money(due)} still due.</Text>}
      <Pressable disabled={!ok} onPress={() => onSave(v, date)} style={({ pressed }) => [s.primary, { marginTop: 18 }, !ok && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}>
        <Text style={s.primaryTxt}>{ok && v < due - 0.005 ? `Record ${money(v)} · ${money(due - v)} left` : 'Record payment'}</Text>
      </Pressable>
    </Sheet>
  );
}

// ───────────────────────── Sheets ─────────────────────────
const PRO_WHY = {
  sync: 'Cloud sync is part of Settle Pro',
  shared: `Free plan shares with up to ${FREE_SHARES} people`,
  sync: 'Back up all your contacts and use them on every phone',
  invoices: `You've used your ${FREE_INVOICES} free invoices`,
  excel: 'Excel export is part of Settle Pro',
  logo: 'Your logo on invoices is part of Settle Pro',
  backup: 'Back up your ledger and use it on every phone',
};
const planName = (p) => (p.type === 'in-app' ? 'Lifetime' : p.period === 'month' ? 'Monthly' : p.period === 'year' ? 'Yearly' : p.key);
const planEvery = (p) => (p.type === 'in-app' ? 'one-time' : p.period ? `/ ${p.period}` : '');

const AD_UNLOCK = { invoices: 'one more invoice', excel: 'one Excel export' };
function ProSheet({ reason, pro, onClose, onUnlocked }) {
  const [sel, setSel] = useState(null);
  const canAd = !pro.active && !!AD_UNLOCK[reason];
  const rewarded = useRewarded(canAd);
  useEffect(() => {
    if (reason) setSel((pro.plans.find((p) => p.period === 'year') || pro.plans[0])?.key || null);
  }, [reason, pro.plans.length]);
  const plan = pro.plans.find((p) => p.key === sel);
  const cta = !plan ? 'Continue' : plan.trial ? `Start ${plan.trial} free trial` : plan.type === 'in-app' ? `Buy for ${plan.price}` : `Subscribe for ${plan.price}`;
  return (
    <Sheet visible={!!reason} onClose={onClose}>
      <ScrollView style={{ maxHeight: 560 }} showsVerticalScrollIndicator={false} bounces={false}>
        <View style={s.proHead}>
          <View style={s.proHeadMark}>
            <Image source={require('./assets/logo-mark.png')} style={{ width: 40, height: 40 }} />
          </View>
          <Text style={s.proHeadTitle}>Settle Pro</Text>
          <Text style={s.proHeadSub}>{PRO_WHY[reason] || 'Everything Settle can do, on every phone you own'}</Text>
        </View>
        {PRO_FEATURES.map((f) => (
          <View key={f.title} style={s.proFeat}>
            <View style={s.proFeatIcon}>
              <Feather name={f.icon} size={16} color={C.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.groupText}>{f.title}</Text>
              <Text style={s.groupSub}>{f.body}</Text>
            </View>
          </View>
        ))}
        {pro.active ? (
          <Text style={[s.proNote, { color: C.pos }]}>Settle Pro is active on this phone.</Text>
        ) : pro.storeState === 'loading' ? (
          <Text style={s.proNote}>Loading prices from Google Play…</Text>
        ) : !pro.plans.length ? (
          <Text style={s.proNote}>Purchases aren't available right now. Settle needs to be installed from Google Play, and you need to be signed in to the Play Store.</Text>
        ) : (
          <View style={{ marginTop: 14, gap: 8 }}>
            {pro.plans.map((p) => {
              const on = p.key === sel;
              return (
                <Pressable key={p.key} onPress={() => setSel(p.key)} style={[s.planRow, on && s.planRowOn]}>
                  <View style={[s.radio, on && s.radioOn]}>{on && <View style={s.radioDot} />}</View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={s.groupTextInline}>{planName(p)}</Text>
                      {!!p.badge && (
                        <View style={s.planBadge}>
                          <Text style={s.planBadgeTxt}>{p.badge}</Text>
                        </View>
                      )}
                    </View>
                    {!!p.trial && <Text style={s.groupSub}>{p.trial} free, then {p.price}</Text>}
                  </View>
                  <Text style={[s.planPrice, NUM]}>{p.price}</Text>
                  <Text style={s.planEvery}> {planEvery(p)}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
      {!pro.active && !!pro.plans.length && (
        <Pressable
          disabled={!plan || pro.busy}
          onPress={() => pro.buy(plan)}
          style={({ pressed }) => [s.primary, { marginTop: 16 }, (!plan || pro.busy) && { opacity: 0.4 }, pressed && { opacity: 0.85 }]}
        >
          <Text style={s.primaryTxt}>{pro.busy ? 'Opening Google Play…' : cta}</Text>
        </Pressable>
      )}
      {!pro.active && (
        <>
          {plan?.type === 'subs' && <Text style={s.proFine}>Renews automatically. Cancel anytime in Google Play.</Text>}
          {canAd && rewarded.state !== 'none' && (
            <Pressable
              disabled={rewarded.state !== 'ready'}
              onPress={() => rewarded.show(reason, (ok) => ok && onUnlocked && onUnlocked(reason))}
              style={({ pressed }) => [s.adUnlock, rewarded.state !== 'ready' && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}
            >
              <Feather name="play-circle" size={16} color={C.accent} />
              <Text style={s.adUnlockTxt}>{rewarded.state === 'ready' ? `Watch a short ad for ${AD_UNLOCK[reason]}` : 'Loading ad…'}</Text>
            </Pressable>
          )}
          <Pressable onPress={pro.restore} style={{ alignItems: 'center', paddingVertical: 10 }}>
            <Text style={[s.linkTxt, { fontSize: 13 }]}>Restore purchase</Text>
          </Pressable>
        </>
      )}
    </Sheet>
  );
}

function RestoreSheet({ visible, onClose, onPickAuto, onPickFile }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (visible) setList(listAutoBackups());
  }, [visible]);
  const when = (name) => {
    const m = /(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})/.exec(name);
    return m ? fmtShort(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime()) : name;
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={s.sheetTitle}>Restore</Text>
      {list.length ? (
        <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
          {list.map((b) => (
            <Pressable key={b.uri} onPress={() => onPickAuto(b.uri)} style={({ pressed }) => [s.sheetRow, { paddingVertical: 13, gap: 12 }, pressed && { backgroundColor: C.surface2 }]}>
              <Feather name="shield" size={18} color={C.pos} />
              <Text style={s.groupText}>{when(b.name)}</Text>
              <Text style={s.curCode}>{b.size ? `${Math.max(1, Math.round(b.size / 1024))} KB` : ''}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <Text style={[s.emptyHint, { textAlign: 'left', paddingHorizontal: 4, marginBottom: 8 }]}>No automatic backups on this phone yet.</Text>
      )}
      <Pressable onPress={onPickFile} style={({ pressed }) => [s.sheetRow, { paddingVertical: 13, gap: 12 }, s.groupDivider, pressed && { backgroundColor: C.surface2 }]}>
        <Feather name="file" size={18} color={C.accent} />
        <Text style={[s.groupText, { color: C.accent }]}>Choose a backup file…</Text>
      </Pressable>
    </Sheet>
  );
}

function Sheet({ visible, onClose, children }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <Animated.View entering={ANIM.sheetIn} style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
          <View style={s.grabber} />
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ContactForm({ visible, initial, onCancel, onSave }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState(null); // null = app default
  useEffect(() => {
    if (visible) setName(initial?.name || ''), setPhone(initial?.phone || ''), setCurrency(initial?.currency || null);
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
      <Text style={[s.fieldLabel2]}>CURRENCY</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }} style={{ marginBottom: 8 }}>
        {[null, ...CURRENCIES.map((c) => c.code).filter((c) => c !== APP.currency)].map((code) => {
          const on = currency === code || (code === null && (!currency || currency === APP.currency));
          return (
            <Pressable key={code || 'default'} onPress={() => setCurrency(code)} style={[s.filter, on && s.filterOn]}>
              <Text style={[s.filterTxt, on && { color: C.onAccent }]}>{code ? `${curByCode(code).symbol.trim()} ${code}` : `${APP.currency} · default`}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {initial && (initial.currency || null) !== (currency || null) && (
        <Text style={[s.fieldNote, { marginTop: 0, marginBottom: 8 }]}>Existing amounts keep their numbers; only the currency label changes.</Text>
      )}
      <Pressable
        disabled={!ok}
        onPress={() => onSave(name.trim(), phone.trim(), currency && currency !== APP.currency ? currency : null)}
        style={({ pressed }) => [s.primary, { marginTop: 6 }, !ok && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
      >
        <Text style={s.primaryTxt}>{initial ? 'Save changes' : 'Add contact'}</Text>
      </Pressable>
    </Sheet>
  );
}

function RemindSheet({ state, money, profile, payLink, debtors, stats, byId, onPick, onClose }) {
  if (!state) return null;
  const c = state.contactId ? byId[state.contactId] : null;
  if (c) money = moneyOf(c);
  const bal = c ? stats.bal[c.id] || 0 : 0;
  const phone = digits(c?.phone);
  const int = c ? stats.interest[c.id] : null;
  const msg = c
    ? `Hi ${c.name.split(' ')[0]}, a friendly reminder that ${money(bal)} is outstanding${profile.trim() ? ` with ${profile.trim()}` : ''}${
        int && int.interest > 0 ? `, including ${money(int.interest)} interest (${interestLabel(c.interest)})` : ''
      }.${payLink ? ` You can pay here: ${payLink}` : ''} Thank you!`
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
                  <Text style={[s.rowAmt, NUM, { color: C.pos }]}>{moneyOf(d)(stats.bal[d.id])}</Text>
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
  adUnlock: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: C.line },
  adUnlockTxt: { fontFamily: F.s, fontSize: 14, color: C.accent },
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

  confirmChip: { backgroundColor: '#FFB86B', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  confirmChipTxt: { fontFamily: F.b, color: '#1A1205', fontSize: 13 },
  promo: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginHorizontal: 16, marginTop: 16, padding: 14, borderRadius: 16, backgroundColor: '#17141F', borderWidth: 1, borderColor: '#2C2545' },
  promoIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#221D36', alignItems: 'center', justifyContent: 'center' },
  promoTitle: { fontFamily: F.b, color: C.text, fontSize: 14.5 },
  promoBody: { fontFamily: F.m, color: C.sub, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  promoLink: { fontFamily: F.b, color: C.accent, fontSize: 12.5, marginTop: 8 },
  proTag: { fontFamily: F.b, fontSize: 9.5, letterSpacing: 0.6, color: C.accent, borderWidth: 1, borderColor: '#3A3160', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  freeLine: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 20, marginBottom: 4, paddingVertical: 6 },
  freeLineTxt: { fontFamily: F.m, color: C.sub, fontSize: 12.5 },
  proCard: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 16, marginTop: 18, padding: 16, borderRadius: 18, backgroundColor: '#1D1830', borderWidth: 1, borderColor: '#3A3160' },
  proCardOn: { backgroundColor: C.surface, borderColor: C.line },
  proMark: { width: 34, height: 34 },
  proTitle: { fontFamily: F.b, color: C.text, fontSize: 16 },
  proSub: { fontFamily: F.m, color: C.sub, fontSize: 12.5, marginTop: 2 },
  proHead: { alignItems: 'center', paddingTop: 4, paddingBottom: 18 },
  proHeadMark: { width: 72, height: 72, borderRadius: 22, backgroundColor: '#000', borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  proHeadTitle: { fontFamily: F.x, color: C.text, fontSize: 26, marginTop: 14, letterSpacing: -0.5 },
  proHeadSub: { fontFamily: F.m, color: C.sub, fontSize: 14, marginTop: 6, textAlign: 'center', paddingHorizontal: 20 },
  proFeat: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 4 },
  proFeatIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#221D36', alignItems: 'center', justifyContent: 'center' },
  proNote: { fontFamily: F.m, color: C.sub, fontSize: 13, marginTop: 16, paddingHorizontal: 4, lineHeight: 19 },
  proFine: { fontFamily: F.m, color: C.faint, fontSize: 11.5, textAlign: 'center', marginTop: 10 },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: C.surface2, borderWidth: 1.5, borderColor: 'transparent' },
  planRowOn: { borderColor: C.accent, backgroundColor: '#1D1830' },
  planPrice: { fontFamily: F.b, color: C.text, fontSize: 15 },
  planEvery: { fontFamily: F.m, color: C.sub, fontSize: 12 },
  planBadge: { backgroundColor: C.pos, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  planBadgeTxt: { fontFamily: F.b, color: '#06140D', fontSize: 10.5 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.faint, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent },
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
  groupTextInline: { fontFamily: F.m, color: C.text, fontSize: 15 },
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
  segPill: { position: 'absolute', left: 4, top: 4, bottom: 4, borderRadius: 10, backgroundColor: C.accent },
  screenLayer: { backgroundColor: C.bg, shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 24, elevation: 24 },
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
  logoThumb: { width: 22, height: 22, borderRadius: 6 },
  welcomeIcon: { width: 108, height: 108, borderRadius: 34, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 34 },
  welcomeTitle: { fontFamily: F.x, color: C.text, fontSize: 32, textAlign: 'center', letterSpacing: -0.8, lineHeight: 38 },
  welcomeBody: { fontFamily: F.m, color: C.sub, fontSize: 16, textAlign: 'center', lineHeight: 24, marginTop: 14 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 24 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.surface2 },
  dotOn: { width: 26, backgroundColor: C.accent },
  profileHero: { alignItems: 'center', paddingTop: 6, paddingBottom: 4 },
  pencil: { position: 'absolute', right: 0, bottom: 2, width: 32, height: 32, borderRadius: 16, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.bg },
  heroName: { fontFamily: F.x, color: C.text, fontSize: 20, marginTop: 12, letterSpacing: -0.3 },
  heroNameInput: { minWidth: 200, textAlign: 'center', paddingVertical: 2, borderBottomWidth: 1.5, borderBottomColor: C.accent },
  swatch: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderWidth: 2, borderColor: C.text },
  catRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.bg, borderRadius: 14, padding: 4 },
  catTab: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 10 },
  catTabOn: { backgroundColor: C.surface2 },
  emojiCell: { alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  shareCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 18, marginHorizontal: 16, marginTop: 10, padding: 14 },
  pendingBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(255,184,107,0.12)', borderRadius: 14, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14, paddingVertical: 12 },
  pendingTxt: { flex: 1, fontFamily: F.s, color: '#FFB86B', fontSize: 13.5 },
  codeInput: { fontFamily: F.x, fontSize: 26, letterSpacing: 6 },
  receiptChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, paddingRight: 10, paddingVertical: 4, borderRadius: 16, backgroundColor: C.surface },
  receiptThumb: { width: 28, height: 28, borderRadius: 8 },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  fieldLabel2: { fontFamily: F.s, color: C.faint, fontSize: 12, letterSpacing: 1, marginBottom: 8, marginTop: 2, paddingHorizontal: 4 },
  progress: { width: 180, height: 6, borderRadius: 3, backgroundColor: C.surface2, marginTop: 12, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: C.pos },
  otherCurRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  otherCur: { backgroundColor: C.surface, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  otherCurTxt: { fontFamily: F.b, fontSize: 13 },
  lockLogo: { width: 76, height: 76, borderRadius: 22, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  lockLogoImg: { width: 54, height: 54 },
  lockTitle: { fontFamily: F.x, color: C.text, fontSize: 22, marginTop: 20 },
});

// Shown only where a consent form applies (UK, EEA, Switzerland), so people can change their ad choice.
function AdChoicesRow() {
  const [need, setNeed] = useState(false);
  useEffect(() => {
    privacyOptionsRequired().then(setNeed);
  }, []);
  if (!need) return null;
  return (
    <Pressable onPress={() => openPrivacyOptions()} style={({ pressed }) => [s.groupRow, pressed && { backgroundColor: C.surface2 }]}>
      <Feather name="sliders" size={18} color={C.sub} />
      <Text style={s.groupText}>Ad privacy choices</Text>
      <Feather name="chevron-right" size={16} color={C.faint} />
    </Pressable>
  );
}
