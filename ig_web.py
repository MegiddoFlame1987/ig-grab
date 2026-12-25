#!/usr/bin/env python3
"""ig_web: serwer aplikacji Keeper (dawniej ig-grab / Rhiza) - kolejka linkow z limitem dziennym + przegladarka notatek.

Uruchom:  python ig_web.py --cookies cookies.txt     (potem http://127.0.0.1:8765)
Dziala tylko na 127.0.0.1. Limit dzienny i losowe przerwy chronia konto przed blokada.
"""
import argparse, hashlib, html, json, os, random, re, threading, time
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlparse

import ig_grab

CFG = {}
LOCK = threading.Lock()
STATE_FILE = Path("ig_state.json")


def load() -> dict:
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    return {"queue": [], "log": []}


def save(st: dict) -> None:
    STATE_FILE.write_text(json.dumps(st, ensure_ascii=False, indent=1), encoding="utf-8")


FATAL_API = ("credit balance", "invalid x-api-key", "authentication_error", "permission_error")  # nie gubimy zadan, czekamy


def api_usage() -> dict:
    """Zuzycie API dzisiaj z usage.jsonl: liczba wywolan i tokenow, w podziale na rodzaje."""
    tot, by = {"wywolania": 0, "in": 0, "out": 0}, {}
    try:
        for line in open(ig_grab.USAGE_FILE, encoding="utf-8"):
            e = json.loads(line)
            if e.get("day") != str(date.today()):
                continue
            tot["wywolania"] += 1
            tot["in"] += e.get("in", 0)
            tot["out"] += e.get("out", 0)
            b = by.setdefault(e.get("label") or "inne", {"wywolania": 0, "in": 0, "out": 0})
            b["wywolania"] += 1
            b["in"] += e.get("in", 0)
            b["out"] += e.get("out", 0)
    except FileNotFoundError:
        pass
    return {**tot, "wg": by}


LOCAL_ERRORS = ("No module named", "brak ffmpeg", "WinError 2")  # nie dotarly do Instagrama


def today_count(st: dict) -> int:
    """Do limitu licza sie tylko proby, ktore realnie poszly do Instagrama."""
    return sum(1 for e in st["log"] if e["day"] == str(date.today()) and e.get("typ", "instagram") == "instagram"
               and not any(m in e["status"] for m in LOCAL_ERRORS))


def worker() -> None:
    while True:
        with LOCK:
            st = load()
            used = today_count(st)  # limit chroni konto Instagrama; YouTube i strony nie czekaja na niego
            url = next((u for u in st["queue"] if ig_grab.kind(u) != "instagram" or used < CFG["limit"]), None)
        if not url:
            time.sleep(3)
            continue
        code = ig_grab.shortcode(url)
        status = "ok"
        if (Path(CFG["notes"]) / f"{code}.md").exists():
            status = "juz jest"
        else:
            try:
                (CFG["fake"] or ig_grab.process_any)(url, Path(CFG["out"]), Path(CFG["notes"]),
                                                  "chrome", CFG["cookies"])
            except Exception as e:
                if any(m in str(e).lower() for m in FATAL_API):
                    CFG["pauza"] = "brak srodkow na koncie API Anthropic lub zly klucz - zadania czekaja w kolejce"
                    time.sleep(30)
                    continue  # zadanie zostaje w kolejce; proba ponowi sie sama
                status = f"blad: {str(e)[:150]}"
            else:
                CFG["pauza"] = ""
        with LOCK:
            st = load()
            st["queue"] = [u for u in st["queue"] if u != url]
            if status != "juz jest":  # tylko realne zapytania do IG liczą się do limitu
                st["log"].append({"day": str(date.today()), "url": url, "status": status, "typ": ig_grab.kind(url),
                                  "ts": time.strftime("%H:%M:%S")})
            save(st)
        if status != "juz jest":
            time.sleep(random.uniform(*CFG["pause"]) if ig_grab.kind(url) == "instagram" else 0.5)


def read_notes() -> list:
    out = []
    for f in sorted(Path(CFG["notes"]).glob("*.md"), key=lambda p: p.stat().st_mtime, reverse=True):
        if f.name in ig_grab.RESERVED:
            continue
        t = f.read_text(encoding="utf-8")
        meta = dict(re.findall(r"^(\w+): (.*)$", t.split("---")[1], re.M)) if t.startswith("---") else {}
        title = re.search(r"^# (.+)$", t, re.M)
        d = Path(CFG["out"]) / f.stem
        photos = [f"/media/{quote(f.stem)}/{x.name}" for x in sorted(d.glob("photo_*.jpg"))]
        media = {"photos": photos}
        img = next(iter(sorted(d.glob("image.*"))), None)
        if img:
            media["photos"] = [f"/media/{quote(f.stem)}/{img.name}"]
        if (d / "media.mp4").exists():
            media["video"] = f"/media/{quote(f.stem)}/media.mp4"
        if (d / "media.jpg").exists():
            media["thumb"] = f"/media/{quote(f.stem)}/media.jpg"
        elif photos:
            media["thumb"] = photos[0]
        if f.stem.startswith("yt-"):
            media["yt"] = f.stem[3:]
        out.append({"typ": meta.get("typ", "instagram" if (d / "media.info.json").exists() else ""),
                    "sha": meta.get("sha256", ""), "sha_raw": meta.get("sha256_pliku", ""), "plik": meta.get("plik", ""),
                    "media": media, "id": f.stem, "tag": meta.get("kategoria") or meta.get("etykieta", ""),
                    "ocena": meta.get("ocena", ""), "data": meta.get("data_posta", ""),
                    "tagi": [t.strip() for t in meta.get("tagi", "").split(",") if t.strip()],
                    "tytul": title.group(1) if title else f.stem,
                    "autor": meta.get("autor", ""), "url": meta.get("url", ""), "text": t})
    return out


WEB = Path(__file__).resolve().parent / "web"  # aplikacja Keeper (PWA): index.html, app.js, app.css, sw.js, ikony
WEB_FILES = {"/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "text/javascript; charset=utf-8"),
             "/app.css": ("app.css", "text/css; charset=utf-8"), "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
             "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
             "/icon.svg": ("icon.svg", "image/svg+xml"), "/icon-192.png": ("icon-192.png", "image/png"),
             "/icon-512.png": ("icon-512.png", "image/png")}


MAX_UPLOAD = 25_000_000


def upload_image(h, n: int, name: str) -> str:
    """Przyjmuje jeden zrzut (surowe bajty w tresci zadania). Typ po bajtach, nazwa = SHA-256, duplikaty pomijane."""
    if n <= 0 or n > MAX_UPLOAD:
        h.rfile.read(min(n, MAX_UPLOAD))
        return "za duzy lub pusty"
    raw = h.rfile.read(n)
    ext = ("png" if raw[:8] == b"\x89PNG\r\n\x1a\n" else "jpg" if raw[:3] == b"\xff\xd8\xff"
           else "webp" if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP" else "")
    if not ext:
        return "zly typ (PNG, JPEG lub WEBP)"
    sha = hashlib.sha256(raw).hexdigest()
    if (Path(CFG["notes"]) / f"img-{sha[:12]}.md").exists():
        return "juz jest:img-" + sha[:12]
    up = Path(CFG["uploads"])
    up.mkdir(parents=True, exist_ok=True)
    if (up / f"{sha}.{ext}").exists() and f"file:{sha}.{ext}" in load()["queue"]:
        return "juz jest:img-" + sha[:12]  # ten sam zrzut czeka juz w kolejce
    (up / f"{sha}.{ext}").write_bytes(raw)
    (up / f"{sha}.name").write_text(re.sub(r"[\r\n]+", " ", unquote(name))[:200], encoding="utf-8")
    job = f"file:{sha}.{ext}"
    with LOCK:
        st = load()
        if job not in st["queue"]:
            st["queue"].append(job)
            save(st)
    return "ok:img-" + sha[:12]


def create_note(d: dict) -> str:
    """Reczna notatka (np. dziennik, tweet). Puste pola uzupelnia Claude, jesli jest klucz API."""
    text = str(d.get("text", "")).strip()
    if not text:
        return ""
    notes = Path(CFG["notes"])
    title, cat = str(d.get("title", "")).strip(), str(d.get("kategoria", "")).strip()
    tags = [t.strip().lower() for t in str(d.get("tagi", "")).split(",") if t.strip()]
    an = {}
    if not (title and cat in ig_grab.CATEGORIES and tags):
        an = ig_grab.analyze(text, ig_grab.known_tags(notes), manual=True)
    title = title or an.get("tytul") or text.splitlines()[0][:60]
    cat = cat if cat in ig_grab.CATEGORIES else an.get("kategoria", "inne")
    tags = tags or an.get("tagi", [])
    base = re.sub(r"[^\w]+", "-", title.lower())[:40].strip("-") or "notatka"
    slug, i = f"{base}-{date.today()}", 2
    while (notes / f"{slug}.md").exists():
        slug, i = f"{base}-{date.today()}-{i}", i + 1
    urls = list(dict.fromkeys(re.findall(r"https?://[^\s<>()\]]+", text)))
    src = [ig_grab.shortcode(u) for u in urls] + [i for i in d.get("obrazy", []) if re.fullmatch(r"img-[0-9a-f]{12}", str(i))]
    if urls:  # linki ida do kolejki jako osobne notatki, ta notatka linkuje do nich
        with LOCK:
            st = load()
            for u in urls:
                if u not in st["queue"] and not (notes / f"{ig_grab.shortcode(u)}.md").exists():
                    st["queue"].append(u)
            save(st)
    sections = [f"## Tresc\n\n{text}\n"]
    if src:
        sections.append("## Zrodla\n\n" + "\n".join(f"- [[{x}]]" for x in src) + "\n")
    if d.get("rozwin"):
        ex = ig_grab.expand(text)
        if ex:
            sections.append(f"## Rozwiniecie (Claude)\n\n{ex}\n")
    fm = {"autor": "ja", "kategoria": cat, "ocena": "moja notatka", "tagi": ", ".join(tags),
          "zrodla": ", ".join(src), "data_posta": str(date.today()), "pobrano": str(date.today())}
    notes.mkdir(parents=True, exist_ok=True)
    (notes / f"{slug}.md").write_text(ig_grab.note_text(
        fm, {"tytul": title, "streszczenie": an.get("streszczenie", "")}, slug, sections), encoding="utf-8")
    ig_grab.refresh_index(notes)
    return slug


def inbox_watcher() -> None:
    """Folder inbox/ (klon repo rhiza-inbox, aktualizowany przez cron na hoscie): kazdy nowy plik .md = notatka."""
    box = Path(CFG["inbox"])
    while True:
        time.sleep(20)
        if not box.is_dir():
            continue
        st = load()
        done = set(st.get("inbox_done", []))
        for f in sorted(box.rglob("*.md")):
            rel = str(f.relative_to(box))
            if rel in done or f.name.lower() == "readme.md":
                continue
            t = f.read_text(encoding="utf-8")
            m = re.match(r"---\n(.*?)\n---\n(.*)", t, re.S)
            fm = dict(re.findall(r"^(\w+): (.*)$", m.group(1), re.M)) if m else {}
            body = (m.group(2) if m else t).strip()
            title = re.match(r"# (.+)\n", body)
            if title:
                body = body[title.end():].strip()
            try:
                create_note({"text": body, "title": fm.get("tytul") or (title.group(1) if title else ""),
                             "tagi": fm.get("tagi", ""), "kategoria": fm.get("kategoria", ""), "rozwin": True})
            except Exception as e:
                if any(x in str(e).lower() for x in FATAL_API):
                    break  # brak srodkow: sprobuje nastepnym razem
            with LOCK:
                st = load()
                st.setdefault("inbox_done", []).append(rel)
                save(st)


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, body: str, code: int = 200) -> None:
        b = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def serve_media(self, path: str) -> None:
        parts = unquote(path).split("/")  # ['', 'media', id, plik]
        if len(parts) != 4 or not re.fullmatch(r"[\w-]+", parts[2]) \
                or not re.fullmatch(r"media\.mp4|media\.jpg|photo_\d+\.jpg|image\.(?:png|jpg|webp)", parts[3]):
            return self.send("nie ma", 404)
        f = Path(CFG["out"]) / parts[2] / parts[3]
        if not f.is_file():
            return self.send("nie ma", 404)
        size, start, end, code = f.stat().st_size, 0, f.stat().st_size - 1, 200
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if m and (m.group(1) or m.group(2)):
            if m.group(1):
                start = int(m.group(1))
                end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
            else:  # ostatnie N bajtow
                start = max(size - int(m.group(2)), 0)
            code = 206
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                return
        self.send_response(code)
        self.send_header("Content-Type", {".mp4": "video/mp4", ".png": "image/png", ".webp": "image/webp"}.get(f.suffix, "image/jpeg"))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        if code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        try:
            with open(f, "rb") as fh:
                fh.seek(start)
                left = end - start + 1
                while left > 0:
                    chunk = fh.read(min(65536, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def send_json(self, data) -> None:
        b = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path.startswith("/media/"):
            return self.serve_media(u.path)
        if u.path == "/api/state":
            st = load()
            data = {"notes": [{k: n[k] for k in ("id", "tag", "ocena", "data", "tagi", "tytul", "autor", "url", "text", "typ", "sha", "sha_raw", "plik", "media")} for n in read_notes()],
                    "queue": st["queue"], "log": st["log"], "used": today_count(st), "limit": CFG["limit"],
                    "key": bool(os.environ.get("ANTHROPIC_API_KEY")), "pauza": CFG.get("pauza", ""), "api": api_usage()}
            b = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            return self.wfile.write(b)
        name, ctype = WEB_FILES.get(u.path, WEB_FILES["/"])  # nieznana sciezka = aplikacja (routing w #)
        b = (WEB / name).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-cache")  # zawsze swieza wersja po wdrozeniu
        self.end_headers()
        self.wfile.write(b)

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        if self.path.startswith("/api/upload"):
            r = upload_image(self, n, parse_qs(urlparse(self.path).query).get("name", [""])[0])
            st, _, nid = r.partition(":")
            return self.send_json({"status": st, "id": nid})
        if self.path == "/api/sync":  # dla modeli i Claude Code w tailnecie; to samo co /api/new, rozwiniecie domyslnie
            d = json.loads(self.rfile.read(n).decode("utf-8"))
            d.setdefault("rozwin", True)
            return self.send_json({"id": create_note(d)})
        if self.path == "/api/new":
            d = json.loads(self.rfile.read(n).decode("utf-8"))
            return self.send_json({"id": create_note(d)})
        if self.path == "/api/my":
            d = json.loads(self.rfile.read(n).decode("utf-8"))
            f = Path(CFG["notes"]) / (re.sub(r"[^\w-]", "", d.get("id", "")) + ".md")
            if f.exists():
                head = f.read_text(encoding="utf-8").split("\n## Moje")[0].rstrip()
                f.write_text(f"{head}\n\n## Moje\n\n{str(d.get('text', '')).strip()}\n", encoding="utf-8")
            return self.send("ok")
        urls = parse_qs(self.rfile.read(n).decode("utf-8")).get("urls", [""])[0].split()
        with LOCK:
            st = load()
            for u in urls:
                have = (Path(CFG["notes"]) / f"{ig_grab.shortcode(u)}.md").exists()
                if re.match(r"https?://", u) and u not in st["queue"] and not have:
                    st["queue"].append(u)
            save(st)
        self.send_response(303)
        self.send_header("Location", "/")
        self.end_headers()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cookies", default="", help="plik cookies.txt; bez niego yt-dlp uzyje --browser chrome")
    ap.add_argument("--limit", type=int, default=20, help="max postow dziennie")
    ap.add_argument("--pause", type=float, nargs=2, default=[30, 90], metavar=("MIN", "MAX"),
                    help="losowa przerwa miedzy postami (s)")
    ap.add_argument("--out", default="ig_out")
    ap.add_argument("--notes", default="notes")
    ap.add_argument("--uploads", default="uploads", help="folder na wgrane zrzuty")
    ap.add_argument("--inbox", default="inbox", help="klon repo rhiza-inbox; nowe pliki .md staja sie notatkami")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1", help="adres nasluchu; w Dockerze 0.0.0.0 (port publikuj tylko na 127.0.0.1 hosta)")
    ap.add_argument("--fake", action="store_true", help="test bez Instagrama")
    a = ap.parse_args()
    ig_grab.UPLOADS = Path(a.uploads)
    CFG.update(inbox=a.inbox, uploads=a.uploads, cookies=a.cookies, limit=a.limit, pause=a.pause, out=a.out, notes=a.notes,
               fake=_fake if a.fake else None)
    ig_grab.refresh_index(Path(a.notes))
    threading.Thread(target=worker, daemon=True).start()
    threading.Thread(target=inbox_watcher, daemon=True).start()
    print(f"http://{a.host}:{a.port}  (limit {a.limit}/dzien)")
    if not os.environ.get("ANTHROPIC_API_KEY"):
        print("UWAGA: brak ANTHROPIC_API_KEY w tym oknie - notatki beda bez tytulu, kategorii i tekstu ze slajdow.")
    ThreadingHTTPServer((a.host, a.port), H).serve_forever()


def _fake(url, out, notes, browser, cookies):
    code = ig_grab.shortcode(url)
    (notes / f"{code}.md").write_text(
        f"---\nurl: {url}\nautor: test\netykieta: test\npobrano: {date.today()}\n---\n\n# {code}\n\n## Opis\n\ntestowa tresc {code}\n",
        encoding="utf-8")


if __name__ == "__main__":
    main()
