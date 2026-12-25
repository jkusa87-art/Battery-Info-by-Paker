# Czytnik baterii urządzeń / Device battery reader

`PakerDevices.exe` czyta poziom baterii myszy, słuchawek, klawiatur, padów i innych urządzeń bezprzewodowych. Na każdą linię z wejścia odpowiada jedną linią JSON; `--once` czyta raz. Nie łączy się z internetem.

Odczyt pochodzi z programu **BatteryHub** (Wireless Device Battery Monitor), https://github.com/krisgfx9/Wireless-Device-Battery-Monitor, commit `c46ba83205b33097d26b7e22fb43f7fad679c5ec`, licencja GNU GPL v3 (`batteryhub/LICENSE`). Zmiany z 25.12.2026: wzięta tylko część odczytująca (bez okien, historii i aktualizacji), usunięte wywołania `DumpExtras` i `PollHeadsetControl` w `devices.cpp`. Pliki `main.cpp`, `braki.cpp` i `build.sh` są nasze.

The reading code comes from **BatteryHub** (commit above), GNU GPL v3. Changes made on 25 December 2026: only the reading part is used, and the `DumpExtras` and `PollHeadsetControl` calls were removed from `devices.cpp`. `main.cpp`, `braki.cpp` and `build.sh` are ours. It makes no internet connections.
