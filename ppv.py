#!/usr/bin/env python3
"""Discover stable playlist endpoints exposed by PPV embeds and build an M3U.

This intentionally accepts only /playlist/<id>/load-playlist-multi URLs.
It never substitutes a short-lived .m3u8 URL.
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

API_DOMAINS = ("api.ppv.st", "api.ppv.cx", "api.ppv.is", "api.ppv.lc")
API_PATH = "/api/streams"
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
TIMEOUT = 20
MAX_SCRIPT_FILES = 12
CACHE_PATH = Path("data/cache.json")
PLAYLIST_PATH = Path("playlist.m3u")

STABLE_RE = re.compile(
    r"https?://[^\"'\\\s<>]+/playlist/\d+/load-playlist-multi(?:\?[^\"'\\\s<>]*)?",
    re.I,
)
SOURCE_RE = re.compile(
    r"""(?:const|let|var)\s+(?:SOURCE|source)\s*=\s*(["'])(.*?)\1""",
    re.I | re.S,
)


class ScriptParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.sources: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "script":
            src = dict(attrs).get("src")
            if src:
                self.sources.append(src)


def fetch(url: str, referer: str | None = None) -> str | None:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/javascript,application/json,*/*",
    }
    if referer:
        headers["Referer"] = referer
    req = Request(url, headers=headers)
    try:
        with urlopen(req, timeout=TIMEOUT) as response:
            raw = response.read(2_000_000)
            return raw.decode("utf-8", errors="replace")
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        print(f"[WARN] GET {url}: {exc}")
        return None


def fetch_api() -> dict | None:
    last_error = None
    for domain in API_DOMAINS:
        url = f"https://{domain}{API_PATH}"
        body = fetch(url)
        if not body:
            continue
        try:
            data = json.loads(body)
        except json.JSONDecodeError as exc:
            last_error = exc
            continue
        if data.get("success") and isinstance(data.get("streams"), list):
            print(f"[API] Loaded catalog from {domain}")
            return data
        last_error = ValueError(f"Unexpected response from {domain}")
    if last_error:
        print(f"[ERROR] PPV API unavailable: {last_error}")
    return None


def clean_js_value(value: str) -> str:
    value = value.strip().replace(r"\/", "/").replace(r"\u0026", "&")
    value = html.unescape(value)
    if value.startswith("//"):
        return "https:" + value
    return value


def stable_from_text(text: str, base_url: str) -> str | None:
    text = text.replace(r"\/", "/").replace(r"\u0026", "&")
    for match in STABLE_RE.findall(text):
        candidate = clean_js_value(match)
        if candidate:
            return candidate

    for match in SOURCE_RE.finditer(text):
        candidate = clean_js_value(match.group(2))
        candidate = urljoin(base_url, candidate)
        if STABLE_RE.search(candidate):
            return candidate
    return None


def script_urls(page: str, page_url: str) -> list[str]:
    parser = ScriptParser()
    try:
        parser.feed(page)
    except Exception:
        pass

    found = [urljoin(page_url, item) for item in parser.sources]
    # Some embeds inject their player bundle dynamically rather than using
    # ordinary <script src="..."> tags.
    for item in re.findall(
        r"""(?:(?:https?:)?//|/)[A-Za-z0-9_./-]+\.js(?:\?[A-Za-z0-9_=&.-]+)?""",
        page,
        re.I,
    ):
        found.append(urljoin(page_url, item))

    unique: list[str] = []
    seen: set[str] = set()
    for item in found:
        if item not in seen and urlparse(item).scheme in ("http", "https"):
            seen.add(item)
            unique.append(item)
    return unique[:MAX_SCRIPT_FILES]


def find_stable_endpoint(iframe_url: str) -> str | None:
    page = fetch(iframe_url)
    if not page:
        return None

    found = stable_from_text(page, iframe_url)
    if found:
        return found

    for js_url in script_urls(page, iframe_url):
        js = fetch(js_url, iframe_url)
        if not js:
            continue
        found = stable_from_text(js, js_url)
        if found:
            return found
    return None


def event_iframes(event: dict) -> list[tuple[str, str]]:
    result: list[tuple[str, str]] = []
    primary = event.get("iframe") or event.get("origin_embed_url")
    if isinstance(primary, str) and primary.startswith("https://"):
        result.append(("Main", primary))

    for index, sub in enumerate(event.get("substreams") or [], start=1):
        if not isinstance(sub, dict):
            continue
        iframe = sub.get("iframe") or sub.get("origin_embed_url")
        if isinstance(iframe, str) and iframe.startswith("https://"):
            label = str(sub.get("name") or sub.get("title") or f"Source {index}")
            result.append((label, iframe))

    return result


def load_cache() -> dict:
    try:
        data = json.loads(CACHE_PATH.read_text("utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", "utf-8")


def make_playlist(entries: dict) -> str:
    lines = ["#EXTM3U"]
    for key in sorted(entries):
        item = entries[key]
        name = str(item.get("name") or key).replace('"', "'")
        category = str(item.get("category") or "Sports").replace('"', "'")
        tvg_id = str(item.get("tvg_id") or item.get("event_id") or key).replace('"', "'")
        poster = str(item.get("poster") or "").replace('"', "'")
        lines.append(
            f'#EXTINF:-1 tvg-id="{tvg_id}" tvg-name="{name}" '
            f'tvg-logo="{poster}" group-title="{category}",{name}'
        )
        lines.append(f'#EXTVLCOPT:http-referrer={item["referer"]}')
        lines.append(f"#EXTVLCOPT:http-user-agent={USER_AGENT}")
        lines.append(item["source"])
    return "\n".join(lines) + "\n"


def main() -> int:
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    if not CACHE_PATH.exists():
        write_json(CACHE_PATH, {})
    if not PLAYLIST_PATH.exists():
        PLAYLIST_PATH.write_text("#EXTM3U\n", "utf-8")

    data = fetch_api()
    if not data:
        print("[ERROR] No catalog received; keeping previous playlist/cache.")
        return 1

    cache = load_cache()
    found_count = 0
    checked_count = 0
    groups = data["streams"]

    for group in groups:
        if not isinstance(group, dict):
            continue
        category = str(group.get("category") or group.get("category_name") or "Sports")
        for event in group.get("streams") or []:
            if not isinstance(event, dict) or event.get("always_live") in (1, True):
                continue

            event_id = str(event.get("id") or "")
            name = str(event.get("name") or event.get("title") or event_id)
            if not event_id or not name:
                continue

            for label, iframe_url in event_iframes(event):
                checked_count += 1
                print(f"[CHECK] {name} / {label}")
                source = find_stable_endpoint(iframe_url)
                if not source:
                    continue

                key = f"{event_id}:{label}:{iframe_url}"
                cache[key] = {
                    "event_id": event_id,
                    "name": name if label == "Main" else f"{name} - {label}",
                    "category": category,
                    "source": source,
                    "referer": iframe_url,
                    "poster": event.get("poster") or "",
                    "updated_at": int(time.time()),
                }
                found_count += 1
                print(f"[FOUND] Stable playlist: {source}")

    if found_count:
        write_json(CACHE_PATH, cache)
        PLAYLIST_PATH.write_text(make_playlist(cache), "utf-8")
        print(f"[DONE] {found_count} new/updated endpoint(s); {len(cache)} cached.")
    else:
        print(
            f"[INFO] Checked {checked_count} iframe(s); no stable "
            "load-playlist-multi endpoint found. Existing cache was preserved."
        )
        if cache:
            PLAYLIST_PATH.write_text(make_playlist(cache), "utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
