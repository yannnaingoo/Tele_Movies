"""Local SQLite scrape queue used when public.scrape_queue is not migrated yet."""

from __future__ import annotations

import logging
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from src.scrapers.base import BATCH_LIMIT

logger = logging.getLogger(__name__)

_DEFAULT_PATH = Path(__file__).resolve().parents[2] / "data" / "scrape_queue.sqlite"
_lock = threading.Lock()


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class LocalScrapeQueue:
    """Durable micro-batch queue: LIMIT 5 unprocessed URLs per source run."""

    def __init__(self, path: Optional[Path] = None):
        self.path = Path(path) if path else _DEFAULT_PATH
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._ensure_schema()
        logger.info("Local scrape queue ready at %s", self.path)

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.path), timeout=30)
        conn.row_factory = sqlite3.Row
        return conn

    def _ensure_schema(self) -> None:
        with _lock:
            with self._connect() as conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS scrape_queue (
                      id TEXT PRIMARY KEY,
                      source_name TEXT NOT NULL,
                      source_url TEXT NOT NULL,
                      is_processed INTEGER NOT NULL DEFAULT 0,
                      processed_at TEXT,
                      last_error TEXT,
                      created_at TEXT NOT NULL,
                      UNIQUE(source_name, source_url)
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS scrape_queue_unprocessed_idx
                    ON scrape_queue (source_name, is_processed, created_at)
                    """
                )
                conn.commit()

    def enqueue(self, source_name: str, urls: list[str]) -> int:
        if not urls:
            return 0
        inserted = 0
        now = _utc_now()
        with _lock:
            with self._connect() as conn:
                for url in urls:
                    try:
                        conn.execute(
                            """
                            INSERT OR IGNORE INTO scrape_queue
                              (id, source_name, source_url, is_processed, created_at)
                            VALUES (?, ?, ?, 0, ?)
                            """,
                            (str(uuid.uuid4()), source_name, url, now),
                        )
                        if conn.total_changes:
                            inserted += 1
                    except sqlite3.Error:
                        logger.exception("[%s] Local queue insert failed for %s", source_name, url)
                conn.commit()
        logger.info(
            "[%s] Local queue enqueue attempted=%s newly_tracked=%s path=%s",
            source_name,
            len(urls),
            inserted,
            self.path,
        )
        return inserted

    def unprocessed_count(self, source_name: str) -> int:
        with _lock:
            with self._connect() as conn:
                row = conn.execute(
                    """
                    SELECT COUNT(*) AS c FROM scrape_queue
                    WHERE source_name = ? AND is_processed = 0
                    """,
                    (source_name,),
                ).fetchone()
        return int(row["c"] if row else 0)

    def fetch_batch(self, source_name: str, limit: int = BATCH_LIMIT) -> list[dict]:
        limit = max(1, min(int(limit or BATCH_LIMIT), BATCH_LIMIT))
        with _lock:
            with self._connect() as conn:
                rows = conn.execute(
                    """
                    SELECT id, source_name, source_url, is_processed, created_at
                    FROM scrape_queue
                    WHERE source_name = ? AND is_processed = 0
                    ORDER BY created_at ASC
                    LIMIT ?
                    """,
                    (source_name, limit),
                ).fetchall()
        out = [dict(row) for row in rows]
        for item in out:
            item["is_processed"] = bool(item.get("is_processed"))
        logger.info("[%s] Local queue claimed %s item(s) (LIMIT %s)", source_name, len(out), limit)
        return out

    def mark_processed(self, queue_id: str, error: Optional[str] = None) -> None:
        with _lock:
            with self._connect() as conn:
                conn.execute(
                    """
                    UPDATE scrape_queue
                    SET is_processed = 1, processed_at = ?, last_error = ?
                    WHERE id = ?
                    """,
                    (_utc_now(), error, queue_id),
                )
                conn.commit()
        logger.info("Local queue marked processed id=%s error=%s", queue_id, error)
