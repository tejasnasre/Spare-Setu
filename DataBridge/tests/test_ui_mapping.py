"""Headless PySide6 widget tests for Phase 1 & Phase 2 UI screens."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtWidgets import QApplication

from database.local_db import LocalDatabase
from desktop.column_mapping import NormalizedPreviewDialog
from desktop.main_window import MainWindow
from tests.conftest import create_test_workbook


def test_end_to_end_import_mapping_save_and_restore(
    qapp: QApplication, tmp_path: Path
) -> None:
    db_path = tmp_path / "ui_test.db"
    wb_path = create_test_workbook(
        tmp_path / "shop_inventory.xlsx",
        sheets={
            "Cover": [["Shop Notes"]],
            "Spares": [
                ["NAGPUR SPARES CO.", None, None, None],
                ["Item", "Stock", "Rate", "UOM"],
                ["Cement 50kg", 100, "₹ 350", "NOS"],
                ["Steel Rod 10mm", 50, "₹ 620", "PCS"],
            ],
        },
        merges={"Spares": ["A1:D1"]},
    )

    db1 = LocalDatabase(db_path)
    win = MainWindow(db1)

    # Phase 1: Load workbook & switch worksheet
    assert win.import_screen.load_file(str(wb_path)) is True
    assert win.import_screen.select_worksheet("Spares") is True
    assert win.import_screen.header_spin.value() == 2
    assert win.import_screen.continue_button.isEnabled() is True

    # Move to Phase 2: Column Mapping
    win.import_screen.continue_button.click()
    assert win.stack.currentWidget() is win.mapping_screen

    # "Rate" is ambiguous -> validation fails until confirmed
    val_before = win.mapping_screen.current_validation()
    assert not val_before.is_valid
    assert "selling_price" in val_before.unconfirmed_fields
    assert win.mapping_screen._confirm_buttons["selling_price"].isVisibleTo(
        win.mapping_screen
    ) or not win.mapping_screen._confirm_buttons["selling_price"].isHidden()

    # Confirm ambiguous suggestion
    win.mapping_screen._confirm_buttons["selling_price"].click()
    assert win.mapping_screen.current_validation().is_valid

    # Duplicate column check
    win.mapping_screen.set_field_mapping("purchase_price", 2)  # also Rate
    assert not win.mapping_screen.current_validation().is_valid
    assert "purchase_price" in win.mapping_screen.current_validation().field_errors
    win.mapping_screen.set_field_mapping("purchase_price", None)
    assert win.mapping_screen.current_validation().is_valid

    # Preview Data normalization
    preview_rows = win.mapping_screen.build_preview_rows()
    assert len(preview_rows) == 2
    assert preview_rows[0].data["selling_price"] == 350.0
    assert preview_rows[0].data["unit"] == "piece"
    dlg = NormalizedPreviewDialog(
        win.mapping_screen.current_selections(), preview_rows, parent=win
    )
    assert dlg.windowTitle() == "Normalized Inventory Data Preview"
    dlg.close()

    # Continue to Product Matching -> saves & shows Phase 3 milestone placeholder
    win.mapping_screen.continue_button.click()
    assert win.stack.currentWidget() is win.phase3_screen
    assert win.phase3_screen.summary_table.rowCount() == 4
    win.close()
    db1.close()

    # Simulate app restart: reopen same file & sheet and verify saved mappings auto-restore
    db2 = LocalDatabase(db_path)
    win2 = MainWindow(db2)
    assert (
        win2.import_screen.load_file(str(wb_path), preferred_worksheet="Spares") is True
    )
    assert win2.import_screen.header_spin.value() == 2
    assert not win2.import_screen.saved_banner.isHidden()

    win2.import_screen.continue_button.click()
    assert win2.mapping_screen.mode_badge.text() == "Saved Mapping Loaded"
    assert win2.mapping_screen.current_validation().is_valid
    sels = {
        s.standard_field: s.column_index
        for s in win2.mapping_screen.current_selections()
        if s.column_index is not None
    }
    assert sels == {
        "product_name": 0,
        "quantity": 1,
        "selling_price": 2,
        "unit": 3,
    }
    win2.close()
    db2.close()
