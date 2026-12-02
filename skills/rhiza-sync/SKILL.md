---
name: rhiza-sync
description: Zapisuje ustalenia z biezacej rozmowy jako notatke w Rhizie (baza wiedzy Norberta). Uzyj na "sync rhiza", "zapisz w rhizie", "do rhizy".
---

# Sync Rhiza

1. Z rozmowy wybierz to, co warto zapamietac: ustalenia, pomysly, decyzje, linki. Pisz po polsku, krotko, punktami.
   Nie wklejaj kluczy, hasel ani danych osobowych innych ludzi.
2. Kazdy link (YouTube, Instagram, strona, PDF) z rozmowy wpisz w tresci pelnym adresem. Rhiza pobierze go sama
   jako osobna notatke i polaczy. Zrzutow ekranu z rozmowy nie przesylaj; napisz, co bylo na nich widac.
3. Zapisz jeden plik w repo `MegiddoFlame1987/rhiza-inbox`, branch `main`, bezposrednio (bez PR),
   sciezka `inbox/RRRR-MM/RRRR-MM-DD-krotki-slug.md`:

   ```
   ---
   tagi: 3-4 tagi po przecinku, male litery
   kategoria: ai | trading | przepis | biznes | dziennik | inne
   ---
   # Tytul (max 70 znakow)

   tresc
   ```

   Commit: `sync: <tytul>`. Nigdy nie edytuj ani nie usuwaj istniejacych plikow.
4. Odpowiedz jednym zdaniem: tytul i sciezka pliku. Serwer wciagnie notatke w ciagu kilku minut,
   rozwinie ja i doda adnotacje [Claude].

## Lokalne modele i Claude Code w tailnecie

Zamiast repo wyslij od razu:

    curl -s -H 'Content-Type: application/json' \
      -d '{"text":"...","title":"...","tagi":"a, b, c","kategoria":"ai"}' \
      https://mozar-server.tail78a47b.ts.net/api/sync
