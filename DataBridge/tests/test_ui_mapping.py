"""Headless PySide6 widget tests for DataBridge dashboard, sidebar, and mapping flow."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtWidgets import QApplication

from database.local_db import LocalDatabase
from desktop.column_mapping import NormalizedPreviewDialog
from desktop.main_window import MainWindow
from tests.conftest import create_test_workbook


def test_sidebar_navigation_toast_and_dashboard_tabs(
    qapp: QApplication, tmp_path: Path
) -> None:
    db_path = tmp_path / "nav_test.db"
    wb_path = create_test_workbook(
        tmp_path / "spares.xlsx",
        sheets={
            "Stock": [
                ["Item", "Stock", "Rate"],
                ["Bearing 6205", 12, 420],
                ["Belt B52", 8, 250],
            ]
        },
    )

    db = LocalDatabase(db_path)
    win = MainWindow(db)

    # Sidebar navigation icons are populated
    assert not win.nav_inventory_btn.icon().isNull()
    assert not win.nav_mapping_btn.icon().isNull()
    assert not win.nav_settings_btn.icon().isNull()

    # Sidebar mapping before loading a file shows empty state
    win.nav_mapping_btn.click()
    assert win.stack.currentWidget() is win.mapping_screen
    assert not win.mapping_screen.has_loaded_sheet
    assert win.breadcrumb_current.text() == "Column mapping"

    # Clicking Orders shows floating toast
    win.nav_orders_btn.click()
    assert not win.toast_label.isHidden()
    assert "coming soon" in win.toast_label.text().lower()

    # Clicking Settings opens SettingsWidget
    win.nav_settings_btn.click()
    assert win.stack.currentWidget() is win.settings_screen
    assert win.breadcrumb_current.text() == "Settings"

    # Return to Inventory sync and load workbook
    win.nav_inventory_btn.click()
    assert win.stack.currentWidget() is win.import_screen
    assert win.breadcrumb_current.text() == "Inventory sync"
    assert win.import_screen.load_file(str(wb_path)) is True
    assert win.import_screen.rescan_button.isEnabled() is True

    # Rescan workbook logs a new scan event
    win.import_screen.rescan_button.click()
    assert win.import_screen.activity_table.rowCount() == 2

    # Verify live metrics and Activity log vs Sheet preview tabs
    assert win.import_screen.metric_rows_val.text() == "2"
    assert win.import_screen.metric_header_val.text() == "Row 1"
    assert win.import_screen.metric_mapped_val.text() == "3 / 14"
    assert win.import_screen.metric_attention_val.text() == "1"  # ambiguous Rate

    assert win.import_screen.activity_table.rowCount() >= 2
    win.import_screen.set_activity_filter("warning")
    assert win.import_screen.activity_table.rowCount() == 2
    win.import_screen.set_activity_filter("success")
    assert win.import_screen.activity_table.rowCount() == 0
    win.import_screen.set_activity_filter("all")

    # Switch to Sheet preview tab via Preview Sheet button
    win.import_screen.preview_sheet_button.click()
    assert (
        win.import_screen.main_card_stack.currentWidget()
        is win.import_screen.preview_table
    )
    assert win.import_screen.preview_table.rowCount() == 2

    win.close()
    db.close()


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
    assert win.mapping_screen.has_loaded_sheet
    assert win.breadcrumb_current.text() == "Column mapping"

    # "Rate" is ambiguous -> validation fails until confirmed
    val_before = win.mapping_screen.current_validation()
    assert not val_before.is_valid
    assert "selling_price" in val_before.unconfirmed_fields
    assert not win.mapping_screen._confirm_buttons["selling_price"].isHidden()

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
    assert win.import_screen.metric_mapped_val.text() == "4 / 14"
    assert win.import_screen.metric_attention_val.text() == "0"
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
