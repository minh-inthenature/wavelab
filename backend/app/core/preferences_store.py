"""Thread-safe JSON file store for persisted user preferences."""

import json
import threading
from pathlib import Path

from pydantic import ValidationError

from app.models.schemas import UserPreferences


class PreferencesStore:
    """Loads, validates, saves, and resets UserPreferences on local disk."""

    def __init__(self, state_dir: Path) -> None:
        self._state_dir = state_dir
        self._prefs_path = state_dir / "preferences.json"
        self._lock = threading.Lock()

    def load(self) -> UserPreferences:
        """Read persisted preferences or return defaults if missing or invalid."""
        with self._lock:
            if not self._prefs_path.exists():
                return UserPreferences()
            try:
                raw = json.loads(self._prefs_path.read_text(encoding="utf-8"))
                return UserPreferences.model_validate(raw)
            except (OSError, json.JSONDecodeError, ValidationError):
                return UserPreferences()

    def save(self, prefs: UserPreferences) -> UserPreferences:
        """Persist validated preferences atomically to disk."""
        with self._lock:
            self._state_dir.mkdir(parents=True, exist_ok=True)
            tmp_path = self._prefs_path.with_suffix(".tmp")
            tmp_path.write_text(
                prefs.model_dump_json(indent=2),
                encoding="utf-8",
            )
            tmp_path.replace(self._prefs_path)
            return prefs

    def reset(self) -> UserPreferences:
        """Reset persisted preferences back to default values."""
        defaults = UserPreferences()
        return self.save(defaults)
