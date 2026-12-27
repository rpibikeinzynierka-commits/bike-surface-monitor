# Bike Surface Monitor

Strona do przeglądania przejazdów rowerowych, tras GPS i zdarzeń (np. dziur) wykrytych przez rejestrator.

## Zawartość projektu

- `index.html` – struktura strony.
- `style.css` – wygląd i układ.
- `script.js` – mapa Leaflet, lista zdarzeń, szczegóły i filmy YouTube.
- `generator.py` – konwersja plików CSV do JSON.
- `source_data/` – wejściowe pliki GPS.csv i ZDARZENIA.csv.
- `data/` – pliki JSON odczytywane przez stronę.
- `video_links.json` – przypisanie plików MP4 do filmów YouTube.

Generator korzysta wyłącznie ze standardowej biblioteki Pythona. Nie trzeba instalować pandas.

## 1. Dodawanie nowego przejazdu

Utwórz nowy folder w `source_data`, np.:

```text
source_data/
├── przejazd_30_11_26_4/
│   ├── GPS.csv
│   └── ZDARZENIA.csv
└── przejazd_01_12_26_1/
    ├── GPS.csv
    └── ZDARZENIA.csv
```

Wymagane kolumny:

### GPS.csv

- `Timestamp`
- `Lat`
- `Lon`

Dodatkowe obsługiwane kolumny: `Satellites`, `Altitude`.

### ZDARZENIA.csv

- `Timestamp`
- `VerticalAcc`
- `Roll`
- `Pitch`
- `GPS_Lat`
- `GPS_Lon`
- `Video`

Puste lub nieprawidłowe współrzędne zdarzenia zostaną zapisane jako `null`. Takie zdarzenie będzie na liście, ale nie będzie miało znacznika na mapie.

## 2. Przypisanie filmów YouTube

Otwórz `video_links.json` i dodaj mapowanie nazwy pliku MP4 na adres filmu YouTube:

```json
{
  "DZIURA_30_11_26_12_02_51.mp4": "https://youtu.be/AbCdEfGh123",
  "DZIURA_30_11_26_12_02_58.mp4": "https://www.youtube.com/watch?v=ZxYwVuTsR98"
}
```

Wartości w przykładzie są przykładowymi identyfikatorami – zastąp je prawdziwymi linkami. Film na YouTube musi mieć włączone osadzanie. Filmy niepubliczne (Unlisted) również mogą być osadzane, ale dostęp do nich ma każda osoba posiadająca link.

Jeżeli nie przypiszesz filmu, zdarzenie nadal pojawi się na mapie i liście, a panel pokaże nazwę pliku MP4.

## 3. Generowanie JSON

Windows:
- dwukrotnie kliknij `run_generator.bat`, albo
- uruchom w terminalu w katalogu projektu:

```bash
python generator.py
```

Generator utworzy:
- `data/rides.json` – listę przejazdów,
- `data/ride_<nazwa>.json` – trasę i zdarzenia każdego przejazdu.

## 4. Uruchomienie strony lokalnie

Nie otwieraj `index.html` przez `file://`, ponieważ przeglądarka blokuje wtedy pobieranie JSON przez `fetch()`.

Najprościej:
1. Otwórz folder projektu w Visual Studio Code.
2. Zainstaluj rozszerzenie **Live Server**.
3. Kliknij prawym przyciskiem `index.html`.
4. Wybierz **Open with Live Server**.

Możesz też użyć Pythona:

```bash
python -m http.server 8000
```

Następnie otwórz `http://localhost:8000`.

## 5. Publikacja na GitHub Pages

1. Utwórz publiczne repozytorium na GitHub.
2. Wgraj zawartość tego folderu do głównego katalogu repozytorium.
3. Wejdź w **Settings → Pages**.
4. Wybierz **Deploy from a branch**.
5. Wybierz branch `main` i folder `/ (root)`.
6. Zapisz ustawienia.

Po opublikowaniu strona będzie dostępna pod adresem GitHub Pages przypisanym do repozytorium.

## 6. Ważne ograniczenia i uwagi

- GitHub Pages hostuje pliki statyczne. Generator Python uruchamiasz lokalnie przed wysłaniem aktualizacji na GitHub.
- Po dodaniu nowego przejazdu uruchom generator, a następnie prześlij zaktualizowane pliki `data/` do repozytorium.
- Nie umieszczaj dużych plików MP4 w repozytorium. W tym projekcie odtwarzanie odbywa się przez YouTube.
- Niepubliczny film YouTube nie jest prywatny – każdy, kto ma link, może go obejrzeć.
- Mapa korzysta z kafelków OpenStreetMap. Przy większym ruchu należy przestrzegać zasad korzystania z publicznego serwera kafelków.
- Plik JSON zawiera współrzędne GPS. Przed publicznym udostępnieniem sprawdź, czy nie ujawniają prywatnych lokalizacji.
