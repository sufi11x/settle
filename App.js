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
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

// ---------- Theme ----------
const C = {
  ink: '#0B1220',
  ink2: '#1A2438',
  bg: '#F4F5F7',
  card: '#FFFFFF',
  text: '#0B1220',
  muted: '#6B7385',
  line: '#E6E8EC',
  gold: '#C9A227',
  get: '#0E9F6E', // money coming to you
  give: '#E0393E', // money you owe
};

// ---------- Strings ----------
const T = {
  en: {
    tagline: 'Credit & Udhaar Book',
    willGet: 'You will get',
    willGive: 'You will give',
    settled: 'Settled',
    search: 'Search customers',
    addCustomer: 'Add Customer',
    noCustomers: 'No customers yet',
    noCustomersHint: 'Add your first customer to start keeping track of credit.',
    name: 'Customer name',
    phone: 'Phone number (optional)',
    save: 'Save',
    cancel: 'Cancel',
    youGave: 'You Gave',
    youGot: 'You Got',
    amount: 'Amount',
    note: 'Note (optional) e.g. sugar, rice',
    entries: 'Entries',
    noEntries: 'No entries yet. Record what you gave or got below.',
    gave: 'Gave',
    got: 'Got',
    balance: 'Bal.',
    whatsapp: 'WhatsApp',
    sms: 'SMS',
    call: 'Call',
    remind: 'Send reminder',
    deleteEntry: 'Delete this entry?',
    deleteCustomer: 'Delete customer and all entries?',
    delete: 'Delete',
    holdToDelete: 'Long-press an entry to delete it',
    needName: 'Please enter a name',
    needAmount: 'Please enter an amount',
    customers: 'customers',
    noPhone: 'Add a phone number to send reminders',
    reminderMsg: (name, amt) =>
      `Hello ${name}, this is a friendly reminder that Rs ${amt} is pending on your account. Kindly clear it at your earliest convenience. Thank you!`,
    editCustomer: 'Edit Customer',
  },
  ur: {
    tagline: 'ادھار اور حساب کتاب',
    willGet: 'آپ نے لینے ہیں',
    willGive: 'آپ نے دینے ہیں',
    settled: 'حساب برابر',
    search: 'گاہک تلاش کریں',
    addCustomer: 'نیا گاہک',
    noCustomers: 'ابھی کوئی گاہک نہیں',
    noCustomersHint: 'ادھار کا حساب رکھنے کے لیے پہلا گاہک شامل کریں۔',
    name: 'گاہک کا نام',
    phone: 'فون نمبر (اختیاری)',
    save: 'محفوظ کریں',
    cancel: 'منسوخ',
    youGave: 'آپ نے دیے',
    youGot: 'آپ کو ملے',
    amount: 'رقم',
    note: 'تفصیل (اختیاری) مثلاً چینی، چاول',
    entries: 'اندراجات',
    noEntries: 'ابھی کوئی اندراج نہیں۔ نیچے سے دیے یا ملے درج کریں۔',
    gave: 'دیے',
    got: 'ملے',
    balance: 'بقایا',
    whatsapp: 'واٹس ایپ',
    sms: 'ایس ایم ایس',
    call: 'کال',
    remind: 'یاد دہانی بھیجیں',
    deleteEntry: 'یہ اندراج حذف کریں؟',
    deleteCustomer: 'گاہک اور تمام اندراجات حذف کریں؟',
    delete: 'حذف کریں',
    holdToDelete: 'حذف کرنے کے لیے اندراج کو دبا کر رکھیں',
    needName: 'براہ کرم نام لکھیں',
    needAmount: 'براہ کرم رقم لکھیں',
    customers: 'گاہک',
    noPhone: 'یاد دہانی کے لیے فون نمبر شامل کریں',
    reminderMsg: (name, amt) =>
      `السلام علیکم ${name}، آپ کے کھاتے میں Rs ${amt} بقایا ہیں۔ براہ کرم جلد ادائیگی کر دیں۔ شکریہ!`,
    editCustomer: 'گاہک میں ترمیم',
  },
};

// ---------- Helpers ----------
const STORE_KEY = 'settle:v1';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function money(n) {
  const v = Math.round(Math.abs(n));
  return v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ts) {
  const d = new Date(ts);
  const h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const hh = ((h + 11) % 12) + 1;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hh}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
function fmtShort(ts) {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function waNumber(phone) {
  let p = (phone || '').replace(/[^\d]/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (p.startsWith('0')) p = '92' + p.slice(1); // Pakistani local format 03xx -> 923xx
  return p;
}

function initials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
}

// ---------- App ----------
export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const [loaded, setLoaded] = useState(false);
  const [lang, setLang] = useState('en');
  const [customers, setCustomers] = useState([]);
  const [entries, setEntries] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [query, setQuery] = useState('');
  const [customerModal, setCustomerModal] = useState(null); // {mode:'add'|'edit', id?}
  const [entryModal, setEntryModal] = useState(null); // 'gave' | 'got'

  const t = T[lang];
  const rtl = lang === 'ur';

  // Load
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          setCustomers(d.customers || []);
          setEntries(d.entries || []);
          setLang(d.lang || 'en');
        }
      } catch (e) {}
      setLoaded(true);
    })();
  }, []);

  // Save
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify({ customers, entries, lang })).catch(() => {});
  }, [customers, entries, lang, loaded]);

  // Android back button
  const stateRef = useRef({});
  stateRef.current = { openId, customerModal, entryModal };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const s = stateRef.current;
      if (s.entryModal) return setEntryModal(null), true;
      if (s.customerModal) return setCustomerModal(null), true;
      if (s.openId) return setOpenId(null), true;
      return false;
    });
    return () => sub.remove();
  }, []);

  // Derived balances
  const stats = useMemo(() => {
    const bal = {};
    const last = {};
    for (const e of entries) {
      bal[e.customerId] = (bal[e.customerId] || 0) + (e.type === 'gave' ? e.amount : -e.amount);
      last[e.customerId] = Math.max(last[e.customerId] || 0, e.date);
    }
    let get = 0;
    let give = 0;
    for (const id in bal) {
      if (bal[id] > 0) get += bal[id];
      else give += -bal[id];
    }
    return { bal, last, get, give };
  }, [entries]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .sort((a, b) => (stats.last[b.id] || b.createdAt) - (stats.last[a.id] || a.createdAt));
  }, [customers, query, stats]);

  const open = customers.find((c) => c.id === openId);

  // Actions
  const saveCustomer = (name, phone) => {
    if (customerModal?.mode === 'edit') {
      setCustomers((cs) => cs.map((c) => (c.id === customerModal.id ? { ...c, name, phone } : c)));
    } else {
      const c = { id: uid(), name, phone, createdAt: Date.now() };
      setCustomers((cs) => [c, ...cs]);
      setOpenId(c.id);
    }
    setCustomerModal(null);
  };

  const addEntry = (amount, note) => {
    setEntries((es) => [
      ...es,
      { id: uid(), customerId: openId, type: entryModal, amount, note, date: Date.now() },
    ]);
    setEntryModal(null);
  };

  const deleteEntry = (id) =>
    Alert.alert(t.deleteEntry, '', [
      { text: t.cancel, style: 'cancel' },
      { text: t.delete, style: 'destructive', onPress: () => setEntries((es) => es.filter((e) => e.id !== id)) },
    ]);

  const deleteCustomer = (id) =>
    Alert.alert(t.deleteCustomer, '', [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.delete,
        style: 'destructive',
        onPress: () => {
          setOpenId(null);
          setCustomers((cs) => cs.filter((c) => c.id !== id));
          setEntries((es) => es.filter((e) => e.customerId !== id));
        },
      },
    ]);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.ink }} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      {open ? (
        <CustomerScreen
          t={t}
          rtl={rtl}
          insets={insets}
          customer={open}
          balance={stats.bal[open.id] || 0}
          entries={entries.filter((e) => e.customerId === open.id)}
          onBack={() => setOpenId(null)}
          onEdit={() => setCustomerModal({ mode: 'edit', id: open.id })}
          onDelete={() => deleteCustomer(open.id)}
          onDeleteEntry={deleteEntry}
          onAdd={(type) => setEntryModal(type)}
        />
      ) : (
        <HomeScreen
          t={t}
          rtl={rtl}
          insets={insets}
          lang={lang}
          setLang={setLang}
          stats={stats}
          list={list}
          total={customers.length}
          query={query}
          setQuery={setQuery}
          onOpen={setOpenId}
          onAdd={() => setCustomerModal({ mode: 'add' })}
        />
      )}

      <CustomerForm
        visible={!!customerModal}
        t={t}
        rtl={rtl}
        initial={customerModal?.mode === 'edit' ? customers.find((c) => c.id === customerModal.id) : null}
        onCancel={() => setCustomerModal(null)}
        onSave={saveCustomer}
      />
      <EntryForm
        visible={!!entryModal}
        type={entryModal}
        t={t}
        rtl={rtl}
        name={open?.name}
        onCancel={() => setEntryModal(null)}
        onSave={addEntry}
      />
    </View>
  );
}

// ---------- Home ----------
function HomeScreen({ t, rtl, insets, lang, setLang, stats, list, total, query, setQuery, onOpen, onAdd }) {
  const row = rtl ? 'row-reverse' : 'row';
  const align = rtl ? 'right' : 'left';
  return (
    <View style={{ flex: 1 }}>
      <View style={[s.header, { paddingTop: insets.top + 14 }]}>
        <View style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text style={s.brand}>Settle</Text>
            <Text style={[s.tagline, { textAlign: align }]}>{t.tagline}</Text>
          </View>
          <Pressable style={s.langBtn} onPress={() => setLang(lang === 'en' ? 'ur' : 'en')}>
            <Text style={s.langTxt}>{lang === 'en' ? 'اردو' : 'EN'}</Text>
          </Pressable>
        </View>

        <View style={[s.summary, { flexDirection: row }]}>
          <View style={s.sumCol}>
            <Text style={s.sumLabel}>{t.willGet}</Text>
            <Text style={[s.sumVal, { color: '#4ADE9B' }]}>Rs {money(stats.get)}</Text>
          </View>
          <View style={s.sumDivider} />
          <View style={s.sumCol}>
            <Text style={s.sumLabel}>{t.willGive}</Text>
            <Text style={[s.sumVal, { color: '#FF7A7E' }]}>Rs {money(stats.give)}</Text>
          </View>
        </View>
      </View>

      <View style={s.searchWrap}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={`${t.search}${total ? ` (${total} ${t.customers})` : ''}`}
          placeholderTextColor={C.muted}
          style={[s.search, { textAlign: align }]}
        />
      </View>

      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 100 }}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyIcon}>📒</Text>
            <Text style={s.emptyTitle}>{t.noCustomers}</Text>
            <Text style={s.emptyHint}>{t.noCustomersHint}</Text>
          </View>
        }
        renderItem={({ item }) => {
          const b = stats.bal[item.id] || 0;
          const color = b > 0 ? C.get : b < 0 ? C.give : C.muted;
          const label = b > 0 ? t.willGet : b < 0 ? t.willGive : t.settled;
          const lastTs = stats.last[item.id];
          return (
            <Pressable
              onPress={() => onOpen(item.id)}
              style={({ pressed }) => [s.custRow, { flexDirection: row, opacity: pressed ? 0.7 : 1 }]}
            >
              <View style={s.avatar}>
                <Text style={s.avatarTxt}>{initials(item.name)}</Text>
              </View>
              <View style={{ flex: 1, marginHorizontal: 12 }}>
                <Text style={[s.custName, { textAlign: align }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[s.custSub, { textAlign: align }]}>
                  {lastTs ? fmtShort(lastTs) : item.phone || '—'}
                </Text>
              </View>
              <View style={{ alignItems: rtl ? 'flex-start' : 'flex-end' }}>
                <Text style={[s.custAmt, { color }]}>Rs {money(b)}</Text>
                <Text style={[s.custLabel, { color }]}>{label}</Text>
              </View>
            </Pressable>
          );
        }}
      />

      <Pressable
        onPress={onAdd}
        style={({ pressed }) => [
          s.fab,
          { bottom: insets.bottom + 20, [rtl ? 'left' : 'right']: 20, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Text style={s.fabTxt}>＋  {t.addCustomer}</Text>
      </Pressable>
    </View>
  );
}

// ---------- Customer ----------
function CustomerScreen({ t, rtl, insets, customer, balance, entries, onBack, onEdit, onDelete, onDeleteEntry, onAdd }) {
  const row = rtl ? 'row-reverse' : 'row';
  const align = rtl ? 'right' : 'left';

  // running balance, newest first
  const rows = useMemo(() => {
    const sorted = [...entries].sort((a, b) => a.date - b.date);
    let run = 0;
    const out = sorted.map((e) => {
      run += e.type === 'gave' ? e.amount : -e.amount;
      return { ...e, run };
    });
    return out.reverse();
  }, [entries]);

  const color = balance > 0 ? C.get : balance < 0 ? C.give : C.muted;
  const label = balance > 0 ? t.willGet : balance < 0 ? t.willGive : t.settled;

  const openUrl = async (url) => {
    try {
      await Linking.openURL(url);
    } catch (e) {
      Alert.alert('Could not open app');
    }
  };
  const msg = encodeURIComponent(t.reminderMsg(customer.name, money(balance)));
  const hasPhone = !!(customer.phone || '').trim();

  return (
    <View style={{ flex: 1 }}>
      <View style={[s.header, { paddingTop: insets.top + 10, paddingBottom: 16 }]}>
        <View style={{ flexDirection: row, alignItems: 'center' }}>
          <Pressable onPress={onBack} hitSlop={12} style={s.iconBtn}>
            <Text style={s.iconTxt}>{rtl ? '→' : '←'}</Text>
          </Pressable>
          <Pressable onPress={onEdit} style={{ flex: 1, marginHorizontal: 10 }}>
            <Text style={[s.title, { textAlign: align }]} numberOfLines={1}>
              {customer.name}
            </Text>
            <Text style={[s.tagline, { textAlign: align }]}>{customer.phone || t.editCustomer}</Text>
          </Pressable>
          {hasPhone && (
            <Pressable onPress={() => openUrl(`tel:${customer.phone}`)} hitSlop={8} style={s.iconBtn}>
              <Text style={s.iconTxt}>✆</Text>
            </Pressable>
          )}
          <Pressable onPress={onDelete} hitSlop={8} style={[s.iconBtn, { marginLeft: 8 }]}>
            <Text style={[s.iconTxt, { fontSize: 16 }]}>🗑</Text>
          </Pressable>
        </View>

        <View style={s.balCard}>
          <Text style={s.sumLabel}>{label}</Text>
          <Text style={[s.balVal, { color: balance > 0 ? '#4ADE9B' : balance < 0 ? '#FF7A7E' : '#fff' }]}>
            Rs {money(balance)}
          </Text>
          {balance > 0 &&
            (hasPhone ? (
              <View style={{ flexDirection: row, marginTop: 12, gap: 10, alignSelf: 'stretch' }}>
                <Pressable style={[s.remBtn, { backgroundColor: '#25D366' }]} onPress={() => openUrl(`https://wa.me/${waNumber(customer.phone)}?text=${msg}`)}>
                  <Text style={s.remTxt}>{t.whatsapp}</Text>
                </Pressable>
                <Pressable style={[s.remBtn, { backgroundColor: '#33415C' }]} onPress={() => openUrl(`sms:${customer.phone}?body=${msg}`)}>
                  <Text style={s.remTxt}>{t.sms}</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={[s.tagline, { marginTop: 8 }]}>{t.noPhone}</Text>
            ))}
        </View>
      </View>

      <View style={[s.tableHead, { flexDirection: row }]}>
        <Text style={[s.th, { flex: 1.6, textAlign: align }]}>{t.entries}</Text>
        <Text style={[s.th, s.num]}>{t.gave}</Text>
        <Text style={[s.th, s.num]}>{t.got}</Text>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingBottom: 100 + insets.bottom }}
        ListEmptyComponent={<Text style={s.noEntries}>{t.noEntries}</Text>}
        ListFooterComponent={rows.length ? <Text style={s.hint}>{t.holdToDelete}</Text> : null}
        renderItem={({ item }) => (
          <Pressable onLongPress={() => onDeleteEntry(item.id)} style={[s.entryRow, { flexDirection: row }]}>
            <View style={{ flex: 1.6 }}>
              <Text style={[s.entryDate, { textAlign: align }]}>{fmtDate(item.date)}</Text>
              {!!item.note && (
                <Text style={[s.entryNote, { textAlign: align }]} numberOfLines={2}>
                  {item.note}
                </Text>
              )}
              <Text style={[s.entryRun, { textAlign: align }]}>
                {t.balance} Rs {money(item.run)}
              </Text>
            </View>
            <Text style={[s.num, s.cell, { color: C.give, backgroundColor: '#FDF1F1' }]}>
              {item.type === 'gave' ? money(item.amount) : ''}
            </Text>
            <Text style={[s.num, s.cell, { color: C.get, backgroundColor: '#EEF9F4' }]}>
              {item.type === 'got' ? money(item.amount) : ''}
            </Text>
          </Pressable>
        )}
      />

      <View style={[s.bottomBar, { paddingBottom: insets.bottom + 12, flexDirection: row }]}>
        <Pressable style={({ pressed }) => [s.actBtn, { backgroundColor: C.give, opacity: pressed ? 0.85 : 1 }]} onPress={() => onAdd('gave')}>
          <Text style={s.actTxt}>{t.youGave} ↑</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [s.actBtn, { backgroundColor: C.get, opacity: pressed ? 0.85 : 1 }]} onPress={() => onAdd('got')}>
          <Text style={s.actTxt}>{t.youGot} ↓</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ---------- Forms ----------
function Sheet({ visible, onCancel, children }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <Pressable style={s.backdrop} onPress={onCancel} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={s.grabber} />
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function CustomerForm({ visible, t, rtl, initial, onCancel, onSave }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => {
    if (visible) {
      setName(initial?.name || '');
      setPhone(initial?.phone || '');
    }
  }, [visible]);
  const align = rtl ? 'right' : 'left';
  const submit = () => {
    if (!name.trim()) return Alert.alert(t.needName);
    onSave(name.trim(), phone.trim());
  };
  return (
    <Sheet visible={visible} onCancel={onCancel}>
      <Text style={[s.sheetTitle, { textAlign: align }]}>{initial ? t.editCustomer : t.addCustomer}</Text>
      <TextInput value={name} onChangeText={setName} placeholder={t.name} placeholderTextColor={C.muted} style={[s.input, { textAlign: align }]} autoFocus />
      <TextInput value={phone} onChangeText={setPhone} placeholder={t.phone} placeholderTextColor={C.muted} keyboardType="phone-pad" style={[s.input, { textAlign: align }]} />
      <FormButtons t={t} rtl={rtl} onCancel={onCancel} onSave={submit} color={C.ink} />
    </Sheet>
  );
}

function EntryForm({ visible, type, t, rtl, name, onCancel, onSave }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (visible) {
      setAmount('');
      setNote('');
    }
  }, [visible]);
  const align = rtl ? 'right' : 'left';
  const color = type === 'gave' ? C.give : C.get;
  const submit = () => {
    const n = parseFloat(amount.replace(/,/g, ''));
    if (!n || n <= 0) return Alert.alert(t.needAmount);
    onSave(n, note.trim());
  };
  return (
    <Sheet visible={visible} onCancel={onCancel}>
      <Text style={[s.sheetTitle, { color, textAlign: align }]}>
        {type === 'gave' ? t.youGave : t.youGot}
        {name ? `  ·  ${name}` : ''}
      </Text>
      <View style={[s.amountWrap, { borderColor: color, flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        <Text style={[s.rs, { color }]}>Rs</Text>
        <TextInput
          value={amount}
          onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ''))}
          placeholder="0"
          placeholderTextColor="#B8BDC7"
          keyboardType="decimal-pad"
          style={[s.amountInput, { color, textAlign: align }]}
          autoFocus
        />
      </View>
      <TextInput value={note} onChangeText={setNote} placeholder={t.note} placeholderTextColor={C.muted} style={[s.input, { textAlign: align }]} />
      <FormButtons t={t} rtl={rtl} onCancel={onCancel} onSave={submit} color={color} />
    </Sheet>
  );
}

function FormButtons({ t, rtl, onCancel, onSave, color }) {
  return (
    <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: 12, marginTop: 8 }}>
      <Pressable style={[s.actBtn, { backgroundColor: '#EEF0F3' }]} onPress={onCancel}>
        <Text style={[s.actTxt, { color: C.text }]}>{t.cancel}</Text>
      </Pressable>
      <Pressable style={[s.actBtn, { backgroundColor: color }]} onPress={onSave}>
        <Text style={s.actTxt}>{t.save}</Text>
      </Pressable>
    </View>
  );
}

// ---------- Styles ----------
const s = StyleSheet.create({
  header: { backgroundColor: C.ink, paddingHorizontal: 20, paddingBottom: 22, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  brand: { color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: 0.5 },
  tagline: { color: '#9AA3B5', fontSize: 13, marginTop: 2 },
  title: { color: '#fff', fontSize: 20, fontWeight: '700' },
  langBtn: { borderWidth: 1, borderColor: C.gold, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 },
  langTxt: { color: C.gold, fontWeight: '700', fontSize: 14 },
  summary: { marginTop: 20, backgroundColor: C.ink2, borderRadius: 18, paddingVertical: 16 },
  sumCol: { flex: 1, alignItems: 'center' },
  sumDivider: { width: 1, backgroundColor: '#2C3852' },
  sumLabel: { color: '#9AA3B5', fontSize: 13, marginBottom: 4 },
  sumVal: { fontSize: 22, fontWeight: '800' },
  searchWrap: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  search: { backgroundColor: C.card, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, fontSize: 15, color: C.text, borderWidth: 1, borderColor: C.line },
  custRow: { backgroundColor: C.card, borderRadius: 16, padding: 14, marginTop: 10, alignItems: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EEF0F5', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: C.ink, fontWeight: '700', fontSize: 15 },
  custName: { fontSize: 16, fontWeight: '700', color: C.text },
  custSub: { fontSize: 12, color: C.muted, marginTop: 3 },
  custAmt: { fontSize: 16, fontWeight: '800' },
  custLabel: { fontSize: 11, marginTop: 3 },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 30 },
  emptyIcon: { fontSize: 48 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: C.text, marginTop: 12 },
  emptyHint: { fontSize: 14, color: C.muted, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  fab: { position: 'absolute', backgroundColor: C.ink, borderRadius: 30, paddingHorizontal: 22, paddingVertical: 16, elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  fabTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.ink2, alignItems: 'center', justifyContent: 'center' },
  iconTxt: { color: '#fff', fontSize: 20 },
  balCard: { marginTop: 16, backgroundColor: C.ink2, borderRadius: 18, padding: 16, alignItems: 'center' },
  balVal: { fontSize: 30, fontWeight: '800' },
  remBtn: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  remTxt: { color: '#fff', fontWeight: '700' },
  tableHead: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  th: { fontSize: 12, color: C.muted, fontWeight: '700', textTransform: 'uppercase' },
  num: { flex: 1, textAlign: 'center' },
  cell: { fontSize: 15, fontWeight: '700', alignSelf: 'stretch', textAlignVertical: 'center', paddingVertical: 8 },
  entryRow: { backgroundColor: C.card, marginHorizontal: 16, marginTop: 8, borderRadius: 14, overflow: 'hidden', paddingLeft: 12, alignItems: 'center' },
  entryDate: { fontSize: 12, color: C.muted, marginTop: 10 },
  entryNote: { fontSize: 14, color: C.text, marginTop: 3 },
  entryRun: { fontSize: 11, color: C.muted, marginTop: 4, marginBottom: 10 },
  noEntries: { textAlign: 'center', color: C.muted, padding: 30, lineHeight: 20 },
  hint: { textAlign: 'center', color: '#A3A9B6', fontSize: 12, marginTop: 14 },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.card, paddingHorizontal: 16, paddingTop: 12, gap: 12, borderTopWidth: 1, borderTopColor: C.line },
  actBtn: { flex: 1, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  actTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
  backdrop: { flex: 1, backgroundColor: 'rgba(5,10,20,0.5)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.line, marginBottom: 14 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: C.text, marginBottom: 14 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: C.text, marginBottom: 12, backgroundColor: '#FAFBFC' },
  amountWrap: { borderWidth: 2, borderRadius: 14, paddingHorizontal: 14, alignItems: 'center', marginBottom: 12 },
  rs: { fontSize: 22, fontWeight: '800', marginHorizontal: 4 },
  amountInput: { flex: 1, fontSize: 30, fontWeight: '800', paddingVertical: 10 },
});
