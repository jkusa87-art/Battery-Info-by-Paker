set -x
mkdir -p out; P=pl.paker.batteryinfo
adb install android/app/build/outputs/apk/release/app-release.apk
shot() { sleep 2; adb exec-out screencap -p > out/$1.png; }
key() { for k in "$@"; do adb shell input keyevent $k; sleep 0.4; done; }
run() { adb shell am force-stop $P; adb shell wm size $1; adb shell wm density $2; sleep 5; adb shell am start -W -n $P/.MainActivity; sleep 5; }
adb logcat -c; adb shell settings put system accelerometer_rotation 0
run 1920x1080 320; shot 1start
key 20; shot 2dol
key 20; shot 3dol2
key 21; shot 4lewo
key 20 20 20; shot 5przewin
key 22; shot 6prawo
sleep 12; shot 7po12s
key 20; shot 8alarmy
key 23 20 20; shot 9otwarte
key 22 23; shot 10prog
key 4; adb shell cmd uimode night yes; run 1920x1080 320; shot 11ciemny; adb shell cmd uimode night no
run 1080x2340 420; shot 12tel
run 2340x1080 420; shot 13bok
adb logcat -d -s AndroidRuntime:E | tail -40 | tee out/log.txt
