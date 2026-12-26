P=hu.pbalee.chipline; mkdir -p ki; exec > >(tee ki/a.txt) 2>&1
ind(){ adb shell am start -W -n $P/.MainActivity | grep -E "Status|TotalTime|Error"; sleep 20; echo "fut: pid=$(adb shell pidof $P) elol=$(adb shell dumpsys activity activities | grep -m1 topResumedActivity | grep -c $P)"; }
adb install k/regi.apk; sleep 5; ind; adb logcat -c
adb install -r k/uj.apk; sleep 8
for i in 1 2 3 4; do echo "-- uj $i"; ind; [ $i = 1 ] && adb exec-out screencap -p > ki/2.png; adb shell am force-stop $P; sleep 3; done
echo "devtools: $(adb shell cat /proc/net/unix | grep webview_devtools)"; echo "run-as: $(adb shell run-as $P ls 2>&1)"
adb install -r k/vizsgalo.apk; sleep 8; ind; S=webview_devtools_remote_$(adb shell pidof $P | tr -d '\r'); echo $S; adb forward tcp:9222 localabstract:$S; node proba.mjs; adb exec-out screencap -p > ki/3.png
echo "== naplo"; adb logcat -d | grep -E "FATAL|Force finishing|has died|Killing.*$P|Content Security|E AndroidRuntime|am_crash" | tail -20
