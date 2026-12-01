"""Thread-safe JSON file store for recent Signal Learning Studio experiments."""

from datetime import datetime, timezone
import json
import threading
import uuid
from pathlib import Path

from pydantic import TypeAdapter, ValidationError

from app.models.schemas import ExperimentSummary

_EXPERIMENT_LIST_ADAPTER = TypeAdapter(list[ExperimentSummary])
MAX_RECENT_EXPERIMENTS = 20


class ExperimentStore:
    """Loads, appends, and clears recent ExperimentSummary records on disk."""

    def __init__(self, state_dir: Path) -> None:
        self._state_dir = state_dir
        self._path = state_dir / "experiments.json"
        self._lock = threading.Lock()

    def _read_unlocked(self) -> list[ExperimentSummary]:
        if not self._path.exists():
            return []
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
            return _EXPERIMENT_LIST_ADAPTER.validate_python(raw)
        except (OSError, json.JSONDecodeError, ValidationError):
            return []

    def _write_unlocked(self, items: list[ExperimentSummary]) -> None:
        self._state_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = self._path.with_suffix(".tmp")
        payload = _EXPERIMENT_LIST_ADAPTER.dump_json(items, indent=2).decode("utf-8")
        tmp_path.write_text(payload, encoding="utf-8")
        tmp_path.replace(self._path)

    def list_recent(self) -> list[ExperimentSummary]:
        """Return recent saved experiments in reverse chronological order."""
        with self._lock:
            return self._read_unlocked()

    def add(self, title: str, module: str) -> ExperimentSummary:
        """Prepend a newly saved experiment and cap the retained history."""
        entry = ExperimentSummary(
            id=uuid.uuid4().hex[:12],
            title=title.strip(),
            module=module.strip(),
            created_at=datetime.now(timezone.utc).isoformat(),
        )
        with self._lock:
            items = self._read_unlocked()
            updated = [entry, *items][:MAX_RECENT_EXPERIMENTS]
            self._write_unlocked(updated)
        return entry

    def clear(self) -> None:
        """Remove all recorded experiments."""
        with self._lock:
            self._write_unlocked([])
