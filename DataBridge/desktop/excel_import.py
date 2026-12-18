"""Phase 1 PySide6 screen: Excel workbook selection, worksheet & header detection, preview."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QComboBox,
    QFileDialog,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QLineEdit,
    QPushButton,
    QSpinBox,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from config.settings import PREVIEW_ROW_LIMIT
from core.excel_reader import (
    ExcelReaderError,
    list_worksheets,
    read_sheet_preview,
)
from database.local_db import LocalDatabase
from database.models import InventorySourceRecord, SheetPreview

logger = logging.getLogger("databridge.ui.excel_import")


class ExcelImportWidget(QWidget):
    """Screen 1: Select an Excel file, worksheet, and header row, then preview rows."""

    continue_requested = Signal(str, object, object)

    def __init__(self, db: LocalDatabase, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._db = db
        self._current_file_path: str | None = None
        self._current_preview: SheetPreview | None = None
        self._saved_source: InventorySourceRecord | None = None
        self._is_updating_controls = False

        self._build_ui()
        self.refresh_recent_sources()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 20)
        root.setSpacing(14)

        # Header
        title = QLabel("Import Excel Inventory")
        title.setObjectName("PageTitle")
        subtitle = QLabel(
            "Step 1 of 2 — Select an .xlsx or .xlsm workbook, choose the worksheet, "
            "and verify the header row."
        )
        subtitle.setObjectName("PageSubtitle")
        root.addWidget(title)
        root.addWidget(subtitle)

        # File selection row
        file_row = QHBoxLayout()
        file_row.setSpacing(8)
        file_lbl = QLabel("Workbook:")
        file_lbl.setFixedWidth(85)
        self.file_path_edit = QLineEdit()
        self.file_path_edit.setReadOnly(True)
        self.file_path_edit.setPlaceholderText("Select an Excel file (.xlsx, .xlsm)...")
        self.browse_button = QPushButton("Browse Excel File...")
        self.browse_button.clicked.connect(self._on_browse_clicked)
        file_row.addWidget(file_lbl)
        file_row.addWidget(self.file_path_edit, 1)
        file_row.addWidget(self.browse_button)
        root.addLayout(file_row)

        # Recent sources row
        recent_row = QHBoxLayout()
        recent_row.setSpacing(8)
        recent_lbl = QLabel("Recent:")
        recent_lbl.setFixedWidth(85)
        self.recent_combo = QComboBox()
        self.recent_combo.currentIndexChanged.connect(self._on_recent_selected)
        recent_row.addWidget(recent_lbl)
        recent_row.addWidget(self.recent_combo, 1)
        root.addLayout(recent_row)

        # Worksheet & Header Row controls
        controls_row = QHBoxLayout()
        controls_row.setSpacing(12)

        ws_lbl = QLabel("Worksheet:")
        ws_lbl.setFixedWidth(85)
        self.worksheet_combo = QComboBox()
        self.worksheet_combo.setEnabled(False)
        self.worksheet_combo.currentIndexChanged.connect(self._on_worksheet_changed)

        hdr_lbl = QLabel("Header Row:")
        self.header_spin = QSpinBox()
        self.header_spin.setRange(1, 999)
        self.header_spin.setEnabled(False)
        self.header_spin.valueChanged.connect(self._on_header_row_changed)

        self.header_hint_label = QLabel("")
        self.header_hint_label.setObjectName("InfoPill")
        self.header_hint_label.setVisible(False)

        controls_row.addWidget(ws_lbl)
        controls_row.addWidget(self.worksheet_combo, 1)
        controls_row.addWidget(hdr_lbl)
        controls_row.addWidget(self.header_spin)
        controls_row.addWidget(self.header_hint_label)
        root.addLayout(controls_row)

        # Info / Warning / Error banners
        self.error_banner = QLabel()
        self.error_banner.setObjectName("ErrorBanner")
        self.error_banner.setWordWrap(True)
        self.error_banner.setVisible(False)
        root.addWidget(self.error_banner)

        self.warning_banner = QLabel()
        self.warning_banner.setObjectName("WarningBanner")
        self.warning_banner.setWordWrap(True)
        self.warning_banner.setVisible(False)
        root.addWidget(self.warning_banner)

        self.saved_banner = QLabel()
        self.saved_banner.setObjectName("SuccessBanner")
        self.saved_banner.setWordWrap(True)
        self.saved_banner.setVisible(False)
        root.addWidget(self.saved_banner)

        # Raw sheet preview table
        self.preview_table = QTableWidget()
        self.preview_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.preview_table.setSelectionBehavior(QTableWidget.SelectionBehavior.SelectRows)
        self.preview_table.setAlternatingRowColors(True)
        self.preview_table.horizontalHeader().setSectionResizeMode(
            QHeaderView.ResizeMode.Interactive
        )
        self.preview_table.horizontalHeader().setStretchLastSection(True)
        root.addWidget(self.preview_table, 1)

        # Footer
        footer = QHBoxLayout()
        self.summary_label = QLabel("No workbook loaded.")
        self.summary_label.setObjectName("MutedText")
        self.continue_button = QPushButton("Continue to Column Mapping")
        self.continue_button.setObjectName("PrimaryButton")
        self.continue_button.setEnabled(False)
        self.continue_button.clicked.connect(self._on_continue_clicked)
        footer.addWidget(self.summary_label, 1)
        footer.addWidget(self.continue_button)
        root.addLayout(footer)

    def refresh_recent_sources(self) -> None:
        """Reload recently configured Excel sources from SQLite."""
        self._is_updating_controls = True
        try:
            self.recent_combo.clear()
            self.recent_combo.addItem("-- Select a recent Excel source --", userData=None)
            for src in self._db.list_recent_sources(limit=10):
                label = f"{src.source_name} [{src.worksheet_name}] — {src.file_path}"
                self.recent_combo.addItem(label, userData=src)
        finally:
            self._is_updating_controls = False

    def _clear_banners(self) -> None:
        self.error_banner.setVisible(False)
        self.warning_banner.setVisible(False)
        self.saved_banner.setVisible(False)

    def _show_error(self, message: str) -> None:
        self._clear_banners()
        self.error_banner.setText(message)
        self.error_banner.setVisible(True)
        self.continue_button.setEnabled(False)

    def _on_browse_clicked(self) -> None:
        file_path, _ = QFileDialog.getOpenFileName(
            self,
            "Select Inventory Excel Workbook",
            "",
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
        self, file_path: str, preferred_worksheet: str | None = None
    ) -> bool:
        """Open a workbook, list worksheets, and preview the active sheet."""
        self._clear_banners()
        self._current_preview = None
        self._saved_source = None

        try:
            sheets = list_worksheets(file_path)
        except ExcelReaderError as exc:
            self.file_path_edit.setText(file_path)
            self.worksheet_combo.clear()
            self.worksheet_combo.setEnabled(False)
            self.header_spin.setEnabled(False)
            self.header_hint_label.setVisible(False)
            self.preview_table.setRowCount(0)
            self.preview_table.setColumnCount(0)
            self.summary_label.setText("Failed to open workbook.")
            self._show_error(str(exc))
            logger.warning("Failed to open workbook %s: %s", file_path, exc)
            return False

        self._current_file_path = str(Path(file_path))
        self.file_path_edit.setText(self._current_file_path)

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
        return self._load_sheet_preview(active_sheet, header_row=None)

    def _on_worksheet_changed(self, _index: int) -> None:
        if self._is_updating_controls or not self._current_file_path:
            return
        sheet_name = self.worksheet_combo.currentText()
        if sheet_name:
            self._load_sheet_preview(sheet_name, header_row=None)

    def _on_header_row_changed(self, value: int) -> None:
        if self._is_updating_controls or not self._current_file_path:
            return
        sheet_name = self.worksheet_combo.currentText()
        if sheet_name:
            self._load_sheet_preview(sheet_name, header_row=value)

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
        self, worksheet_name: str, header_row: int | None
    ) -> bool:
        assert self._current_file_path is not None
        self._clear_banners()

        # If header_row is not explicitly overridden, check saved source in SQLite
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

        if restored_header and saved_source is not None:
            saved_mappings = self._db.get_column_mappings(saved_source.id)
            self.header_hint_label.setText(f"Saved Header Row ({preview.header_row})")
            self.header_hint_label.setVisible(True)
            if saved_mappings:
                self.saved_banner.setText(
                    f"Saved configuration found for '{worksheet_name}' "
                    f"({len(saved_mappings)} mapped fields, header row {saved_source.header_row}). "
                    "It will be restored automatically on the next screen."
                )
                self.saved_banner.setVisible(True)
        elif preview.detected_header_candidates:
            top = preview.detected_header_candidates[0]
            if top.row_number == preview.header_row:
                self.header_hint_label.setText(
                    f"Auto-detected Row {top.row_number}"
                )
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
        self.continue_button.setEnabled(len(preview.columns) > 0)
        return True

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
