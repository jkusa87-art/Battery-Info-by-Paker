## battery-info 0.8.1

Poprawka: aktualizacja nie kończy się już błędem „kod: 2”, gdy program jest otwarty. Instalator sam go zamyka.

Fix: updating no longer fails with “code: 2” when the program is open. The installer closes it by itself.

Z wersji 0.8.0 / From version 0.8.0:

Nowość: program ostrzega o zużytej baterii. Gdy mieści mniej niż 80% fabrycznej pojemności, pisze, że jest zużyta, a poniżej 50% zaleca wymianę. Na komputerze zauważa też baterię, która długo jest podłączona, a się nie ładuje, oraz nagłe spadki poziomu, i pamięta o tym przez 30 dni. Ostrzeżenie jest też w raporcie. Na telefonie działa tylko tam, gdzie system podaje stan baterii.

New: the program warns about a worn battery. Below 80% of the design capacity it says the battery is worn, below 50% it recommends a replacement. On a computer it also notices a battery that stays plugged in for a long time without charging, and sudden level drops, and remembers them for 30 days. The warning is in the report too. On a phone it works only where the system reports battery health.

Na starszym Windows (7, 8.1) użyj `BatteryInfo-Windows7.exe` (wersja testowa, niesprawdzona na prawdziwym Windows 7). / On older Windows (7, 8.1) use `BatteryInfo-Windows7.exe` (test version, not checked on a real Windows 7).
