"""Phase 2 PySide6 screen: Intelligent column mapping, validation, preview, and save."""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from PySide6.QtCore import Qt, Signal
from PySide6.QtGui import QColor
from PySide6.QtWidgets import (
    QComboBox,
    QDialog,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QMessageBox,
    QPushButton,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from core.data_mapper import (
    STANDARD_FIELD_MAP,
    STANDARD_FIELDS,
    normalize_rows,
    suggest_mappings,
    validate_mapping,
)
from core.excel_reader import ExcelReaderError, iter_data_rows
from database.local_db import LocalDatabase
from database.models import (
    ColumnInfo,
    ColumnMappingSelection,
    InventorySourceRecord,
    MappingSuggestion,
    MappingValidationResult,
    NormalizedRowResult,
    SheetPreview,
)

logger = logging.getLogger("databridge.ui.column_mapping")


class NormalizedPreviewDialog(QDialog):
    """Modal dialog displaying normalized mapped records and per-row validation."""

    def __init__(
        self,
        selections: list[ColumnMappingSelection],
        rows: list[NormalizedRowResult],
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self.setWindowTitle("Normalized Inventory Data Preview")
        self.resize(960, 560)
        self._build_ui(selections, rows)

    def _build_ui(
        self,
        selections: list[ColumnMappingSelection],
        rows: list[NormalizedRowResult],
    ) -> None:
        layout = QVBoxLayout(self)
        layout.setContentsMargins(18, 16, 18, 16)
        layout.setSpacing(12)

        total = len(rows)
        valid_count = sum(1 for r in rows if r.is_valid)
        invalid_count = total - valid_count
        warn_count = sum(1 for r in rows if r.is_valid and r.warnings)

        summary = QLabel(
            f"Total preview rows: {total}  |  Valid: {valid_count}  |  "
            f"Errors: {invalid_count}  |  Warnings: {warn_count}"
        )
        summary.setObjectName("PageSubtitle")
        layout.addWidget(summary)

        mapped_fields = [
            sel.standard_field for sel in selections if sel.column_index is not None
        ]
        headers = (
            ["Excel Row", "Status"]
            + [STANDARD_FIELD_MAP[f].label for f in mapped_fields]
            + ["Validation Notes"]
        )

        table = QTableWidget(len(rows), len(headers))
        table.setHorizontalHeaderLabels(headers)
        table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        table.setAlternatingRowColors(True)

        for r_idx, row_res in enumerate(rows):
            row_item = QTableWidgetItem(str(row_res.excel_row_number))
            table.setItem(r_idx, 0, row_item)

            if not row_res.is_valid:
                status_text = "Error"
                status_color = QColor("#B91C1C")
            elif row_res.warnings:
                status_text = "Warning"
                status_color = QColor("#B45309")
            else:
                status_text = "Valid"
                status_color = QColor("#15803D")

            status_item = QTableWidgetItem(status_text)
            status_item.setForeground(status_color)
            table.setItem(r_idx, 1, status_item)

            for c_offset, field_key in enumerate(mapped_fields):
                val: Any = row_res.data.get(field_key, "")
                display = "" if val is None else str(val)
                table.setItem(r_idx, 2 + c_offset, QTableWidgetItem(display))

            notes = "; ".join(row_res.errors + row_res.warnings)
            table.setItem(r_idx, 2 + len(mapped_fields), QTableWidgetItem(notes))

        table.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Interactive)
        table.horizontalHeader().setStretchLastSection(True)
        table.resizeColumnsToContents()
        layout.addWidget(table, 1)

        close_row = QHBoxLayout()
        close_row.addStretch(1)
        close_btn = QPushButton("Close")
        close_btn.clicked.connect(self.accept)
        close_row.addWidget(close_btn)
        layout.addLayout(close_row)


class ColumnMappingWidget(QWidget):
    """Screen 2: Map Excel columns to standard inventory fields with live validation."""

    back_requested = Signal()
    continue_to_matching_requested = Signal(object, list)

    def __init__(self, db: LocalDatabase, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._db = db
        self._file_path: str | None = None
        self._preview: SheetPreview | None = None
        self._saved_source: InventorySourceRecord | None = None
        self._suggestions: dict[str, MappingSuggestion] = {}
        self._confirmed_fields: set[str] = set()
        self._combos: dict[str, QComboBox] = {}
        self._status_labels: dict[str, QLabel] = {}
        self._confirm_buttons: dict[str, QPushButton] = {}
        self._sample_labels: dict[str, QLabel] = {}
        self._is_populating = False

        self._build_ui()

    def _build_ui(self) -> None:
        root = QVBoxLayout(self)
        root.setContentsMargins(24, 20, 24, 20)
        root.setSpacing(12)

        # Top header
        header_row = QHBoxLayout()
        title_col = QVBoxLayout()
        title = QLabel("Import Excel Inventory — Column Mapping")
        title.setObjectName("PageTitle")
        self.meta_label = QLabel("")
        self.meta_label.setObjectName("PageSubtitle")
        title_col.addWidget(title)
        title_col.addWidget(self.meta_label)
        header_row.addLayout(title_col, 1)

        self.mode_badge = QLabel("")
        self.mode_badge.setObjectName("InfoPill")
        self.reset_button = QPushButton("Reset to Auto-Suggestions")
        self.reset_button.clicked.connect(self._on_reset_clicked)
        header_row.addWidget(self.mode_badge)
        header_row.addWidget(self.reset_button)
        root.addLayout(header_row)

        # Validation & Feedback banners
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

        self.success_banner = QLabel()
        self.success_banner.setObjectName("SuccessBanner")
        self.success_banner.setWordWrap(True)
        self.success_banner.setVisible(False)
        root.addWidget(self.success_banner)

        # Mapping Table
        self.mapping_table = QTableWidget(len(STANDARD_FIELDS), 4)
        self.mapping_table.setHorizontalHeaderLabels(
            [
                "Standard Inventory Field",
                "Excel Column",
                "Mapping Status",
                "Sample Values",
            ]
        )
        self.mapping_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.mapping_table.setSelectionMode(QTableWidget.SelectionMode.NoSelection)
        self.mapping_table.verticalHeader().setVisible(False)
        self.mapping_table.horizontalHeader().setSectionResizeMode(
            0, QHeaderView.ResizeMode.ResizeToContents
        )
        self.mapping_table.horizontalHeader().setSectionResizeMode(
            1, QHeaderView.ResizeMode.Stretch
        )
        self.mapping_table.horizontalHeader().setSectionResizeMode(
            2, QHeaderView.ResizeMode.ResizeToContents
        )
        self.mapping_table.horizontalHeader().setSectionResizeMode(
            3, QHeaderView.ResizeMode.Stretch
        )
        self._init_table_rows()
        root.addWidget(self.mapping_table, 1)

        # Bottom action buttons
        footer = QHBoxLayout()
        footer.setSpacing(10)

        self.back_button = QPushButton("Back")
        self.back_button.clicked.connect(self.back_requested.emit)

        self.preview_button = QPushButton("Preview Data")
        self.preview_button.clicked.connect(self._on_preview_clicked)

        self.save_button = QPushButton("Save Mapping")
        self.save_button.clicked.connect(self._on_save_clicked)

        self.continue_button = QPushButton("Continue to Product Matching")
        self.continue_button.setObjectName("PrimaryButton")
        self.continue_button.clicked.connect(self._on_continue_clicked)

        footer.addWidget(self.back_button)
        footer.addStretch(1)
        footer.addWidget(self.preview_button)
        footer.addWidget(self.save_button)
        footer.addWidget(self.continue_button)
        root.addLayout(footer)

    def _init_table_rows(self) -> None:
        for row_idx, spec in enumerate(STANDARD_FIELDS):
            self.mapping_table.setRowHeight(row_idx, 46)

            # Col 0: Field Label + Required/Optional Badge
            field_cell = QWidget()
            field_layout = QHBoxLayout(field_cell)
            field_layout.setContentsMargins(8, 4, 8, 4)
            field_layout.setSpacing(8)
            lbl = QLabel(spec.label)
            lbl.setToolTip(spec.description)
            badge = QLabel("Required" if spec.required else "Optional")
            badge.setObjectName("RequiredPill" if spec.required else "OptionalPill")
            field_layout.addWidget(lbl)
            field_layout.addWidget(badge)
            field_layout.addStretch(1)
            self.mapping_table.setCellWidget(row_idx, 0, field_cell)

            # Col 1: Excel Column Dropdown
            combo = QComboBox()
            combo.setToolTip(spec.description)
            combo.currentIndexChanged.connect(
                lambda _idx, f_key=spec.key: self._on_dropdown_changed(f_key)
            )
            self._combos[spec.key] = combo
            combo_wrap = QWidget()
            combo_layout = QHBoxLayout(combo_wrap)
            combo_layout.setContentsMargins(6, 4, 6, 4)
            combo_layout.addWidget(combo)
            self.mapping_table.setCellWidget(row_idx, 1, combo_wrap)

            # Col 2: Status + Optional Confirm button
            status_wrap = QWidget()
            status_layout = QHBoxLayout(status_wrap)
            status_layout.setContentsMargins(6, 4, 6, 4)
            status_layout.setSpacing(6)
            status_lbl = QLabel("Unmapped")
            confirm_btn = QPushButton("Confirm")
            confirm_btn.setObjectName("ConfirmPillButton")
            confirm_btn.setVisible(False)
            confirm_btn.clicked.connect(
                lambda _checked=False, f_key=spec.key: self._on_confirm_clicked(f_key)
            )
            status_layout.addWidget(status_lbl)
            status_layout.addWidget(confirm_btn)
            status_layout.addStretch(1)
            self._status_labels[spec.key] = status_lbl
            self._confirm_buttons[spec.key] = confirm_btn
            self.mapping_table.setCellWidget(row_idx, 2, status_wrap)

            # Col 3: Sample preview values
            sample_lbl = QLabel("—")
            sample_lbl.setObjectName("MutedText")
            sample_wrap = QWidget()
            sample_layout = QHBoxLayout(sample_wrap)
            sample_layout.setContentsMargins(8, 4, 8, 4)
            sample_layout.addWidget(sample_lbl)
            self._sample_labels[spec.key] = sample_lbl
            self.mapping_table.setCellWidget(row_idx, 3, sample_wrap)

    def load_sheet_context(
        self,
        file_path: str,
        preview: SheetPreview,
        saved_source: InventorySourceRecord | None = None,
    ) -> None:
        """Populate dropdowns from SheetPreview and apply saved or auto-suggested mappings."""
        self._file_path = file_path
        self._preview = preview
        self._saved_source = saved_source
        self.success_banner.setVisible(False)

        wb_name = Path(file_path).name
        self.meta_label.setText(
            f"Workbook: {wb_name}  ·  Worksheet: {preview.worksheet_name}  ·  "
            f"Header Row: {preview.header_row}"
        )

        suggestions = suggest_mappings(preview.columns, preview.sample_rows)
        self._suggestions = {s.standard_field: s for s in suggestions}

        self._is_populating = True
        try:
            for spec in STANDARD_FIELDS:
                combo = self._combos[spec.key]
                combo.clear()
                combo.addItem("-- Unmapped --", userData=None)
                for col in preview.columns:
                    combo.addItem(col.display_name, userData=col.index)
        finally:
            self._is_populating = False

        restored = False
        if saved_source is not None:
            saved_mappings = self._db.get_column_mappings(saved_source.id)
            if saved_mappings:
                self._apply_saved_mappings(preview.columns, saved_mappings)
                restored = True

        if not restored:
            self._apply_suggestions()
            self.mode_badge.setText("Auto-Suggested")
        else:
            self.mode_badge.setText("Saved Mapping Loaded")

        self._refresh_state()

    def _apply_saved_mappings(
        self,
        columns: list[ColumnInfo],
        saved_mappings: list[Any],
    ) -> None:
        col_by_index = {c.index: c for c in columns}
        col_by_display = {c.display_name: c.index for c in columns}
        col_by_raw = {c.raw_name.lower(): c.index for c in columns if not c.is_blank}

        self._confirmed_fields.clear()
        self._is_populating = True
        try:
            for combo in self._combos.values():
                combo.setCurrentIndex(0)

            for rec in saved_mappings:
                if rec.standard_field not in self._combos:
                    continue
                target_idx: int | None = None
                if (
                    rec.column_index in col_by_index
                    and col_by_index[rec.column_index].display_name == rec.excel_column
                ):
                    target_idx = rec.column_index
                elif rec.excel_column in col_by_display:
                    target_idx = col_by_display[rec.excel_column]
                elif rec.excel_column.lower() in col_by_raw:
                    target_idx = col_by_raw[rec.excel_column.lower()]
                elif rec.column_index in col_by_index:
                    target_idx = rec.column_index

                if target_idx is not None:
                    combo = self._combos[rec.standard_field]
                    combo_pos = combo.findData(target_idx)
                    if combo_pos >= 0:
                        combo.setCurrentIndex(combo_pos)
                        self._confirmed_fields.add(rec.standard_field)
        finally:
            self._is_populating = False

    def _apply_suggestions(self) -> None:
        self._confirmed_fields.clear()
        self._is_populating = True
        try:
            for spec in STANDARD_FIELDS:
                combo = self._combos[spec.key]
                sug = self._suggestions[spec.key]
                if sug.suggested_column_index is not None:
                    pos = combo.findData(sug.suggested_column_index)
                    combo.setCurrentIndex(pos if pos >= 0 else 0)
                    if sug.status == "confident":
                        self._confirmed_fields.add(spec.key)
                else:
                    combo.setCurrentIndex(0)
        finally:
            self._is_populating = False

    def _on_reset_clicked(self) -> None:
        self.success_banner.setVisible(False)
        self._apply_suggestions()
        self.mode_badge.setText("Auto-Suggested")
        self._refresh_state()

    def _on_dropdown_changed(self, field_key: str) -> None:
        if self._is_populating:
            return
        self.success_banner.setVisible(False)
        if self._combos[field_key].currentData() is not None:
            self._confirmed_fields.add(field_key)
        else:
            self._confirmed_fields.discard(field_key)
        self._refresh_state()

    def _on_confirm_clicked(self, field_key: str) -> None:
        self.success_banner.setVisible(False)
        self._confirmed_fields.add(field_key)
        self._refresh_state()

    def set_field_mapping(
        self, field_key: str, column_index: int | None, *, confirm: bool = True
    ) -> None:
        """Programmatically select a column mapping for testing or automation."""
        combo = self._combos[field_key]
        pos = 0 if column_index is None else combo.findData(column_index)
        combo.setCurrentIndex(pos if pos >= 0 else 0)
        if confirm and column_index is not None:
            self._confirmed_fields.add(field_key)
        elif column_index is None:
            self._confirmed_fields.discard(field_key)
        self._refresh_state()

    def current_selections(self) -> list[ColumnMappingSelection]:
        """Collect current ColumnMappingSelection list from UI dropdowns."""
        if self._preview is None:
            return []
        col_by_index = {c.index: c for c in self._preview.columns}
        selections: list[ColumnMappingSelection] = []
        for spec in STANDARD_FIELDS:
            col_idx = self._combos[spec.key].currentData()
            excel_col = col_by_index[col_idx].display_name if col_idx is not None else ""
            selections.append(
                ColumnMappingSelection(
                    standard_field=spec.key,
                    column_index=col_idx,
                    excel_column=excel_col,
                    confirmed=(col_idx is None or spec.key in self._confirmed_fields),
                )
            )
        return selections

    def current_validation(self) -> MappingValidationResult:
        """Run validation on the active UI mapping selections."""
        if self._preview is None:
            return MappingValidationResult(is_valid=False, errors=["No sheet loaded."])
        return validate_mapping(self.current_selections(), self._preview.columns)

    def _sample_text_for_column(self, col_index: int | None) -> str:
        if col_index is None or self._preview is None:
            return "—"
        samples: list[str] = []
        for _r_num, row_vals in self._preview.sample_rows:
            if col_index < len(row_vals):
                val = row_vals[col_index]
                if val is not None and str(val).strip():
                    samples.append(str(val).strip())
            if len(samples) >= 3:
                break
        return " | ".join(samples) if samples else "(empty in preview)"

    def _refresh_state(self) -> None:
        if self._preview is None:
            return
        selections = self.current_selections()
        validation = validate_mapping(selections, self._preview.columns)
        sel_map = {s.standard_field: s for s in selections}

        for spec in STANDARD_FIELDS:
            sel = sel_map[spec.key]
            status_lbl = self._status_labels[spec.key]
            confirm_btn = self._confirm_buttons[spec.key]
            sample_lbl = self._sample_labels[spec.key]

            sample_lbl.setText(self._sample_text_for_column(sel.column_index))

            if spec.key in validation.field_errors:
                status_lbl.setText("Conflict / Missing" if sel.column_index is not None else "Missing Required")
                status_lbl.setStyleSheet("color: #B91C1C; font-weight: 600;")
                confirm_btn.setVisible(False)
            elif sel.column_index is None:
                status_lbl.setText("Unmapped")
                status_lbl.setStyleSheet("color: #6B7280;")
                confirm_btn.setVisible(False)
            elif spec.key in validation.unconfirmed_fields:
                sug = self._suggestions.get(spec.key)
                status_lbl.setText("Needs Confirmation")
                status_lbl.setStyleSheet("color: #B45309; font-weight: 600;")
                if sug and sug.reason:
                    status_lbl.setToolTip(sug.reason)
                confirm_btn.setVisible(True)
            else:
                sug = self._suggestions.get(spec.key)
                if (
                    sug is not None
                    and sug.suggested_column_index == sel.column_index
                    and sug.status == "confident"
                ):
                    status_lbl.setText("Auto-matched")
                else:
                    status_lbl.setText("Confirmed")
                status_lbl.setStyleSheet("color: #15803D; font-weight: 600;")
                confirm_btn.setVisible(False)

        if validation.errors:
            self.error_banner.setText(" • ".join(validation.errors))
            self.error_banner.setVisible(True)
        else:
            self.error_banner.setVisible(False)

        if validation.warnings:
            self.warning_banner.setText(" • ".join(validation.warnings))
            self.warning_banner.setVisible(True)
        else:
            self.warning_banner.setVisible(False)

    def _ensure_valid_or_warn(self) -> MappingValidationResult | None:
        validation = self.current_validation()
        if not validation.is_valid:
            msg_parts = validation.errors + validation.warnings
            QMessageBox.warning(
                self,
                "Complete Column Mapping",
                "\n".join(msg_parts),
            )
            return None
        return validation

    def save_current_mapping(self) -> tuple[InventorySourceRecord, list[Any]] | None:
        """Validate and persist current mapping to SQLite."""
        if self._file_path is None or self._preview is None:
            return None
        validation = self._ensure_valid_or_warn()
        if validation is None:
            return None

        selections = self.current_selections()
        mapping_tuples = [
            (sel.standard_field, sel.excel_column, sel.column_index)
            for sel in selections
            if sel.column_index is not None
        ]
        source_name = Path(self._file_path).stem
        source = self._db.save_source_with_mappings(
            source_name=source_name,
            file_path=self._file_path,
            worksheet_name=self._preview.worksheet_name,
            header_row=self._preview.header_row,
            mappings=mapping_tuples,
        )
        self._saved_source = source
        saved_records = self._db.get_column_mappings(source.id)
        self.mode_badge.setText("Mapping Saved")
        self.success_banner.setText(
            f"Saved {len(saved_records)} column mapping(s) for "
            f"'{Path(self._file_path).name}' ({self._preview.worksheet_name})."
        )
        self.success_banner.setVisible(True)
        return (source, saved_records)

    def build_preview_rows(self, max_rows: int = 100) -> list[NormalizedRowResult]:
        """Compute normalized preview rows for the current workbook and mapping."""
        if self._file_path is None or self._preview is None:
            return []
        selections = self.current_selections()
        rows_iter = iter_data_rows(
            self._file_path,
            self._preview.worksheet_name,
            self._preview.header_row,
            column_count=len(self._preview.columns),
            max_rows=max_rows,
        )
        return normalize_rows(rows_iter, selections)

    def _on_preview_clicked(self) -> None:
        validation = self.current_validation()
        if validation.errors:
            QMessageBox.warning(
                self,
                "Fix Mapping Errors",
                "Resolve mapping errors before previewing data:\n\n"
                + "\n".join(validation.errors),
            )
            return
        try:
            rows = self.build_preview_rows(max_rows=100)
        except ExcelReaderError as exc:
            QMessageBox.critical(self, "Excel Read Error", str(exc))
            return

        dlg = NormalizedPreviewDialog(self.current_selections(), rows, parent=self)
        dlg.exec()

    def _on_save_clicked(self) -> None:
        self.save_current_mapping()

    def _on_continue_clicked(self) -> None:
        result = self.save_current_mapping()
        if result is None:
            return
        source, saved_records = result
        self.continue_to_matching_requested.emit(source, saved_records)
