# StreamEast playlist collector

This repository scrapes the public event listing at:

`https://streameast.cool/v2`

The scraper reads event cards from the page, opens each event page, finds `iframe#wp_player`, opens the iframe, and extracts the Clappr `const source` URL.

## Output

- `playlist.m3u` — discovered stream URLs with the event iframe as Referer.
- `data/cache.json` — discovered event URLs, cached for four hours.

## Run

Open **Actions → Update StreamEast playlist → Run workflow**.

The workflow installs dependencies from `requirements.txt`, runs `ppv_runner.py`, and commits the updated playlist and cache.

## Notes

The source code extracts the `.m3u8` URL exposed by the event iframe. It does not discover a `load-playlist-multi` endpoint. Stream URLs may expire or stop working; the cache is refreshed after four hours.
