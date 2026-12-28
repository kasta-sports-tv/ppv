# PPV stable playlist collector

This repository runs a manually triggered GitHub Actions job that reads the TheTVApp public matches catalog (`tvapp1.pk/api/matches.json`), checks each event embed, and looks only for stable playlist endpoints matching:

`/playlist/<id>/load-playlist-multi`

It deliberately does **not** use temporary `.m3u8` URLs.

## Output

- `playlist.m3u` — M3U entries with the embed URL as Referer and a browser User-Agent.
- `data/cache.json` — previously discovered stable endpoints, retained if a later scan cannot rediscover them.

## Run manually

Open **Actions → Update PPV stable playlist → Run workflow** and start the workflow when you want to refresh the playlist. No scheduled or automatic runs are configured.

## Important

The workflow can publish an entry only if the PPV embed HTML or one of its referenced JavaScript files actually exposes a stable `load-playlist-multi` URL. If PPV uses a different runtime mechanism, the scan reports that no matching endpoint was found and preserves the previous cache. It never invents a playlist URL or substitutes a short-lived media URL.
