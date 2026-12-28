"""Settings screen displaying local storage, reader limits, and maintenance actions."""

from __future__ import annotations

from PySide6.QtCore import Qt, QUrl, Signal
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import (
    QFrame,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from config.settings import (
    APP_NAME,
    APP_VERSION,
    HEADER_SCAN_LIMIT,
    LOG_DIR,
    PREVIEW_ROW_LIMIT,
    SAMPLES_DIR,
    get_active_env,
    get_api_base_url,
)
from database.local_db import LocalDatabase
from desktop.icons import make_svg_icon, make_svg_pixmap
from desktop.theme import apply_card_shadow


class SettingsWidget(QWidget):
    """Manage local SQLite storage, logs, sample files, and scanner limits."""

    activity_cleared = Signal()
    toast_requested = Signal(str)

    def __init__(self, db: LocalDatabase, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._db = db
        self._build_ui()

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

        # Header
        head = QHBoxLayout()
        title_col = QVBoxLayout()
        title_col.setSpacing(4)
        title = QLabel("Settings")
        title.setObjectName("PageTitle")
        sub = QLabel(
            f"{APP_NAME} v{APP_VERSION} local workspace configuration, storage paths, and maintenance."
        )
        sub.setObjectName("PageSubtitle")
        title_col.addWidget(title)
        title_col.addWidget(sub)
        head.addLayout(title_col, 1)
        root.addLayout(head)

        # Card 1: Local Storage & Database
        storage_card = QFrame()
        storage_card.setObjectName("Card")
        apply_card_shadow(storage_card)
        sc_layout = QVBoxLayout(storage_card)
        sc_layout.setContentsMargins(18, 16, 18, 16)
        sc_layout.setSpacing(12)

        sc_head = QHBoxLayout()
        sc_head.setSpacing(10)
        sc_icon = QLabel()
        sc_icon.setObjectName("IconChipAmber")
        sc_icon.setFixedSize(32, 32)
        sc_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        sc_icon.setPixmap(make_svg_pixmap("database", "#92400e", 17))
        sc_title = QLabel("Local SQLite & Logs")
        sc_title.setObjectName("SectionTitle")
        sc_head.addWidget(sc_icon)
        sc_head.addWidget(sc_title)
        sc_head.addStretch(1)
        sc_layout.addLayout(sc_head)

        self.db_path_val = self._kv_row(sc_layout, "SQLite database", str(self._db.db_path))
        self.log_dir_val = self._kv_row(sc_layout, "Log directory", str(LOG_DIR))
        self.sources_count_val = self._kv_row(
            sc_layout, "Configured sources", str(len(self._db.list_recent_sources(100)))
        )

        sc_actions = QHBoxLayout()
        sc_actions.setSpacing(8)
        open_logs_btn = QPushButton("Open Logs Folder")
        open_logs_btn.setIcon(make_svg_icon("folder", "#171717", 15))
        open_logs_btn.clicked.connect(self._open_logs_folder)

        open_samples_btn = QPushButton("Open Sample Workbooks")
        open_samples_btn.setIcon(make_svg_icon("spreadsheet", "#16804f", 15))
        open_samples_btn.clicked.connect(self._open_samples_folder)

        clear_log_btn = QPushButton("Clear Activity Log")
        clear_log_btn.setIcon(make_svg_icon("trash", "#dc2626", 15))
        clear_log_btn.clicked.connect(self._on_clear_activity)

        sc_actions.addWidget(open_logs_btn)
        sc_actions.addWidget(open_samples_btn)
        sc_actions.addStretch(1)
        sc_actions.addWidget(clear_log_btn)
        sc_layout.addLayout(sc_actions)
        root.addWidget(storage_card)

        # Card 2: Excel Reader & Mapping Behavior
        reader_card = QFrame()
        reader_card.setObjectName("Card")
        apply_card_shadow(reader_card)
        rc_layout = QVBoxLayout(reader_card)
        rc_layout.setContentsMargins(18, 16, 18, 16)
        rc_layout.setSpacing(12)

        rc_head = QHBoxLayout()
        rc_head.setSpacing(10)
        rc_icon = QLabel()
        rc_icon.setObjectName("IconChipGreen")
        rc_icon.setFixedSize(32, 32)
        rc_icon.setAlignment(Qt.AlignmentFlag.AlignCenter)
        rc_icon.setPixmap(make_svg_pixmap("settings", "#16865b", 17))
        rc_title = QLabel("Workbook Scanner & Mapping Defaults")
        rc_title.setObjectName("SectionTitle")
        rc_head.addWidget(rc_icon)
        rc_head.addWidget(rc_title)
        rc_head.addStretch(1)
        rc_layout.addLayout(rc_head)

        self._kv_row(rc_layout, "Supported formats", ".xlsx, .xlsm (read-only scanning)")
        self._kv_row(rc_layout, "Header scan window", f"Top {HEADER_SCAN_LIMIT} non-empty rows")
        self._kv_row(rc_layout, "Preview row limit", f"{PREVIEW_ROW_LIMIT} rows per preview")
        self._kv_row(rc_layout, "Mapping policy", "Strict 1-to-1 + explicit ambiguity confirmation")
        self._kv_row(rc_layout, "Active environment", get_active_env())
        self._kv_row(rc_layout, "Backend API URL", get_api_base_url())
        root.addWidget(reader_card)
        root.addStretch(1)

        scroll.setWidget(container)
        outer.addWidget(scroll)

    @staticmethod
    def _kv_row(parent_layout: QVBoxLayout, key: str, value: str) -> QLabel:
        row = QHBoxLayout()
        k_lbl = QLabel(key)
        k_lbl.setObjectName("MutedText")
        v_lbl = QLabel(value)
        v_lbl.setStyleSheet("font-size: 12px; font-weight: 600; color: #171717;")
        v_lbl.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        row.addWidget(k_lbl)
        row.addStretch(1)
        row.addWidget(v_lbl)
        parent_layout.addLayout(row)
        return v_lbl

    def refresh_stats(self) -> None:
        """Refresh live SQLite counters displayed on the Settings screen."""
        self.db_path_val.setText(str(self._db.db_path))
        self.sources_count_val.setText(str(len(self._db.list_recent_sources(100))))

    def _open_logs_folder(self) -> None:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        QDesktopServices.openUrl(QUrl.fromLocalFile(str(LOG_DIR)))
        self.toast_requested.emit(f"Opened {LOG_DIR}")

    def _open_samples_folder(self) -> None:
        samples_dir = SAMPLES_DIR
        if not samples_dir.exists():
            try:
                samples_dir.mkdir(parents=True, exist_ok=True)
            except OSError:
                pass
        QDesktopServices.openUrl(QUrl.fromLocalFile(str(samples_dir)))
        self.toast_requested.emit(f"Opened {samples_dir}")

    def _on_clear_activity(self) -> None:
        removed = self._db.clear_activity_logs()
        self.activity_cleared.emit()
        self.toast_requested.emit(f"Cleared {removed} activity log entry(s)")
