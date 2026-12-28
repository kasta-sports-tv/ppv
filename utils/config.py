from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

@dataclass(kw_only=True, slots=True)
class Event:
    sport: str
    name: str | None = None
    link: str

class Time(datetime):
    @classmethod
    def rn(cls):
        return cls.now(tz=ZoneInfo("America/New_York")).replace(second=0, microsecond=0)

class Leagues:
    live_img = "https://files.catbox.moe/jd3pxq.png"

    def get_tvg_info(self, sport: str, name: str):
        return ("Live.Event.us", self.live_img)

leagues = Leagues()
