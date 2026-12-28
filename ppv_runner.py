import asyncio
from pathlib import Path
from ppv import scrape, urls
from utils import get_logger, network

log = get_logger("playlist")

async def main():
    try:
        await scrape()
        output = ["#EXTM3U"]
        seen_sources = set()
        for name, item in sorted(urls.items()):
            if not name.endswith("(THETVAPP)"):
                continue
            source = item.get("source")
            if not source or source in seen_sources:
                continue
            seen_sources.add(source)
            title = name.replace('"', "'")
            logo = item.get("logo", "")
            referer = item.get("refer", "")
            tvg_id = item.get("tvg-id", "Live.Event.us")
            output.extend([
                f'#EXTINF:-1 tvg-id="{tvg_id}" tvg-name="{title}" tvg-logo="{logo}" group-title="Live Events",{title}',
                f"#EXTVLCOPT:http-referrer={referer}",
                f"#EXTVLCOPT:http-user-agent={network.UA}",
                source,
            ])
        Path("playlist.m3u").write_text("\n".join(output) + "\n", encoding="utf-8")
        log.info("Playlist saved: %s stream(s)", (len(output) - 1) // 4)
    finally:
        await network.close()

if __name__ == "__main__":
    asyncio.run(main())
