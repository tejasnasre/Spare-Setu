"""Tests for database.local_db (Phase 2 SQLite persistence)."""

from __future__ import annotations

from pathlib import Path

import pytest

from database.local_db import LocalDatabase


def test_save_and_reload_mappings_across_restarts(tmp_path: Path) -> None:
    db_path = tmp_path / "databridge.db"
    xlsx_path = tmp_path / "ShopStock.xlsx"

    db1 = LocalDatabase(db_path)
    src = db1.save_source_with_mappings(
        source_name="ShopStock",
        file_path=xlsx_path,
        worksheet_name="Main",
        header_row=3,
        mappings=[
            ("product_name", "Item Name", 0),
            ("quantity", "Stock", 1),
            ("selling_price", "Price (Col C)", 2),
        ],
    )
    assert src.id > 0
    db1.close()

    # Reopen from disk in a fresh LocalDatabase instance
    db2 = LocalDatabase(db_path)
    loaded = db2.get_source_by_file_and_sheet(str(xlsx_path).lower(), "Main")
    assert loaded is not None
    assert loaded.header_row == 3
    saved_maps = db2.get_column_mappings(loaded.id)
    assert [(m.standard_field, m.excel_column, m.column_index) for m in saved_maps] == [
        ("product_name", "Item Name", 0),
        ("quantity", "Stock", 1),
        ("selling_price", "Price (Col C)", 2),
    ]
    db2.close()


def test_update_mappings_replaces_atomically_and_rejects_duplicates(
    temp_db: LocalDatabase, tmp_path: Path
) -> None:
    xlsx_path = tmp_path / "stock.xlsx"
    src = temp_db.save_source_with_mappings(
        source_name="stock",
        file_path=xlsx_path,
        worksheet_name="Sheet1",
        header_row=1,
        mappings=[
            ("product_name", "Item", 0),
            ("quantity", "Qty", 1),
        ],
    )

    with pytest.raises(ValueError):
        temp_db.save_column_mappings(
            src.id,
            [
                ("product_name", "Item", 0),
                ("quantity", "Item", 0),  # duplicate column index
            ],
        )

    # Original mappings must remain intact after rollback
    existing = temp_db.get_column_mappings(src.id)
    assert len(existing) == 2

    # Updating header_row & mappings succeeds cleanly
    updated_src = temp_db.save_source_with_mappings(
        source_name="stock",
        file_path=xlsx_path,
        worksheet_name="Sheet1",
        header_row=2,
        mappings=[
            ("product_name", "Product", 1),
            ("quantity", "Available", 2),
        ],
    )
    assert updated_src.id == src.id
    assert updated_src.header_row == 2
    reloaded = temp_db.get_column_mappings(src.id)
    assert [(m.standard_field, m.column_index) for m in reloaded] == [
        ("product_name", 1),
        ("quantity", 2),
    ]


def test_activity_logs_persistence_and_status_filtering(tmp_path: Path) -> None:
    db_path = tmp_path / "activity.db"
    db1 = LocalDatabase(db_path)
    db1.add_activity_log("Workbook scanned", "a.xlsx", "10 rows", "success")
    db1.add_activity_log("Ambiguous header", "b.xlsx", "5 rows", "warning")
    db1.add_activity_log("Workbook locked", "c.xlsx", "0 rows", "error")
    db1.close()

    db2 = LocalDatabase(db_path)
    all_logs = db2.list_activity_logs()
    assert len(all_logs) == 3
    assert [l.activity for l in all_logs] == [
        "Workbook locked",
        "Ambiguous header",
        "Workbook scanned",
    ]
    assert len(db2.list_activity_logs(status_filter="success")) == 1
    assert len(db2.list_activity_logs(status_filter="warning")) == 1
    assert len(db2.list_activity_logs(status_filter="error")) == 1
    db2.close()
