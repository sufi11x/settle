import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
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
  Text,
  TextInput,
  View,
} from 'react-native';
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
  return k === 'Today' || k === 'Yesterday' ? `${k}, ${fmtTime(ts)}` : `${k.replace(/, \d{4}$/, '')}, ${fmtTime(ts)}`;
};
const digits = (p) => (p || '').replace(/[^\d+]/g, '');
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');
const colorFor = (name) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
};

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
  const [settings, setSettings] = useState({ currency: 'USD', name: '' });

  const [tab, setTab] = useState('home');
  const [openId, setOpenId] = useState(null);
  const [flow, setFlow] = useState(null); // {type:'gave'|'got', contactId|null, fixed?}
  const [contactForm, setContactForm] = useState(null); // {mode, id?, then?}
  const [remind, setRemind] = useState(null); // {contactId|null}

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
          setSettings({ currency: 'USD', name: '', ...(d.settings || {}) });
        }
      } catch (e) {}
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(STORE_KEY, JSON.stringify({ contacts, entries, settings })).catch(() => {});
  }, [contacts, entries, settings, loaded]);

  const ref = useRef({});
  ref.current = { flow, contactForm, remind, openId, tab };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const s = ref.current;
      if (s.contactForm) return setContactForm(null), true;
      if (s.flow) return setFlow(null), true;
      if (s.remind) return setRemind(null), true;
      if (s.openId) return setOpenId(null), true;
      if (s.tab !== 'home') return setTab('home'), true;
      return false;
    });
    return () => sub.remove();
  }, []);

  const stats = useMemo(() => {
    const bal = {};
    const last = {};
    for (const e of entries) {
      bal[e.contactId] = (bal[e.contactId] || 0) + (e.type === 'gave' ? e.amount : -e.amount);
      last[e.contactId] = Math.max(last[e.contactId] || 0, e.date);
    }
    let receive = 0;
    let pay = 0;
    for (const id in bal) bal[id] > 0 ? (receive += bal[id]) : (pay += -bal[id]);
    return { bal, last, receive, pay };
  }, [entries]);

  const byId = useMemo(() => Object.fromEntries(contacts.map((c) => [c.id, c])), [contacts]);
  const sorted = useMemo(
    () => [...contacts].sort((a, b) => (stats.last[b.id] || b.createdAt) - (stats.last[a.id] || a.createdAt)),
    [contacts, stats]
  );

  // actions
  const saveContact = (name, phone) => {
    if (contactForm?.mode === 'edit') {
      setContacts((cs) => cs.map((c) => (c.id === contactForm.id ? { ...c, name, phone } : c)));
    } else {
      const c = { id: uid(), name, phone, createdAt: Date.now() };
      setContacts((cs) => [c, ...cs]);
      if (contactForm?.then === 'flow') setFlow((f) => ({ ...f, contactId: c.id }));
      else setOpenId(c.id);
    }
    setContactForm(null);
  };
  const addEntry = (contactId, type, amount, note) => {
    setEntries((es) => [...es, { id: uid(), contactId, type, amount, note, date: Date.now() }]);
    setFlow(null);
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
        },
      },
    ]);
  const eraseAll = () =>
    Alert.alert('Erase all data?', 'Every contact and transaction on this device will be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Erase', style: 'destructive', onPress: () => (setContacts([]), setEntries([])) },
    ]);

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
          onFlow={(type) => setFlow({ type, contactId: open.id, fixed: true })}
          onRemind={() => setRemind({ contactId: open.id })}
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
              <ActivityTab insets={insets} money={money} entries={entries} byId={byId} onOpen={setOpenId} onDeleteEntry={deleteEntry} />
            )}
            {tab === 'settings' && (
              <SettingsTab
                insets={insets}
                settings={settings}
                onChange={(p) => setSettings((s) => ({ ...s, ...p }))}
                counts={{ contacts: contacts.length, entries: entries.length }}
                onErase={eraseAll}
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
        onSave={addEntry}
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
function ActivityTab({ insets, money, entries, byId, onOpen, onDeleteEntry }) {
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
      ListHeaderComponent={<Text style={[s.pageTitle, { paddingTop: insets.top + 14 }]}>Activity</Text>}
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
            onPress={() => onOpen(c.id)}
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
function SettingsTab({ insets, settings, onChange, counts, onErase }) {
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
      </View>
      <Text style={s.groupHint}>Shown on your home screen and in payment reminders.</Text>

      <Text style={s.groupLabel}>CURRENCY</Text>
      <View style={s.group}>
        {CURRENCIES.map((c, i) => {
          const on = c.code === settings.currency;
          return (
            <Pressable
              key={c.code}
              onPress={() => onChange({ currency: c.code })}
              style={({ pressed }) => [s.groupRow, i > 0 && s.groupDivider, pressed && { backgroundColor: C.surface2 }]}
            >
              <Text style={s.curSym}>{c.symbol.trim()}</Text>
              <Text style={s.groupText}>{c.name}</Text>
              {on ? <Feather name="check" size={18} color={C.accent} /> : <Text style={s.curCode}>{c.code}</Text>}
            </Pressable>
          );
        })}
      </View>

      <Text style={s.groupLabel}>DATA</Text>
      <View style={s.group}>
        <View style={s.groupRow}>
          <Feather name="lock" size={18} color={C.sub} />
          <Text style={s.groupText}>Stored privately on this device</Text>
        </View>
        <View style={[s.groupRow, s.groupDivider]}>
          <Feather name="database" size={18} color={C.sub} />
          <Text style={s.groupText}>
            {counts.contacts} contacts · {counts.entries} transactions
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
function ContactScreen({ insets, money, contact, balance, entries, onBack, onEdit, onDelete, onDeleteEntry, onFlow, onRemind }) {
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
        <IconBtn icon="more-horizontal" onPress={more} />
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
        <ActionButton
          icon="phone"
          label="Call"
          onPress={() => (phone ? Linking.openURL(`tel:${phone}`).catch(() => {}) : Alert.alert('No phone number', 'Edit this contact to add one.'))}
        />
      </View>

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
      ListFooterComponent={rows.length ? <Text style={s.footHint}>Hold a transaction to delete it</Text> : null}
      renderItem={({ item }) => (
        <TxRow
          item={item}
          money={money}
          title={item.note || (item.type === 'gave' ? 'Gave' : 'Received')}
          sub={fmtShort(item.date)}
          extra={`Bal. ${money(item.run)}`}
          onLongPress={() => onDeleteEntry(item.id)}
        />
      )}
    />
  );
}

// ───────────────────────── Entry flow (wallet-style send screen) ─────────────────────────
function EntryFlow({ flow, insets, cur, money, contacts, stats, byId, onClose, onPick, onNewContact, onSave }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [q, setQ] = useState('');
  const active = !!flow;
  useEffect(() => {
    if (active) setAmount(''), setNote(''), setQ('');
  }, [active, flow?.type]);

  if (!flow) return null;
  const gave = flow.type === 'gave';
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
          <Text style={s.topTitle}>{gave ? 'You Gave' : 'You Received'}</Text>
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

            <Pressable
              disabled={!(value > 0)}
              onPress={() => onSave(contact.id, flow.type, Math.round(value * 100) / 100, note.trim())}
              style={({ pressed }) => [s.primary, { marginHorizontal: 20 }, !(value > 0) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
            >
              <Text style={s.primaryTxt}>Confirm</Text>
            </Pressable>
          </KeyboardAvoidingView>
        )}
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
      <TextInput value={name} onChangeText={setName} placeholder="Full name" placeholderTextColor={C.faint} style={s.input} autoFocus autoCapitalize="words" />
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
  const msg = c
    ? `Hi ${c.name.split(' ')[0]}, a friendly reminder that ${money(bal)} is outstanding${profile.trim() ? ` with ${profile.trim()}` : ''}. Thank you!`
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
});
