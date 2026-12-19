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
    AuthSessionRecord,
    InventorySourceRecord,
    LocalProductRecord,
    SourceColumnMappingRecord,
    SourceProductMappingRecord,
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
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS local_products (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    internal_product_id TEXT NOT NULL,
                    company_id TEXT NOT NULL,
                    remote_item_id TEXT,
                    product_name TEXT NOT NULL,
                    sku TEXT NOT NULL DEFAULT '',
                    brand TEXT NOT NULL DEFAULT '',
                    unit TEXT NOT NULL DEFAULT '',
                    barcode TEXT NOT NULL DEFAULT '',
                    last_quantity REAL,
                    last_selling_price REAL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(company_id, internal_product_id)
                );
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_local_products_sku
                ON local_products(company_id, sku);
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_local_products_barcode
                ON local_products(company_id, barcode);
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS source_product_mappings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    source_id INTEGER NOT NULL
                        REFERENCES inventory_sources(id) ON DELETE CASCADE,
                    local_product_id INTEGER NOT NULL
                        REFERENCES local_products(id) ON DELETE CASCADE,
                    external_sku TEXT NOT NULL DEFAULT '',
                    external_product_key TEXT NOT NULL,
                    last_seen_row INTEGER,
                    last_seen_at TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(source_id, external_product_key)
                );
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_src_prod_sku
                ON source_product_mappings(source_id, external_sku);
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_src_prod_local
                ON source_product_mappings(local_product_id);
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS id_sequences (
                    prefix TEXT PRIMARY KEY,
                    next_number INTEGER NOT NULL CHECK (next_number >= 1),
                    updated_at TEXT NOT NULL
                );
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS auth_sessions (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    user_id TEXT NOT NULL,
                    user_name TEXT NOT NULL,
                    identifier TEXT NOT NULL,
                    auth_method TEXT NOT NULL,
                    shop_id TEXT NOT NULL,
                    shop_name TEXT NOT NULL,
                    shop_role TEXT NOT NULL,
                    base_url TEXT NOT NULL,
                    is_preview_mode INTEGER NOT NULL DEFAULT 1,
                    updated_at TEXT NOT NULL
                );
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

    # ------------------------------------------------- Phase 3: Product Identity
    @staticmethod
    def _row_to_local_product(row: sqlite3.Row) -> LocalProductRecord:
        return LocalProductRecord(
            id=int(row["id"]),
            internal_product_id=str(row["internal_product_id"]),
            company_id=str(row["company_id"]),
            remote_item_id=row["remote_item_id"],
            product_name=str(row["product_name"]),
            sku=str(row["sku"]),
            brand=str(row["brand"]),
            unit=str(row["unit"]),
            barcode=str(row["barcode"]),
            last_quantity=(
                float(row["last_quantity"]) if row["last_quantity"] is not None else None
            ),
            last_selling_price=(
                float(row["last_selling_price"])
                if row["last_selling_price"] is not None
                else None
            ),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    @staticmethod
    def _row_to_source_product_mapping(
        row: sqlite3.Row,
    ) -> SourceProductMappingRecord:
        return SourceProductMappingRecord(
            id=int(row["id"]),
            source_id=int(row["source_id"]),
            local_product_id=int(row["local_product_id"]),
            external_sku=str(row["external_sku"]),
            external_product_key=str(row["external_product_key"]),
            last_seen_row=(
                int(row["last_seen_row"]) if row["last_seen_row"] is not None else None
            ),
            last_seen_at=str(row["last_seen_at"]),
            created_at=str(row["created_at"]),
            updated_at=str(row["updated_at"]),
        )

    def list_local_products(self, company_id: str) -> list[LocalProductRecord]:
        """Return all locally recognized products for a shop/company."""
        with self._connection(write=False) as conn:
            rows = conn.execute(
                """
                SELECT * FROM local_products
                WHERE company_id = ?
                ORDER BY id ASC;
                """,
                (company_id,),
            ).fetchall()
            return [self._row_to_local_product(r) for r in rows]

    def get_source_product_mappings(
        self, source_id: int
    ) -> list[SourceProductMappingRecord]:
        """Return all stored source-to-product identity mappings for a source."""
        with self._connection(write=False) as conn:
            rows = conn.execute(
                """
                SELECT * FROM source_product_mappings
                WHERE source_id = ?
                ORDER BY id ASC;
                """,
                (source_id,),
            ).fetchall()
            return [self._row_to_source_product_mapping(r) for r in rows]

    def get_local_product_by_id(self, product_id: int) -> LocalProductRecord | None:
        """Fetch a local_products row by primary key."""
        with self._connection(write=False) as conn:
            row = conn.execute(
                "SELECT * FROM local_products WHERE id = ?;", (product_id,)
            ).fetchone()
            return self._row_to_local_product(row) if row is not None else None

    def save_product_identity_batch(
        self,
        *,
        company_id: str,
        source_id: int,
        new_products: Sequence[dict[str, object]],
        updated_products: Sequence[dict[str, object]],
        source_mappings: Sequence[dict[str, object]],
    ) -> tuple[dict[str, LocalProductRecord], int]:
        """Atomically persist new products, updates, and source_product_mappings.

        Returns (created_by_internal_id, updated_count).
        """
        now = utc_now_iso()
        created: dict[str, LocalProductRecord] = {}
        updated_count = 0

        with self._connection(write=True) as conn:
            for item in new_products:
                cur = conn.execute(
                    """
                    INSERT INTO local_products (
                        internal_product_id, company_id, remote_item_id,
                        product_name, sku, brand, unit, barcode,
                        last_quantity, last_selling_price, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        item["internal_product_id"],
                        company_id,
                        item.get("remote_item_id"),
                        item["product_name"],
                        item.get("sku", ""),
                        item.get("brand", ""),
                        item.get("unit", ""),
                        item.get("barcode", ""),
                        item.get("last_quantity"),
                        item.get("last_selling_price"),
                        now,
                        now,
                    ),
                )
                row = conn.execute(
                    "SELECT * FROM local_products WHERE id = ?;", (cur.lastrowid,)
                ).fetchone()
                assert row is not None
                rec = self._row_to_local_product(row)
                created[rec.internal_product_id] = rec

            for upd in updated_products:
                conn.execute(
                    """
                    UPDATE local_products
                    SET product_name = ?,
                        sku = ?,
                        brand = ?,
                        unit = ?,
                        barcode = ?,
                        last_quantity = ?,
                        last_selling_price = ?,
                        updated_at = ?
                    WHERE id = ? AND company_id = ?;
                    """,
                    (
                        upd["product_name"],
                        upd.get("sku", ""),
                        upd.get("brand", ""),
                        upd.get("unit", ""),
                        upd.get("barcode", ""),
                        upd.get("last_quantity"),
                        upd.get("last_selling_price"),
                        now,
                        upd["local_product_id"],
                        company_id,
                    ),
                )
                updated_count += 1

            for mp in source_mappings:
                local_id = mp.get("local_product_id")
                if local_id is None:
                    internal_id = str(mp["internal_product_id"])
                    local_id = created[internal_id].id
                conn.execute(
                    """
                    INSERT INTO source_product_mappings (
                        source_id, local_product_id, external_sku,
                        external_product_key, last_seen_row, last_seen_at,
                        created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(source_id, external_product_key) DO UPDATE SET
                        local_product_id = excluded.local_product_id,
                        external_sku = excluded.external_sku,
                        last_seen_row = excluded.last_seen_row,
                        last_seen_at = excluded.last_seen_at,
                        updated_at = excluded.updated_at;
                    """,
                    (
                        source_id,
                        local_id,
                        mp.get("external_sku", ""),
                        mp["external_product_key"],
                        mp.get("last_seen_row"),
                        now,
                        now,
                        now,
                    ),
                )

        return (created, updated_count)

    def set_remote_item_id(
        self, local_product_id: int, remote_item_id: str | None
    ) -> None:
        """Link a local_products row to its Spare Setu inventory_item.id."""
        now = utc_now_iso()
        with self._connection(write=True) as conn:
            conn.execute(
                """
                UPDATE local_products
                SET remote_item_id = ?, updated_at = ?
                WHERE id = ?;
                """,
                (remote_item_id, now, local_product_id),
            )

    def mark_source_synced(self, source_id: int) -> None:
        """Update last_sync_at timestamp on inventory_sources after a successful sync."""
        now = utc_now_iso()
        with self._connection(write=True) as conn:
            conn.execute(
                """
                UPDATE inventory_sources
                SET last_sync_at = ?, updated_at = ?, status = 'synced'
                WHERE id = ?;
                """,
                (now, now, source_id),
            )

    def upsert_cloud_products_batch(
        self,
        *,
        company_id: str,
        new_cloud_products: Sequence[dict[str, object]],
        linked_updates: Sequence[dict[str, object]],
    ) -> tuple[int, int]:
        """Persist cloud inventory items pulled from Spare Setu into local_products."""
        now = utc_now_iso()
        inserted = 0
        linked = 0
        with self._connection(write=True) as conn:
            for item in new_cloud_products:
                conn.execute(
                    """
                    INSERT INTO local_products (
                        internal_product_id, company_id, remote_item_id,
                        product_name, sku, brand, unit, barcode,
                        last_quantity, last_selling_price, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?);
                    """,
                    (
                        item["internal_product_id"],
                        company_id,
                        item["remote_item_id"],
                        item["product_name"],
                        item.get("sku", ""),
                        item.get("brand", ""),
                        item.get("unit", ""),
                        item.get("last_quantity"),
                        item.get("last_selling_price"),
                        now,
                        now,
                    ),
                )
                inserted += 1

            for upd in linked_updates:
                conn.execute(
                    """
                    UPDATE local_products
                    SET remote_item_id = ?,
                        product_name = ?,
                        sku = ?,
                        brand = ?,
                        unit = ?,
                        last_quantity = ?,
                        last_selling_price = ?,
                        updated_at = ?
                    WHERE id = ? AND company_id = ?;
                    """,
                    (
                        upd["remote_item_id"],
                        upd["product_name"],
                        upd.get("sku", ""),
                        upd.get("brand", ""),
                        upd.get("unit", ""),
                        upd.get("last_quantity"),
                        upd.get("last_selling_price"),
                        now,
                        upd["local_product_id"],
                        company_id,
                    ),
                )
                linked += 1
        return (inserted, linked)

    # ------------------------------------------------- Auth session metadata
    def save_auth_session(
        self,
        *,
        user_id: str,
        user_name: str,
        identifier: str,
        auth_method: str,
        shop_id: str,
        shop_name: str,
        shop_role: str,
        base_url: str,
        is_preview_mode: bool,
    ) -> AuthSessionRecord:
        """Persist non-secret active shop session metadata."""
        now = utc_now_iso()
        with self._connection(write=True) as conn:
            conn.execute(
                """
                INSERT INTO auth_sessions (
                    id, user_id, user_name, identifier, auth_method,
                    shop_id, shop_name, shop_role, base_url, is_preview_mode, updated_at
                )
                VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    user_id = excluded.user_id,
                    user_name = excluded.user_name,
                    identifier = excluded.identifier,
                    auth_method = excluded.auth_method,
                    shop_id = excluded.shop_id,
                    shop_name = excluded.shop_name,
                    shop_role = excluded.shop_role,
                    base_url = excluded.base_url,
                    is_preview_mode = excluded.is_preview_mode,
                    updated_at = excluded.updated_at;
                """,
                (
                    user_id,
                    user_name,
                    identifier,
                    auth_method,
                    shop_id,
                    shop_name,
                    shop_role,
                    base_url,
                    1 if is_preview_mode else 0,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM auth_sessions WHERE id = 1;").fetchone()
            assert row is not None
            return AuthSessionRecord(
                id=int(row["id"]),
                user_id=str(row["user_id"]),
                user_name=str(row["user_name"]),
                identifier=str(row["identifier"]),
                auth_method=str(row["auth_method"]),
                shop_id=str(row["shop_id"]),
                shop_name=str(row["shop_name"]),
                shop_role=str(row["shop_role"]),
                base_url=str(row["base_url"]),
                is_preview_mode=bool(row["is_preview_mode"]),
                updated_at=str(row["updated_at"]),
            )

    def get_auth_session(self) -> AuthSessionRecord | None:
        """Fetch persisted shop session metadata, if any."""
        with self._connection(write=False) as conn:
            row = conn.execute("SELECT * FROM auth_sessions WHERE id = 1;").fetchone()
            if row is None:
                return None
            return AuthSessionRecord(
                id=int(row["id"]),
                user_id=str(row["user_id"]),
                user_name=str(row["user_name"]),
                identifier=str(row["identifier"]),
                auth_method=str(row["auth_method"]),
                shop_id=str(row["shop_id"]),
                shop_name=str(row["shop_name"]),
                shop_role=str(row["shop_role"]),
                base_url=str(row["base_url"]),
                is_preview_mode=bool(row["is_preview_mode"]),
                updated_at=str(row["updated_at"]),
            )

    def clear_auth_session(self) -> None:
        """Clear saved local shop session metadata on sign-out."""
        with self._connection(write=True) as conn:
            conn.execute("DELETE FROM auth_sessions;")
