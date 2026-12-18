"""Main application window with SVG icons, high-contrast Amber Minimal sidebar, and toast."""

from __future__ import annotations

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtGui import QResizeEvent
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QPushButton,
    QStackedWidget,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from config.settings import APP_NAME, APP_VERSION
from core.data_mapper import STANDARD_FIELD_MAP
from database.local_db import LocalDatabase
from database.models import (
    InventorySourceRecord,
    SheetPreview,
    SourceColumnMappingRecord,
)
from desktop.column_mapping import ColumnMappingWidget
from desktop.excel_import import ExcelImportWidget
from desktop.icons import make_svg_icon, make_svg_pixmap
from desktop.settings_view import SettingsWidget
from desktop.theme import APP_STYLESHEET, apply_card_shadow


class Phase3PlaceholderWidget(QWidget):
    """Milestone summary shown after Phase 2 mapping is saved."""

    back_to_mapping_requested = Signal()
    import_another_requested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        outer = QVBoxLayout(self)
        outer.setContentsMargins(24, 20, 24, 24)
        outer.setSpacing(14)

        title = QLabel("Product matching — Phase 3 ready")
        title.setObjectName("PageTitle")
        self.subtitle = QLabel("")
        self.subtitle.setObjectName("PageSubtitle")
        self.subtitle.setWordWrap(True)

        info_banner = QLabel(
            "Phase 1 (Excel Reading) and Phase 2 (Column Mapping & SQLite Persistence) "
            "are complete for this source. Automatic Internal Product ID generation and "
            "Product Matching will be implemented in Phase 3."
        )
        info_banner.setObjectName("SuccessBanner")
        info_banner.setWordWrap(True)

        table_card = QFrame()
        table_card.setObjectName("Card")
        apply_card_shadow(table_card)
        tc_layout = QVBoxLayout(table_card)
        tc_layout.setContentsMargins(0, 0, 0, 0)

        self.summary_table = QTableWidget(0, 3)
        self.summary_table.setHorizontalHeaderLabels(
            ["Standard Field", "Mapped Excel Column", "Column Index"]
        )
        self.summary_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.summary_table.verticalHeader().setVisible(False)
        self.summary_table.horizontalHeader().setStretchLastSection(True)
        tc_layout.addWidget(self.summary_table)

        actions = QHBoxLayout()
        back_btn = QPushButton("Back to Column Mapping")
        back_btn.setIcon(make_svg_icon("arrow_left", "#171717", 14))
        back_btn.clicked.connect(self.back_to_mapping_requested.emit)
        another_btn = QPushButton("Back to Inventory sync")
        another_btn.setObjectName("PrimaryButton")
        another_btn.setIcon(make_svg_icon("sync", "#000000", 14))
        another_btn.clicked.connect(self.import_another_requested.emit)
        actions.addWidget(back_btn)
        actions.addStretch(1)
        actions.addWidget(another_btn)

        outer.addWidget(title)
        outer.addWidget(self.subtitle)
        outer.addWidget(info_banner)
        outer.addWidget(table_card, 1)
        outer.addLayout(actions)

    def set_summary(
        self,
        source: InventorySourceRecord,
        mappings: list[SourceColumnMappingRecord],
    ) -> None:
        self.subtitle.setText(
            f"Source #{source.id}: {source.source_name}  ·  "
            f"Worksheet '{source.worksheet_name}'  ·  Header Row {source.header_row}\n"
            f"Path: {source.file_path}"
        )
        self.summary_table.setRowCount(len(mappings))
        for r_idx, rec in enumerate(mappings):
            self.summary_table.setRowHeight(r_idx, 38)
            spec = STANDARD_FIELD_MAP.get(rec.standard_field)
            label = spec.label if spec else rec.standard_field
            self.summary_table.setItem(r_idx, 0, QTableWidgetItem(label))
            self.summary_table.setItem(r_idx, 1, QTableWidgetItem(rec.excel_column))
            self.summary_table.setItem(
                r_idx, 2, QTableWidgetItem(str(rec.column_index))
            )
        self.summary_table.resizeColumnsToContents()


class MainWindow(QMainWindow):
    """Top-level desktop window with persistent sidebar, topbar, and toast."""

    def __init__(self, db: LocalDatabase, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._db = db
        self.setWindowTitle(f"{APP_NAME} v{APP_VERSION}")
        self.resize(1240, 780)
        self.setMinimumSize(960, 640)
        self.setStyleSheet(APP_STYLESHEET)

        root_widget = QWidget()
        root_layout = QHBoxLayout(root_widget)
        root_layout.setContentsMargins(0, 0, 0, 0)
        root_layout.setSpacing(0)

        # ---------------- SIDEBAR ----------------
        sidebar = self._build_sidebar()
        root_layout.addWidget(sidebar)

        # ---------------- MAIN AREA ----------------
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
        self.settings_screen = SettingsWidget(self._db)
        self.phase3_screen = Phase3PlaceholderWidget()

        self.stack.addWidget(self.import_screen)
        self.stack.addWidget(self.mapping_screen)
        self.stack.addWidget(self.settings_screen)
        self.stack.addWidget(self.phase3_screen)
        main_layout.addWidget(self.stack, 1)

        root_layout.addWidget(main_area, 1)
        self.setCentralWidget(root_widget)

        # Floating toast overlay
        self.toast_label = QLabel(self)
        self.toast_label.setObjectName("ToastBanner")
        self.toast_label.setVisible(False)
        self.toast_label.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents)
        self._toast_timer = QTimer(self)
        self._toast_timer.setSingleShot(True)
        self._toast_timer.timeout.connect(lambda: self.toast_label.setVisible(False))

        # Wire navigation & events
        self.import_screen.continue_requested.connect(self._go_to_mapping)
        self.import_screen.toast_requested.connect(self.show_toast)
        self.mapping_screen.back_requested.connect(self._go_to_import)
        self.mapping_screen.continue_to_matching_requested.connect(self._go_to_phase3)
        self.mapping_screen.mapping_saved.connect(self._on_mapping_saved)
        self.mapping_screen.toast_requested.connect(self.show_toast)
        self.settings_screen.activity_cleared.connect(
            self.import_screen.refresh_activity_log
        )
        self.settings_screen.toast_requested.connect(self.show_toast)
        self.phase3_screen.back_to_mapping_requested.connect(
            self._open_mapping_from_nav
        )
        self.phase3_screen.import_another_requested.connect(self._go_to_import)

        self._set_active_nav("inventory")
        self.statusBar().setVisible(False)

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

        # Workspace Box
        ws_box = QFrame()
        ws_box.setObjectName("WorkspaceBox")
        ws_layout = QVBoxLayout(ws_box)
        ws_layout.setContentsMargins(12, 10, 12, 10)
        ws_layout.setSpacing(3)
        ws_cap = QLabel("WORKSPACE")
        ws_cap.setObjectName("WorkspaceCaption")
        ws_name = QLabel("Spare Setu · Local")
        ws_name.setStyleSheet("font-size: 12px; font-weight: 700; color: #171717;")
        ws_layout.addWidget(ws_cap)
        ws_layout.addWidget(ws_name)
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

        # Footer
        footer = QFrame()
        footer.setObjectName("SidebarFooter")
        footer_layout = QHBoxLayout(footer)
        footer_layout.setContentsMargins(6, 14, 6, 4)
        footer_layout.setSpacing(10)
        avatar = QLabel("DB")
        avatar.setObjectName("AvatarBadge")
        avatar.setFixedSize(32, 32)
        avatar.setAlignment(Qt.AlignmentFlag.AlignCenter)
        user_info = QVBoxLayout()
        user_info.setSpacing(1)
        user_name = QLabel("Store Operator")
        user_name.setStyleSheet("font-size: 12px; font-weight: 700; color: #171717;")
        user_role = QLabel("Local desktop sync")
        user_role.setObjectName("MutedText")
        user_info.addWidget(user_name)
        user_info.addWidget(user_role)
        footer_layout.addWidget(avatar)
        footer_layout.addLayout(user_info, 1)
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

        self.notif_button = QPushButton()
        self.notif_button.setObjectName("IconButton")
        self.notif_button.setIcon(make_svg_icon("bell", "#374151", 16))
        self.notif_button.setFixedSize(34, 34)
        self.notif_button.setToolTip("Notifications")
        self.notif_button.clicked.connect(
            lambda: self.show_toast("You are all caught up")
        )

        top_avatar = QLabel("DB")
        top_avatar.setObjectName("AvatarBadge")
        top_avatar.setFixedSize(32, 32)
        top_avatar.setAlignment(Qt.AlignmentFlag.AlignCenter)

        layout.addWidget(crumb_root)
        layout.addWidget(crumb_sep)
        layout.addWidget(self.breadcrumb_current)
        layout.addStretch(1)
        layout.addWidget(self.notif_button)
        layout.addWidget(top_avatar)
        return topbar

    def _set_active_nav(self, active_key: str) -> None:
        nav_specs = {
            "inventory": (self.nav_inventory_btn, "sync", "Inventory sync"),
            "orders": (self.nav_orders_btn, "orders", "Orders"),
            "mapping": (self.nav_mapping_btn, "mapping", "Column mapping"),
            "settings": (self.nav_settings_btn, "settings", "Settings"),
            "phase3": (self.nav_mapping_btn, "mapping", "Product matching (Phase 3)"),
        }
        icon_map = [
            (self.nav_inventory_btn, "sync"),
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

    def _go_to_phase3(
        self,
        source: InventorySourceRecord,
        mappings: list[SourceColumnMappingRecord],
    ) -> None:
        self.import_screen.refresh_recent_sources()
        self.import_screen.refresh_activity_log()
        self.phase3_screen.set_summary(source, mappings)
        self.stack.setCurrentWidget(self.phase3_screen)
        self._set_active_nav("phase3")
