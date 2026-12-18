"""Main application window and Phase 1-2 navigation flow for DataBridge."""

from __future__ import annotations

from PySide6.QtCore import Signal
from PySide6.QtWidgets import (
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

APP_STYLESHEET = """
QMainWindow, QWidget {
    background-color: #F8FAFC;
    color: #0F172A;
    font-family: "Segoe UI", Arial, sans-serif;
    font-size: 13px;
}
#PageTitle {
    font-size: 20px;
    font-weight: 700;
    color: #0F172A;
}
#PageSubtitle {
    font-size: 13px;
    color: #475569;
}
#MutedText {
    color: #64748B;
}
QLineEdit, QComboBox, QSpinBox {
    background-color: #FFFFFF;
    border: 1px solid #CBD5E1;
    border-radius: 6px;
    padding: 5px 10px;
    min-height: 24px;
}
QLineEdit:focus, QComboBox:focus, QSpinBox:focus {
    border-color: #2563EB;
}
QPushButton {
    background-color: #FFFFFF;
    border: 1px solid #CBD5E1;
    border-radius: 6px;
    padding: 7px 14px;
    font-weight: 600;
}
QPushButton:hover {
    background-color: #F1F5F9;
}
QPushButton:disabled {
    color: #94A3B8;
    background-color: #F1F5F9;
}
#PrimaryButton {
    background-color: #2563EB;
    color: #FFFFFF;
    border: 1px solid #1D4ED8;
}
#PrimaryButton:hover {
    background-color: #1D4ED8;
}
#PrimaryButton:disabled {
    background-color: #93C5FD;
    border-color: #93C5FD;
    color: #FFFFFF;
}
#ConfirmPillButton {
    background-color: #FEF3C7;
    color: #92400E;
    border: 1px solid #F59E0B;
    padding: 3px 10px;
    font-size: 12px;
}
#ConfirmPillButton:hover {
    background-color: #FDE68A;
}
#RequiredPill {
    background-color: #FEE2E2;
    color: #991B1B;
    border-radius: 4px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 700;
}
#OptionalPill {
    background-color: #E2E8F0;
    color: #475569;
    border-radius: 4px;
    padding: 2px 7px;
    font-size: 11px;
    font-weight: 600;
}
#InfoPill {
    background-color: #DBEAFE;
    color: #1E40AF;
    border-radius: 6px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
}
#ErrorBanner {
    background-color: #FEF2F2;
    color: #991B1B;
    border: 1px solid #FECACA;
    border-radius: 6px;
    padding: 9px 12px;
    font-weight: 600;
}
#WarningBanner {
    background-color: #FFFBEB;
    color: #92400E;
    border: 1px solid #FDE68A;
    border-radius: 6px;
    padding: 9px 12px;
}
#SuccessBanner {
    background-color: #F0FDF4;
    color: #166534;
    border: 1px solid #BBF7D0;
    border-radius: 6px;
    padding: 9px 12px;
    font-weight: 600;
}
QTableWidget {
    background-color: #FFFFFF;
    border: 1px solid #CBD5E1;
    border-radius: 6px;
    gridline-color: #E2E8F0;
}
QHeaderView::section {
    background-color: #F1F5F9;
    color: #334155;
    font-weight: 700;
    padding: 7px 8px;
    border: none;
    border-bottom: 1px solid #CBD5E1;
    border-right: 1px solid #E2E8F0;
}
"""


class Phase3PlaceholderWidget(QWidget):
    """Milestone summary shown after Phase 2 mapping is saved."""

    back_to_mapping_requested = Signal()
    import_another_requested = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(24, 24, 24, 24)
        layout.setSpacing(14)

        title = QLabel("Mapping Saved — Ready for Phase 3 (Product Matching)")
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

        self.summary_table = QTableWidget(0, 3)
        self.summary_table.setHorizontalHeaderLabels(
            ["Standard Field", "Mapped Excel Column", "Column Index"]
        )
        self.summary_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.summary_table.horizontalHeader().setStretchLastSection(True)

        actions = QHBoxLayout()
        back_btn = QPushButton("Back to Column Mapping")
        back_btn.clicked.connect(self.back_to_mapping_requested.emit)
        another_btn = QPushButton("Import Another Workbook")
        another_btn.setObjectName("PrimaryButton")
        another_btn.clicked.connect(self.import_another_requested.emit)
        actions.addWidget(back_btn)
        actions.addStretch(1)
        actions.addWidget(another_btn)

        layout.addWidget(title)
        layout.addWidget(self.subtitle)
        layout.addWidget(info_banner)
        layout.addWidget(self.summary_table, 1)
        layout.addLayout(actions)

    def set_summary(
        self,
        source: InventorySourceRecord,
        mappings: list[SourceColumnMappingRecord],
    ) -> None:
        self.subtitle.setText(
            f"Source #{source.id}: {source.source_name} · Worksheet '{source.worksheet_name}' · "
            f"Header Row {source.header_row}\nPath: {source.file_path}"
        )
        self.summary_table.setRowCount(len(mappings))
        for r_idx, rec in enumerate(mappings):
            spec = STANDARD_FIELD_MAP.get(rec.standard_field)
            label = spec.label if spec else rec.standard_field
            self.summary_table.setItem(r_idx, 0, QTableWidgetItem(label))
            self.summary_table.setItem(r_idx, 1, QTableWidgetItem(rec.excel_column))
            self.summary_table.setItem(
                r_idx, 2, QTableWidgetItem(str(rec.column_index))
            )
        self.summary_table.resizeColumnsToContents()


class MainWindow(QMainWindow):
    """Top-level desktop window orchestrating DataBridge screens."""

    def __init__(self, db: LocalDatabase, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._db = db
        self.setWindowTitle(f"{APP_NAME} v{APP_VERSION}")
        self.resize(1120, 720)
        self.setStyleSheet(APP_STYLESHEET)

        self.stack = QStackedWidget()
        self.import_screen = ExcelImportWidget(self._db)
        self.mapping_screen = ColumnMappingWidget(self._db)
        self.phase3_screen = Phase3PlaceholderWidget()

        self.stack.addWidget(self.import_screen)
        self.stack.addWidget(self.mapping_screen)
        self.stack.addWidget(self.phase3_screen)
        self.setCentralWidget(self.stack)

        self.import_screen.continue_requested.connect(self._go_to_mapping)
        self.mapping_screen.back_requested.connect(self._go_to_import)
        self.mapping_screen.continue_to_matching_requested.connect(self._go_to_phase3)
        self.phase3_screen.back_to_mapping_requested.connect(
            lambda: self.stack.setCurrentWidget(self.mapping_screen)
        )
        self.phase3_screen.import_another_requested.connect(self._go_to_import)

        self.statusBar().showMessage("Ready — Select an Excel workbook to begin.")

    def _go_to_mapping(
        self,
        file_path: str,
        preview: SheetPreview,
        saved_source: InventorySourceRecord | None,
    ) -> None:
        self.mapping_screen.load_sheet_context(file_path, preview, saved_source)
        self.stack.setCurrentWidget(self.mapping_screen)
        self.statusBar().showMessage(
            f"Mapping columns for '{preview.worksheet_name}' (Header row {preview.header_row})."
        )

    def _go_to_import(self) -> None:
        self.import_screen.refresh_recent_sources()
        self.stack.setCurrentWidget(self.import_screen)
        self.statusBar().showMessage("Select an Excel workbook and worksheet.")

    def _go_to_phase3(
        self,
        source: InventorySourceRecord,
        mappings: list[SourceColumnMappingRecord],
    ) -> None:
        self.import_screen.refresh_recent_sources()
        self.phase3_screen.set_summary(source, mappings)
        self.stack.setCurrentWidget(self.phase3_screen)
        self.statusBar().showMessage(
            f"Saved {len(mappings)} mappings for '{source.worksheet_name}'."
        )
