import json
from pathlib import Path
from .config import Time

class Cache:
    def __init__(self, name: str, exp: int = 14400):
        self.file = Path(__file__).resolve().parent.parent / "data" / "cache.json"
        self.exp = exp

    def load(self):
        try:
            data = json.loads(self.file.read_text(encoding="utf-8"))
        except (FileNotFoundError, json.JSONDecodeError):
            return {}
        if not isinstance(data, dict):
            return {}
        now = Time.rn().timestamp()
        return {
            key: value for key, value in data.items()
            if isinstance(value, dict)
            and now - float(value.get("timestamp", 0)) < self.exp
        }

    def write(self, data):
        self.file.parent.mkdir(parents=True, exist_ok=True)
        self.file.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
