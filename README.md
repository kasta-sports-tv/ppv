# TheTVApp match collector

Source: https://new.thetvapp.plus/

The collector scans TheTVApp's public schedule, including **Live now** and
**Upcoming** event cards. It opens each event page to collect its matchup,
league, scheduled start time, broadcast channels and any available player
stream.

## Output

- `matches.json` — primary output: one JSON object per event, whether or not
  a player is available yet.
- `playlist.m3u` — compatibility output containing only events with a
  discovered stream.
- `data/cache.json` — latest event snapshot, keyed by TheTVApp event ID.

Each event contains an ID, sport/category, league, home and away teams,
start time (Eastern Time with UTC offset), status, broadcast channels,
event page URL and a `streams` array. The array remains empty until a stream
is detected. The scraper revisits listed events on every run so a stream
added shortly before kickoff can be attached to the existing event ID.

## Updates

GitHub Actions runs every five minutes and can also be started manually from
**Actions → Update TheTVApp matches → Run workflow**.

The workflow installs dependencies, runs `ppv_runner.py`, and commits the
updated JSON, compatibility playlist and cache.

## Notes

The schedule is a live snapshot of the events currently listed by TheTVApp.
Event times and availability can change. A missing start time is left as
`null` rather than guessed. Stream availability is not guaranteed.
