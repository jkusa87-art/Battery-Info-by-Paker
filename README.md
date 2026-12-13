# Battery Info by Paker

*zbada każdą baterię* – aplikacja z rodziny Paker (Windows, Linux, Android), pokazuje na żywo wszystkie parametry baterii i zasilania.

## Co pokazuje

**Android (telefon)** – jak Ampere: prąd chwilowy i średni (mA, z minimum/maksimum), moc (W), napięcie, poziom, status, podłączone źródło (sieć/USB/bezprzewodowo), stan baterii, stan zdrowia (Android 14+), liczba cykli (Android 14+), technologia, pojemność (z systemu lub szacowana), temperatura, czas do naładowania, dane urządzenia, wykres prądu i raport do schowka.

**Windows (laptop)** – jak BatteryInfo / BatteryInfoView: prąd (mA) i moc (W) ładowania lub poboru z baterii, napięcie, poziom, zasilacz, pojemność obecna i fabryczna, zużycie i stan zdrowia, liczba cykli, chemia, producent, numer seryjny, model laptopa, szacowany czas pracy, wykres i raport do schowka. Dane z WMI (`root\wmi`: BatteryStatus, BatteryFullChargedCapacity, BatteryStaticData, BatteryCycleCount).
Na Linuksie czyta `/sys/class/power_supply`.

Prąd w mA na laptopie jest wyliczany z mocy i napięcia (Windows nie podaje go wprost).

## Budowanie

Wszystko buduje GitHub Actions (`.github/workflows/build.yml`):

- push na `main` → artefakty `Battery-Info-by-Paker.apk` i `Battery-Info-by-Paker-Setup-<wersja>.exe`
- tag `v0.1.0` → dodatkowo wydanie (release) z oboma plikami, z którego mogą aktualizować się aplikacje i Menedżer Paker

Lokalnie:

```bash
cd desktop && npm install && npm test && npm start     # komputer
cd android && gradle assembleRelease                   # telefon (JDK 17 + Android SDK)
```

Strona programu: https://jkusa87-art.github.io/
