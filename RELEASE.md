## Battery & Power Info by Paker 0.6.13

- Rozróżnienie nieznanych wartości, zera i błędów odczytu. Przy wielu bateriach dane WMI są kojarzone identyfikatorem zamiast kolejnością.
- Szacowane czasy oznaczone symbolem ≈; odczyty po zmianie baterii i przerwie nie mieszają się. Android: prąd w jednostkach API i brak błędnych alarmów przy nieznanym poziomie.
- Historia z wersjonowaniem i ograniczonym rozmiarem, rotacja CSV (bieżący i jeden poprzedni plik).
- Instalator nie wykonuje poleceń z HKCU jako administrator i nie kasuje całego folderu. Przed aktualizacją zamknij aplikację, także w zasobniku.
- Instalatory zachowują dotychczasowe identyfikatory i nazwy plików. Wydanie Android wymaga zgodności podpisu i rosnącego numeru wersji.
