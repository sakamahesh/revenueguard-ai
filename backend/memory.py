from __future__ import annotations

from collections import defaultdict
from copy import deepcopy
from datetime import datetime, timezone
from threading import Lock
from typing import Any


class InMemoryStore:
    """Simple thread-safe state store for resident interaction history and conversations."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._history: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self._latest: dict[str, dict[str, Any]] = {}
        self._conversations: dict[str, list[dict[str, Any]]] = defaultdict(list)

    def get_history(self, resident_id: str) -> list[dict[str, Any]]:
        with self._lock:
            return deepcopy(self._history.get(resident_id, []))

    def get_latest(self, resident_id: str) -> dict[str, Any] | None:
        with self._lock:
            value = self._latest.get(resident_id)
            return deepcopy(value) if value else None

    def record_turn(
        self,
        resident_id: str,
        decision: dict[str, Any],
        simulation_feedback: dict[str, Any],
    ) -> None:
        with self._lock:
            event = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "decision": deepcopy(decision),
                "feedback": deepcopy(simulation_feedback),
            }
            self._history[resident_id].append(event)
            self._latest[resident_id] = event

    def record_conversation(self, resident_id: str, conversation: dict[str, Any]) -> None:
        with self._lock:
            self._conversations[resident_id].append(deepcopy(conversation))

    def get_conversations(self, resident_id: str) -> list[dict[str, Any]]:
        with self._lock:
            return deepcopy(self._conversations.get(resident_id, []))

    def get_all_conversations(self) -> list[dict[str, Any]]:
        with self._lock:
            all_convos: list[dict[str, Any]] = []
            for convos in self._conversations.values():
                all_convos.extend(deepcopy(convos))
            all_convos.sort(key=lambda c: c.get("started_at", ""), reverse=True)
            return all_convos
