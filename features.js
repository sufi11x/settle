// Device features: backup files, app lock, phone contacts, date picker, notifications.
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths, Directory } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as XLSX from 'xlsx';
import * as LocalAuthentication from 'expo-local-authentication';
import { Contact, requestPermissionsAsync as requestContactsPermission } from 'expo-contacts';
import * as Notifications from 'expo-notifications';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

export const isNative = Platform.OS === 'android' || Platform.OS === 'ios';

// ───────── Backup & restore ─────────
const BACKUP_FORMAT = 'settle-backup';

export async function exportBackup(data) {
  const stamp = new Date().toISOString().slice(0, 10);
  const name = `Settle_Backup_${stamp}.json`;
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: Date.now(), ...data }));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: name });
  return name;
}

export function parseBackup(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch (e) {
    throw new Error('This file could not be read. Choose a Settle backup (.json).');
  }
  if (d?.format !== BACKUP_FORMAT || !Array.isArray(d.contacts) || !Array.isArray(d.entries)) {
    throw new Error('This file is not a Settle backup.');
  }
  return { contacts: d.contacts, entries: d.entries, invoices: Array.isArray(d.invoices) ? d.invoices : [], settings: d.settings || {}, exportedAt: d.exportedAt };
}

export async function pickBackup() {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', 'application/octet-stream'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const text = await new File(res.assets[0].uri).text();
  return parseBackup(text);
}

// ───────── Automatic backups ─────────
// Saved inside the app (which Android also copies to the user's Google account
// backup) and, if the user picked one, into a folder of their choice.
export const AUTO_FREQ = { daily: 86400000, weekly: 7 * 86400000 };
export const AUTO_KEEP = 10;
const autoDir = () => {
  const d = new Directory(Paths.document, 'backups');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};
const autoName = (ts) => {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `Settle_Auto_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json`;
};
const isAuto = (f) => f instanceof File && /^Settle_Auto_.*\.json$/.test(f.name);

export function autoBackupDue(cfg, last, now = Date.now()) {
  if (!cfg || cfg.on === false) return false;
  return !last || now - last >= (AUTO_FREQ[cfg.freq] || AUTO_FREQ.daily);
}

export async function runAutoBackup(data, cfg) {
  const ts = Date.now();
  const json = JSON.stringify({ format: BACKUP_FORMAT, version: 1, exportedAt: ts, auto: true, ...data });
  const name = autoName(ts);
  const dir = autoDir();
  const f = new File(dir, name);
  if (f.exists) f.delete();
  f.create();
  f.write(json);
  // keep only the newest copies
  const old = dir.list().filter(isAuto).sort((a, b) => (a.name < b.name ? 1 : -1)).slice(AUTO_KEEP);
  old.forEach((x) => {
    try {
      x.delete();
    } catch (e) {}
  });
  let folderOk = null;
  if (cfg?.folderUri) {
    try {
      const out = new Directory(cfg.folderUri);
      const prev = out.list().filter(isAuto).sort((a, b) => (a.name < b.name ? 1 : -1));
      const nf = out.createFile(name, 'application/json');
      nf.write(json);
      prev.slice(AUTO_KEEP - 1).forEach((x) => {
        try {
          x.delete();
        } catch (e) {}
      });
      folderOk = true;
    } catch (e) {
      folderOk = false;
    }
  }
  return { at: ts, name, folderOk };
}

export function listAutoBackups() {
  try {
    return autoDir()
      .list()
      .filter(isAuto)
      .sort((a, b) => (a.name < b.name ? 1 : -1))
      .map((f) => ({ uri: f.uri, name: f.name, size: f.size || 0 }));
  } catch (e) {
    return [];
  }
}

export async function readAutoBackup(uri) {
  return parseBackup(await new File(uri).text());
}

export async function pickBackupFolder() {
  const dir = await Directory.pickDirectoryAsync();
  if (!dir) return null;
  let label = 'Chosen folder';
  try {
    label = decodeURIComponent(dir.uri.split('/').pop() || '').replace(/^primary:/, 'Phone/').replace(/^.*:/, '') || label;
  } catch (e) {}
  return { uri: dir.uri, name: label };
}

// ───────── App lock (fingerprint / face / phone PIN) ─────────
export async function canLock() {
  if (!isNative) return false;
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  return level > 0; // 0 = no screen lock set up on the phone
}

export async function authenticate(promptMessage = 'Unlock Settle') {
  if (!isNative) return true;
  const r = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: 'Cancel', disableDeviceFallback: false });
  return !!r.success;
}

// ───────── Phone contacts ─────────
export async function pickPhoneContact() {
  const perm = await requestContactsPermission();
  if (!perm.granted) throw new Error('Allow Settle to access contacts in your phone settings to import.');
  const c = await Contact.presentPicker();
  if (!c) return null;
  const [name, phones] = await Promise.all([c.getFullName(), c.getPhones()]);
  return { name: (name || '').trim(), phone: (phones?.[0]?.number || '').trim() };
}

// ───────── Date picker ─────────
// Android uses the system dialog; iOS shows an inline picker (handled by the caller).
export function openAndroidDatePicker(value, onPick) {
  DateTimePickerAndroid.open({
    value: new Date(value),
    mode: 'date',
    maximumDate: new Date(),
    onChange: (event, date) => {
      if (event.type === 'set' && date) onPick(date.getTime());
    },
  });
}

// ───────── Notifications ─────────
if (isNative) {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
  } catch (e) {}
}

export async function enableNotifications() {
  if (!isNative) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', { name: 'Reminders', importance: Notifications.AndroidImportance.DEFAULT });
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return !!req.granted;
}

export async function rescheduleNotifications(items) {
  if (!isNative) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = Date.now() + 10000;
  const upcoming = items
    .filter((i) => i.date > now)
    .sort((a, b) => a.date - b.date)
    .slice(0, 50); // stay well under platform limits
  for (const i of upcoming) {
    await Notifications.scheduleNotificationAsync({
      content: { title: i.title, body: i.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: i.date, channelId: 'reminders' },
    });
  }
}

export async function disableNotifications() {
  if (!isNative) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
}

// Remove everything personal that Settle keeps as files on this phone
// (receipt photos, automatic backups) and any scheduled reminders. Used on sign-out.
export async function clearDeviceFiles() {
  if (!isNative) return;
  for (const name of ['receipts', 'backups']) {
    try {
      const d = new Directory(Paths.document, name);
      if (d.exists) d.delete();
    } catch (e) {}
  }
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch (e) {}
}

// ───────── Receipt photos ─────────

function receiptsDir() {
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

// source: 'camera' | 'library'. Returns a permanent file uri inside the app, or null.
export async function pickReceipt(source) {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(`Allow Settle to use your ${source === 'camera' ? 'camera' : 'photos'} in your phone settings.`);
  const opts = { mediaTypes: ['images'], quality: 0.6, allowsEditing: false };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return null;
  const src = new File(res.assets[0].uri);
  const dest = new File(receiptsDir(), `r_${Date.now().toString(36)}.jpg`);
  await src.copy(dest);
  return dest.uri;
}

export function deleteReceipt(uri) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch (e) {}
}

// ───────── Business logo (stored as a data URI so it embeds in PDFs) ─────────
export async function pickLogo() {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Allow Settle to use your photos in your phone settings.');
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true });
  if (res.canceled || !res.assets?.length || !res.assets[0].base64) return null;
  const a = res.assets[0];
  const mime = a.mimeType || 'image/jpeg';
  return `data:${mime};base64,${a.base64}`;
}

// ───────── Excel (.xlsx) export ─────────

// sheets: [{ name, rows: [[...header], [...], ...], widths?: [chars...] }]
export function buildWorkbook(sheets) {
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sh.rows);
    if (sh.widths) ws['!cols'] = sh.widths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }
  return wb;
}

export async function shareWorkbook(sheets, filename) {
  const wb = buildWorkbook(sheets);
  const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
    dialogTitle: filename,
  });
}

// Show a notification right away (e.g. someone added an entry to a shared ledger)
export async function notifyNow(title, body) {
  if (!isNative) return;
  try {
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch (e) {}
}

// Receipt files for cloud sync
export async function readReceiptBytes(uri) {
  return await new File(uri).bytes();
}
export async function downloadReceipt(url, entryId) {
  const dest = new File(receiptsDir(), `c_${entryId}_${Date.now().toString(36)}.jpg`);
  const f = await File.downloadFileAsync(url, dest);
  return f.uri;
}
export function receiptExists(uri) {
  try {
    return new File(uri).exists;
  } catch (e) {
    return false;
  }
}
