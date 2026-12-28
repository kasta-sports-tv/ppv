import json
import re
from collections.abc import KeysView
from functools import partial
from urllib.parse import urljoin

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from utils import Cache, Event, Time, get_logger, leagues, network

log = get_logger(__name__)

urls: dict[str, dict[str, str | float]] = {}

TAG = "THETVAPP"

CACHE_FILE = Cache(TAG, exp=14_400)

BASE_URL = "https://new.thetvapp.plus"


async def process_event(url: str, url_num: int) -> tuple[str | None, str | None]:
    nones = None, None

    if not (
        event_data := await network.request(
            url,
            url_num,
            headers={"Referer": BASE_URL},
            log=log,
        )
    ):
        return nones

    soup = HTMLParser(event_data.content)

    if not (iframe := (soup.css_first("iframe#wp_player") or soup.css_first("iframe[src]"))):
        log.warning(f"URL {url_num}) No iframe element found.")
        return nones

    elif not (iframe_src := iframe.attributes.get("src")):
        log.warning(f"URL {url_num}) No iframe source found.")
        return nones

    iframe_src = urljoin(url, iframe_src)

    if not (iframe_src_data := await network.request(iframe_src, url_num, log=log)):
        return nones

    pattern = re.compile(r'const\s+source\s+=\s+"([^"]*)"', re.I)

    if not (match := pattern.search(iframe_src_data.text)):
        log.warning(f"URL {url_num}) No Clappr source found.")
        return nones

    log.info(f"URL {url_num}) Captured M3U8")

    return json.loads(f'"{match[1]}"'), iframe_src


async def get_events(cached_keys: KeysView[str]) -> list[Event]:
    events: list[Event] = []

    if not (html_data := await network.request(BASE_URL, log=log)):
        return events

    soup = HTMLParser(html_data.content)
    seen: set[str] = set()

    # TheTVApp event pages use /tv-live/<sport>/<event>/<id> links.
    for link in soup.css('a[href*="/tv-live/"]'):
        href = link.attributes.get("href", "")
        if not href:
            continue

        event_url = urljoin(BASE_URL + "/", href)
        if event_url in seen:
            continue
        seen.add(event_url)

        parts = [part for part in href.split("/") if part]
        try:
            live_index = parts.index("tv-live")
            sport = parts[live_index + 1].replace("-", " ").upper()
        except (ValueError, IndexError):
            sport = "SPORT"

        event_name = " ".join(link.text(strip=True).split())
        event_name = re.sub(r"\bwatch\b|\blive\b", "", event_name, flags=re.I)
        event_name = re.sub(r"^[^ ]+\s+", "", event_name).strip(" •·|—-")
        if not event_name:
            event_name = " ".join(parts[-2:-1]).replace("-", " ").title()

        key = f"[{sport}] {event_name} ({TAG})"
        if key in cached_keys:
            continue

        events.append(Event(sport=sport, name=event_name, link=event_url))

    log.info("Found %s TheTVApp event link(s)", len(events))
    return events


async def scrape() -> None:
    # Keep only TheTVApp records; discard legacy iSTRMEAST cache entries.
    cached_sources = {
        k: v for k, v in CACHE_FILE.load().items()
        if k.endswith(f"({TAG})")
    }

    valid_sources = {k: v for k, v in cached_sources.items() if v.get("source")}

    valid_count = cached_count = len(valid_sources)

    urls.update(valid_sources)

    log.info(f"Loaded {cached_count} event(s) from cache")

    log.info(f'Scraping from "{BASE_URL}"')

    if events := await get_events(cached_sources.keys()):
        log.info(f"Processing {len(events)} new URL(s)")

        now = Time.rn()

        for i, ev in enumerate(events, start=1):
            handler = partial(
                process_event,
                url=ev.link,
                url_num=i,
            )

            source, iframe = await network.safe_process(
                handler,
                url_num=i,
                timeout_return=(None, None),
                semaphore=network.HTTP_S,
                log=log,
            )

            key = f"[{ev.sport}] {ev.name} ({TAG})"

            tvg_id, logo = leagues.get_tvg_info(ev.sport, ev.name)

            entry = {
                "source": source,
                "logo": logo,
                "refer": iframe,
                "timestamp": now.timestamp(),
                "tvg-id": tvg_id or "Live.Event.us",
                "link": ev.link,
            }

            cached_sources[key] = entry

            if source:
                valid_count += 1

                urls[key] = entry

        log.info(f"Collected and cached {valid_count - cached_count} new event(s)")

    else:
        log.info("No new events found")

    CACHE_FILE.write(cached_sources)
