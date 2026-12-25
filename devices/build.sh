#!/bin/bash
# Buduje PakerDevices.exe, czytnik baterii urządzeń (MinGW-w64, C++17).
# Windows: bash devices/build.sh
# Linux: CXX=x86_64-w64-mingw32-g++-posix AR=x86_64-w64-mingw32-ar bash devices/build.sh
set -euo pipefail
cd "$(dirname "$0")"
export CXX="${CXX:-g++}"; AR="${AR:-ar}"; OUT="${1:-../desktop/devices/PakerDevices.exe}"
export F="-std=c++17 -Os -w -ffunction-sections -fdata-sections -D_WIN32_WINNT=0x0A00 -DWINVER=0x0A00 -Ibatteryhub/src"
mkdir -p obj "$(dirname "$OUT")"
SRC="$(ls batteryhub/src/drivers/*.cpp) batteryhub/src/devices.cpp batteryhub/src/hid.cpp main.cpp braki.cpp"
if ! printf '#include <windows.h>\n#include <bthledef.h>\n' | $CXX -x c++ -fsyntax-only - 2>/dev/null; then
  F="$F -DPAKER_NO_BTHLE"; SRC="$(printf '%s\n' $SRC | grep -v gamesir_ble.cpp)"; echo "bez bthledef.h: pomijam GameSir BLE"
fi
printf '%s\n' $SRC | xargs -P "$(nproc)" -I{} sh -c '$CXX $F -c "{}" -o "obj/$(basename "{}" .cpp).o"'
rm -f obj/lib.a; ls obj/*.o | grep -v obj/main.o | xargs "$AR" rcs obj/lib.a
$CXX obj/main.o -o "$OUT" -static -s -Wl,--gc-sections obj/lib.a -lhid -lsetupapi -lcfgmgr32 -lole32 -loleaut32 -lruntimeobject -lws2_32 -lbcrypt -lbluetoothapis -lversion
ls -l "$OUT"
