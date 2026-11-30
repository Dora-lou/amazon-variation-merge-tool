"""Bounded, in-memory and redacted MCP call diagnostics for the local Agent."""
from __future__ import annotations

from collections import deque
from datetime import datetime
from threading import Lock
from uuid import uuid4


class McpCallLogger:
    def __init__(self, capacity: int = 200):
        self._entries = deque(maxlen=capacity)
        self._lock = Lock()

    def append(self, event: dict) -> None:
        # Request arguments and tool results may contain credentials or private
        # business data. The diagnostic endpoint needs only call metadata.
        entry = {key: event.get(key) for key in (
            "timestamp", "server", "tool", "qualified_name", "status",
            "duration_ms", "confirmed",
        )}
        entry["id"] = uuid4().hex
        entry["has_error"] = bool(event.get("error"))
        with self._lock:
            self._entries.appendleft(entry)

    def get(self, entry_id: str) -> dict | None:
        with self._lock:
            return next((row.copy() for row in self._entries if row["id"] == entry_id), None)

    def list(self, *, server: str = "", tool: str = "", status: str = "",
             since: str = "", until: str = "", offset: int = 0,
             limit: int = 50) -> dict:
        offset, limit = int(offset), int(limit)
        if offset < 0 or not 1 <= limit <= 500:
            raise ValueError("invalid log page")
        for value in (since, until):
            if value:
                datetime.fromisoformat(value.replace("Z", "+00:00"))
        with self._lock:
            rows = [row.copy() for row in self._entries]
        rows = [row for row in rows if
                (not server or row["server"] == server) and
                (not tool or row["tool"] == tool) and
                (not status or row["status"] == status) and
                (not since or str(row["timestamp"]) >= since) and
                (not until or str(row["timestamp"]) <= until)]
        return {"total": len(rows), "offset": offset, "limit": limit,
                "items": rows[offset:offset + limit]}
