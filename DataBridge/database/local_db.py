"""SQLite persistence layer for DataBridge configurations and column mappings."""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import datetime, timezone
import logging
import os
from pathlib import Path
import sqlite3

from config.settings import get_db_path
from database.models import (
    ActivityLogRecord,
    ActivityStatus,
    InventorySourceRecord,
    SourceColumnMappingRecord,
)

logger = logging.getLogger("databridge.database")


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def normalize_file_path(file_path: str | Path) -> str:
    """Normalize file paths consistently across lookups on Windows and POSIX."""
    return os.path.normcase(os.path.abspath(os.fspath(file_path)))


class LocalDatabase:
    """Transaction-safe SQLite repository for Excel sources and column mappings."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path is not None else get_db_path()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.init_schema()

    def __enter__(self) -> LocalDatabase:
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        self.close()

    def close(self) -> None:
        """Close hook kept for lifecycle symmetry; connections are scoped per transaction."""

    @contextmanager
    def _connection(self, write: bool = False) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=30.0, isolation_level=None)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys = ON;")
            if write:
                conn.execute("BEGIN IMMEDIATE;")
            yield conn
            if write:
                conn.execute("COMMIT;")
        except Exception:
            if write:
                try:
                    conn.execute("ROLLBACK;")
                except sqlite3.Error:
                    pass
            raise
        finally:
            conn.close()

    def init_schema(self) -> None:
        """Create Phase 2 SQLite tables and indexes if they do not exist."""
        with self._connection(write=False) as conn:
            conn.execute("PRAGMA journal_mode = WAL;")
        with self._connection(write=True) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS inventory_sources (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    source_name TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    worksheet_name TEXT NOT NULL,
                    header_row INTEGER NOT NULL CHECK (header_row >= 1),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    last_sync_at TEXT,
                    status TEXT NOT NULL DEFAULT 'configured',
                    UNIQUE(file_path, worksheet_name)
                );
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS source_column_mappings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    source_id INTEGER NOT NULL
                        REFERENCES inventory_sources(id) ON DELETE CASCADE,
                    standard_field TEXT NOT NULL,
                    excel_column TEXT NOT NULL,
                    column_index INTEGER NOT NULL CHECK (column_index >= 0),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(source_id, standard_field),
                    UNIQUE(source_id, column_index)
                );
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_sources_updated
                ON inventory_sources(updated_at DESC);
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_mappings_source
                ON source_column_mappings(source_id);
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS activity_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    source_id INTEGER REFERENCES inventory_sources(id) ON DELETE SET NULL,
                    activity TEXT NOT NULL,
                    details TEXT NOT NULL,
                    records_label TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL CHECK (status IN ('success', 'warning', 'error')),
                    created_at TEXT NOT NULL
                );
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_activity_created
                ON activity_logs(created_at DESC, id DESC);
                """
            )
        logger.debug("Initialized SQLite schema at %s", self.db_path)

    @staticmethod
    def _row_to_source(row: sqlite3.Row) -> InventorySourceRecord:
        return InventorySourceRecord(
            id=int(row["id"]),
            source_name=str(row["source_name"]),
            file_path=str(row["file_path"]),
            worksheet_name=str(row["worksheet_name"]),
            header_row=int(row["header_row"]),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
            last_sync_at=row["last_sync_at"],
            status=str(row["status"]),
        )

    @staticmethod
    def _row_to_mapping(row: sqlite3.Row) -> SourceColumnMappingRecord:
        return SourceColumnMappingRecord(
            id=int(row["id"]),
            source_id=int(row["source_id"]),
            standard_field=str(row["standard_field"]),
            excel_column=str(row["excel_column"]),
            column_index=int(row["column_index"]),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    def get_source_by_file_and_sheet(
        self, file_path: str | Path, worksheet_name: str
    ) -> InventorySourceRecord | None:
        """Fetch an existing source configuration for the normalized file path and sheet."""
        norm_path = normalize_file_path(file_path)
        with self._connection(write=False) as conn:
            row = conn.execute(
                """
                SELECT * FROM inventory_sources
                WHERE file_path = ? AND worksheet_name = ?;
                """,
                (norm_path, worksheet_name),
            ).fetchone()
            return self._row_to_source(row) if row is not None else None

    def _upsert_source_conn(
        self,
        conn: sqlite3.Connection,
        source_name: str,
        file_path: str | Path,
        worksheet_name: str,
        header_row: int,
        status: str,
    ) -> InventorySourceRecord:
        if header_row < 1:
            raise ValueError("header_row must be >= 1")
        norm_path = normalize_file_path(file_path)
        now = utc_now_iso()
        conn.execute(
            """
            INSERT INTO inventory_sources (
                source_name, file_path, worksheet_name, header_row,
                created_at, updated_at, last_sync_at, status
            )
            VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
            ON CONFLICT(file_path, worksheet_name) DO UPDATE SET
                source_name = excluded.source_name,
                header_row = excluded.header_row,
                updated_at = excluded.updated_at,
                status = excluded.status;
            """,
            (source_name, norm_path, worksheet_name, header_row, now, now, status),
        )
        row = conn.execute(
            """
            SELECT * FROM inventory_sources
            WHERE file_path = ? AND worksheet_name = ?;
            """,
            (norm_path, worksheet_name),
        ).fetchone()
        assert row is not None
        return self._row_to_source(row)

    def _save_column_mappings_conn(
        self,
        conn: sqlite3.Connection,
        source_id: int,
        mappings: Sequence[tuple[str, str, int]],
    ) -> None:
        seen_fields: set[str] = set()
        seen_cols: set[int] = set()
        for standard_field, _excel_column, col_idx in mappings:
            if col_idx < 0:
                raise ValueError(f"Invalid column index {col_idx} for {standard_field}")
            if standard_field in seen_fields:
                raise ValueError(f"Duplicate standard field mapping: {standard_field}")
            if col_idx in seen_cols:
                raise ValueError(f"Duplicate Excel column index mapped: {col_idx}")
            seen_fields.add(standard_field)
            seen_cols.add(col_idx)

        exists = conn.execute(
            "SELECT 1 FROM inventory_sources WHERE id = ?;", (source_id,)
        ).fetchone()
        if exists is None:
            raise ValueError(f"Unknown source_id: {source_id}")

        now = utc_now_iso()
        conn.execute(
            "DELETE FROM source_column_mappings WHERE source_id = ?;",
            (source_id,),
        )
        conn.executemany(
            """
            INSERT INTO source_column_mappings (
                source_id, standard_field, excel_column, column_index,
                created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            [
                (source_id, standard_field, excel_column, col_idx, now, now)
                for standard_field, excel_column, col_idx in mappings
            ],
        )
        conn.execute(
            "UPDATE inventory_sources SET updated_at = ? WHERE id = ?;",
            (now, source_id),
        )

    def upsert_source(
        self,
        source_name: str,
        file_path: str | Path,
        worksheet_name: str,
        header_row: int,
        status: str = "configured",
    ) -> InventorySourceRecord:
        """Insert or update an inventory source record inside a transaction."""
        with self._connection(write=True) as conn:
            return self._upsert_source_conn(
                conn, source_name, file_path, worksheet_name, header_row, status
            )

    def get_column_mappings(self, source_id: int) -> list[SourceColumnMappingRecord]:
        """Return saved column mappings for a source ordered by column_index."""
        with self._connection(write=False) as conn:
            rows = conn.execute(
                """
                SELECT * FROM source_column_mappings
                WHERE source_id = ?
                ORDER BY column_index ASC;
                """,
                (source_id,),
            ).fetchall()
            return [self._row_to_mapping(row) for row in rows]

    def save_column_mappings(
        self, source_id: int, mappings: Sequence[tuple[str, str, int]]
    ) -> None:
        """Replace all column mappings for a source inside a single transaction.

        Each mapping tuple must be (standard_field, excel_column, column_index).
        """
        with self._connection(write=True) as conn:
            self._save_column_mappings_conn(conn, source_id, mappings)
        logger.info("Saved %d column mappings for source_id=%d", len(mappings), source_id)

    def save_source_with_mappings(
        self,
        source_name: str,
        file_path: str | Path,
        worksheet_name: str,
        header_row: int,
        mappings: Sequence[tuple[str, str, int]],
        status: str = "configured",
    ) -> InventorySourceRecord:
        """Atomically upsert an inventory source and save its column mappings."""
        with self._connection(write=True) as conn:
            source = self._upsert_source_conn(
                conn, source_name, file_path, worksheet_name, header_row, status
            )
            self._save_column_mappings_conn(conn, source.id, mappings)
        logger.info(
            "Saved source_id=%d (%s) with %d mappings",
            source.id,
            worksheet_name,
            len(mappings),
        )
        return source

    def list_recent_sources(self, limit: int = 10) -> list[InventorySourceRecord]:
        """Return recently updated Excel sources."""
        with self._connection(write=False) as conn:
            rows = conn.execute(
                """
                SELECT * FROM inventory_sources
                ORDER BY updated_at DESC, id DESC
                LIMIT ?;
                """,
                (limit,),
            ).fetchall()
            return [self._row_to_source(row) for row in rows]

    @staticmethod
    def _row_to_activity(row: sqlite3.Row) -> ActivityLogRecord:
        status_val = str(row["status"])
        status: ActivityStatus = (
            status_val if status_val in ("success", "warning", "error") else "success"  # type: ignore[assignment]
        )
        return ActivityLogRecord(
            id=int(row["id"]),
            source_id=int(row["source_id"]) if row["source_id"] is not None else None,
            activity=str(row["activity"]),
            details=str(row["details"]),
            records_label=str(row["records_label"]),
            status=status,
            created_at=str(row["created_at"]),
        )

    def add_activity_log(
        self,
        activity: str,
        details: str,
        records_label: str = "",
        status: ActivityStatus = "success",
        source_id: int | None = None,
    ) -> ActivityLogRecord:
        """Persist a local UI/sync activity event inside a transaction."""
        now = utc_now_iso()
        with self._connection(write=True) as conn:
            cursor = conn.execute(
                """
                INSERT INTO activity_logs (
                    source_id, activity, details, records_label, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?);
                """,
                (source_id, activity, details, records_label, status, now),
            )
            log_id = cursor.lastrowid
            row = conn.execute(
                "SELECT * FROM activity_logs WHERE id = ?;", (log_id,)
            ).fetchone()
            assert row is not None
            return self._row_to_activity(row)

    def list_activity_logs(
        self, limit: int = 50, status_filter: str | None = None
    ) -> list[ActivityLogRecord]:
        """Return recent local activity logs, optionally filtered by status."""
        with self._connection(write=False) as conn:
            if status_filter in ("success", "warning", "error"):
                rows = conn.execute(
                    """
                    SELECT * FROM activity_logs
                    WHERE status = ?
                    ORDER BY id DESC
                    LIMIT ?;
                    """,
                    (status_filter, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM activity_logs
                    ORDER BY id DESC
                    LIMIT ?;
                    """,
                    (limit,),
                ).fetchall()
            return [self._row_to_activity(row) for row in rows]

    def clear_activity_logs(self) -> int:
        """Delete all local activity log records and return removed row count."""
        with self._connection(write=True) as conn:
            cur = conn.execute("DELETE FROM activity_logs;")
            return int(cur.rowcount)
