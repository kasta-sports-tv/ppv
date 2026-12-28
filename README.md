# TheTVApp playlist collector

Experimental scraper source:

`https://new.thetvapp.plus/`

The scraper scans the public homepage for event links matching
`/tv-live/<sport>/<event>/<id>`, opens each event page, looks for a player iframe,
then checks the iframe page for the Clappr `const source` URL.

## Output

- `playlist.m3u` — discovered stream URLs with the event iframe as Referer.
- `data/cache.json` — discovered event URLs, cached for four hours. The cache tag is
  separate from the previous StreamEast experiment.

## Run

Open **Actions → Update TheTVApp playlist → Run workflow**.

The workflow installs dependencies from `requirements.txt`, runs `ppv_runner.py`,
and commits the updated playlist and cache.

## Notes

This is an initial compatibility experiment. The homepage link structure is different
from StreamEast, so event discovery has been adapted. The player iframe structure and
the `const source` variable have not yet been confirmed on TheTVApp event pages.
If the playlist is empty, inspect the Actions logs before changing the extractor.
