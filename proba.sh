mkdir -p shots; P=pl.paker.batteryinfo
adb install -r -g "$(find android/app/build/outputs/apk -name '*.apk' | head -1)"
s(){ adb exec-out screencap -p > shots/$1.png; }
for m in no yes; do
  adb shell cmd uimode night $m; adb shell am force-stop $P; adb shell dumpsys battery set ac 1; adb shell dumpsys battery set status 2; adb shell dumpsys battery set level 64
  adb shell monkey -p $P -c android.intent.category.LAUNCHER 1; sleep 9; s $m-1-ladowanie
  adb shell dumpsys battery set ac 0; adb shell dumpsys battery set status 3; sleep 5; s $m-2-bateria
  adb shell input swipe 500 1900 500 300 300; adb shell input swipe 500 1900 500 300 300; sleep 2; s $m-3-dol
  read -r W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' '); adb shell input tap $((W-75)) 150; sleep 2; s $m-4-menu; adb shell input keyevent 4
done
adb shell pidof $P > shots/dziala.txt; adb logcat -d -s AndroidRuntime:E > shots/bledy.txt; true
