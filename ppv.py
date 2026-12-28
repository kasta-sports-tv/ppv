#!/usr/bin/env python3
"""Build an M3U from stable PPV.ST playlist endpoints.

Only URLs matching /playlist/<id>/load-playlist-multi are accepted.
Temporary .m3u8 media URLs are intentionally ignored.
"""

import concurrent.futures
import html
import json
import re
import sys
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

API_URL = "https://tvapp1.pk/api/matches.json"
PLAYLIST_HOST = "chatgpt.hereisman.net"
CACHE_PATH = Path("data/cache.json")
OUTPUT_PATH = Path("playlist.m3u")
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
TIMEOUT = 12
MAX_WORKERS = 10
MAX_SCRIPTS_PER_EMBED = 8

PLAYLIST_RE = re.compile(
    r"https?://chatgpt\.hereisman\.net/playlist/\d+/load-playlist-multi",
    re.IGNORECASE,
)
URL_RE = re.compile(r"https?://[^\s\"'<>\\]+", re.IGNORECASE)


def log(message):
    print(message, flush=True)


def fetch(url, referer=None):
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/json,application/javascript,*/*;q=0.8",
    }
    if referer:
        headers["Referer"] = referer
    request = Request(url, headers=headers)
    try:
        with urlopen(request, timeout=TIMEOUT) as response:
            return response.read().decode("utf-8", errors="replace")
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        log(f"  HTTP error: {url} ({exc})")
        return None


def normalize_text(value):
    value = html.unescape(str(value))
    value = value.replace(r"\/", "/")
    value = value.replace(r"\u002F", "/").replace(r"\u002f", "/")
    value = value.replace(r"\u003A", ":").replace(r"\u003a", ":")
    value = value.replace(r"\u0026", "&")
    return value


def find_playlist_url(text):
    if not text:
        return None
    text = normalize_text(text)
    match = PLAYLIST_RE.search(text)
    if match:
        return match.group(0)
    return None


class ScriptParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "script":
            return
        values = dict(attrs)
        src = values.get("src")
        if src:
            self.scripts.append(src.strip())


def event_label(event):
    for key in ("name", "title", "event_name", "match_name", "label"):
        value = event.get(key)
        if isinstance(value, str) and value.strip():
            return " ".join(value.split())
    home = event.get("home") or event.get("home_team")
    away = event.get("away") or event.get("away_team")
    if isinstance(home, dict):
        home = home.get("name")
    if isinstance(away, dict):
        away = away.get("name")
    if home and away:
        return f"{home} - {away}"
    event_id = event.get("id") or event.get("event_id")
    return f"PPV event {event_id}" if event_id is not None else "PPV event"


def collect_embed_urls(value, parent_key="", found=None, stream_context=False):
    """Collect URLs from stream/source/embed fields, including nested source objects."""
    if found is None:
        found = []

    stream_tokens = ("iframe", "embed", "substream", "player", "stream", "source", "watch", "channel", "provider")
    url_tokens = ("url", "src", "link", "href")

    if isinstance(value, dict):
        for key, child in value.items():
            key_lower = str(key).lower()
            context = stream_context or any(token in key_lower for token in stream_tokens)
            if isinstance(child, str):
                candidate = normalize_text(child.strip())
                parsed = urlparse(candidate)
                is_url_field = any(token in key_lower for token in url_tokens)
                is_embed_field = any(token in key_lower for token in stream_tokens)
                if (
                    candidate.startswith(("https://", "http://"))
                    and parsed.scheme in ("http", "https")
                    and parsed.netloc
                    and (is_url_field and context or is_embed_field)
                    and not re.search(r"\.(?:png|jpe?g|webp|gif|svg|css|woff2?)(?:[?#]|$)", parsed.path, re.I)
                ):
                    found.append(candidate)
            else:
                collect_embed_urls(child, key_lower, found, context)

    elif isinstance(value, list):
        for child in value:
            collect_embed_urls(child, parent_key, found, stream_context)

    return found

def extract_events(payload):
    records = []
    seen_objects = set()

    def walk(value):
        if isinstance(value, dict):
            marker = id(value)
            if marker in seen_objects:
                return
            seen_objects.add(marker)
            embeds = collect_embed_urls(value)
            if embeds and (value.get("id") is not None or value.get("name") or value.get("title")):
                records.append(value)
                return
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    walk(payload)

    # Some API versions return a flat list whose records have nested iframe fields.
    unique = []
    seen = set()
    for event in records:
        key = str(event.get("id") or event.get("event_id") or event.get("name") or id(event))
        if key not in seen:
            seen.add(key)
            unique.append(event)
    return unique


def get_embed_urls(event):
    urls = collect_embed_urls(event)
    result = []
    seen = set()
    for url in urls:
        if url not in seen:
            seen.add(url)
            result.append(url)
    return result


def inspect_embed(embed_url):
    page = fetch(embed_url)
    if not page:
        return None

    if found := find_playlist_url(page):
        return found

    parser = ScriptParser()
    try:
        parser.feed(page)
    except Exception:
        pass

    script_urls = []
    for src in parser.scripts:
        full_url = urljoin(embed_url, html.unescape(src))
        parsed = urlparse(full_url)
        if parsed.scheme in ("http", "https") and parsed.netloc and full_url not in script_urls:
            script_urls.append(full_url)

    # Only fetch real script src attributes from this embed; never synthesize script paths.
    for script_url in script_urls[:MAX_SCRIPTS_PER_EMBED]:
        script = fetch(script_url, referer=embed_url)
        if found := find_playlist_url(script):
            return found

    return None


def load_cache():
    if not CACHE_PATH.exists():
        return {}
    try:
        data = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def write_outputs(cache):
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(
        json.dumps(cache, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    lines = ["#EXTM3U"]
    for key, item in sorted(cache.items(), key=lambda pair: pair[1].get("name", pair[0]).lower()):
        endpoint = item.get("playlist")
        embed = item.get("embed")
        if not endpoint or not embed:
            continue
        name = str(item.get("name") or key).replace('"', "'").replace("\n", " ").strip()
        lines.append(f'#EXTINF:-1 tvg-name="{name}" group-title="PPV",{name}')
        lines.append(f"#EXTVLCOPT:http-referrer={embed}")
        lines.append(f"#EXTVLCOPT:http-user-agent={USER_AGENT}")
        lines.append(endpoint)

    OUTPUT_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    old_cache = load_cache()
    log(f"Loaded {len(old_cache)} cached stable playlist(s)")
    log(f"Loading PPV catalog: {API_URL}")

    raw = fetch(API_URL)
    if not raw:
        log("ERROR: PPV API could not be loaded; keeping the previous cache.")
        write_outputs(old_cache)
        return 1

    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        log(f"ERROR: API response is not valid JSON: {exc}")
        write_outputs(old_cache)
        return 1

    events = extract_events(payload)
    if not events:
        log("WARNING: No event records with stream/embed URLs were recognized.")
        if isinstance(payload, dict):
            log("Top-level API keys: " + ", ".join(map(str, list(payload.keys())[:40])))
        elif isinstance(payload, list):
            log(f"Top-level API list contains {len(payload)} item(s)")
            if payload and isinstance(payload[0], dict):
                log("First record keys: " + ", ".join(map(str, list(payload[0].keys())[:60])))
        sample_urls = URL_RE.findall(normalize_text(raw))
        log(f"Diagnostic: found {len(sample_urls)} raw URL string(s) in JSON response")
        for sample in sample_urls[:25]:
            log("  API URL: " + sample[:300])
        write_outputs(old_cache)
        return 0

    log(f"Found {len(events)} event record(s) in the API catalog")

    jobs = []
    for event in events:
        for embed in get_embed_urls(event):
            jobs.append((event, embed))

    # De-duplicate embeds across events/substreams.
    unique_jobs = []
    seen_embeds = set()
    for event, embed in jobs:
        if embed not in seen_embeds:
            seen_embeds.add(embed)
            unique_jobs.append((event, embed))

    log(f"Checking {len(unique_jobs)} unique embed URL(s)")
    updated = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        futures = {
            pool.submit(inspect_embed, embed): (event, embed)
            for event, embed in unique_jobs
        }
        for future in concurrent.futures.as_completed(futures):
            event, embed = futures[future]
            try:
                endpoint = future.result()
            except Exception as exc:
                log(f"  Scan error for {embed}: {exc}")
                continue

            if not endpoint:
                continue

            if urlparse(endpoint).netloc.lower() != PLAYLIST_HOST:
                continue

            event_id = event.get("id") or event.get("event_id") or embed
            key = str(event_id)
            old_cache[key] = {
                "id": str(event_id),
                "name": event_label(event),
                "embed": embed,
                "playlist": endpoint,
                "updated_at": int(time.time()),
            }
            updated += 1
            log(f"  FOUND: {event_label(event)} -> {endpoint}")

    write_outputs(old_cache)
    log(f"Scan complete: {updated} endpoint(s) found; {len(old_cache)} stable playlist(s) in output.")
    log(f"Wrote {OUTPUT_PATH} and {CACHE_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
