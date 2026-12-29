import json
import re
import asyncio
from functools import partial
from datetime import datetime
from zoneinfo import ZoneInfo
from urllib.parse import urljoin, urlparse

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from utils import Cache, Time, get_logger, leagues, network

log = get_logger(__name__)

TAG = "THETVAPP"
BASE_URL = "https://new.thetvapp.plus"
CACHE_FILE = Cache(TAG, exp=7 * 24 * 60 * 60)

# The runner writes this list to matches.json.
matches: list[dict] = []


def clean_text(value: str) -> str:
    return " ".join((value or "").split()).strip()


def event_id_from_url(url: str) -> str:
    match = re.search(r"/(\d+)/?$", urlparse(url).path)
    return match.group(1) if match else url


def parse_card_text(text: str, sport_slug: str) -> tuple[str, str, str]:
    text = clean_text(text)
    text = re.sub(r"\\s*(?:●\\s*)?LIVE\\s*Watch\\s*$", "", text, flags=re.I)
    text = re.sub(r"\\s*Watch\\s*$", "", text, flags=re.I)

    label = re.match(
        r"^(NBA|MLB|NHL|NFL|CFB|NCAAF|NCAAB|F1|WWE|MMA|BOXING|SOCCER|NCAA\\s+(?:MEN|WOMEN)|WORLD JUNIOR ICE HOCKEY CHAMPIONSHIPS)\\s+",
        text,
        flags=re.I,
    )
    category = label.group(1).upper() if label else sport_slug.replace("-", " ").upper()
    if label:
        text = text[label.end():]

    text = re.sub(
        r"\\s+\\d{1,2}:\\d{2}\\s*(?:AM|PM)\\s*ET(?:\\s+[A-Za-z]{3}\\s+\\d{1,2})?\\s*$",
        "",
        text,
        flags=re.I,
    )
    text = clean_text(text)
    if " vs " in text.lower():
        home, away = re.split(r"\\s+vs\\s+", text, maxsplit=1, flags=re.I)
    else:
        home, away = text, ""
    return category, clean_text(home), clean_text(away)

def parse_start_time(text: str) -> str | None:
    match = re.search(
        r"Date:\s*(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*ET",
        text,
        flags=re.I,
    )
    if not match:
        return None
    try:
        dt = datetime.strptime(
            f"{match.group(1)} {match.group(2)}", "%Y-%m-%d %H:%M"
        ).replace(tzinfo=ZoneInfo("America/New_York"))
        return dt.isoformat()
    except ValueError:
        return None


async def extract_stream(event_url: str, event_html: str, url_num: int) -> tuple[str | None, str | None]:
    soup = HTMLParser(event_html)
    iframe = soup.css_first("iframe#wp_player") or soup.css_first("iframe[src]")
    if not iframe:
        return None, None

    iframe_src = iframe.attributes.get("src")
    if not iframe_src:
        return None, None

    iframe_src = urljoin(event_url, iframe_src)
    iframe_data = await network.request(iframe_src, url_num, log=log)
    if not iframe_data:
        return None, iframe_src

    pattern = re.compile(r'const\s+source\s+=\s+"([^"]*)"', re.I)
    match = pattern.search(iframe_data.text)
    if not match:
        log.info("Event %s has a player iframe but no stream source yet", url_num)
        return None, iframe_src

    try:
        return json.loads(f'"{match[1]}"'), iframe_src
    except json.JSONDecodeError:
        return match[1], iframe_src


async def get_event_record(link, index: int) -> dict | None:
    href = link.attributes.get("href", "")
    if not href:
        return None

    event_url = urljoin(BASE_URL + "/", href)
    parts = [part for part in urlparse(event_url).path.split("/") if part]
    try:
        live_index = parts.index("tv-live")
        sport_slug = parts[live_index + 1]
    except (ValueError, IndexError):
        sport_slug = "sport"

    category, home, away = parse_card_text(link.text(separator=" ", strip=True), sport_slug)
    event_id = event_id_from_url(event_url)

    page = await network.request(
        event_url, index, headers={"Referer": BASE_URL}, log=log
    )
    if not page:
        log.warning("Could not load event page: %s; saving schedule-card data", event_url)
        tvg_id, logo = leagues.get_tvg_info(category, f"{home} vs {away}")
        return {
            "id": event_id,
            "sport": category,
            "league": category,
            "home": home,
            "away": away,
            "title": f"{home} vs {away}".strip(" vs"),
            "start_time": None,
            "status": "live" if re.search(r"\\bLIVE\\b", link.text(separator=" ", strip=True), flags=re.I) else "upcoming",
            "channels": [],
            "streams": [],
            "event_url": event_url,
            "logo": logo,
            "tvg_id": tvg_id or "Live.Event.us",
            "source": TAG,
            "updated_at": Time.rn().isoformat(),
        }

    page_soup = HTMLParser(page.content)
    page_text = clean_text(page_soup.body.text(separator=" ", strip=True) if page_soup.body else page_soup.text())
    heading = page_soup.css_first("h1")
    page_title = clean_text(heading.text()) if heading else ""

    matchup = re.search(r"(.+?)\s+vs\s+(.+)", page_title, flags=re.I)
    if matchup:
        # The homepage card usually contains fuller team names; keep it when available.
        if not home:
            home = clean_text(matchup.group(1))
        if not away:
            away = clean_text(matchup.group(2))

    league_match = re.search(r"League:\s*(.+?)(?:\s+Broadcast Channels:|$)", page_text, flags=re.I)
    league = clean_text(league_match.group(1)) if league_match else category

    start_time = parse_start_time(page_text)
    if not start_time:
        # Fallback to the time/date printed on the homepage card; do not guess a year/timezone.
        start_time = None

    status = "live" if re.search(r"\bLIVE\b", link.text(separator=" ", strip=True), flags=re.I) else "upcoming"
    if re.search(r"\b(final|finished|completed)\b", page_text, flags=re.I):
        status = "finished"

    channels_match = re.search(
        r"Broadcast Channels:\s*(.+?)(?:\s+(?:©|Event Information|$))",
        page_text,
        flags=re.I,
    )
    channels_text = clean_text(channels_match.group(1)) if channels_match else ""
    channels = [clean_text(x) for x in re.split(r"[,|/]", channels_text) if clean_text(x)]

    source, iframe = await extract_stream(event_url, page.content, index)
    if source:
        status = "live" if status != "finished" else status

    tvg_id, logo = leagues.get_tvg_info(category, f"{home} vs {away}")
    return {
        "id": event_id,
        "sport": category,
        "league": league,
        "home": home,
        "away": away,
        "title": page_title or f"{home} vs {away}".strip(" vs"),
        "start_time": start_time,
        "status": status,
        "channels": channels,
        "streams": ([{
            "url": source,
            "referer": iframe,
        }] if source else []),
        "event_url": event_url,
        "logo": logo,
        "tvg_id": tvg_id or "Live.Event.us",
        "source": TAG,
        "updated_at": Time.rn().isoformat(),
    }


async def scrape() -> None:
    global matches

    log.info('Scanning TheTVApp schedule at "%s"', BASE_URL)
    previous_cache = CACHE_FILE.load()
    previous_by_id = {}
    for old_item in previous_cache.values():
        old_link = old_item.get("event_url") or old_item.get("link")
        if old_link:
            previous_by_id[event_id_from_url(old_link)] = {
                **old_item,
                "streams": old_item.get("streams") or (
                    [{"url": old_item["source"], "referer": old_item.get("refer")}]
                    if old_item.get("source") else []
                ),
            }

    homepage = await network.request(BASE_URL, log=log)
    if not homepage:
        log.error("Homepage request failed; keeping the previous JSON data.")
        return

    soup = HTMLParser(homepage.content)
    links = soup.css('a[href*="/tv-live/"]')
    seen: set[str] = set()
    records: list[dict] = []
    tasks = []

    # Revisit every listed event on each run. This is important: a scheduled
    # event may receive its player only shortly before kickoff.
    for index, link in enumerate(links, start=1):
        href = link.attributes.get("href", "")
        event_url = urljoin(BASE_URL + "/", href)
        if not href or event_url in seen:
            continue
        seen.add(event_url)

        handler = partial(get_event_record, link=link, index=index)
        tasks.append(network.safe_process(
            handler,
            url_num=index,
            timeout_return=None,
            semaphore=network.HTTP_S,
            log=log,
        ))

    results = await asyncio.gather(*tasks)
    for record in results:
        if record:
            records.append(record)
            log.info(
                "Event %s: %s vs %s | %s | streams=%s",
                record["id"], record["home"], record["away"],
                record["status"], len(record["streams"]),
            )

    # Keep the latest homepage snapshot, deduplicated by TheTVApp event ID.
    by_id = {item["id"]: item for item in records}
    # Preserve previously discovered stream URLs if a temporary iframe request
    # fails on this scan. A newly detected stream always replaces the old one.
    for item in by_id.values():
        previous = previous_by_id.get(item["id"], {})
        if not item.get("streams") and previous.get("streams"):
            item["streams"] = previous["streams"]
        if not item.get("start_time") and previous.get("start_time"):
            item["start_time"] = previous["start_time"]

    matches = sorted(
        by_id.values(),
        key=lambda item: item.get("start_time") or "9999",
    )

    cache_data = {
        f'{item["id"]} ({TAG})': {
            **item,
            "timestamp": Time.rn().timestamp(),
        }
        for item in matches
    }
    CACHE_FILE.write(cache_data)
    log.info("Collected %s unique event(s), %s with streams",
             len(matches), sum(bool(x["streams"]) for x in matches))
