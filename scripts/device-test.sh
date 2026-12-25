#!/bin/bash
# Installs Settle on the emulator, taps through the main screens and records
# screenshots plus the crash log (logcat). Results go to ./out
set -x
mkdir -p out
APK=android/app/build/outputs/apk/release/app-release.apk
PKG=app.settle.ledger
adb install -r -g "$APK"
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1
sleep 20
n=0
shot() { n=$((n+1)); adb exec-out screencap -p > "out/$(printf %02d $n)-$1.png"; }
alive() {
  if ! adb shell pidof $PKG >/dev/null; then echo "CRASHED after: $1" | tee -a out/result.txt; adb logcat -d > out/logcat-crash.txt; return 1; fi
  echo "ok after: $1" >> out/result.txt
}
tap() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  xy=$(python3 - "$1" <<'PY'
import sys, re, xml.etree.ElementTree as ET
want = sys.argv[1]
try:
    root = ET.parse('/tmp/ui.xml').getroot()
except Exception:
    sys.exit(0)
best = None
for n in root.iter('node'):
    if n.get('class') == 'android.widget.EditText' and not want.startswith('EDIT:'):
        continue
    if want.startswith('EDIT:'):
        if n.get('class') == 'android.widget.EditText':
            x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds'))); best = f"{(x1+x2)//2} {(y1+y2)//2}"; break
        continue
    t = (n.get('text') or '').strip(); d = (n.get('content-desc') or '').strip()
    if t == want or d == want or (want.endswith('*') and (t.startswith(want[:-1]) or d.startswith(want[:-1]))):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
        best = f"{(x1+x2)//2} {(y1+y2)//2}"
        break
print(best or '')
PY
)
  if [ -z "$xy" ]; then echo "not found: $1" >> out/result.txt; shot "missing-$(echo $1 | tr -c 'a-zA-Z0-9' _)"; return 0; fi
  adb shell input tap $xy
  sleep 3
  shot "$(echo $1 | tr -c 'a-zA-Z0-9' _)"
  alive "$1" || exit 0
}
back() { adb shell input keyevent 4; sleep 2; shot back; alive "back" || exit 0; }

# tap the right-most item in the bottom tab bar (tabs are icons without text)
tab_last() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  xy=$(python3 - <<'PY'
import re, xml.etree.ElementTree as ET
root = ET.parse('/tmp/ui.xml').getroot()
H = max(int(re.findall(r'\d+', n.get('bounds'))[3]) for n in root.iter('node'))
c = []
for n in root.iter('node'):
    if n.get('clickable') == 'true':
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
        if y1 > H * 0.85 and (x2 - x1) < 400: c.append((x1, (x1+x2)//2, (y1+y2)//2))
print(f"{max(c)[1]} {max(c)[2]}" if c else '')
PY
)
  [ -n "$xy" ] && adb shell input tap $xy; sleep 3; shot settings-tab; alive "settings tab" || exit 0
}

# a phone contact to import (tests the no-permission picker)
adb shell content insert --uri content://com.android.contacts/raw_contacts --bind account_type:n: --bind account_name:n:
RID=$(adb shell content query --uri content://com.android.contacts/raw_contacts --projection _id | tail -1 | sed 's/.*_id=//' | tr -d '\r')
adb shell content insert --uri content://com.android.contacts/data --bind raw_contact_id:i:$RID --bind mimetype:s:vnd.android.cursor.item/name --bind data1:s:Bilal
adb shell content insert --uri content://com.android.contacts/data --bind raw_contact_id:i:$RID --bind mimetype:s:vnd.android.cursor.item/phone_v2 --bind data1:s:03001234567
adb shell dumpsys package $PKG | grep -i "READ_CONTACTS" > out/contacts-perm.txt || echo "no READ_CONTACTS" > out/contacts-perm.txt
shot start; alive start || exit 0
tap "Skip"
tap "Contact"
tap "Import from phone contacts"
sleep 4; shot picker
tap "Bilal*"
sleep 3; shot picked; alive "contact picked" || exit 0
tap "EDIT:"
adb shell input text "Ali"; sleep 1
tap "Add contact"
sleep 3; shot after-add
back
for i in 1 2; do adb shell input swipe 160 520 160 140 400; sleep 1; done
sleep 10; shot home-ad; alive "home ad" || exit 0
tab_last
# Google Play review login: password step instead of an emailed code; a wrong password is refused
adb shell input swipe 160 480 160 280 600; sleep 2
tap "Sign in to sync & share"
tap "EDIT:"
adb shell input text "$(grep -oE "REVIEW_EMAIL = '[^']+" cloud.js | cut -d"'" -f2)"; sleep 1
tap "Send code"
tap "App review sign-in"
tap "EDIT:"
adb shell input text "not-the-password"; sleep 1
tap "Sign in"
sleep 5; shot reviewer-wrong-password
tap "Wrong password."
for k in 1 2; do adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml | grep -q "App review sign-in" && back; done
for i in 1 2 3 4; do adb shell input swipe 160 520 160 140 400; sleep 1; done
tap "Export to Excel"
sleep 12; shot pro-sheet
tap "Watch a short ad*"
sleep 20; shot rewarded-playing; alive "rewarded" || exit 0
adb shell input keyevent 4; sleep 3; shot rewarded-back; alive "rewarded back" || exit 0
adb logcat -d | grep -i " Ads \|admob" | tail -80 > out/ads-log.txt
echo "finished" >> out/result.txt
adb logcat -d > out/logcat-all.txt
