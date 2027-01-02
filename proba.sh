mkdir -p shots; P=pl.paker.batteryinfo
adb install -r -g "$(find android/app/build/outputs/apk -name '*.apk' | head -1)"
s(){ adb exec-out screencap -p > shots/$1.png; }
o(){ adb shell am force-stop $P; adb shell monkey -p $P -c android.intent.category.LAUNCHER 1; }
sleep 60; adb shell cmd uimode night no; sleep 15
o; sleep 5; s 1-start-5s; sleep 10; s 2-start-15s
adb shell input keyevent 3; sleep 3; o; sleep 6; s 3-drugi-start
adb shell input tap 998 204; sleep 3; s 4-menu-jasne; adb shell input keyevent 4
adb shell dumpsys window | grep -iE 'appearance|LIGHT_STATUS' | head -20 > shots/pasek.txt
adb shell cmd uimode night yes; sleep 15; o; sleep 8; s 5-ciemny; adb shell input tap 998 204; sleep 3; s 6-menu-ciemne; adb shell input keyevent 4; sleep 1
adb shell cmd uimode night no; sleep 12; s 7-zmiana-na-jasny
adb logcat -d -s AndroidRuntime:E > shots/bledy.txt; true
