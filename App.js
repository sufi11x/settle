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
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts } from 'expo-font';
import {
  PlayfairDisplay_400Regular_Italic,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
} from '@expo-google-fonts/playfair-display';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

// ---------- Theme: black & royal purple ----------
const C = {
  bg: '#07060B',
  surface: '#121019',
  surface2: '#1B1825',
  line: '#272233',
  text: '#F5F3FA',
  muted: '#8D88A0',
  faint: '#5E596F',
  purple: '#8B5CF6',
  lilac: '#C4B5FD',
  gradA: '#6D28D9',
  gradB: '#2E1065',
  pos: '#7EE2B8', // owed to you
  neg: '#FB8DA0', // you owe
};
const SERIF = 'PlayfairDisplay_600SemiBold';
const SERIF_BOLD = 'PlayfairDisplay_700Bold';
const SERIF_ITALIC = 'PlayfairDisplay_400Regular_Italic';

const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham' },
  { code: 'SAR', symbol: 'SAR ', name: 'Saudi Riyal' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'PKR', symbol: 'Rs ', name: 'Pakistani Rupee' },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira' },
  { code: 'ZAR', symbol: 'R ', name: 'South African Rand' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', noDecimals: true },
];

// ---------- Helpers ----------
const STORE_KEY = 'settle:v2';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function makeMoney(cur) {
  return (n, { sign = false } = {}) => {
    const v = Math.abs(n);
    const fixed = cur.noDecimals ? Math.round(v).toString() : v.toFixed(2);
    const [i, d] = fixed.split('.');
    const body = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : '');
    const pre = sign && n < 0 ? '−' : sign && n > 0 ? '+' : '';
    return `${pre}${cur.symbol}${body}`;
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ts) {
  const d = new Date(ts);
  const h = d.getHours();
  const hh = ((h + 11) % 12) + 1;
  const m = d.getMinutes().toString().padStart(2, '0');
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} · ${hh}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
function fmtRelative(ts) {
  const days = Math.floor((Date.now() - ts) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  const d = new Date(ts);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
const digits = (p) => (p || '').replace(/[^\d+]/g, '');
const initials = (name) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');

// ---------- App ----------
export default function App() {
  const [fontsLoaded] = useFonts({
    PlayfairDisplay_400Regular_Italic,
    PlayfairDisplay_600SemiBold,
    PlayfairDisplay_700Bold,
  });
  return (
    <SafeAreaProvider>
      {fontsLoaded ? <Main /> : <View style={{ flex: 1, backgroundColor: C.bg }} />}
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [loaded, setLoaded] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [entries, setEntries] = useState([]);
  const [settings, setSettings] = useState({ currency: 'USD', business: '' });
  const [openId, setOpenId] = useState(null);
  const [query, setQuery] = useState('');
  const [contactModal, setContactModal] = useState(null); // {mode:'add'|'edit', id?}
  const [entryModal, setEntryModal] = useState(null); // 'gave' | 'got'
  const [settingsOpen, setSettingsOpen] = useState(false);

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
          setSettings({ currency: 'USD', business: '', ...(d.settings || {}) });
        }
      } catch (e) {}
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ contacts, entries, settings })).catch(() => {});
  }, [contacts, entries, settings, loaded]);

  const stateRef = useRef({});
  stateRef.current = { openId, contactModal, entryModal, settingsOpen };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const s = stateRef.current;
      if (s.entryModal) return setEntryModal(null), true;
      if (s.contactModal) return setContactModal(null), true;
      if (s.settingsOpen) return setSettingsOpen(false), true;
      if (s.openId) return setOpenId(null), true;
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
    for (const id in bal) {
      if (bal[id] > 0) receive += bal[id];
      else pay += -bal[id];
    }
    return { bal, last, receive, pay };
  }, [entries]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .sort((a, b) => (stats.last[b.id] || b.createdAt) - (stats.last[a.id] || a.createdAt));
  }, [contacts, query, stats]);

  const open = contacts.find((c) => c.id === openId);

  const saveContact = (name, phone) => {
    if (contactModal?.mode === 'edit') {
      setContacts((cs) => cs.map((c) => (c.id === contactModal.id ? { ...c, name, phone } : c)));
    } else {
      const c = { id: uid(), name, phone, createdAt: Date.now() };
      setContacts((cs) => [c, ...cs]);
      setOpenId(c.id);
    }
    setContactModal(null);
  };

  const addEntry = (amount, note) => {
    setEntries((es) => [...es, { id: uid(), contactId: openId, type: entryModal, amount, note, date: Date.now() }]);
    setEntryModal(null);
  };

  const deleteEntry = (id) =>
    Alert.alert('Delete entry?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => setEntries((es) => es.filter((e) => e.id !== id)) },
    ]);

  const deleteContact = (id) =>
    Alert.alert('Delete contact?', 'This removes the contact and their entire history.', [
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

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      {open ? (
        <ContactScreen
          insets={insets}
          money={money}
          business={settings.business}
          contact={open}
          balance={stats.bal[open.id] || 0}
          entries={entries.filter((e) => e.contactId === open.id)}
          onBack={() => setOpenId(null)}
          onEdit={() => setContactModal({ mode: 'edit', id: open.id })}
          onDelete={() => deleteContact(open.id)}
          onDeleteEntry={deleteEntry}
          onAdd={setEntryModal}
        />
      ) : (
        <HomeScreen
          insets={insets}
          money={money}
          stats={stats}
          list={list}
          total={contacts.length}
          query={query}
          setQuery={setQuery}
          onOpen={setOpenId}
          onAdd={() => setContactModal({ mode: 'add' })}
          onSettings={() => setSettingsOpen(true)}
        />
      )}

      <ContactForm
        visible={!!contactModal}
        initial={contactModal?.mode === 'edit' ? contacts.find((c) => c.id === contactModal.id) : null}
        onCancel={() => setContactModal(null)}
        onSave={saveContact}
      />
      <EntryForm
        visible={!!entryModal}
        type={entryModal}
        symbol={cur.symbol.trim()}
        name={open?.name}
        onCancel={() => setEntryModal(null)}
        onSave={addEntry}
      />
      <SettingsSheet
        visible={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
      />
    </View>
  );
}

// ---------- Home ----------
function HomeScreen({ insets, money, stats, list, total, query, setQuery, onOpen, onAdd, onSettings }) {
  const net = stats.receive - stats.pay;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 20 }}>
        <View style={s.rowBetween}>
          <View>
            <Text style={s.brand}>
              Settle<Text style={{ color: C.purple }}>.</Text>
            </Text>
            <Text style={s.tagline}>Every balance, beautifully kept.</Text>
          </View>
          <Pressable onPress={onSettings} hitSlop={10} style={s.iconBtn}>
            <Text style={s.iconTxt}>⚙︎</Text>
          </Pressable>
        </View>

        <LinearGradient colors={[C.gradA, C.gradB]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
          <Text style={s.heroLabel}>NET BALANCE</Text>
          <Text style={s.heroValue} numberOfLines={1} adjustsFontSizeToFit>
            {money(net, { sign: true })}
          </Text>
          <View style={s.heroSplit}>
            <View style={{ flex: 1 }}>
              <Text style={s.heroSubLabel}>To receive</Text>
              <Text style={[s.heroSubVal, { color: C.pos }]}>{money(stats.receive)}</Text>
            </View>
            <View style={s.heroDivider} />
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <Text style={s.heroSubLabel}>To pay</Text>
              <Text style={[s.heroSubVal, { color: C.neg }]}>{money(stats.pay)}</Text>
            </View>
          </View>
        </LinearGradient>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={total ? `Search ${total} contact${total > 1 ? 's' : ''}` : 'Search contacts'}
          placeholderTextColor={C.faint}
          style={s.search}
        />
        <Text style={s.section}>CONTACTS</Text>
      </View>

      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 110 }}
        ListEmptyComponent={
          <View style={s.empty}>
            <View style={s.emptyMark}>
              <Text style={s.emptyMarkTxt}>S</Text>
            </View>
            <Text style={s.emptyTitle}>Start your ledger</Text>
            <Text style={s.emptyHint}>
              Add a client, customer or friend, then record what you lend and what you receive. Settle keeps the
              balance for you.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const b = stats.bal[item.id] || 0;
          const color = b > 0 ? C.pos : b < 0 ? C.neg : C.muted;
          const label = b > 0 ? 'Owes you' : b < 0 ? 'You owe' : 'Settled';
          const lastTs = stats.last[item.id];
          return (
            <Pressable onPress={() => onOpen(item.id)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.surface2 }]}>
              <View style={s.avatar}>
                <Text style={s.avatarTxt}>{initials(item.name)}</Text>
              </View>
              <View style={{ flex: 1, marginHorizontal: 14 }}>
                <Text style={s.rowName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={s.rowSub}>{lastTs ? fmtRelative(lastTs) : 'No activity yet'}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[s.rowAmt, { color }]}>{money(b)}</Text>
                <Text style={[s.rowLabel, { color }]}>{label}</Text>
              </View>
            </Pressable>
          );
        }}
      />

      <Pressable onPress={onAdd} style={({ pressed }) => [s.fabWrap, { bottom: insets.bottom + 22, opacity: pressed ? 0.85 : 1 }]}>
        <LinearGradient colors={['#9D6BFF', '#6D28D9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.fab}>
          <Text style={s.fabTxt}>＋  New Contact</Text>
        </LinearGradient>
      </Pressable>
    </View>
  );
}

// ---------- Contact ----------
function ContactScreen({ insets, money, business, contact, balance, entries, onBack, onEdit, onDelete, onDeleteEntry, onAdd }) {
  const rows = useMemo(() => {
    const sorted = [...entries].sort((a, b) => a.date - b.date);
    let run = 0;
    return sorted
      .map((e) => {
        run += e.type === 'gave' ? e.amount : -e.amount;
        return { ...e, run };
      })
      .reverse();
  }, [entries]);

  const first = contact.name.split(' ')[0];
  const label = balance > 0 ? `${first} owes you` : balance < 0 ? `You owe ${first}` : 'All settled';
  const color = balance > 0 ? C.pos : balance < 0 ? C.neg : C.text;
  const phone = digits(contact.phone);
  const message =
    `Hi ${first}, just a friendly reminder that ${money(balance)} is outstanding` +
    (business ? ` with ${business}` : '') +
    `. Thank you!`;

  const openUrl = async (url) => {
    try {
      await Linking.openURL(url);
    } catch (e) {
      Alert.alert('Unable to open', 'The app needed for this action is not available.');
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
        <View style={s.rowBetween}>
          <Pressable onPress={onBack} hitSlop={10} style={s.iconBtn}>
            <Text style={s.iconTxt}>‹</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {!!phone && (
              <Pressable onPress={() => openUrl(`tel:${phone}`)} hitSlop={8} style={s.iconBtn}>
                <Text style={[s.iconTxt, { fontSize: 16 }]}>✆</Text>
              </Pressable>
            )}
            <Pressable onPress={onEdit} hitSlop={8} style={s.iconBtn}>
              <Text style={[s.iconTxt, { fontSize: 16 }]}>✎</Text>
            </Pressable>
            <Pressable onPress={onDelete} hitSlop={8} style={s.iconBtn}>
              <Text style={[s.iconTxt, { fontSize: 15 }]}>✕</Text>
            </Pressable>
          </View>
        </View>

        <Text style={s.contactName} numberOfLines={1}>
          {contact.name}
        </Text>
        {!!contact.phone && <Text style={s.tagline}>{contact.phone}</Text>}

        <LinearGradient colors={[C.gradA, C.gradB]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.hero, { marginTop: 16 }]}>
          <Text style={s.heroLabel}>{label.toUpperCase()}</Text>
          <Text style={[s.heroValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
            {money(balance)}
          </Text>
          {balance > 0 && (
            <View style={s.remindRow}>
              <RemindBtn label="Message" onPress={() => openUrl(`sms:${phone}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(message)}`)} disabled={!phone} />
              <RemindBtn label="WhatsApp" onPress={() => openUrl(`https://wa.me/${phone.replace('+', '')}?text=${encodeURIComponent(message)}`)} disabled={!phone} />
              <RemindBtn label="Share" onPress={() => Share.share({ message })} />
            </View>
          )}
        </LinearGradient>

        <View style={s.tableHead}>
          <Text style={[s.section, { flex: 1.7, marginTop: 0, marginBottom: 0 }]}>HISTORY</Text>
          <Text style={[s.section, s.num, { marginTop: 0, marginBottom: 0 }]}>GAVE</Text>
          <Text style={[s.section, s.num, { marginTop: 0, marginBottom: 0 }]}>RECEIVED</Text>
        </View>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 110 }}
        ListEmptyComponent={<Text style={s.noEntries}>No transactions yet.{'\n'}Record what you gave or received below.</Text>}
        ListFooterComponent={rows.length ? <Text style={s.hint}>Press and hold a transaction to delete it</Text> : null}
        renderItem={({ item }) => (
          <Pressable onLongPress={() => onDeleteEntry(item.id)} style={({ pressed }) => [s.entry, pressed && { backgroundColor: C.surface2 }]}>
            <View style={{ flex: 1.7, paddingVertical: 12, paddingLeft: 14 }}>
              <Text style={s.entryNote} numberOfLines={2}>
                {item.note || (item.type === 'gave' ? 'Amount given' : 'Payment received')}
              </Text>
              <Text style={s.entryDate}>{fmtDate(item.date)}</Text>
              <Text style={s.entryRun}>Balance {money(item.run)}</Text>
            </View>
            <Text style={[s.num, s.cell, { color: C.neg }]}>{item.type === 'gave' ? money(item.amount) : ''}</Text>
            <Text style={[s.num, s.cell, { color: C.pos }]}>{item.type === 'got' ? money(item.amount) : ''}</Text>
          </Pressable>
        )}
      />

      <View style={[s.bottomBar, { paddingBottom: insets.bottom + 14 }]}>
        <Pressable style={({ pressed }) => [s.actBtn, s.actGave, pressed && { opacity: 0.8 }]} onPress={() => onAdd('gave')}>
          <Text style={[s.actTxt, { color: C.neg }]}>↑  You Gave</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [s.actBtn, s.actGot, pressed && { opacity: 0.8 }]} onPress={() => onAdd('got')}>
          <Text style={[s.actTxt, { color: C.pos }]}>↓  You Received</Text>
        </Pressable>
      </View>
    </View>
  );
}

function RemindBtn({ label, onPress, disabled }) {
  return (
    <Pressable
      onPress={disabled ? () => Alert.alert('No phone number', 'Add a phone number to this contact to send reminders directly.') : onPress}
      style={({ pressed }) => [s.remBtn, (pressed || disabled) && { opacity: disabled ? 0.45 : 0.75 }]}
    >
      <Text style={s.remTxt}>{label}</Text>
    </Pressable>
  );
}

// ---------- Sheets ----------
function Sheet({ visible, onCancel, children, tall }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <Pressable style={s.backdrop} onPress={onCancel} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 20 }, tall && { maxHeight: '80%' }]}>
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
    if (visible) {
      setName(initial?.name || '');
      setPhone(initial?.phone || '');
    }
  }, [visible]);
  const submit = () => {
    if (!name.trim()) return Alert.alert('Name required', 'Please enter a name for this contact.');
    onSave(name.trim(), phone.trim());
  };
  return (
    <Sheet visible={visible} onCancel={onCancel}>
      <Text style={s.sheetTitle}>{initial ? 'Edit Contact' : 'New Contact'}</Text>
      <Text style={s.fieldLabel}>NAME</Text>
      <TextInput value={name} onChangeText={setName} placeholder="e.g. Olivia Bennett" placeholderTextColor={C.faint} style={s.input} autoFocus autoCapitalize="words" />
      <Text style={s.fieldLabel}>PHONE (OPTIONAL)</Text>
      <TextInput value={phone} onChangeText={setPhone} placeholder="+1 555 012 3456" placeholderTextColor={C.faint} keyboardType="phone-pad" style={s.input} />
      <Text style={s.fieldHint}>Include the country code to send WhatsApp reminders.</Text>
      <FormButtons onCancel={onCancel} onSave={submit} />
    </Sheet>
  );
}

function EntryForm({ visible, type, symbol, name, onCancel, onSave }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (visible) {
      setAmount('');
      setNote('');
    }
  }, [visible]);
  const color = type === 'gave' ? C.neg : C.pos;
  const submit = () => {
    const n = parseFloat(amount.replace(/,/g, ''));
    if (!n || n <= 0) return Alert.alert('Amount required', 'Please enter an amount greater than zero.');
    onSave(Math.round(n * 100) / 100, note.trim());
  };
  return (
    <Sheet visible={visible} onCancel={onCancel}>
      <Text style={s.sheetTitle}>{type === 'gave' ? 'You Gave' : 'You Received'}</Text>
      {!!name && <Text style={[s.tagline, { marginTop: -8, marginBottom: 16 }]}>{type === 'gave' ? `to ${name}` : `from ${name}`}</Text>}
      <View style={[s.amountWrap, { borderColor: color }]}>
        <Text style={[s.amountSym, { color }]}>{symbol}</Text>
        <TextInput
          value={amount}
          onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ''))}
          placeholder="0.00"
          placeholderTextColor={C.faint}
          keyboardType="decimal-pad"
          style={[s.amountInput, { color }]}
          autoFocus
        />
      </View>
      <Text style={s.fieldLabel}>NOTE (OPTIONAL)</Text>
      <TextInput value={note} onChangeText={setNote} placeholder="e.g. Invoice #1042, dinner, rent" placeholderTextColor={C.faint} style={s.input} />
      <FormButtons onCancel={onCancel} onSave={submit} />
    </Sheet>
  );
}

function SettingsSheet({ visible, settings, onClose, onChange }) {
  return (
    <Sheet visible={visible} onCancel={onClose}>
      <Text style={s.sheetTitle}>Settings</Text>
      <Text style={s.fieldLabel}>YOUR NAME OR BUSINESS</Text>
      <TextInput
        value={settings.business}
        onChangeText={(v) => onChange({ business: v })}
        placeholder="Shown in payment reminders"
        placeholderTextColor={C.faint}
        style={s.input}
      />
      <Text style={s.fieldLabel}>CURRENCY</Text>
      <ScrollView style={{ maxHeight: 250 }} showsVerticalScrollIndicator={false}>
        {CURRENCIES.map((c) => {
          const on = c.code === settings.currency;
          return (
            <Pressable key={c.code} onPress={() => onChange({ currency: c.code })} style={[s.curRow, on && s.curRowOn]}>
              <Text style={[s.curSym, on && { color: C.lilac }]}>{c.symbol.trim()}</Text>
              <Text style={s.curName}>{c.name}</Text>
              <Text style={[s.curCode, on && { color: C.lilac }]}>{on ? '●' : c.code}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable style={[s.doneBtn, s.primaryBtn]} onPress={onClose}>
        <Text style={[s.actTxt, { color: '#fff' }]}>Done</Text>
      </Pressable>
    </Sheet>
  );
}

function FormButtons({ onCancel, onSave }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
      <Pressable style={[s.actBtn, { backgroundColor: C.surface2 }]} onPress={onCancel}>
        <Text style={[s.actTxt, { color: C.muted }]}>Cancel</Text>
      </Pressable>
      <Pressable style={[s.actBtn, s.primaryBtn]} onPress={onSave}>
        <Text style={[s.actTxt, { color: '#fff' }]}>Save</Text>
      </Pressable>
    </View>
  );
}

// ---------- Styles ----------
const s = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { fontFamily: SERIF_BOLD, color: C.text, fontSize: 34, letterSpacing: 0.3 },
  tagline: { fontFamily: SERIF_ITALIC, color: C.muted, fontSize: 14, marginTop: 2 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  iconTxt: { color: C.text, fontSize: 20, lineHeight: 24 },

  hero: { marginTop: 20, borderRadius: 22, padding: 20, overflow: 'hidden' },
  heroLabel: { color: 'rgba(255,255,255,0.65)', fontSize: 11, letterSpacing: 1.6, fontWeight: '600' },
  heroValue: { fontFamily: SERIF, color: '#fff', fontSize: 40, marginTop: 6 },
  heroSplit: { flexDirection: 'row', marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.2)' },
  heroDivider: { width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.2)', marginHorizontal: 12 },
  heroSubLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },
  heroSubVal: { fontSize: 18, fontWeight: '700', marginTop: 3 },

  search: { marginTop: 18, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 16, paddingVertical: 12, fontSize: 15, color: C.text },
  section: { color: C.faint, fontSize: 11, letterSpacing: 1.6, fontWeight: '700', marginTop: 22, marginBottom: 8 },

  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#241B3A', borderWidth: 1, borderColor: '#3A2C5C', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontFamily: SERIF, color: C.lilac, fontSize: 16 },
  rowName: { color: C.text, fontSize: 16, fontWeight: '600' },
  rowSub: { color: C.muted, fontSize: 12, marginTop: 3 },
  rowAmt: { fontSize: 16, fontWeight: '700' },
  rowLabel: { fontSize: 11, marginTop: 3, opacity: 0.85 },

  empty: { alignItems: 'center', paddingTop: 30, paddingHorizontal: 24 },
  emptyMark: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: '#3A2C5C', backgroundColor: '#17122A', alignItems: 'center', justifyContent: 'center' },
  emptyMarkTxt: { fontFamily: SERIF_BOLD, color: C.purple, fontSize: 30 },
  emptyTitle: { fontFamily: SERIF, color: C.text, fontSize: 22, marginTop: 16 },
  emptyHint: { color: C.muted, fontSize: 14, textAlign: 'center', marginTop: 8, lineHeight: 21 },

  fabWrap: { position: 'absolute', right: 20, borderRadius: 30, elevation: 10, shadowColor: C.purple, shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  fab: { borderRadius: 30, paddingHorizontal: 24, paddingVertical: 16 },
  fabTxt: { color: '#fff', fontWeight: '700', fontSize: 15, letterSpacing: 0.3 },

  contactName: { fontFamily: SERIF_BOLD, color: C.text, fontSize: 30, marginTop: 18 },
  remindRow: { flexDirection: 'row', gap: 8, marginTop: 18 },
  remBtn: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  remTxt: { color: '#fff', fontWeight: '600', fontSize: 13 },

  tableHead: { flexDirection: 'row', marginTop: 22, marginBottom: 10 },
  num: { flex: 1, textAlign: 'right', paddingRight: 14 },
  cell: { fontSize: 14, fontWeight: '700', alignSelf: 'center' },
  entry: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.line, marginBottom: 8, alignItems: 'center' },
  entryNote: { color: C.text, fontSize: 15, fontWeight: '500' },
  entryDate: { color: C.muted, fontSize: 12, marginTop: 4 },
  entryRun: { color: C.faint, fontSize: 11, marginTop: 3 },
  noEntries: { textAlign: 'center', color: C.muted, padding: 30, lineHeight: 22 },
  hint: { textAlign: 'center', color: C.faint, fontSize: 12, marginTop: 10 },

  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingTop: 14, backgroundColor: 'rgba(7,6,11,0.96)', borderTopWidth: 1, borderTopColor: C.line },
  actBtn: { flex: 1, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  actGave: { backgroundColor: '#22121A', borderWidth: 1, borderColor: '#4A2030' },
  actGot: { backgroundColor: '#0F2019', borderWidth: 1, borderColor: '#1E4636' },
  actTxt: { fontWeight: '700', fontSize: 15, letterSpacing: 0.2 },
  primaryBtn: { backgroundColor: '#7C3AED' },
  doneBtn: { borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 14 },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, borderColor: C.line, paddingHorizontal: 22, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 16 },
  sheetTitle: { fontFamily: SERIF_BOLD, color: C.text, fontSize: 24, marginBottom: 14 },
  fieldLabel: { color: C.faint, fontSize: 11, letterSpacing: 1.4, fontWeight: '700', marginBottom: 6 },
  fieldHint: { color: C.faint, fontSize: 12, marginTop: -6, marginBottom: 12 },
  input: { backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, color: C.text, marginBottom: 14 },
  amountWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 16, marginBottom: 16, backgroundColor: C.bg },
  amountSym: { fontFamily: SERIF, fontSize: 28, marginRight: 6 },
  amountInput: { flex: 1, fontFamily: SERIF, fontSize: 34, paddingVertical: 10 },

  curRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12, marginBottom: 4 },
  curRowOn: { backgroundColor: '#1E1630', borderWidth: 1, borderColor: '#3A2C5C' },
  curSym: { width: 48, color: C.muted, fontSize: 16, fontWeight: '700' },
  curName: { flex: 1, color: C.text, fontSize: 15 },
  curCode: { color: C.faint, fontSize: 12, fontWeight: '700' },
});
