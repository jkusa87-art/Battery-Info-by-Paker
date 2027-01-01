#!/bin/bash
# Buduje PakerDevices.exe (MinGW-w64, C++17). Windows: bash devices/build.sh
# Linux: CXX=x86_64-w64-mingw32-g++-posix bash devices/build.sh
set -euo pipefail
cd "$(dirname "$0")"
OUT="${1:-../desktop/devices/PakerDevices.exe}"
mkdir -p "$(dirname "$OUT")"
"${CXX:-g++}" -std=c++17 -Os -Wall -Wextra -Wno-missing-field-initializers -D_WIN32_WINNT=0x0A00 -DWINVER=0x0A00 \
  paker-devices.cpp -o "$OUT" -static -s -lhid -lcfgmgr32 -lole32
ls -l "$OUT"
