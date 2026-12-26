P=hu.pbalee.chipline; mkdir -p ki; exec > >(tee ki/a.txt) 2>&1
A="$ANDROID_HOME/build-tools/$(ls $ANDROID_HOME/build-tools | sort -V | tail -1)"
for f in regi uj; do echo "== $f"; $A/apksigner verify --print-certs k/$f.apk | grep -i "SHA-256 digest" | head -1; $A/aapt dump badging k/$f.apk | grep -E "^package|debuggable" | cut -c1-120; done
adb install k/regi.apk; adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 25; adb exec-out screencap -p > ki/1.png
echo "frissites:"; adb install -r k/uj.apk; adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 25; adb exec-out screencap -p > ki/2.png; echo "run-as: $(adb shell run-as $P ls 2>&1)"
echo "sajat devtools: $(adb shell cat /proc/net/unix | grep -c "webview_devtools_remote_$(adb shell pidof $P)")"
adb install -r k/vizsgalo.apk; adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 25
S=webview_devtools_remote_$(adb shell pidof $P | tr -d '\r'); echo $S; adb forward tcp:9222 localabstract:$S; node proba.mjs; adb exec-out screencap -p > ki/3.png
adb logcat -d | grep -iE "Content Security|AndroidRuntime|FATAL" | tail -20
