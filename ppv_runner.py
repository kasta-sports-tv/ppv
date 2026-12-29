import asyncio
import json
from pathlib import Path

import ppv
from utils import get_logger, network

log = get_logger("matches")


def build_playlist(events):
    output = ["#EXTM3U"]
    seen_sources = set()

    for event in events:
        for stream in event.get("streams", []):
            source = stream.get("url")
            if not source or source in seen_sources:
                continue
            seen_sources.add(source)

            title = f'{event.get("home", "")} vs {event.get("away", "")}'.strip(" vs")
            title = title.replace('"', "'")
            logo = event.get("logo", "")
            referer = stream.get("referer", "")
            tvg_id = event.get("tvg_id", "Live.Event.us")
            output.extend([
                f'#EXTINF:-1 tvg-id="{tvg_id}" tvg-name="{title}" tvg-logo="{logo}" group-title="{event.get("league", "Live Events")}",{title}',
                f"#EXTVLCOPT:http-referrer={referer}",
                f"#EXTVLCOPT:http-user-agent={network.UA}",
                source,
            ])

    return output, len(seen_sources)


async def main():
    try:
        await ppv.scrape()

        if not ppv.matches:
            log.warning("No new snapshot generated; leaving existing output files untouched.")
            return

        Path("matches.json").write_text(
            json.dumps(
                {
                    "source": "TheTVApp",
                    "updated_at": ppv.matches[0].get("updated_at"),
                    "count": len(ppv.matches),
                    "events": ppv.matches,
                },
                ensure_ascii=False,
                indent=2,
            ) + "\n",
            encoding="utf-8",
        )

        playlist, stream_count = build_playlist(ppv.matches)
        Path("playlist.m3u").write_text(
            "\n".join(playlist) + "\n",
            encoding="utf-8",
        )

        log.info(
            "Saved matches.json: %s events; playlist.m3u: %s unique streams",
            len(ppv.matches), stream_count,
        )
    finally:
        await network.close()


if __name__ == "__main__":
    asyncio.run(main())
