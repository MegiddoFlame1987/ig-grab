# Keeper (repo ig-grab)

Aplikacja nazywa sie Keeper (wczesniej strona "Rhiza", nazwa zmieniona, zeby nie mylic z modelem Rhiza na serwerze).
Keeper zbiera linki, zrzuty i notatki, porzadkuje je i laczy tagami.

## Aplikacja (web/)
Pliki w `web/`: `index.html`, `app.js`, `app.css`, `sw.js`, `manifest.webmanifest`, ikony. Serwuje je `ig_web.py`, API bez zmian.
- Widoki: Biblioteka (karty, kategorie, filtr Moje), Notatka, Mapa, Kolejka. Routing w `#`, przycisk Wstecz dziala.
- Jeden przycisk Dodaj: sam rozpoznaje, czy wklejono linki (kolejka), tekst (notatka) czy zrzuty (Ctrl+V, przeciagnij, przycisk).
- PWA: przez `tailscale serve` (HTTPS) mozna dodac do ekranu telefonu. Na Androidzie Keeper pojawia sie w menu Udostepnij:
  link z Instagrama czy YouTube otwiera arkusz Dodaj z wklejonym linkiem.
Kategorie i 3-4 tagi nadaje Claude. Kategorie i 3-4 tagi nadaje Claude (tagi lacza notatki jak w Obsidianie, widok Mapa). Filtr "Napisałem" pokazuje notatki wlasne i te z wpisem w sekcji Moje.
Notatka wlasna moze laczyc zrodla: linki (YouTube, IG, WWW) z tekstu ida do kolejki jako osobne notatki, zrzuty wgrane w formularzu tez; notatka ma sekcje Zrodla z linkami [[id]]. Opcja "rozwin" dopisuje sekcje Rozwiniecie (Claude), kazde dodane zdanie zaczyna sie od [Claude].

## Sync Rhiza
- Z rozmowy w aplikacji Claude: skill `skills/rhiza-sync` zapisuje plik do repo `rhiza-inbox` (prosto na main). Cron na serwerze co 2 min robi `git pull` do `data/inbox/`, kontener tworzy z nowych plikow notatki z rozwinieciem.
- Z tailnetu (lokalne modele, Claude Code): `POST /api/sync` z JSON jak w formularzu; rozwiniecie domyslnie wlaczone.

Instagram URL -> folder z wideo, miniaturą, opisem, transkrypcją i przepisem. Narzędzie lokalne, nie jest częścią żadnej gry.

## Setup

```bash
pip install yt-dlp faster-whisper anthropic "av<17" trafilatura pypdf pillow   # av 17+ psuje faster-whisper
```

Potrzebny też `ffmpeg` (`brew install ffmpeg` lub `apt install ffmpeg`).

## Użycie

Bądź zalogowany na Instagramie w przeglądarce (domyślnie Chrome).

```bash
python ig_grab.py --browser chrome URL [URL ...]
```

```bash
python ig_grab.py --urls-file linki.txt --out ig_out
```

Wynik w `ig_out/<kod>/`: `media.*`, `caption.txt`, `transcript.txt`, `recipe.md`.
`recipe.md` powstaje tylko przy ustawionym `ANTHROPIC_API_KEY`.

## Status

Przeszedł tylko sprawdzenie składni. Działanie na Instagramie nieprzetestowane.
Zdjęcia z karuzel: tylko miniatura (ograniczenie yt-dlp).

## Uwaga

Scraping narusza regulamin Instagrama i konto może dostać ban. Używaj osobnego konta i trzymaj limit tempa.
Nie commituj `cookies.txt` ani `ig_out/`.

## Strona lokalna (ig_web.py)
    python ig_web.py --cookies cookies.txt --limit 20
Otworz http://127.0.0.1:8765, wklej linki. Kolejka idzie z limitem dziennym i losowymi przerwami (30-90 s),
posty juz pobrane sa pomijane. Notatki: wyszukiwanie w tresci i filtr po etykiecie. Dziala tylko lokalnie.

## Zrodla (nie tylko Instagram)
Do kolejki (strona) lub w wierszu polecen mozna podac: Instagram, YouTube (napisy lub Whisper, na stronie osadzony odtwarzacz),
dowolna strone WWW (trafilatura) i link do PDF-a. Kazda notatka ma `typ`, `url` i `sha256` tresci zrodlowej (plik `source.txt`
w `ig_out/<id>/`). Limit dzienny dotyczy tylko Instagrama. Adresy lokalne i prywatne sa odrzucane.
SHA-256 to odcisk (dowod, ze tresc sie nie zmienila), nie szyfrowanie i nie dowod prawdziwosci.

## Docker (serwer)
    mkdir data && sudo chown 1000 data          # wolumen zapisywalny dla uzytkownika w kontenerze
    echo 'ANTHROPIC_API_KEY=sk-ant-...' > .env   # nie do gita
    cp cookies.txt data/cookies.txt              # opcjonalnie, dla Instagrama
    docker compose up -d --build
    tailscale serve --bg 8765                    # dostep z telefonu i laptopa tylko przez Tailscale
Strona slucha tylko na 127.0.0.1 hosta. Nie uzywaj `tailscale funnel` (wystawia usluge publicznie).

## Zrzuty ekranu z telefonu
Strona: "Wgraj zrzuty ekranu" (wiele plikow naraz, PNG/JPEG/WEBP, do 25 MB kazdy). Oryginal zostaje w `uploads/` i `ig_out/`,
nazwa pliku = SHA-256, ten sam zrzut nie wchodzi dwa razy. Claude czyta tekst z obrazu i analizuje go jednym wywolaniem.
Gdy na koncie API skoncza sie srodki, zadania czekaja w kolejce i ruszaja same po uzupelnieniu.
