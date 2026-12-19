"""Main application window with DPAPI session restore, cloud pull, and Phase 1-3 flow."""

from __future__ import annotations

from PySide6.QtCore import QEvent, Qt, QThread, QTimer, Signal
from PySide6.QtGui import QCloseEvent, QResizeEvent
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QPushButton,
    QStackedWidget,
    QVBoxLayout,
    QWidget,
)

from config.settings import APP_NAME, APP_VERSION
from core.sync_engine import CloudPullReport, InventorySyncEngine
from database.local_db import LocalDatabase
from database.models import (
    ImportMode,
    InventorySourceRecord,
    SheetPreview,
    SourceColumnMappingRecord,
)
from desktop.column_mapping import ColumnMappingWidget
from desktop.excel_import import ExcelImportWidget
from desktop.icons import make_svg_icon, make_svg_pixmap
from desktop.product_matching import ProductMatchingWidget
from desktop.settings_view import SettingsWidget
from desktop.shop_login import ShopLoginWidget
from desktop.theme import APP_STYLESHEET
from services.api_client import ApiConnectionError, ApiError
from services.auth_service import AuthService, AuthSessionState, ShopMembership


class CloudPullWorker(QThread):
    """Background worker pulling existing Spare Setu shop inventory on login."""

    pull_finished = Signal(object)
    pull_failed = Signal(str)

    def __init__(
        self, db: LocalDatabase, auth: AuthService, shop: ShopMembership
    ) -> None:
        super().__init__()
        self._db = db
        self._auth = auth
        self._shop = shop

    def run(self) -> None:
        engine = InventorySyncEngine(self._db, self._auth.api)
        try:
            self._auth.api.active_organization_id = self._shop.organization_id
            report = engine.pull_cloud_inventory(
                self._shop.organization_id, self._shop.name
            )
        except (ApiError, Exception) as exc:
            self.pull_failed.emit(str(exc))
            return
        self.pull_finished.emit(report)


class MainWindow(QMainWindow):
    """Top-level desktop window: Shop Login gate -> Authenticated Workspace shell."""

    def __init__(
        self,
        db: LocalDatabase,
        *,
        auth_service: AuthService | None = None,
        auto_restore_session: bool = True,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._db = db
        self._auth = auth_service or AuthService(db)
        self._session: AuthSessionState | None = None
        self._pull_worker: CloudPullWorker | None = None

        self.setWindowTitle(f"{APP_NAME} v{APP_VERSION}")
        self.resize(1240, 780)
        self.setMinimumSize(960, 640)
        self.setStyleSheet(APP_STYLESHEET)

        # Top-level gate stack: Page 0 = ShopLoginWidget, Page 1 = Authenticated Shell
        self.root_stack = QStackedWidget()
        self.login_screen = ShopLoginWidget(self._auth)
        self.workspace_shell = self._build_workspace_shell()

        self.root_stack.addWidget(self.login_screen)
        self.root_stack.addWidget(self.workspace_shell)
        self.setCentralWidget(self.root_stack)

        # Floating toast overlay
        self.toast_label = QLabel(self)
        self.toast_label.setObjectName("ToastBanner")
        self.toast_label.setVisible(False)
        self.toast_label.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        self._toast_timer = QTimer(self)
        self._toast_timer.setSingleShot(True)
        self._toast_timer.timeout.connect(lambda: self.toast_label.setVisible(False))

        # Wire login gate
        self.login_screen.login_completed.connect(self._on_login_completed)

        # Wire workspace signals
        self.import_screen.continue_requested.connect(self._go_to_mapping)
        self.import_screen.workbook_reloaded.connect(self._on_workbook_reloaded)
        self.import_screen.toast_requested.connect(self.show_toast)
        self.mapping_screen.back_requested.connect(self._go_to_import)
        self.mapping_screen.continue_to_matching_requested.connect(self._go_to_matching)
        self.mapping_screen.mapping_saved.connect(self._on_mapping_saved)
        self.mapping_screen.toast_requested.connect(self.show_toast)
        self.matching_screen.back_to_mapping_requested.connect(
            self._open_mapping_from_nav
        )
        self.matching_screen.go_to_import_requested.connect(self._go_to_import)
        self.matching_screen.identity_saved.connect(
            lambda _c, _u: self.import_screen.refresh_activity_log()
        )
        self.matching_screen.sync_completed.connect(
            lambda _rep: self.import_screen.refresh_activity_log()
        )
        self.matching_screen.toast_requested.connect(self.show_toast)
        self.settings_screen.activity_cleared.connect(
            self.import_screen.refresh_activity_log
        )
        self.settings_screen.toast_requested.connect(self.show_toast)

        self._set_active_nav("inventory")
        self.statusBar().setVisible(False)
        self.root_stack.setCurrentWidget(self.login_screen)

        if auto_restore_session:
            self._try_restore_session()

    def _try_restore_session(self) -> None:
        try:
            restored = self._auth.restore_saved_session()
        except ApiConnectionError as exc:
            self.login_screen.show_connection_warning(
                f"Saved session found, but server is unreachable: {exc.message}"
            )
            return
        if restored is not None:
            self._on_login_completed(restored)

    def _build_workspace_shell(self) -> QWidget:
        shell = QWidget()
        root_layout = QHBoxLayout(shell)
        root_layout.setContentsMargins(0, 0, 0, 0)
        root_layout.setSpacing(0)

        sidebar = self._build_sidebar()
        root_layout.addWidget(sidebar)

        main_area = QWidget()
        main_area.setObjectName("MainArea")
        main_layout = QVBoxLayout(main_area)
        main_layout.setContentsMargins(0, 0, 0, 0)
        main_layout.setSpacing(0)

        topbar = self._build_topbar()
        main_layout.addWidget(topbar)

        self.stack = QStackedWidget()
        self.import_screen = ExcelImportWidget(self._db)
        self.mapping_screen = ColumnMappingWidget(self._db)
        self.matching_screen = ProductMatchingWidget(self._db, self._auth.api)
        self.settings_screen = SettingsWidget(self._db)

        self.stack.addWidget(self.import_screen)
        self.stack.addWidget(self.mapping_screen)
        self.stack.addWidget(self.matching_screen)
        self.stack.addWidget(self.settings_screen)
        main_layout.addWidget(self.stack, 1)

        root_layout.addWidget(main_area, 1)
        return shell

    def _build_sidebar(self) -> QFrame:
        sidebar = QFrame()
        sidebar.setObjectName("Sidebar")
        sidebar.setFixedWidth(238)
        layout = QVBoxLayout(sidebar)
        layout.setContentsMargins(14, 20, 14, 16)
        layout.setSpacing(6)

        # Brand
        brand_row = QHBoxLayout()
        brand_row.setContentsMargins(6, 0, 6, 14)
        brand_row.setSpacing(10)
        mark = QLabel()
        mark.setObjectName("BrandMark")
        mark.setFixedSize(32, 32)
        mark.setAlignment(Qt.AlignmentFlag.AlignCenter)
        mark.setPixmap(make_svg_pixmap("brand", "#000000", 17))
        brand_title = QLabel("DataBridge")
        brand_title.setObjectName("BrandTitle")
        brand_row.addWidget(mark)
        brand_row.addWidget(brand_title)
        brand_row.addStretch(1)
        layout.addLayout(brand_row)

        # Workspace Box (Active Shop)
        ws_box = QFrame()
        ws_box.setObjectName("WorkspaceBox")
        ws_layout = QVBoxLayout(ws_box)
        ws_layout.setContentsMargins(12, 10, 12, 10)
        ws_layout.setSpacing(3)
        ws_cap = QLabel("ACTIVE SHOP")
        ws_cap.setObjectName("WorkspaceCaption")
        self.workspace_shop_label = QLabel("Not signed in")
        self.workspace_shop_label.setStyleSheet(
            "font-size: 12px; font-weight: 700; color: #171717;"
        )
        self.workspace_shop_label.setWordWrap(True)
        self.workspace_role_label = QLabel("Disconnected")
        self.workspace_role_label.setObjectName("MutedText")
        ws_layout.addWidget(ws_cap)
        ws_layout.addWidget(self.workspace_shop_label)
        ws_layout.addWidget(self.workspace_role_label)
        layout.addWidget(ws_box)
        layout.addSpacing(12)

        # WORKSPACE Nav
        lbl_ws = QLabel("WORKSPACE")
        lbl_ws.setObjectName("NavSectionLabel")
        layout.addWidget(lbl_ws)

        self.nav_inventory_btn = QPushButton("  Inventory sync")
        self.nav_inventory_btn.setObjectName("NavButton")
        self.nav_inventory_btn.clicked.connect(self._go_to_import)
        layout.addWidget(self.nav_inventory_btn)

        self.nav_matching_btn = QPushButton("  Product matching")
        self.nav_matching_btn.setObjectName("NavButton")
        self.nav_matching_btn.clicked.connect(self._open_matching_from_nav)
        layout.addWidget(self.nav_matching_btn)

        # Orders row with SOON badge
        orders_wrap = QWidget()
        orders_layout = QHBoxLayout(orders_wrap)
        orders_layout.setContentsMargins(0, 0, 4, 0)
        orders_layout.setSpacing(4)
        self.nav_orders_btn = QPushButton("  Orders")
        self.nav_orders_btn.setObjectName("NavButton")
        self.nav_orders_btn.clicked.connect(
            lambda: self.show_toast("Orders module is coming soon")
        )
        soon_badge = QLabel("SOON")
        soon_badge.setObjectName("SoonBadge")
        orders_layout.addWidget(self.nav_orders_btn, 1)
        orders_layout.addWidget(soon_badge)
        layout.addWidget(orders_wrap)

        layout.addSpacing(16)

        # MANAGE Nav
        lbl_manage = QLabel("MANAGE")
        lbl_manage.setObjectName("NavSectionLabel")
        layout.addWidget(lbl_manage)

        self.nav_mapping_btn = QPushButton("  Column mapping")
        self.nav_mapping_btn.setObjectName("NavButton")
        self.nav_mapping_btn.clicked.connect(self._open_mapping_from_nav)
        layout.addWidget(self.nav_mapping_btn)

        self.nav_settings_btn = QPushButton("  Settings")
        self.nav_settings_btn.setObjectName("NavButton")
        self.nav_settings_btn.clicked.connect(self._go_to_settings)
        layout.addWidget(self.nav_settings_btn)

        layout.addStretch(1)

        # Footer with User & Sign Out
        footer = QFrame()
        footer.setObjectName("SidebarFooter")
        footer_layout = QHBoxLayout(footer)
        footer_layout.setContentsMargins(6, 14, 6, 4)
        footer_layout.setSpacing(8)
        self.sidebar_avatar = QLabel("DB")
        self.sidebar_avatar.setObjectName("AvatarBadge")
        self.sidebar_avatar.setFixedSize(32, 32)
        self.sidebar_avatar.setAlignment(Qt.AlignmentFlag.AlignCenter)
        user_info = QVBoxLayout()
        user_info.setSpacing(1)
        self.sidebar_user_name = QLabel("Store Operator")
        self.sidebar_user_name.setStyleSheet(
            "font-size: 12px; font-weight: 700; color: #171717;"
        )
        self.sidebar_user_sub = QLabel("Not connected")
        self.sidebar_user_sub.setObjectName("MutedText")
        user_info.addWidget(self.sidebar_user_name)
        user_info.addWidget(self.sidebar_user_sub)

        self.signout_button = QPushButton()
        self.signout_button.setObjectName("IconButton")
        self.signout_button.setIcon(make_svg_icon("logout", "#374151", 15))
        self.signout_button.setFixedSize(30, 30)
        self.signout_button.setToolTip("Switch Shop / Sign Out")
        self.signout_button.clicked.connect(self.sign_out)

        footer_layout.addWidget(self.sidebar_avatar)
        footer_layout.addLayout(user_info, 1)
        footer_layout.addWidget(self.signout_button)
        layout.addWidget(footer)

        return sidebar

    def _build_topbar(self) -> QFrame:
        topbar = QFrame()
        topbar.setObjectName("Topbar")
        topbar.setFixedHeight(54)
        layout = QHBoxLayout(topbar)
        layout.setContentsMargins(24, 8, 24, 8)
        layout.setSpacing(10)

        crumb_root = QLabel("Workspace")
        crumb_root.setObjectName("BreadcrumbMuted")
        crumb_sep = QLabel("/")
        crumb_sep.setObjectName("BreadcrumbMuted")
        self.breadcrumb_current = QLabel("Inventory sync")
        self.breadcrumb_current.setObjectName("BreadcrumbCurrent")

        self.pull_cloud_button = QPushButton("Pull Shop Stock")
        self.pull_cloud_button.setIcon(make_svg_icon("cloud", "#171717", 14))
        self.pull_cloud_button.setToolTip(
            "Fetch latest inventory items from Spare Setu for the active shop"
        )
        self.pull_cloud_button.clicked.connect(self.trigger_cloud_pull)

        self.notif_button = QPushButton()
        self.notif_button.setObjectName("IconButton")
        self.notif_button.setIcon(make_svg_icon("bell", "#374151", 16))
        self.notif_button.setFixedSize(34, 34)
        self.notif_button.setToolTip("Notifications")
        self.notif_button.clicked.connect(
            lambda: self.show_toast("You are all caught up")
        )

        self.top_avatar = QLabel("DB")
        self.top_avatar.setObjectName("AvatarBadge")
        self.top_avatar.setFixedSize(32, 32)
        self.top_avatar.setAlignment(Qt.AlignmentFlag.AlignCenter)

        layout.addWidget(crumb_root)
        layout.addWidget(crumb_sep)
        layout.addWidget(self.breadcrumb_current)
        layout.addStretch(1)
        layout.addWidget(self.pull_cloud_button)
        layout.addWidget(self.notif_button)
        layout.addWidget(self.top_avatar)
        return topbar

    def _on_login_completed(self, session: AuthSessionState) -> None:
        self._session = session
        shop = session.active_shop
        self.workspace_shop_label.setText(shop.name)
        self.workspace_role_label.setText(
            f"Role: {shop.role} · {shop.verification_status}"
        )
        self.sidebar_user_name.setText(session.user_name)
        self.sidebar_user_sub.setText(session.identifier)
        initials = (
            "".join(part[0].upper() for part in session.user_name.split()[:2]) or "DB"
        )
        self.sidebar_avatar.setText(initials)
        self.top_avatar.setText(initials)

        self.matching_screen.set_active_shop(shop)
        self.import_screen.refresh_activity_log()
        self.root_stack.setCurrentWidget(self.workspace_shell)
        self._go_to_import()
        self.trigger_cloud_pull()

    def trigger_cloud_pull(self) -> None:
        """Pull the active shop's cloud inventory in a background QThread."""
        if self._session is None:
            return
        if self._pull_worker is not None and self._pull_worker.isRunning():
            return
        shop = self._session.active_shop
        self.pull_cloud_button.setEnabled(False)
        self._pull_worker = CloudPullWorker(self._db, self._auth, shop)
        self._pull_worker.pull_finished.connect(self._on_cloud_pull_finished)
        self._pull_worker.pull_failed.connect(self._on_cloud_pull_failed)
        self._pull_worker.start()

    def _on_cloud_pull_finished(self, report: CloudPullReport) -> None:
        self.pull_cloud_button.setEnabled(True)
        self.import_screen.refresh_activity_log()
        if self.matching_screen.has_context:
            self.matching_screen.run_matching()
        self.show_toast(
            f"Synced {report.total_cloud_items} cloud item(s) from Spare Setu "
            f"({report.linked_existing} linked, {report.imported_new} pulled)"
        )

    def _on_cloud_pull_failed(self, err: str) -> None:
        self.pull_cloud_button.setEnabled(True)
        self.show_toast(f"Cloud pull warning: {err}")

    def sign_out(self) -> None:
        """Sign out of the current shop session and return to the login gate."""
        self.import_screen._stop_watching()
        self._auth.sign_out()
        self._session = None
        self.login_screen.reset_view()
        self.root_stack.setCurrentWidget(self.login_screen)

    def changeEvent(self, event: QEvent) -> None:
        super().changeEvent(event)
        if (
            event.type() == QEvent.Type.WindowActivate
            and self._session is not None
            and self.root_stack.currentWidget() is self.workspace_shell
        ):
            self.import_screen.refresh_if_file_changed()

    def closeEvent(self, event: QCloseEvent) -> None:
        self.import_screen._stop_watching()
        if self._pull_worker is not None and self._pull_worker.isRunning():
            self._pull_worker.wait(2000)
        if (
            self.matching_screen._sync_worker is not None
            and self.matching_screen._sync_worker.isRunning()
        ):
            self.matching_screen._sync_worker.wait(2000)
        super().closeEvent(event)

    def _on_workbook_reloaded(
        self,
        file_path: str,
        preview: SheetPreview,
        saved_source: InventorySourceRecord | None,
    ) -> None:
        """Keep Column Mapping and Product Matching synced when Excel changes on disk."""
        if self.mapping_screen.has_loaded_sheet:
            self.mapping_screen.load_sheet_context(file_path, preview, saved_source)
        if (
            self.matching_screen.has_context
            and self._session is not None
            and saved_source is not None
        ):
            self.matching_screen.load_matching_context(
                source=saved_source,
                preview=preview,
                selections=self.mapping_screen.current_selections(),
                active_shop=self._session.active_shop,
                import_mode=self.mapping_screen.selected_sync_mode,
            )
        elif self.matching_screen.has_context:
            self.matching_screen._preview = preview
            self.matching_screen.run_matching()

    def _set_active_nav(self, active_key: str) -> None:
        nav_specs = {
            "inventory": (self.nav_inventory_btn, "sync", "Inventory sync"),
            "matching": (self.nav_matching_btn, "sparkles", "Product matching"),
            "orders": (self.nav_orders_btn, "orders", "Orders"),
            "mapping": (self.nav_mapping_btn, "mapping", "Column mapping"),
            "settings": (self.nav_settings_btn, "settings", "Settings"),
        }
        icon_map = [
            (self.nav_inventory_btn, "sync"),
            (self.nav_matching_btn, "sparkles"),
            (self.nav_orders_btn, "orders"),
            (self.nav_mapping_btn, "mapping"),
            (self.nav_settings_btn, "settings"),
        ]
        active_btn, _active_icon, crumb = nav_specs.get(
            active_key, (self.nav_inventory_btn, "sync", "Inventory sync")
        )

        for btn, icon_name in icon_map:
            is_active = btn is active_btn
            btn.setProperty("active", is_active)
            btn.setIcon(
                make_svg_icon(
                    icon_name, "#171717" if is_active else "#4b5563", 16
                )
            )
            btn.style().unpolish(btn)
            btn.style().polish(btn)

        self.breadcrumb_current.setText(crumb)

    def show_toast(self, message: str) -> None:
        """Display a non-blocking floating toast notification."""
        self.toast_label.setText(message)
        self.toast_label.adjustSize()
        self._position_toast()
        self.toast_label.setVisible(True)
        self.toast_label.raise_()
        self._toast_timer.start(2600)

    def _position_toast(self) -> None:
        if not self.toast_label.text():
            return
        x = max(16, (self.width() - self.toast_label.width()) // 2)
        y = max(16, self.height() - self.toast_label.height() - 24)
        self.toast_label.move(x, y)

    def resizeEvent(self, event: QResizeEvent) -> None:
        super().resizeEvent(event)
        if self.toast_label.isVisible():
            self._position_toast()

    def _open_mapping_from_nav(self) -> None:
        self.import_screen.refresh_if_file_changed()
        if (
            self.import_screen._current_file_path is not None
            and self.import_screen._current_preview is not None
        ):
            self._go_to_mapping(
                self.import_screen._current_file_path,
                self.import_screen._current_preview,
                self.import_screen._saved_source,
            )
            return
        self.stack.setCurrentWidget(self.mapping_screen)
        self._set_active_nav("mapping")

    def _open_matching_from_nav(self) -> None:
        self.import_screen.refresh_if_file_changed()
        self.stack.setCurrentWidget(self.matching_screen)
        self._set_active_nav("matching")

    def _go_to_mapping(
        self,
        file_path: str,
        preview: SheetPreview,
        saved_source: InventorySourceRecord | None,
    ) -> None:
        self.mapping_screen.load_sheet_context(file_path, preview, saved_source)
        self.stack.setCurrentWidget(self.mapping_screen)
        self._set_active_nav("mapping")

    def _go_to_import(self) -> None:
        self.import_screen.refresh_if_file_changed()
        self.import_screen.refresh_recent_sources()
        self.import_screen.refresh_activity_log()
        self.stack.setCurrentWidget(self.import_screen)
        self._set_active_nav("inventory")

    def _go_to_settings(self) -> None:
        self.settings_screen.refresh_stats()
        self.stack.setCurrentWidget(self.settings_screen)
        self._set_active_nav("settings")

    def _on_mapping_saved(self, mapped_count: int, warning_count: int) -> None:
        self.import_screen.update_mapping_metrics(mapped_count, warning_count)
        self.import_screen.refresh_recent_sources()
        self.import_screen.refresh_activity_log()
        self.import_screen.side_sqlite_val.setText(f"Saved ({mapped_count} fields)")
        self.import_screen.file_state_label.setText("●  Connected and mapped in SQLite")
        self.import_screen.file_state_label.setStyleSheet(
            "font-size: 11px; font-weight: 700; color: #16865b;"
        )
        self.import_screen._set_sync_pill("success", "●  Workbook mapped")

    def _go_to_matching(
        self,
        source: InventorySourceRecord,
        _mappings: list[SourceColumnMappingRecord],
        sync_mode: ImportMode = "initial_import",
    ) -> None:
        if self._session is None or self.import_screen._current_preview is None:
            return
        self.import_screen.refresh_recent_sources()
        self.import_screen.refresh_activity_log()
        self.matching_screen.load_matching_context(
            source=source,
            preview=self.import_screen._current_preview,
            selections=self.mapping_screen.current_selections(),
            active_shop=self._session.active_shop,
            import_mode=sync_mode,
        )
        self.stack.setCurrentWidget(self.matching_screen)
        self._set_active_nav("matching")
