"""Headless PySide6 tests for live Auth, Mapping Style picker, Product Matching, and Sync."""

from __future__ import annotations

import os
from pathlib import Path

from PySide6.QtWidgets import QApplication

from database.local_db import LocalDatabase
from desktop.column_mapping import NormalizedPreviewDialog
from desktop.main_window import MainWindow
from desktop.product_matching import SyncPreviewDialog
from services.api_client import SpareSetuApiClient
from services.auth_service import AuthService
from tests.conftest import create_test_workbook
from tests.test_api_sync import FakeHttpSession


def _make_wired_window(
    tmp_path: Path, db_name: str = "ui.db"
) -> tuple[LocalDatabase, FakeHttpSession, MainWindow]:
    db = LocalDatabase(tmp_path / db_name)
    fake_http = FakeHttpSession()
    client = SpareSetuApiClient("http://localhost:3000", session=fake_http)  # type: ignore[arg-type]
    auth = AuthService(
        db,
        api_client=client,
        session_store_path=tmp_path / f"{db_name}.session.dpapi",
    )
    win = MainWindow(db, auth_service=auth, auto_restore_session=False)
    return db, fake_http, win


def _sign_in_shop(win: MainWindow) -> None:
    assert win.root_stack.currentWidget() is win.login_screen
    win.login_screen.select_auth_method("phone_otp")
    win.login_screen.phone_edit.setText("9876543210")
    win.login_screen.send_phone_otp_btn.click()
    win.login_screen.phone_otp_edit.setText("123456")
    win.login_screen.signin_button.click()
    assert win.login_screen.step_stack.currentIndex() == 1
    win.login_screen.enter_workspace_btn.click()
    if win._pull_worker is not None and win._pull_worker.isRunning():
        win._pull_worker.wait(5000)
    assert win.root_stack.currentWidget() is win.workspace_shell


def test_mandatory_login_gate_auth_methods_and_sign_out(
    qapp: QApplication, tmp_path: Path
) -> None:
    db, _fake, win = _make_wired_window(tmp_path, "auth_ui.db")

    assert win.root_stack.currentWidget() is win.login_screen

    # Invalid phone shows error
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
    if win._pull_worker is not None and win._pull_worker.isRunning():
        win._pull_worker.wait(5000)

    assert win.root_stack.currentWidget() is win.workspace_shell
    assert "Nagpur Bearing Co" in win.workspace_shop_label.text()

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
    if win._pull_worker is not None and win._pull_worker.isRunning():
        win._pull_worker.wait(5000)
    assert win.root_stack.currentWidget() is win.workspace_shell

    win.close()
    db.close()


def test_mapping_style_selection_and_dashboard_tabs(
    qapp: QApplication, tmp_path: Path
) -> None:
    db, _fake, win = _make_wired_window(tmp_path, "style_test.db")
    wb_template = create_test_workbook(
        tmp_path / "template_spares.xlsx",
        sheets={"Stock": [["Item", "Stock", "Selling Price"], ["Nut", 10, 5]]},
    )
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
    # Pre-save a template source
    db.save_source_with_mappings(
        source_name="template_spares",
        file_path=wb_template,
        worksheet_name="Stock",
        header_row=1,
        mappings=[
            ("product_name", "Item", 0),
            ("quantity", "Stock", 1),
            ("selling_price", "Selling Price", 2),
        ],
    )

    _sign_in_shop(win)
    assert not win.nav_inventory_btn.icon().isNull()
    assert not win.nav_matching_btn.icon().isNull()
    assert not win.nav_mapping_btn.icon().isNull()
    assert not win.nav_settings_btn.icon().isNull()

    win.nav_orders_btn.click()
    assert not win.toast_label.isHidden()

    win.nav_settings_btn.click()
    assert win.stack.currentWidget() is win.settings_screen

    win.nav_inventory_btn.click()
    assert win.import_screen.load_file(str(wb_path)) is True
    assert win.import_screen.metric_rows_val.text() == "2"

    # Switch to Column Mapping and test all 3 mapping styles
    win.import_screen.continue_button.click()
    assert win.stack.currentWidget() is win.mapping_screen

    # 1. Manual Mapping clears all selections
    win.mapping_screen.select_mapping_style("manual")
    assert all(
        s.column_index is None for s in win.mapping_screen.current_selections()
    )

    # 2. Reuse Saved Mapping applies template_spares mappings
    win.mapping_screen.select_mapping_style("template")
    sels_tpl = {
        s.standard_field: s.column_index
        for s in win.mapping_screen.current_selections()
        if s.column_index is not None
    }
    assert sels_tpl["product_name"] == 0
    assert sels_tpl["quantity"] == 1

    # 3. Back to Auto-Detect & Suggest
    win.mapping_screen.select_mapping_style("auto")
    sels_auto = {
        s.standard_field: s.column_index
        for s in win.mapping_screen.current_selections()
        if s.column_index is not None
    }
    assert sels_auto["selling_price"] == 2

    win.close()
    db.close()


def test_end_to_end_live_inventory_listing_to_shop(
    qapp: QApplication, tmp_path: Path
) -> None:
    db, fake_http, win = _make_wired_window(tmp_path, "e2e_sync.db")
    wb_path = create_test_workbook(
        tmp_path / "shop_inventory.xlsx",
        sheets={
            "Cover": [["Shop Notes"]],
            "Spares": [
                ["NAGPUR SPARES CO.", None, None, None],
                ["Part No", "Item", "Stock", "Rate"],
                ["6205-2RS", "SKF Bearing 6205-2RS", 55, "₹ 430"],
                ["CEMENT-50", "Cement 50kg", 100, "₹ 350"],
            ],
        },
        merges={"Spares": ["A1:D1"]},
    )

    _sign_in_shop(win)
    qapp.processEvents()
    # Cloud pull pulled item_cloud_1 (6205-2RS) on login!
    assert len(db.list_local_products("org_1")) == 1

    assert win.import_screen.load_file(str(wb_path)) is True
    assert win.import_screen.select_worksheet("Spares") is True
    assert win.import_screen.header_spin.value() == 2

    win.import_screen.continue_button.click()
    win.mapping_screen._confirm_buttons["selling_price"].click()
    assert win.mapping_screen.current_validation().is_valid

    # Preview dialog check
    preview_rows = win.mapping_screen.build_preview_rows()
    assert len(preview_rows) == 2
    dlg = NormalizedPreviewDialog(
        win.mapping_screen.current_selections(), preview_rows, parent=win
    )
    dlg.close()

    # Continue to Product Matching
    win.mapping_screen.continue_button.click()
    assert win.stack.currentWidget() is win.matching_screen
    assert win.matching_screen._summary is not None
    # 6205-2RS matched cloud item (update), CEMENT-50 is new (create)
    assert win.matching_screen._summary.existing_count == 1
    assert win.matching_screen._summary.new_count == 1

    sync_dlg = SyncPreviewDialog(
        win._session.active_shop, win.matching_screen._results, parent=win
    )
    sync_dlg.close()

    # Click List Inventory to Shop -> runs SyncExecutionWorker -> POST & PATCH to FakeHttpSession!
    win.matching_screen.list_inventory_button.click()
    assert win.matching_screen._sync_worker is not None
    win.matching_screen._sync_worker.wait(5000)
    qapp.processEvents()

    assert len(fake_http.cloud_items) == 2
    assert fake_http.cloud_items[0]["quantity"] == 55
    assert fake_http.cloud_items[1]["rawPartNumber"] == "CEMENT-50"
    assert fake_http.cloud_items[1]["unitPricePaise"] == 35000

    win.close()
    db.close()


def test_manual_excel_edit_refreshes_preview_and_matching(
    qapp: QApplication, tmp_path: Path
) -> None:
    db, _fake, win = _make_wired_window(tmp_path, "refresh_test.db")
    wb_path = create_test_workbook(
        tmp_path / "live_edit.xlsx",
        sheets={
            "Stock": [
                ["Item", "Stock", "Selling Price"],
                ["Bolt M8", 10, 25],
            ]
        },
    )

    _sign_in_shop(win)
    assert win.import_screen.load_file(str(wb_path)) is True
    win.import_screen.switch_tab("preview")
    assert win.import_screen.preview_table.rowCount() == 1
    assert win.import_screen.preview_table.item(0, 1).text() == "10"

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
    st = wb_path.stat()
    os.utime(wb_path, ns=(st.st_atime_ns, st.st_mtime_ns + 2_000_000_000))

    win.import_screen.switch_tab("preview")
    assert win.import_screen.metric_rows_val.text() == "2"
    assert win.import_screen.preview_table.rowCount() == 2
    assert win.import_screen.preview_table.item(0, 1).text() == "99"
    assert win.import_screen.preview_table.item(1, 0).text() == "Washer M8"

    win.close()
    db.close()
