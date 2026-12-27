set -x
mkdir -p out; P=pl.paker.batteryinfo
adb install android/app/build/outputs/apk/release/app-release.apk
shot() { sleep 2; adb exec-out screencap -p > out/$1.png; }
key() { for k in "$@"; do adb shell input keyevent $k; sleep 0.4; done; }
run() { adb shell am force-stop $P; adb shell wm size $1; adb shell wm density $2; sleep 5; adb shell am start -W -n $P/.MainActivity; sleep 5; }
adb logcat -c; adb shell settings put system accelerometer_rotation 0
run 1920x1080 320; key 20 20; shot 1urzadzenia
sleep 12; shot 2po12s
key 20; shot 3alarmy
key 23 20; shot 4otwarte
key 23; shot 5wlacz
key 4; key 20; shot 6prog
key 23; shot 7lista
key 20 20 23; shot 8wybrane
adb logcat -d -s AndroidRuntime:E | tail -40 | tee out/log.txt
