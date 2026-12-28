"""Phase 1 PySide6 screen: Inventory Sync dashboard with File Card, Activity Log, and Sheet Preview."""

from __future__ import annotations

from datetime import datetime
import logging
from pathlib import Path
from typing import Any

from PySide6.QtCore import QFileSystemWatcher, Qt, QTimer, QUrl, Signal
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import (
    QComboBox,
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QMenu,
    QProgressBar,
    QPushButton,
    QScrollArea,
    QSizePolicy,
    QSpinBox,
    QStackedWidget,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from config.settings import PREVIEW_ROW_LIMIT, SAMPLES_DIR
from core.data_mapper import STANDARD_FIELDS, suggest_mappings
from core.excel_reader import ExcelReaderError, list_worksheets, read_sheet_preview
from database.local_db import LocalDatabase
from database.models import ActivityLogRecord, InventorySourceRecord, SheetPreview
from desktop.icons import make_svg_icon, make_svg_pixmap
from desktop.theme import apply_card_shadow

logger = logging.getLogger("databridge.ui.excel_import")


def _format_timestamp(iso_str: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_str).astimezone()
        return dt.strftime("%d %b, %I:%M %p")
    except ValueError:
        return iso_str


def _make_metric_card(
    title_text: str, icon_name: str, chip_object: str, icon_color: str
) -> tuple[QFrame, QLabel, QLabel, QLabel]:
    card = QFrame()
    card.setObjectName("MetricCard")
    apply_card_shadow(card)
    layout = QVBoxLayout(card)
    layout.setContentsMargins(16, 14, 16, 14)
    layout.setSpacing(6)

    top = QHBoxLayout()
    title = QLabel(title_text)
    title.setObjectName("MetricTitle")
    icon = QLabel()
    icon.setObjectName(chip_object)
    icon.setFixedSize(30, 30)
    icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
    icon.setPixmap(make_svg_pixmap(icon_name, icon_color, 15))
    top.addWidget(title)
    top.addStretch(1)
    top.addWidget(icon)

    val = QLabel("—")
    val.setObjectName("MetricNumber")
    note = QLabel("Load a workbook to inspect")
    note.setObjectName("MetricNote")
    note.setWordWrap(True)

    layout.addLayout(top)
    layout.addWidget(val)
    layout.addWidget(note)
    return card, val, note, icon


class ExcelImportWidget(QWidget):
    """Inventory Sync dashboard: workbook selection, rescan, activity log, sheet preview."""

    continue_requested = Signal(str, object, object)
    workbook_reloaded = Signal(str, object, object)
    toast_requested = Signal(str)

    def __init__(self, db: LocalDatabase, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._db = db
        self._current_file_path: str | None = None
        self._current_preview: SheetPreview | None = None
        self._saved_source: InventorySourceRecord | None = None
        self._last_file_signature: tuple[int, int] | None = None
        self._manual_header_override: int | None = None
        self._activity_filter: str = "all"
        self._is_updating_controls = False

        self._watcher = QFileSystemWatcher(self)
        self._watcher.fileChanged.connect(self._on_fs_event)
        self._watcher.directoryChanged.connect(self._on_fs_event)

        self._reload_debounce = QTimer(self)
        self._reload_debounce.setSingleShot(True)
        self._reload_debounce.setInterval(350)
        self._reload_debounce.timeout.connect(self.refresh_if_file_changed)

        self._stat_poll_timer = QTimer(self)
        self._stat_poll_timer.setInterval(1500)
        self._stat_poll_timer.timeout.connect(self.refresh_if_file_changed)

        self._build_ui()
        self.refresh_recent_sources()
        self.refresh_activity_log()

    def _build_ui(self) -> None:
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        scroll.setFrameShape(QFrame.Shape.NoFrame)
        scroll.setObjectName("MainArea")

        container = QWidget()
        container.setObjectName("MainArea")
        root = QVBoxLayout(container)
        root.setContentsMargins(24, 20, 24, 24)
        root.setSpacing(16)

        # Page Header
        head_row = QHBoxLayout()
        head_left = QVBoxLayout()
        head_left.setSpacing(4)
        title = QLabel("Inventory sync")
        title.setObjectName("PageTitle")
        subtitle = QLabel(
            "Connect an Excel workbook, inspect sheets, and keep local column mappings synced."
        )
        subtitle.setObjectName("PageSubtitle")
        head_left.addWidget(title)
        head_left.addWidget(subtitle)

        self.sync_status_pill = QLabel("●  No workbook selected")
        self.sync_status_pill.setObjectName("SyncStatusIdle")

        head_row.addLayout(head_left, 1)
        head_row.addWidget(self.sync_status_pill, 0, Qt.AlignmentFlag.AlignBottom)
        root.addLayout(head_row)

        # 2-Column Main Grid
        body_row = QHBoxLayout()
        body_row.setSpacing(18)

        # ---------------- LEFT COLUMN ----------------
        left_wrap = QWidget()
        left_wrap.setSizePolicy(
            QSizePolicy.Policy.Ignored, QSizePolicy.Policy.Preferred
        )
        left_col = QVBoxLayout(left_wrap)
        left_col.setContentsMargins(0, 0, 0, 0)
        left_col.setSpacing(14)

        # File Card
        file_card = QFrame()
        file_card.setObjectName("FileCard")
        apply_card_shadow(file_card)
        file_card_layout = QVBoxLayout(file_card)
        file_card_layout.setContentsMargins(16, 15, 16, 14)
        file_card_layout.setSpacing(12)

        file_top = QHBoxLayout()
        file_top.setSpacing(12)

        excel_icon = QLabel()
        excel_icon.setObjectName("ExcelIcon")
        excel_icon.setFixedSize(46, 50)
        excel_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        excel_icon.setPixmap(make_svg_pixmap("spreadsheet", "#16804f", 24))

        info_col = QVBoxLayout()
        info_col.setSpacing(2)
        self.file_title_label = QLabel("No Excel workbook selected")
        self.file_title_label.setStyleSheet(
            "font-size: 14px; font-weight: 700; color: #171717;"
        )
        self.file_title_label.setWordWrap(True)
        self.file_meta_label = QLabel(
            "Supports .xlsx and .xlsm workbooks (read-only scanning)"
        )
        self.file_meta_label.setObjectName("MutedText")
        self.file_meta_label.setWordWrap(True)
        self.file_state_label = QLabel("●  Waiting for workbook")
        self.file_state_label.setStyleSheet(
            "font-size: 11px; font-weight: 600; color: #4b5563;"
        )
        info_col.addWidget(self.file_title_label)
        info_col.addWidget(self.file_meta_label)
        info_col.addWidget(self.file_state_label)

        file_top.addWidget(excel_icon)
        file_top.addLayout(info_col, 1)
        file_card_layout.addLayout(file_top)

        actions_row = QHBoxLayout()
        actions_row.setContentsMargins(0, 2, 0, 0)
        actions_row.setSpacing(8)

        self.preview_sheet_button = QPushButton("Preview Sheet")
        self.preview_sheet_button.setIcon(make_svg_icon("eye", "#171717", 14))
        self.preview_sheet_button.setEnabled(False)
        self.preview_sheet_button.clicked.connect(lambda: self.switch_tab("preview"))

        self.rescan_button = QPushButton("Rescan")
        self.rescan_button.setIcon(make_svg_icon("sync", "#171717", 14))
        self.rescan_button.setEnabled(False)
        self.rescan_button.setToolTip("Re-read the active workbook and worksheet")
        self.rescan_button.clicked.connect(self.rescan_current_workbook)

        self.browse_button = QPushButton("Select File")
        self.browse_button.setIcon(make_svg_icon("folder", "#171717", 14))
        self.browse_button.clicked.connect(self._on_browse_clicked)

        self.continue_button = QPushButton("Map Columns")
        self.continue_button.setObjectName("PrimaryButton")
        self.continue_button.setIcon(make_svg_icon("mapping", "#000000", 14))
        self.continue_button.setEnabled(False)
        self.continue_button.clicked.connect(self._on_continue_clicked)

        self.more_button = QPushButton()
        self.more_button.setObjectName("DotsButton")
        self.more_button.setIcon(make_svg_icon("more", "#374151", 16))
        self.more_button.setFixedSize(32, 32)
        self.more_button.setToolTip("More workbook options")
        more_menu = QMenu(self)
        self._act_open_mapping = more_menu.addAction(
            make_svg_icon("mapping", "#171717", 14), "Open column mapping"
        )
        self._act_open_mapping.triggered.connect(self._on_continue_clicked)
        self._act_rescan = more_menu.addAction(
            make_svg_icon("sync", "#171717", 14), "Rescan workbook"
        )
        self._act_rescan.triggered.connect(self.rescan_current_workbook)
        self._act_view_activity = more_menu.addAction(
            make_svg_icon("activity", "#171717", 14), "View activity log"
        )
        self._act_view_activity.triggered.connect(lambda: self.switch_tab("activity"))
        self._act_open_samples = more_menu.addAction(
            make_svg_icon("spreadsheet", "#16804f", 14), "Open sample workbooks folder"
        )
        self._act_open_samples.triggered.connect(self._open_samples_folder)
        more_menu.addSeparator()
        self._act_clear = more_menu.addAction(
            make_svg_icon("trash", "#dc2626", 14), "Clear selected workbook"
        )
        self._act_clear.triggered.connect(self.clear_selection)
        self.more_button.setMenu(more_menu)

        actions_row.addWidget(self.preview_sheet_button)
        actions_row.addWidget(self.rescan_button)
        actions_row.addWidget(self.browse_button)
        actions_row.addStretch(1)
        actions_row.addWidget(self.continue_button)
        actions_row.addWidget(self.more_button)
        file_card_layout.addLayout(actions_row)

        # Divider inside file card
        divider = QFrame()
        divider.setFrameShape(QFrame.Shape.HLine)
        divider.setStyleSheet(
            "color: #e5e7eb; background-color: #e5e7eb; max-height: 1px;"
        )
        file_card_layout.addWidget(divider)

        # Sheet, Header Row & Recent Source inline controls
        controls_row = QHBoxLayout()
        controls_row.setSpacing(8)

        recent_lbl = QLabel("Recent:")
        recent_lbl.setObjectName("MutedText")
        self.recent_combo = QComboBox()
        self.recent_combo.setMinimumWidth(110)
        self.recent_combo.setSizeAdjustPolicy(
            QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon
        )
        self.recent_combo.currentIndexChanged.connect(self._on_recent_selected)

        ws_lbl = QLabel("Sheet:")
        ws_lbl.setObjectName("MutedText")
        self.worksheet_combo = QComboBox()
        self.worksheet_combo.setMinimumWidth(100)
        self.worksheet_combo.setSizeAdjustPolicy(
            QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon
        )
        self.worksheet_combo.setEnabled(False)
        self.worksheet_combo.currentIndexChanged.connect(self._on_worksheet_changed)

        hdr_lbl = QLabel("Header:")
        hdr_lbl.setObjectName("MutedText")
        self.header_spin = QSpinBox()
        self.header_spin.setRange(1, 999)
        self.header_spin.setMinimumWidth(72)
        self.header_spin.setEnabled(False)
        self.header_spin.valueChanged.connect(self._on_header_row_changed)

        self.header_hint_label = QLabel("")
        self.header_hint_label.setObjectName("InfoPill")
        self.header_hint_label.setVisible(False)

        controls_row.addWidget(recent_lbl)
        controls_row.addWidget(self.recent_combo, 1)
        controls_row.addWidget(ws_lbl)
        controls_row.addWidget(self.worksheet_combo, 1)
        controls_row.addWidget(hdr_lbl)
        controls_row.addWidget(self.header_spin)
        controls_row.addWidget(self.header_hint_label)
        file_card_layout.addLayout(controls_row)

        left_col.addWidget(file_card)

        # Banners
        self.error_banner = QLabel()
        self.error_banner.setObjectName("ErrorBanner")
        self.error_banner.setWordWrap(True)
        self.error_banner.setVisible(False)
        left_col.addWidget(self.error_banner)

        self.warning_banner = QLabel()
        self.warning_banner.setObjectName("WarningBanner")
        self.warning_banner.setWordWrap(True)
        self.warning_banner.setVisible(False)
        left_col.addWidget(self.warning_banner)

        self.saved_banner = QLabel()
        self.saved_banner.setObjectName("SuccessBanner")
        self.saved_banner.setWordWrap(True)
        self.saved_banner.setVisible(False)
        left_col.addWidget(self.saved_banner)

        # Section Heading above Main Card
        sec_head = QHBoxLayout()
        sec_title = QLabel("Sync activity & workbook preview")
        sec_title.setObjectName("SectionTitle")
        sec_sub = QLabel("Local SQLite history and raw Excel structure")
        sec_sub.setObjectName("MutedText")
        sec_head.addWidget(sec_title)
        sec_head.addStretch(1)
        sec_head.addWidget(sec_sub)
        left_col.addLayout(sec_head)

        # Main Card (Activity log | Sheet preview)
        main_card = QFrame()
        main_card.setObjectName("Card")
        apply_card_shadow(main_card)
        main_card_layout = QVBoxLayout(main_card)
        main_card_layout.setContentsMargins(0, 0, 0, 0)
        main_card_layout.setSpacing(0)

        # Toolbar
        toolbar = QWidget()
        toolbar.setStyleSheet("border-bottom: 1px solid #d5dbe3;")
        toolbar_layout = QHBoxLayout(toolbar)
        toolbar_layout.setContentsMargins(16, 11, 16, 11)
        toolbar_layout.setSpacing(8)

        self.tab_activity_btn = QPushButton("Activity log")
        self.tab_activity_btn.setObjectName("ViewTabButton")
        self.tab_activity_btn.setIcon(make_svg_icon("activity", "#171717", 14))
        self.tab_activity_btn.setProperty("selected", True)
        self.tab_activity_btn.clicked.connect(lambda: self.switch_tab("activity"))

        self.tab_preview_btn = QPushButton("Sheet preview")
        self.tab_preview_btn.setObjectName("ViewTabButton")
        self.tab_preview_btn.setIcon(make_svg_icon("table", "#4b5563", 14))
        self.tab_preview_btn.setProperty("selected", False)
        self.tab_preview_btn.clicked.connect(lambda: self.switch_tab("preview"))

        self.toolbar_count_label = QLabel("(0 events)")
        self.toolbar_count_label.setObjectName("MutedText")

        toolbar_layout.addWidget(self.tab_activity_btn)
        toolbar_layout.addWidget(self.tab_preview_btn)
        toolbar_layout.addWidget(self.toolbar_count_label)
        toolbar_layout.addStretch(1)

        # Filter pills (for Activity Log)
        self.filter_container = QWidget()
        filter_layout = QHBoxLayout(self.filter_container)
        filter_layout.setContentsMargins(0, 0, 0, 0)
        filter_layout.setSpacing(6)

        self.filter_all_btn = QPushButton("All activity")
        self.filter_all_btn.setObjectName("FilterPill")
        self.filter_all_btn.setProperty("selected", True)
        self.filter_all_btn.clicked.connect(lambda: self.set_activity_filter("all"))

        self.filter_success_btn = QPushButton("Successful")
        self.filter_success_btn.setObjectName("FilterPill")
        self.filter_success_btn.setProperty("selected", False)
        self.filter_success_btn.clicked.connect(
            lambda: self.set_activity_filter("success")
        )

        self.filter_review_btn = QPushButton("Needs review")
        self.filter_review_btn.setObjectName("FilterPill")
        self.filter_review_btn.setProperty("selected", False)
        self.filter_review_btn.clicked.connect(
            lambda: self.set_activity_filter("warning")
        )

        filter_layout.addWidget(self.filter_all_btn)
        filter_layout.addWidget(self.filter_success_btn)
        filter_layout.addWidget(self.filter_review_btn)
        toolbar_layout.addWidget(self.filter_container)
        main_card_layout.addWidget(toolbar)

        # Stack: Activity Table vs Raw Preview Table
        self.main_card_stack = QStackedWidget()

        self.activity_table = QTableWidget(0, 5)
        self.activity_table.setHorizontalHeaderLabels(
            ["Activity", "Details", "Records", "Time", "Status"]
        )
        self.activity_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.activity_table.setSelectionBehavior(
            QTableWidget.SelectionBehavior.SelectRows
        )
        self.activity_table.setWordWrap(False)
        self.activity_table.setTextElideMode(Qt.TextElideMode.ElideRight)
        self.activity_table.verticalHeader().setVisible(False)
        self.activity_table.horizontalHeader().setMinimumSectionSize(50)
        self.activity_table.horizontalHeader().setSectionResizeMode(
            0, QHeaderView.ResizeMode.ResizeToContents
        )
        self.activity_table.horizontalHeader().setSectionResizeMode(
            1, QHeaderView.ResizeMode.Stretch
        )
        self.activity_table.horizontalHeader().setSectionResizeMode(
            2, QHeaderView.ResizeMode.ResizeToContents
        )
        self.activity_table.horizontalHeader().setSectionResizeMode(
            3, QHeaderView.ResizeMode.ResizeToContents
        )
        self.activity_table.horizontalHeader().setSectionResizeMode(
            4, QHeaderView.ResizeMode.ResizeToContents
        )
        self.activity_table.setMinimumHeight(300)

        self.preview_table = QTableWidget()
        self.preview_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.preview_table.setSelectionBehavior(
            QTableWidget.SelectionBehavior.SelectRows
        )
        self.preview_table.setAlternatingRowColors(True)
        self.preview_table.horizontalHeader().setSectionResizeMode(
            QHeaderView.ResizeMode.Interactive
        )
        self.preview_table.horizontalHeader().setStretchLastSection(True)
        self.preview_table.setMinimumHeight(300)

        self.main_card_stack.addWidget(self.activity_table)
        self.main_card_stack.addWidget(self.preview_table)
        main_card_layout.addWidget(self.main_card_stack, 1)

        # Card footer
        card_foot = QWidget()
        card_foot.setStyleSheet("border-top: 1px solid #d5dbe3;")
        foot_layout = QHBoxLayout(card_foot)
        foot_layout.setContentsMargins(16, 10, 16, 10)
        self.summary_label = QLabel("No workbook loaded.")
        self.summary_label.setObjectName("MutedText")
        foot_layout.addWidget(self.summary_label, 1)
        main_card_layout.addWidget(card_foot)

        left_col.addWidget(main_card, 1)

        # ---------------- RIGHT COLUMN ----------------
        right_col = QVBoxLayout()
        right_col.setContentsMargins(0, 0, 0, 0)
        right_col.setSpacing(12)

        card_rows, self.metric_rows_val, self.metric_rows_note, _ = _make_metric_card(
            "Rows detected", "rows", "IconChipSlate", "#374151"
        )
        card_hdr, self.metric_header_val, self.metric_header_note, _ = _make_metric_card(
            "Header row", "header", "IconChipAmber", "#92400e"
        )

        # Mapped fields card with progress bar
        card_mapped = QFrame()
        card_mapped.setObjectName("MetricCard")
        apply_card_shadow(card_mapped)
        mapped_layout = QVBoxLayout(card_mapped)
        mapped_layout.setContentsMargins(16, 14, 16, 14)
        mapped_layout.setSpacing(6)
        m_top = QHBoxLayout()
        m_title = QLabel("Mapped fields")
        m_title.setObjectName("MetricTitle")
        m_icon = QLabel()
        m_icon.setObjectName("IconChipGreen")
        m_icon.setFixedSize(30, 30)
        m_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        m_icon.setPixmap(make_svg_pixmap("check_circle", "#16865b", 15))
        m_top.addWidget(m_title)
        m_top.addStretch(1)
        m_top.addWidget(m_icon)

        m_row = QHBoxLayout()
        self.metric_mapped_val = QLabel("0 / 14")
        self.metric_mapped_val.setObjectName("MetricNumber")
        self.metric_mapped_pct = QLabel("0%")
        self.metric_mapped_pct.setObjectName("MetricNoteGood")
        m_row.addWidget(self.metric_mapped_val)
        m_row.addStretch(1)
        m_row.addWidget(self.metric_mapped_pct)

        self.metric_mapped_note = QLabel("Standard inventory fields")
        self.metric_mapped_note.setObjectName("MetricNote")
        self.mapped_progress = QProgressBar()
        self.mapped_progress.setObjectName("AmberProgress")
        self.mapped_progress.setRange(0, 100)
        self.mapped_progress.setValue(0)
        self.mapped_progress.setTextVisible(False)

        mapped_layout.addLayout(m_top)
        mapped_layout.addLayout(m_row)
        mapped_layout.addWidget(self.metric_mapped_note)
        mapped_layout.addWidget(self.mapped_progress)

        card_att, self.metric_attention_val, self.metric_attention_note, self.attention_icon = (
            _make_metric_card("Needs attention", "alert", "IconChipAmber", "#b45309")
        )

        # Connected Source Side Card
        source_card = QFrame()
        source_card.setObjectName("Card")
        apply_card_shadow(source_card)
        src_layout = QVBoxLayout(source_card)
        src_layout.setContentsMargins(16, 14, 16, 14)
        src_layout.setSpacing(8)
        src_heading = QLabel("Connected source")
        src_heading.setStyleSheet(
            "font-size: 13px; font-weight: 700; color: #171717;"
        )
        src_layout.addWidget(src_heading)

        acc_row = QHBoxLayout()
        acc_row.setSpacing(10)
        acc_logo = QLabel()
        acc_logo.setObjectName("IconChipGreen")
        acc_logo.setFixedSize(32, 32)
        acc_logo.setAlignment(Qt.AlignmentFlag.AlignCenter)
        acc_logo.setPixmap(make_svg_pixmap("database", "#16804f", 16))
        acc_text = QVBoxLayout()
        acc_text.setSpacing(1)
        self.side_source_title = QLabel("Excel workbook")
        self.side_source_title.setStyleSheet(
            "font-size: 12px; font-weight: 700; color: #171717;"
        )
        self.side_source_sub = QLabel("Local SQLite connection")
        self.side_source_sub.setObjectName("MutedText")
        acc_text.addWidget(self.side_source_title)
        acc_text.addWidget(self.side_source_sub)
        acc_row.addWidget(acc_logo)
        acc_row.addLayout(acc_text, 1)
        src_layout.addLayout(acc_row)

        def _detail_row(label: str) -> tuple[QHBoxLayout, QLabel]:
            r = QHBoxLayout()
            l_lbl = QLabel(label)
            l_lbl.setObjectName("MutedText")
            v_lbl = QLabel("—")
            v_lbl.setStyleSheet("font-size: 11px; font-weight: 700; color: #171717;")
            r.addWidget(l_lbl)
            r.addStretch(1)
            r.addWidget(v_lbl)
            return r, v_lbl

        r1, self.side_status_val = _detail_row("File status")
        r2, self.side_format_val = _detail_row("Format")
        r3, self.side_sqlite_val = _detail_row("SQLite mapping")
        r4, self.side_sync_val = _detail_row("Backend sync")
        self.side_sync_val.setText("Phase 5")
        src_layout.addLayout(r1)
        src_layout.addLayout(r2)
        src_layout.addLayout(r3)
        src_layout.addLayout(r4)

        # Need a hand? Help Box
        help_box = QFrame()
        help_box.setObjectName("HelpBox")
        apply_card_shadow(help_box)
        help_layout = QVBoxLayout(help_box)
        help_layout.setContentsMargins(15, 14, 15, 14)
        help_layout.setSpacing(7)
        help_head = QHBoxLayout()
        help_head.setSpacing(7)
        help_icon = QLabel()
        help_icon.setPixmap(make_svg_pixmap("help", "#92400e", 16))
        help_title = QLabel("Need a hand?")
        help_title.setStyleSheet(
            "font-size: 13px; font-weight: 700; color: #171717;"
        )
        help_head.addWidget(help_icon)
        help_head.addWidget(help_title)
        help_head.addStretch(1)

        help_desc = QLabel(
            "Test with sample workbooks in DataBridge/samples or adjust the header row if headers start below row 1."
        )
        help_desc.setObjectName("MutedText")
        help_desc.setWordWrap(True)
        samples_btn = QPushButton("Open sample workbooks")
        samples_btn.setIcon(make_svg_icon("folder", "#171717", 14))
        samples_btn.clicked.connect(self._open_samples_folder)
        help_layout.addLayout(help_head)
        help_layout.addWidget(help_desc)
        help_layout.addWidget(samples_btn)

        right_col.addWidget(card_rows)
        right_col.addWidget(card_hdr)
        right_col.addWidget(card_mapped)
        right_col.addWidget(card_att)
        right_col.addWidget(source_card)
        right_col.addWidget(help_box)
        right_col.addStretch(1)

        right_wrap = QWidget()
        right_wrap.setLayout(right_col)
        right_wrap.setFixedWidth(285)

        body_row.addWidget(left_wrap, 1)
        body_row.addWidget(right_wrap, 0)
        root.addLayout(body_row, 1)

        scroll.setWidget(container)
        outer.addWidget(scroll)

    def switch_tab(self, tab_name: str) -> None:
        """Switch main card between 'activity' log and 'preview' raw sheet table."""
        is_preview = tab_name == "preview"
        if is_preview:
            self.refresh_if_file_changed()
        self.main_card_stack.setCurrentWidget(
            self.preview_table if is_preview else self.activity_table
        )
        self.tab_activity_btn.setProperty("selected", not is_preview)
        self.tab_preview_btn.setProperty("selected", is_preview)
        self.tab_activity_btn.setIcon(
            make_svg_icon("activity", "#171717" if not is_preview else "#4b5563", 14)
        )
        self.tab_preview_btn.setIcon(
            make_svg_icon("table", "#171717" if is_preview else "#4b5563", 14)
        )
        self.filter_container.setVisible(not is_preview)

        for btn in (self.tab_activity_btn, self.tab_preview_btn):
            btn.style().unpolish(btn)
            btn.style().polish(btn)

        if is_preview:
            row_count = (
                len(self._current_preview.sample_rows) if self._current_preview else 0
            )
            self.toolbar_count_label.setText(f"({row_count} preview rows)")
        else:
            self.refresh_activity_log()

    def set_activity_filter(self, status_filter: str) -> None:
        """Filter Activity Log rows by 'all', 'success', or 'warning'."""
        self._activity_filter = status_filter
        mapping = {
            "all": self.filter_all_btn,
            "success": self.filter_success_btn,
            "warning": self.filter_review_btn,
        }
        for key, btn in mapping.items():
            btn.setProperty("selected", key == status_filter)
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        self.refresh_activity_log()

    def refresh_activity_log(self) -> None:
        """Reload activity log entries from SQLite into the table."""
        status_arg = None if self._activity_filter == "all" else self._activity_filter
        logs = self._db.list_activity_logs(limit=40, status_filter=status_arg)
        self._populate_activity_table(logs)
        if self.main_card_stack.currentWidget() is self.activity_table:
            self.toolbar_count_label.setText(f"({len(logs)} events)")

    def _populate_activity_table(self, logs: list[ActivityLogRecord]) -> None:
        self.activity_table.clearContents()
        self.activity_table.setRowCount(len(logs))
        for r_idx, entry in enumerate(logs):
            self.activity_table.setRowHeight(r_idx, 42)
            act_item = QTableWidgetItem(entry.activity)
            det_item = QTableWidgetItem(entry.details)
            rec_item = QTableWidgetItem(entry.records_label or "—")
            time_item = QTableWidgetItem(_format_timestamp(entry.created_at))

            self.activity_table.setItem(r_idx, 0, act_item)
            self.activity_table.setItem(r_idx, 1, det_item)
            self.activity_table.setItem(r_idx, 2, rec_item)
            self.activity_table.setItem(r_idx, 3, time_item)

            pill_wrap = QWidget()
            pill_layout = QHBoxLayout(pill_wrap)
            pill_layout.setContentsMargins(6, 4, 6, 4)
            pill = QLabel()
            if entry.status == "success":
                pill.setText("●  Completed")
                pill.setStyleSheet(
                    "background-color: #e6f7ef; color: #002d18; border: 1px solid #a7f3d0; "
                    "border-radius: 10px; padding: 2px 8px; font-size: 10px; font-weight: 700;"
                )
            elif entry.status == "warning":
                pill.setText("●  Review")
                pill.setStyleSheet(
                    "background-color: #fef3c7; color: #402900; border: 1px solid #f59e0a; "
                    "border-radius: 10px; padding: 2px 8px; font-size: 10px; font-weight: 700;"
                )
            else:
                pill.setText("●  Error")
                pill.setStyleSheet(
                    "background-color: #fee2e2; color: #7f1d1d; border: 1px solid #fca5a5; "
                    "border-radius: 10px; padding: 2px 8px; font-size: 10px; font-weight: 700;"
                )
            pill_layout.addWidget(pill)
            pill_layout.addStretch(1)
            self.activity_table.setCellWidget(r_idx, 4, pill_wrap)

    def refresh_recent_sources(self) -> None:
        """Reload recently configured Excel sources from SQLite."""
        self._is_updating_controls = True
        try:
            self.recent_combo.clear()
            self.recent_combo.addItem("Select recent workbook...", userData=None)
            for src in self._db.list_recent_sources(limit=10):
                label = f"{src.source_name} [{src.worksheet_name}]"
                self.recent_combo.addItem(label, userData=src)
        finally:
            self._is_updating_controls = False

    def _watch_current_file(self, path_obj: Path) -> None:
        watched_files = self._watcher.files()
        if watched_files:
            self._watcher.removePaths(watched_files)
        watched_dirs = self._watcher.directories()
        if watched_dirs:
            self._watcher.removePaths(watched_dirs)
        if path_obj.exists():
            self._watcher.addPath(str(path_obj))
        if path_obj.parent.exists():
            self._watcher.addPath(str(path_obj.parent))
        if not self._stat_poll_timer.isActive():
            self._stat_poll_timer.start()

    def _stop_watching(self) -> None:
        self._reload_debounce.stop()
        self._stat_poll_timer.stop()
        if self._watcher.files():
            self._watcher.removePaths(self._watcher.files())
        if self._watcher.directories():
            self._watcher.removePaths(self._watcher.directories())

    def _on_fs_event(self, _path: str) -> None:
        if self._current_file_path:
            self._reload_debounce.start()

    @staticmethod
    def _read_file_signature(file_path: str) -> tuple[int, int] | None:
        try:
            st = Path(file_path).stat()
            return (int(st.st_mtime_ns), int(st.st_size))
        except OSError:
            return None

    def refresh_if_file_changed(self) -> bool:
        """Re-read the active workbook if its modification time or size changed on disk."""
        if not self._current_file_path:
            return False
        path_obj = Path(self._current_file_path)
        sig = self._read_file_signature(self._current_file_path)
        if sig is None or sig == self._last_file_signature:
            return False
        # Re-attach file watch in case Excel replaced the file atomically
        self._watch_current_file(path_obj)
        sheet = self.worksheet_combo.currentText() or None
        ok = self.load_file(
            self._current_file_path,
            preferred_worksheet=sheet,
            preserve_header_row=self._manual_header_override,
            is_auto_refresh=True,
        )
        if ok and self._current_preview is not None:
            self.workbook_reloaded.emit(
                self._current_file_path, self._current_preview, self._saved_source
            )
            self.toast_requested.emit(f"Reloaded '{path_obj.name}' after disk changes")
        return ok

    def rescan_current_workbook(self) -> None:
        """Re-read the active workbook and worksheet from disk."""
        if not self._current_file_path:
            return
        sheet = self.worksheet_combo.currentText() or None
        if self.load_file(
            self._current_file_path,
            preferred_worksheet=sheet,
            preserve_header_row=self._manual_header_override,
        ):
            if self._current_preview is not None:
                self.workbook_reloaded.emit(
                    self._current_file_path, self._current_preview, self._saved_source
                )
            self.toast_requested.emit("Workbook rescanned")

    def clear_selection(self) -> None:
        """Reset active workbook state back to idle."""
        self._stop_watching()
        self._current_file_path = None
        self._current_preview = None
        self._saved_source = None
        self._last_file_signature = None
        self._manual_header_override = None
        self._clear_banners()
        self.file_title_label.setText("No Excel workbook selected")
        self.file_meta_label.setText(
            "Supports .xlsx and .xlsm workbooks (read-only scanning)"
        )
        self.file_state_label.setText("●  Waiting for workbook")
        self.file_state_label.setStyleSheet(
            "font-size: 11px; font-weight: 600; color: #4b5563;"
        )
        self.browse_button.setText("Select")
        self.worksheet_combo.clear()
        self.worksheet_combo.setEnabled(False)
        self.header_spin.setEnabled(False)
        self.header_hint_label.setVisible(False)
        self.rescan_button.setEnabled(False)
        self.preview_sheet_button.setEnabled(False)
        self.continue_button.setEnabled(False)
        self.preview_table.setRowCount(0)
        self.preview_table.setColumnCount(0)
        self.summary_label.setText("No workbook loaded.")
        self._set_sync_pill("idle", "●  No workbook selected")
        self.metric_rows_val.setText("—")
        self.metric_rows_note.setText("Load a workbook to inspect")
        self.metric_header_val.setText("—")
        self.metric_header_note.setText("Auto-detected or saved")
        self.metric_mapped_val.setText("0 / 14")
        self.metric_mapped_pct.setText("0%")
        self.mapped_progress.setValue(0)
        self.metric_attention_val.setText("0")
        self.metric_attention_note.setText("No active issues")
        self.side_status_val.setText("Not connected")
        self.side_format_val.setText("—")
        self.side_sqlite_val.setText("—")

    def _set_sync_pill(self, kind: str, text: str) -> None:
        obj_map = {
            "success": "SyncStatusSuccess",
            "warn": "SyncStatusWarn",
            "idle": "SyncStatusIdle",
        }
        self.sync_status_pill.setObjectName(obj_map.get(kind, "SyncStatusIdle"))
        self.sync_status_pill.setText(text)
        self.sync_status_pill.style().unpolish(self.sync_status_pill)
        self.sync_status_pill.style().polish(self.sync_status_pill)

    def _clear_banners(self) -> None:
        self.error_banner.setVisible(False)
        self.warning_banner.setVisible(False)
        self.saved_banner.setVisible(False)

    def _show_error(self, message: str) -> None:
        self._clear_banners()
        self.error_banner.setText(message)
        self.error_banner.setVisible(True)
        self.continue_button.setEnabled(False)
        self.preview_sheet_button.setEnabled(False)
        self.rescan_button.setEnabled(False)
        self._set_sync_pill("warn", "●  Workbook read error")

    def _open_samples_folder(self) -> None:
        samples_dir = SAMPLES_DIR
        if not samples_dir.exists():
            try:
                samples_dir.mkdir(parents=True, exist_ok=True)
            except OSError:
                pass
        QDesktopServices.openUrl(QUrl.fromLocalFile(str(samples_dir)))
        self.toast_requested.emit(f"Opened {samples_dir}")

    def _on_browse_clicked(self) -> None:
        start_dir = str(SAMPLES_DIR) if SAMPLES_DIR.exists() else ""
        file_path, _ = QFileDialog.getOpenFileName(
            self,
            "Select Inventory Excel Workbook",
            start_dir,
            "Excel Workbooks (*.xlsx *.xlsm)",
        )
        if file_path:
            self.load_file(file_path)

    def _on_recent_selected(self, index: int) -> None:
        if self._is_updating_controls or index <= 0:
            return
        src: InventorySourceRecord | None = self.recent_combo.itemData(index)
        if src is None:
            return
        self.load_file(src.file_path, preferred_worksheet=src.worksheet_name)

    def load_file(
        self,
        file_path: str,
        preferred_worksheet: str | None = None,
        *,
        preserve_header_row: int | None = None,
        is_auto_refresh: bool = False,
    ) -> bool:
        """Open a workbook, list worksheets, and preview the active sheet."""
        self._clear_banners()
        self._current_preview = None
        self._saved_source = None
        if not is_auto_refresh and preserve_header_row is None:
            self._manual_header_override = None

        try:
            sheets = list_worksheets(file_path)
        except ExcelReaderError as exc:
            path_obj = Path(file_path)
            self.file_title_label.setText(path_obj.name or file_path)
            self.file_meta_label.setText(str(path_obj))
            self.worksheet_combo.clear()
            self.worksheet_combo.setEnabled(False)
            self.header_spin.setEnabled(False)
            self.header_hint_label.setVisible(False)
            self.preview_table.setRowCount(0)
            self.preview_table.setColumnCount(0)
            self.summary_label.setText("Failed to open workbook.")
            self._show_error(str(exc))
            self._db.add_activity_log(
                activity="Workbook scan failed",
                details=f"{path_obj.name}: {exc}",
                records_label="0 rows",
                status="error",
            )
            self.refresh_activity_log()
            logger.warning("Failed to open workbook %s: %s", file_path, exc)
            return False

        path_obj = Path(file_path)
        self._current_file_path = str(path_obj)
        stat = path_obj.stat()
        self._last_file_signature = (int(stat.st_mtime_ns), int(stat.st_size))
        self._watch_current_file(path_obj)
        size_kb = max(1, round(stat.st_size / 1024))
        mod_str = datetime.fromtimestamp(stat.st_mtime).strftime("%d %b %Y, %I:%M %p")
        self.file_title_label.setText(path_obj.name)
        self.file_meta_label.setText(
            f"Excel workbook ({path_obj.suffix.lower()}) · {size_kb} KB · Modified {mod_str}"
        )
        self.browse_button.setText("Replace")
        self.side_format_val.setText(path_obj.suffix.lower().lstrip(".").upper())

        self._is_updating_controls = True
        try:
            self.worksheet_combo.clear()
            for name in sheets:
                self.worksheet_combo.addItem(name, userData=name)
            if preferred_worksheet and preferred_worksheet in sheets:
                self.worksheet_combo.setCurrentText(preferred_worksheet)
            self.worksheet_combo.setEnabled(True)
            self.header_spin.setEnabled(True)
        finally:
            self._is_updating_controls = False

        active_sheet = self.worksheet_combo.currentText()
        return self._load_sheet_preview(
            active_sheet, header_row=preserve_header_row, log_scan=True
        )

    def _on_worksheet_changed(self, _index: int) -> None:
        if self._is_updating_controls or not self._current_file_path:
            return
        self._manual_header_override = None
        sheet_name = self.worksheet_combo.currentText()
        if sheet_name:
            self._load_sheet_preview(sheet_name, header_row=None, log_scan=True)

    def _on_header_row_changed(self, value: int) -> None:
        if self._is_updating_controls or not self._current_file_path:
            return
        self._manual_header_override = value
        sheet_name = self.worksheet_combo.currentText()
        if sheet_name:
            self._load_sheet_preview(sheet_name, header_row=value, log_scan=True)

    def select_worksheet(self, worksheet_name: str) -> bool:
        """Programmatically select a worksheet by name."""
        idx = self.worksheet_combo.findText(worksheet_name)
        if idx < 0:
            return False
        self.worksheet_combo.setCurrentIndex(idx)
        return True

    def set_header_row(self, row_num: int) -> None:
        """Programmatically change the header row spin box."""
        self.header_spin.setValue(row_num)

    def _load_sheet_preview(
        self, worksheet_name: str, header_row: int | None, *, log_scan: bool = False
    ) -> bool:
        assert self._current_file_path is not None
        self._clear_banners()

        saved_source = self._db.get_source_by_file_and_sheet(
            self._current_file_path, worksheet_name
        )
        self._saved_source = saved_source
        effective_header = header_row
        restored_header = False
        if effective_header is None and saved_source is not None:
            effective_header = saved_source.header_row
            restored_header = True

        try:
            preview = read_sheet_preview(
                self._current_file_path,
                worksheet_name,
                header_row=effective_header,
                preview_limit=PREVIEW_ROW_LIMIT,
            )
        except ExcelReaderError as exc:
            self._current_preview = None
            self.preview_table.setRowCount(0)
            self.preview_table.setColumnCount(0)
            self._show_error(str(exc))
            return False

        self._current_preview = preview
        self._is_updating_controls = True
        try:
            self.header_spin.setValue(preview.header_row)
        finally:
            self._is_updating_controls = False

        saved_mappings = (
            self._db.get_column_mappings(saved_source.id)
            if saved_source is not None
            else []
        )
        suggestions = suggest_mappings(preview.columns, preview.sample_rows)
        ambiguous_count = sum(1 for s in suggestions if s.status == "ambiguous")
        suggested_mapped = sum(
            1 for s in suggestions if s.suggested_column_index is not None
        )

        if restored_header and saved_source is not None:
            self.header_hint_label.setText(f"Saved Row {preview.header_row}")
            self.header_hint_label.setVisible(True)
            if saved_mappings:
                self.saved_banner.setText(
                    f"Saved configuration found for '{worksheet_name}' "
                    f"({len(saved_mappings)} mapped fields, header row {saved_source.header_row}). "
                    "It will be restored automatically in Column Mapping."
                )
                self.saved_banner.setVisible(True)
        elif preview.detected_header_candidates:
            top = preview.detected_header_candidates[0]
            if top.row_number == preview.header_row:
                self.header_hint_label.setText(f"Auto-detected Row {top.row_number}")
            else:
                self.header_hint_label.setText(
                    f"Suggested Row {top.row_number} (Manual: {preview.header_row})"
                )
            self.header_hint_label.setVisible(True)

        if preview.warnings:
            self.warning_banner.setText(" • ".join(preview.warnings))
            self.warning_banner.setVisible(True)

        self._populate_preview_table(preview)
        self.summary_label.setText(
            f"Showing {len(preview.sample_rows)} preview row(s) "
            f"({preview.total_rows_scanned} non-empty rows scanned) · "
            f"{len(preview.columns)} column(s) detected"
        )
        if self.main_card_stack.currentWidget() is self.preview_table:
            self.toolbar_count_label.setText(
                f"({len(preview.sample_rows)} preview rows)"
            )

        self.rescan_button.setEnabled(True)
        self.preview_sheet_button.setEnabled(True)
        self.continue_button.setEnabled(len(preview.columns) > 0)

        self.metric_rows_val.setText(f"{preview.total_rows_scanned:,}")
        self.metric_rows_note.setText(f"{len(preview.columns)} columns detected")
        self.metric_header_val.setText(f"Row {preview.header_row}")
        self.metric_header_note.setText(
            "Restored from SQLite" if restored_header else f"Sheet: {worksheet_name}"
        )

        if saved_mappings:
            mapped_count = len(saved_mappings)
            attention_count = len(preview.warnings)
            self.file_state_label.setText("●  Connected and mapped in SQLite")
            self.file_state_label.setStyleSheet(
                "font-size: 11px; font-weight: 700; color: #16865b;"
            )
            self.side_status_val.setText("Connected")
            self.side_sqlite_val.setText(f"Saved ({mapped_count} fields)")
            self._set_sync_pill("success", "●  Workbook mapped")
        else:
            mapped_count = suggested_mapped
            attention_count = ambiguous_count + len(preview.warnings)
            self.file_state_label.setText("●  Workbook loaded — review column mapping")
            self.file_state_label.setStyleSheet(
                "font-size: 11px; font-weight: 700; color: #b45309;"
            )
            self.side_status_val.setText("Connected")
            self.side_sqlite_val.setText("Not saved yet")
            self._set_sync_pill(
                "warn" if attention_count > 0 else "success",
                "●  Needs mapping review" if attention_count > 0 else "●  Ready to map",
            )

        self.update_mapping_metrics(mapped_count, attention_count)

        if log_scan:
            wb_name = Path(self._current_file_path).name
            if saved_mappings:
                self._db.add_activity_log(
                    activity="Workbook loaded",
                    details=f"{wb_name} · {worksheet_name} (saved mapping ready)",
                    records_label=f"{preview.total_rows_scanned} rows",
                    status="success",
                    source_id=saved_source.id if saved_source else None,
                )
            elif ambiguous_count > 0 or preview.warnings:
                self._db.add_activity_log(
                    activity="Workbook scanned",
                    details=f"{wb_name} · {worksheet_name} ({ambiguous_count} ambiguous, {len(preview.warnings)} sheet warning)",
                    records_label=f"{preview.total_rows_scanned} rows",
                    status="warning",
                    source_id=saved_source.id if saved_source else None,
                )
            else:
                self._db.add_activity_log(
                    activity="Workbook scanned",
                    details=f"{wb_name} · {worksheet_name} (header row {preview.header_row})",
                    records_label=f"{preview.total_rows_scanned} rows",
                    status="success",
                    source_id=saved_source.id if saved_source else None,
                )
            self.refresh_activity_log()

        return True

    def update_mapping_metrics(self, mapped_count: int, attention_count: int) -> None:
        """Update right-column mapping progress and attention cards."""
        total_fields = len(STANDARD_FIELDS)
        pct = round((mapped_count / total_fields) * 100) if total_fields else 0
        self.metric_mapped_val.setText(f"{mapped_count} / {total_fields}")
        self.metric_mapped_pct.setText(f"{pct}%")
        self.mapped_progress.setValue(pct)
        self.metric_attention_val.setText(str(attention_count))
        if attention_count > 0:
            self.metric_attention_note.setObjectName("MetricNoteWarn")
            self.metric_attention_note.setText("Ambiguous fields or sheet warnings")
            self.attention_icon.setObjectName("IconChipAmber")
            self.attention_icon.setPixmap(make_svg_pixmap("alert", "#b45309", 15))
        else:
            self.metric_attention_note.setObjectName("MetricNoteGood")
            self.metric_attention_note.setText("All checks clear")
            self.attention_icon.setObjectName("IconChipGreen")
            self.attention_icon.setPixmap(make_svg_pixmap("check_circle", "#16865b", 15))
        for w in (self.metric_attention_note, self.attention_icon):
            w.style().unpolish(w)
            w.style().polish(w)

    def _populate_preview_table(self, preview: SheetPreview) -> None:
        self.preview_table.clear()
        self.preview_table.setColumnCount(len(preview.columns))
        self.preview_table.setHorizontalHeaderLabels(
            [col.display_name for col in preview.columns]
        )
        self.preview_table.setRowCount(len(preview.sample_rows))
        v_headers: list[str] = []

        for r_idx, (excel_row_num, row_vals) in enumerate(preview.sample_rows):
            v_headers.append(f"Row {excel_row_num}")
            for c_idx in range(len(preview.columns)):
                val: Any = row_vals[c_idx] if c_idx < len(row_vals) else None
                text = "" if val is None else str(val)
                item = QTableWidgetItem(text)
                self.preview_table.setItem(r_idx, c_idx, item)

        self.preview_table.setVerticalHeaderLabels(v_headers)
        self.preview_table.resizeColumnsToContents()

    def _on_continue_clicked(self) -> None:
        if not self._current_file_path or self._current_preview is None:
            return
        self.continue_requested.emit(
            self._current_file_path, self._current_preview, self._saved_source
        )
