// Device features: backup files, app lock, phone contacts, date picker, notifications.
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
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
