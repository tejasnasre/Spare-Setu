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
    QFrame,
    QHBoxLayout,
    QHeaderView,
    QLabel,
    QMessageBox,
    QPushButton,
    QStackedWidget,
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
    ImportMode,
    InventorySourceRecord,
    MappingSuggestion,
    MappingValidationResult,
    NormalizedRowResult,
    SheetPreview,
)
from desktop.icons import make_svg_icon
from desktop.theme import apply_card_shadow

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
        self.resize(980, 580)
        self.setStyleSheet("QDialog { background-color: #f9fafb; }")
        self._build_ui(selections, rows)

    def _build_ui(
        self,
        selections: list[ColumnMappingSelection],
        rows: list[NormalizedRowResult],
    ) -> None:
        layout = QVBoxLayout(self)
        layout.setContentsMargins(20, 18, 20, 18)
        layout.setSpacing(12)

        total = len(rows)
        valid_count = sum(1 for r in rows if r.is_valid)
        invalid_count = total - valid_count
        warn_count = sum(1 for r in rows if r.is_valid and r.warnings)

        header_card = QFrame()
        header_card.setObjectName("Card")
        hc_layout = QHBoxLayout(header_card)
        hc_layout.setContentsMargins(16, 12, 16, 12)
        title = QLabel("Normalized Inventory Preview")
        title.setObjectName("SectionTitle")
        summary = QLabel(
            f"Total: {total}   ·   Valid: {valid_count}   ·   "
            f"Errors: {invalid_count}   ·   Warnings: {warn_count}"
        )
        summary.setObjectName("MutedText")
        hc_layout.addWidget(title)
        hc_layout.addStretch(1)
        hc_layout.addWidget(summary)
        layout.addWidget(header_card)

        mapped_fields = [
            sel.standard_field for sel in selections if sel.column_index is not None
        ]
        headers = (
            ["Excel Row", "Status"]
            + [STANDARD_FIELD_MAP[f].label for f in mapped_fields]
            + ["Validation Notes"]
        )

        table_card = QFrame()
        table_card.setObjectName("Card")
        tc_layout = QVBoxLayout(table_card)
        tc_layout.setContentsMargins(0, 0, 0, 0)

        table = QTableWidget(len(rows), len(headers))
        table.setHorizontalHeaderLabels(headers)
        table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        table.setAlternatingRowColors(True)
        table.verticalHeader().setVisible(False)

        for r_idx, row_res in enumerate(rows):
            table.setRowHeight(r_idx, 36)
            table.setItem(r_idx, 0, QTableWidgetItem(str(row_res.excel_row_number)))

            if not row_res.is_valid:
                status_text = "Error"
                status_color = QColor("#ef4445")
            elif row_res.warnings:
                status_text = "Warning"
                status_color = QColor("#a86b12")
            else:
                status_text = "Valid"
                status_color = QColor("#16865b")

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
        tc_layout.addWidget(table)
        layout.addWidget(table_card, 1)

        close_row = QHBoxLayout()
        close_row.addStretch(1)
        close_btn = QPushButton("Close")
        close_btn.setObjectName("PrimaryButton")
        close_btn.clicked.connect(self.accept)
        close_row.addWidget(close_btn)
        layout.addLayout(close_row)


class ColumnMappingWidget(QWidget):
    """Column Mapping view: pick mapping style & match Excel columns to standard fields."""

    back_requested = Signal()
    continue_to_matching_requested = Signal(object, list, str)
    mapping_saved = Signal(int, int)
    toast_requested = Signal(str)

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
        self._is_updating_style = False

        self._build_ui()

    def _build_ui(self) -> None:
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)

        self._view_stack = QStackedWidget()
        self._view_stack.setObjectName("MainArea")

        # Page 0: Empty state when navigated from sidebar before selecting a file
        empty_page = QWidget()
        empty_page.setObjectName("MainArea")
        empty_layout = QVBoxLayout(empty_page)
        empty_layout.setContentsMargins(28, 22, 28, 28)
        empty_card = QFrame()
        empty_card.setObjectName("Card")
        apply_card_shadow(empty_card)
        ec_layout = QVBoxLayout(empty_card)
        ec_layout.setContentsMargins(28, 36, 28, 36)
        ec_layout.setSpacing(10)
        ec_layout.setAlignment(Qt.AlignmentFlag.AlignCenter)
        ec_title = QLabel("No Excel workbook loaded")
        ec_title.setObjectName("SectionTitle")
        ec_title.setAlignment(Qt.AlignmentFlag.AlignCenter)
        ec_sub = QLabel(
            "Select an Excel workbook in Inventory sync first, then map its columns here."
        )
        ec_sub.setObjectName("MutedText")
        ec_sub.setAlignment(Qt.AlignmentFlag.AlignCenter)
        go_btn = QPushButton("Go to Inventory sync")
        go_btn.setObjectName("PrimaryButton")
        go_btn.setIcon(make_svg_icon("sync", "#000000", 14))
        go_btn.clicked.connect(self.back_requested.emit)
        ec_layout.addWidget(ec_title)
        ec_layout.addWidget(ec_sub)
        ec_layout.addSpacing(6)
        ec_layout.addWidget(go_btn, 0, Qt.AlignmentFlag.AlignCenter)
        empty_layout.addWidget(empty_card)
        empty_layout.addStretch(1)

        # Page 1: Full mapping workspace
        mapping_page = QWidget()
        mapping_page.setObjectName("MainArea")
        root = QVBoxLayout(mapping_page)
        root.setContentsMargins(28, 22, 28, 24)
        root.setSpacing(14)

        # Header
        header_row = QHBoxLayout()
        title_col = QVBoxLayout()
        title_col.setSpacing(4)
        title = QLabel("Column mapping")
        title.setObjectName("PageTitle")
        self.meta_label = QLabel("")
        self.meta_label.setObjectName("PageSubtitle")
        title_col.addWidget(title)
        title_col.addWidget(self.meta_label)
        header_row.addLayout(title_col, 1)

        self.mode_badge = QLabel("Auto-Suggested")
        self.mode_badge.setObjectName("InfoPill")
        self.reset_button = QPushButton("Reset to Auto-Suggestions")
        self.reset_button.setIcon(make_svg_icon("reset", "#171717", 14))
        self.reset_button.clicked.connect(self._on_reset_clicked)
        header_row.addWidget(self.mode_badge, 0, Qt.AlignmentFlag.AlignVCenter)
        header_row.addWidget(self.reset_button, 0, Qt.AlignmentFlag.AlignVCenter)
        root.addLayout(header_row)

        # Mapping Style & Sync Mode selector card (for initial link / stock updates)
        style_card = QFrame()
        style_card.setObjectName("Card")
        apply_card_shadow(style_card)
        style_layout = QHBoxLayout(style_card)
        style_layout.setContentsMargins(16, 10, 16, 10)
        style_layout.setSpacing(10)

        ms_lbl = QLabel("Mapping Style:")
        ms_lbl.setStyleSheet("font-weight: 700; color: #171717;")
        self.mapping_style_combo = QComboBox()
        self.mapping_style_combo.addItem("Auto-Detect & Suggest", userData="auto")
        self.mapping_style_combo.addItem("Manual Mapping (Start Blank)", userData="manual")
        self.mapping_style_combo.addItem("Reuse Saved Mapping", userData="template")
        self.mapping_style_combo.currentIndexChanged.connect(
            self._on_mapping_style_changed
        )

        self.template_source_combo = QComboBox()
        self.template_source_combo.setMinimumWidth(180)
        self.template_source_combo.setVisible(False)
        self.template_source_combo.currentIndexChanged.connect(
            self._on_template_source_changed
        )

        sm_lbl = QLabel("Sync Mode:")
        sm_lbl.setStyleSheet("font-weight: 700; color: #171717;")
        self.sync_mode_combo = QComboBox()
        self.sync_mode_combo.addItem("Initial Import", userData="initial_import")
        self.sync_mode_combo.addItem(
            "Stock Reconciliation", userData="stock_reconciliation"
        )

        style_layout.addWidget(ms_lbl)
        style_layout.addWidget(self.mapping_style_combo)
        style_layout.addWidget(self.template_source_combo)
        style_layout.addStretch(1)
        style_layout.addWidget(sm_lbl)
        style_layout.addWidget(self.sync_mode_combo)
        root.addWidget(style_card)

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

        # Mapping Table Card
        table_card = QFrame()
        table_card.setObjectName("Card")
        apply_card_shadow(table_card)
        tc_layout = QVBoxLayout(table_card)
        tc_layout.setContentsMargins(0, 0, 0, 0)
        tc_layout.setSpacing(0)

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
        tc_layout.addWidget(self.mapping_table)
        root.addWidget(table_card, 1)

        # Bottom action buttons
        footer = QHBoxLayout()
        footer.setSpacing(10)

        self.back_button = QPushButton("Back")
        self.back_button.setIcon(make_svg_icon("arrow_left", "#171717", 14))
        self.back_button.clicked.connect(self.back_requested.emit)

        self.preview_button = QPushButton("Preview Data")
        self.preview_button.setIcon(make_svg_icon("eye", "#171717", 14))
        self.preview_button.clicked.connect(self._on_preview_clicked)

        self.save_button = QPushButton("Save Mapping")
        self.save_button.setIcon(make_svg_icon("save", "#171717", 14))
        self.save_button.clicked.connect(self._on_save_clicked)

        self.continue_button = QPushButton("Continue to Product Matching")
        self.continue_button.setObjectName("PrimaryButton")
        self.continue_button.setIcon(make_svg_icon("arrow_right", "#000000", 14))
        self.continue_button.clicked.connect(self._on_continue_clicked)

        footer.addWidget(self.back_button)
        footer.addStretch(1)
        footer.addWidget(self.preview_button)
        footer.addWidget(self.save_button)
        footer.addWidget(self.continue_button)
        root.addLayout(footer)

        self._view_stack.addWidget(empty_page)
        self._view_stack.addWidget(mapping_page)
        self._view_stack.setCurrentIndex(0)
        outer.addWidget(self._view_stack)

    @property
    def has_loaded_sheet(self) -> bool:
        """Return True when a worksheet context is active."""
        return self._preview is not None

    def _init_table_rows(self) -> None:
        for row_idx, spec in enumerate(STANDARD_FIELDS):
            self.mapping_table.setRowHeight(row_idx, 46)

            field_cell = QWidget()
            field_layout = QHBoxLayout(field_cell)
            field_layout.setContentsMargins(12, 4, 8, 4)
            field_layout.setSpacing(8)
            lbl = QLabel(spec.label)
            lbl.setStyleSheet("font-weight: 600; color: #262626;")
            lbl.setToolTip(spec.description)
            badge = QLabel("Required" if spec.required else "Optional")
            badge.setObjectName("RequiredPill" if spec.required else "OptionalPill")
            field_layout.addWidget(lbl)
            field_layout.addWidget(badge)
            field_layout.addStretch(1)
            self.mapping_table.setCellWidget(row_idx, 0, field_cell)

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

            sample_lbl = QLabel("—")
            sample_lbl.setObjectName("MutedText")
            sample_wrap = QWidget()
            sample_layout = QHBoxLayout(sample_wrap)
            sample_layout.setContentsMargins(8, 4, 12, 4)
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
        self._view_stack.setCurrentIndex(1)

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

        self._refresh_template_sources()

        restored = False
        if saved_source is not None:
            saved_mappings = self._db.get_column_mappings(saved_source.id)
            if saved_mappings:
                self._apply_saved_mappings(preview.columns, saved_mappings)
                restored = True

        self._is_updating_style = True
        try:
            if restored:
                self.mapping_style_combo.setCurrentIndex(0)
                self.template_source_combo.setVisible(False)
                self.mode_badge.setText("Saved Mapping Loaded")
            else:
                self.mapping_style_combo.setCurrentIndex(0)
                self.template_source_combo.setVisible(False)
                self._apply_suggestions()
                self.mode_badge.setText("Auto-Suggested")
        finally:
            self._is_updating_style = False

        self._refresh_state()

    @property
    def selected_sync_mode(self) -> ImportMode:
        """Return currently chosen ImportMode ('initial_import' or 'stock_reconciliation')."""
        mode = self.sync_mode_combo.currentData()
        return mode if mode in ("initial_import", "stock_reconciliation") else "initial_import"

    def select_mapping_style(self, style_key: str) -> None:
        """Switch mapping style ('auto', 'manual', or 'template')."""
        idx = self.mapping_style_combo.findData(style_key)
        if idx >= 0:
            self.mapping_style_combo.setCurrentIndex(idx)

    def _refresh_template_sources(self) -> None:
        self._is_updating_style = True
        try:
            self.template_source_combo.clear()
            self.template_source_combo.addItem("Choose saved source...", userData=None)
            for src in self._db.list_recent_sources(limit=20):
                if self._saved_source is not None and src.id == self._saved_source.id:
                    continue
                self.template_source_combo.addItem(
                    f"{src.source_name} [{src.worksheet_name}]", userData=src.id
                )
        finally:
            self._is_updating_style = False

    def _apply_blank_manual_mapping(self) -> None:
        self._confirmed_fields.clear()
        self._is_populating = True
        try:
            for combo in self._combos.values():
                combo.setCurrentIndex(0)
        finally:
            self._is_populating = False

    def _on_mapping_style_changed(self, _index: int) -> None:
        if self._is_updating_style or self._preview is None:
            return
        style = self.mapping_style_combo.currentData()
        self.success_banner.setVisible(False)
        if style == "manual":
            self.template_source_combo.setVisible(False)
            self._apply_blank_manual_mapping()
            self.mode_badge.setText("Manual Mapping")
            self._refresh_state()
        elif style == "template":
            self._refresh_template_sources()
            self.template_source_combo.setVisible(True)
            if self.template_source_combo.count() > 1:
                self.template_source_combo.setCurrentIndex(1)
            else:
                self.mode_badge.setText("No Saved Template")
        else:
            self.template_source_combo.setVisible(False)
            self._apply_suggestions()
            self.mode_badge.setText("Auto-Suggested")
            self._refresh_state()

    def _on_template_source_changed(self, _index: int) -> None:
        if self._is_updating_style or self._preview is None:
            return
        src_id = self.template_source_combo.currentData()
        if src_id is None:
            return
        template_maps = self._db.get_column_mappings(int(src_id))
        self._apply_saved_mappings(self._preview.columns, template_maps)
        self.mode_badge.setText("Reused Template")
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
                status_lbl.setText(
                    "Conflict" if sel.column_index is not None else "Missing Required"
                )
                status_lbl.setStyleSheet("color: #ef4445; font-weight: 700;")
                confirm_btn.setVisible(False)
            elif sel.column_index is None:
                status_lbl.setText("Unmapped")
                status_lbl.setStyleSheet("color: #6b7280;")
                confirm_btn.setVisible(False)
            elif spec.key in validation.unconfirmed_fields:
                sug = self._suggestions.get(spec.key)
                status_lbl.setText("Needs Confirmation")
                status_lbl.setStyleSheet("color: #a86b12; font-weight: 700;")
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
                status_lbl.setStyleSheet("color: #16865b; font-weight: 700;")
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
        self._db.add_activity_log(
            activity="Column mapping saved",
            details=f"{Path(self._file_path).name} · {self._preview.worksheet_name}",
            records_label=f"{len(saved_records)} fields",
            status="success",
            source_id=source.id,
        )
        self.mode_badge.setText("Mapping Saved")
        self.success_banner.setText(
            f"Saved {len(saved_records)} column mapping(s) for "
            f"'{Path(self._file_path).name}' ({self._preview.worksheet_name})."
        )
        self.success_banner.setVisible(True)
        self.mapping_saved.emit(len(saved_records), len(self._preview.warnings))
        self.toast_requested.emit(
            f"Saved {len(saved_records)} column mappings for {self._preview.worksheet_name}"
        )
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

        invalid_count = sum(1 for r in rows if not r.is_valid)
        self._db.add_activity_log(
            activity="Data previewed",
            details=(
                f"{Path(self._file_path or '').name}: "
                f"{len(rows) - invalid_count} valid, {invalid_count} with errors"
            ),
            records_label=f"{len(rows)} rows",
            status="warning" if invalid_count > 0 else "success",
            source_id=self._saved_source.id if self._saved_source else None,
        )

        dlg = NormalizedPreviewDialog(self.current_selections(), rows, parent=self)
        dlg.exec()

    def _on_save_clicked(self) -> None:
        self.save_current_mapping()

    def _on_continue_clicked(self) -> None:
        result = self.save_current_mapping()
        if result is None:
            return
        source, saved_records = result
        self.continue_to_matching_requested.emit(
            source, saved_records, self.selected_sync_mode
        )
