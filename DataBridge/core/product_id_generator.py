"""Transaction-safe internal product ID allocation (default format: part-00001)."""

from __future__ import annotations

import logging
import re
import threading

from database.local_db import LocalDatabase, utc_now_iso

logger = logging.getLogger("databridge.product_id_generator")

DEFAULT_PREFIX = "part"
DEFAULT_PADDING = 5
_PREFIX_RE = re.compile(r"^[A-Za-z0-9_-]{1,20}$")


class ProductIdGenerator:
    """Allocates unique, persistent internal IDs like `part-00001` using SQLite transactions."""

    _process_lock = threading.Lock()

    def __init__(
        self,
        db: LocalDatabase,
        prefix: str = DEFAULT_PREFIX,
        padding: int = DEFAULT_PADDING,
    ) -> None:
        clean_prefix = prefix.strip()
        if not _PREFIX_RE.match(clean_prefix):
            raise ValueError(
                f"Invalid ID prefix '{prefix}'. Use 1-20 alphanumeric, '-' or '_' characters."
            )
        if padding < 1 or padding > 10:
            raise ValueError("padding must be between 1 and 10")
        self._db = db
        self.prefix = clean_prefix
        self.padding = padding

    def format_id(self, number: int) -> str:
        """Format a positive sequence number as e.g. `part-00001`."""
        return f"{self.prefix}-{number:0{self.padding}d}"

    def _sequence_key(self, company_id: str) -> str:
        return f"{company_id}:{self.prefix}"

    def allocate_next_id(self, company_id: str) -> str:
        """Allocate and reserve a single unique internal product ID."""
        return self.allocate_batch(company_id, 1)[0]

    def allocate_batch(self, company_id: str, count: int) -> list[str]:
        """Atomically allocate `count` unique internal product IDs for `company_id`."""
        if count <= 0:
            return []
        if not company_id.strip():
            raise ValueError("company_id is required for ID allocation")

        seq_key = self._sequence_key(company_id)
        allocated: list[str] = []

        with self._process_lock:
            with self._db._connection(write=True) as conn:
                now = utc_now_iso()
                row = conn.execute(
                    "SELECT next_number FROM id_sequences WHERE prefix = ?;",
                    (seq_key,),
                ).fetchone()
                next_num = int(row["next_number"]) if row is not None else 1

                existing_rows = conn.execute(
                    """
                    SELECT internal_product_id FROM local_products
                    WHERE company_id = ?;
                    """,
                    (company_id,),
                ).fetchall()
                existing_ids = {str(r["internal_product_id"]) for r in existing_rows}

                while len(allocated) < count:
                    candidate = self.format_id(next_num)
                    next_num += 1
                    if candidate in existing_ids:
                        continue
                    existing_ids.add(candidate)
                    allocated.append(candidate)

                conn.execute(
                    """
                    INSERT INTO id_sequences (prefix, next_number, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(prefix) DO UPDATE SET
                        next_number = excluded.next_number,
                        updated_at = excluded.updated_at;
                    """,
                    (seq_key, next_num, now),
                )

        logger.info(
            "Allocated %d ID(s) for company=%s (%s .. %s)",
            len(allocated),
            company_id,
            allocated[0],
            allocated[-1],
        )
        return allocated
