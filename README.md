# Battery & Power Info by Paker

[English](README.en.md)

*zbada każdą baterię* – aplikacja z rodziny Paker (instalatory Windows i Android, wersja web, Linux ze źródeł), pokazuje na żywo wszystkie parametry baterii i zasilania.

## Co pokazuje

**Android (telefon)** – jak Ampere: prąd chwilowy i średni (mA, z minimum/maksimum), moc (W), napięcie, poziom, status, podłączone źródło (sieć/USB/bezprzewodowo), stan baterii, stan zdrowia (Android 14+), liczba cykli (Android 14+), technologia, pojemność (z systemu lub szacowana), temperatura, czas do naładowania, dane urządzenia, wykres prądu i raport do schowka.

**Windows (laptop)** – jak BatteryInfo / BatteryInfoView: prąd (mA) i moc (W) ładowania lub poboru z baterii, napięcie, poziom, zasilacz, pojemność obecna i fabryczna, zużycie i stan zdrowia, liczba cykli, chemia, producent, numer seryjny, model laptopa, szacowany czas pracy, wykres i raport do schowka. Dane z WMI (`root\wmi`: BatteryStatus, BatteryFullChargedCapacity, BatteryStaticData, BatteryCycleCount).
Na Linuksie czyta `/sys/class/power_supply`.

**Nowości w 0.2.0 (komputer)**
- Pola jak w BatteryInfoView: data produkcji, progi niskiego poziomu (1) i (2), Critical Bias, separator tysięcy.
- Szacowane czasy: pozostały czas pracy, czas na pełnej baterii, pozostały i całkowity czas ładowania (ze zmiany pojemności z ostatnich ~30 s).
- Dziennik do pliku CSV (co 10 s – 15 min), plik w folderze danych aplikacji.
- Alarmy: powiadomienie przy zadanym poziomie ładowania (np. 80%) i rozładowania (np. 20%).
- Sesje ładowania: czas, poziom, średni i szczytowy prąd oraz moc, żeby porównać ładowarki i kable.
- Historia zdrowia baterii (jeden pomiar dziennie) z wykresem.
- Ikona w zasobniku z podglądem na żywo, opcja „zawsze na wierzchu”, tylko jedna instancja programu.

**Nowości w 0.3.0** – przejrzyste okno ze schematem przepływu prądu (ładowarka – laptop lub telefon – bateria) i parametrami w dwóch kolumnach; wykresy i ustawienia pod osobnym przyciskiem na komputerze, niżej na telefonie. Windows pokazuje właściwą nazwę systemu.

**Nowości w 0.4.0**
- 31 języków (komputer i telefon); domyślnie język systemu, zmiana w oknie programu.
- Raport do pliku: na komputerze HTML, TXT lub CSV, na telefonie TXT.
- Pojemności także w mAh (przeliczone z mWh).
- Komputer: obsługa dwóch baterii, ciemne tło, uruchamianie z Windows, wpis w dzienniku przy uśpieniu i wybudzeniu.
- Wiersz poleceń: `/stext plik.txt`, `/shtml plik.html`, `/scomma plik.csv`.

**Nowości w 0.5.0 (komputer)** – na komputerze bez baterii program pokazuje pobór mocy (W) procesora i karty graficznej, wykres, min/maks i zużycie w Wh od uruchomienia. To nie jest pobór z gniazdka: bez płyty głównej, dysków, monitora i strat zasilacza. Gdy komputer nie udostępnia czujnika mocy procesora, wartość jest szacowana z obciążenia (oznaczona „≈”). Karty graficzne: NVIDIA (Windows i Linux), AMD (Linux).

**Nowości w 0.6.0** – nowa nazwa: **Battery & Power Info**. Komputer bez baterii: zużycie energii i koszt od włączenia, dzisiaj, z 7 i 30 dni oraz od początku pomiaru (cena 1 kWh i waluta w ustawieniach, można doliczyć resztę zestawu w watach). Wykres słupkowy zużycia: 24 godziny, 30 dni, 12 miesięcy. Liczone tylko, gdy program działa – po zamknięciu okna zostaje w zasobniku, a opcja uruchamiania z Windows startuje go schowanego.

**Poprawka w 0.2.2 (Windows)** – dane baterii czytane też bezpośrednio ze sterownika: pojemność fabryczna, stan zdrowia, technologia i progi niskiej baterii pojawiają się także na laptopach, na których WMI ich nie podaje.

**Nowości w 0.2.1 (Android)** – alarmy poziomu baterii (przy ładowaniu i rozładowaniu, z własnymi progami) oraz dziennik do pliku CSV z wybranym interwałem (10 s – 15 min). Działają w tle dzięki usłudze z ikoną w powiadomieniach, a dziennik można skopiować do schowka lub wyczyścić.

Prąd w mA na laptopie jest wyliczany z mocy i napięcia (Windows nie podaje go wprost). Brak danych nie oznacza zera. Przy wielu bateriach niełączone rekordy pozostawiają brakujące pola puste. Czas pracy i ładowania jest przybliżony (≈), z trendu pojemności lub chwilowej mocy; na Linuksie przeliczenie z µAh używa napięcia referencyjnego, więc mWh mogą być przybliżone. Historia zdrowia i sesji dotyczy pierwszej baterii. Pliki CSV są rotowane do jednego poprzedniego pliku przy ok. 2 MB; zapisy sesji i historii zdrowia mają ograniczoną retencję.

## Budowanie

Wszystko buduje GitHub Actions (`.github/workflows/build.yml`):

- Pull request i gałęzie testowe → testy oraz artefakty Windows/Android.
- Tag `vX.Y.Z` lub gałąź `wydaj-vX.Y.Z` zgodna z wersją w pakietach → wydanie obu plików i SHA256SUMS po zaliczeniu testów oraz sprawdzeniu podpisu APK względem poprzedniego wydania.
- W przypadku aktualizacji uruchomionej aplikacji zamknij ją również w zasobniku. Starsze instalacje per-user mogą wymagać ręcznego usunięcia aplikacji; nie wykonujemy już ich polecenia z rejestru jako administrator.

Lokalnie:

```bash
cd desktop && npm install && npm test && npm start     # komputer
cd android && gradle assembleRelease                   # telefon (JDK 17 + Android SDK)
```

Strona programu: https://jkusa87-art.github.io/
