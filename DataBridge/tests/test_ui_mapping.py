"""Headless PySide6 widget tests for Shop Login gate, dashboard, mapping, and Phase 3."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtWidgets import QApplication

from database.local_db import LocalDatabase
from desktop.column_mapping import NormalizedPreviewDialog
from desktop.main_window import MainWindow
from desktop.product_matching import SyncPreviewDialog
from tests.conftest import create_test_workbook


def _sign_in_preview_shop(win: MainWindow) -> None:
    """Walk through the mandatory ShopLoginWidget gate in preview mode."""
    assert win.root_stack.currentWidget() is win.login_screen
    win.login_screen.select_auth_method("phone_otp")
    win.login_screen.phone_edit.setText("9876543210")
    win.login_screen.send_phone_otp_btn.click()
    win.login_screen.phone_otp_edit.setText("123456")
    win.login_screen.signin_button.click()
    assert win.login_screen.step_stack.currentIndex() == 1
    win.login_screen.enter_workspace_btn.click()
    assert win.root_stack.currentWidget() is win.workspace_shell


def test_mandatory_login_gate_auth_methods_and_sign_out(
    qapp: QApplication, tmp_path: Path
) -> None:
    db = LocalDatabase(tmp_path / "auth_ui.db")
    win = MainWindow(db)

    # Starts on ShopLoginWidget gate
    assert win.root_stack.currentWidget() is win.login_screen

    # Invalid phone shows error and stays on login gate
    win.login_screen.phone_edit.setText("123")
    win.login_screen.signin_button.click()
    assert not win.login_screen.error_banner.isHidden()
    assert win.root_stack.currentWidget() is win.login_screen

    # Email OTP flow succeeds
    win.login_screen.select_auth_method("email_otp")
    win.login_screen.email_otp_addr_edit.setText("owner@spares.in")
    win.login_screen.send_email_otp_btn.click()
    win.login_screen.email_otp_code_edit.setText("654321")
    win.login_screen.signin_button.click()
    assert win.login_screen.step_stack.currentIndex() == 1
    win.login_screen.enter_workspace_btn.click()

    assert win.root_stack.currentWidget() is win.workspace_shell
    assert "Nagpur Industrial Spares" in win.workspace_shop_label.text()

    # Sign out returns to login gate & clears session
    win.signout_button.click()
    assert win.root_stack.currentWidget() is win.login_screen
    assert db.get_auth_session() is None

    # Password flow (min 10 chars)
    win.login_screen.select_auth_method("password")
    win.login_screen.pwd_email_edit.setText("admin@spares.in")
    win.login_screen.pwd_edit.setText("short")
    win.login_screen.signin_button.click()
    assert not win.login_screen.error_banner.isHidden()
    win.login_screen.pwd_edit.setText("securepassword123")
    win.login_screen.signin_button.click()
    win.login_screen.enter_workspace_btn.click()
    assert win.root_stack.currentWidget() is win.workspace_shell

    win.close()
    db.close()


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
    _sign_in_preview_shop(win)

    # Sidebar navigation icons are populated
    assert not win.nav_inventory_btn.icon().isNull()
    assert not win.nav_matching_btn.icon().isNull()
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
    assert win.import_screen.activity_table.rowCount() >= 2

    # Verify live metrics and Activity log vs Sheet preview tabs
    assert win.import_screen.metric_rows_val.text() == "2"
    assert win.import_screen.metric_header_val.text() == "Row 1"
    assert win.import_screen.metric_mapped_val.text() == "3 / 14"
    assert win.import_screen.metric_attention_val.text() == "1"  # ambiguous Rate

    win.import_screen.set_activity_filter("warning")
    assert win.import_screen.activity_table.rowCount() == 2
    win.import_screen.set_activity_filter("success")
    assert win.import_screen.activity_table.rowCount() == 1  # login event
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


def test_end_to_end_import_mapping_and_phase3_product_matching(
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
    _sign_in_preview_shop(win)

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

    # "Rate" is ambiguous -> confirm
    val_before = win.mapping_screen.current_validation()
    assert not val_before.is_valid
    assert "selling_price" in val_before.unconfirmed_fields
    win.mapping_screen._confirm_buttons["selling_price"].click()
    assert win.mapping_screen.current_validation().is_valid

    # Duplicate column check
    win.mapping_screen.set_field_mapping("purchase_price", 2)
    assert not win.mapping_screen.current_validation().is_valid
    win.mapping_screen.set_field_mapping("purchase_price", None)

    # Normalized preview dialog check
    preview_rows = win.mapping_screen.build_preview_rows()
    assert len(preview_rows) == 2
    dlg = NormalizedPreviewDialog(
        win.mapping_screen.current_selections(), preview_rows, parent=win
    )
    dlg.close()

    # Continue to Product Matching (Phase 3)
    win.mapping_screen.continue_button.click()
    assert win.stack.currentWidget() is win.matching_screen
    assert win.matching_screen.has_context
    assert win.breadcrumb_current.text() == "Product matching"
    assert win.matching_screen.match_table.rowCount() == 2

    # Assign part-00001 and part-00002 IDs and save locally
    res = win.matching_screen.assign_and_save_identities()
    assert res == (2, 0)
    assert win.matching_screen.match_table.item(0, 1).text() == "part-00001"
    assert win.matching_screen.match_table.item(1, 1).text() == "part-00002"

    # Dry-run API sync preview dialog
    sync_dlg = SyncPreviewDialog(
        win._session.active_shop, win.matching_screen._results, parent=win
    )
    assert "Dry Run" in sync_dlg.windowTitle()
    sync_dlg.close()

    win.close()
    db1.close()

    # Simulate app restart: sign in again, reload workbook, verify saved mapping & existing part IDs match
    db2 = LocalDatabase(db_path)
    win2 = MainWindow(db2)
    _sign_in_preview_shop(win2)
    assert (
        win2.import_screen.load_file(str(wb_path), preferred_worksheet="Spares") is True
    )
    win2.import_screen.continue_button.click()
    assert win2.mapping_screen.mode_badge.text() == "Saved Mapping Loaded"
    win2.mapping_screen.continue_button.click()
    assert win2.stack.currentWidget() is win2.matching_screen
    assert win2.matching_screen._summary is not None
    assert win2.matching_screen._summary.existing_count == 2
    assert win2.matching_screen._summary.new_count == 0
    assert win2.matching_screen.match_table.item(0, 1).text() == "part-00001"
    win2.close()
    db2.close()


def test_manual_excel_edit_refreshes_preview_and_matching(
    qapp: QApplication, tmp_path: Path
) -> None:
    import os

    db = LocalDatabase(tmp_path / "refresh_test.db")
    wb_path = create_test_workbook(
        tmp_path / "live_edit.xlsx",
        sheets={
            "Stock": [
                ["Item", "Stock", "Selling Price"],
                ["Bolt M8", 10, 25],
            ]
        },
    )

    win = MainWindow(db)
    _sign_in_preview_shop(win)
    assert win.import_screen.load_file(str(wb_path)) is True
    win.import_screen.switch_tab("preview")
    assert win.import_screen.preview_table.rowCount() == 1
    assert win.import_screen.preview_table.item(0, 1).text() == "10"

    # Simulate user editing and saving the Excel file externally
    create_test_workbook(
        wb_path,
        sheets={
            "Stock": [
                ["Item", "Stock", "Selling Price"],
                ["Bolt M8", 99, 30],
                ["Washer M8", 200, 5],
            ]
        },
    )
    # Ensure mtime advances even on fast filesystems
    st = wb_path.stat()
    os.utime(wb_path, ns=(st.st_atime_ns, st.st_mtime_ns + 2_000_000_000))

    # Switching to Preview Sheet tab auto-detects the disk change and refreshes
    win.import_screen.switch_tab("preview")
    assert win.import_screen.metric_rows_val.text() == "2"
    assert win.import_screen.preview_table.rowCount() == 2
    assert win.import_screen.preview_table.item(0, 1).text() == "99"
    assert win.import_screen.preview_table.item(1, 0).text() == "Washer M8"

    win.close()
    db.close()
