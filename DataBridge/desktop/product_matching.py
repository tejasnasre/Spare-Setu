"""Phase 3 PySide6 screen: Product matching, part-00001 ID assignment, and API sync preview."""

from __future__ import annotations

import json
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
    QTextEdit,
    QVBoxLayout,
    QWidget,
)

from core.data_mapper import normalize_rows
from core.excel_reader import ExcelReaderError, iter_data_rows
from core.product_id_generator import ProductIdGenerator
from core.product_matcher import ProductMatcher
from database.local_db import LocalDatabase
from database.models import (
    ColumnMappingSelection,
    ImportMode,
    InventorySourceRecord,
    MatchSummary,
    ProductMatchResult,
    SheetPreview,
)
from desktop.icons import make_svg_icon
from desktop.theme import apply_card_shadow
from services.auth_service import ShopMembership

logger = logging.getLogger("databridge.ui.product_matching")


def _to_spare_setu_item_payload(res: ProductMatchResult) -> dict[str, Any]:
    """Build a sample Spare Setu inventory_item payload matching API_ENDPOINTS.md."""
    d = res.normalized_data
    qty = d.get("quantity")
    selling = d.get("selling_price")
    payload: dict[str, Any] = {
        "title": str(d.get("product_name", ""))[:200],
        "quantity": int(round(float(qty))) if qty is not None else 0,
        "condition": d.get("condition") or "new",
        "unit": d.get("unit") or "piece",
        "source": "manual",
    }
    if d.get("sku"):
        payload["rawPartNumber"] = str(d["sku"])[:80]
    if d.get("brand"):
        payload["brandText"] = str(d["brand"])[:80]
    if d.get("description"):
        payload["description"] = str(d["description"])[:2000]
    if selling is not None:
        payload["unitPricePaise"] = int(round(float(selling) * 100))
    if d.get("gst_rate") is not None:
        payload["gstRatePercent"] = float(d["gst_rate"])
    if d.get("hsn_code"):
        payload["hsnCode"] = str(d["hsn_code"])
    if d.get("warehouse"):
        payload["storeLocation"] = str(d["warehouse"])[:60]
    return payload


class SyncPreviewDialog(QDialog):
    """Dry-run summary of Spare Setu API calls that will run once API wiring is enabled."""

    def __init__(
        self,
        shop: ShopMembership,
        results: list[ProductMatchResult],
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self.setWindowTitle("Spare Setu Backend Sync Preview (Dry Run)")
        self.resize(820, 520)
        self.setStyleSheet("QDialog { background-color: #eef1f5; }")

        layout = QVBoxLayout(self)
        layout.setContentsMargins(20, 18, 20, 18)
        layout.setSpacing(12)

        create_rows = [r for r in results if r.sync_action == "create"]
        update_rows = [r for r in results if r.sync_action == "update"]
        confirm_rows = [r for r in results if r.sync_action == "confirm"]
        skip_rows = [r for r in results if r.sync_action in ("skip", "error")]

        notice = QLabel(
            f"Dry-run preview for {shop.name} ({shop.organization_id}) · Role: {shop.role}. "
            "Live HTTP requests are paused until DataBridge/API_ENDPOINTS.md is approved."
        )
        notice.setObjectName("WarningBanner")
        notice.setWordWrap(True)
        layout.addWidget(notice)

        summary_card = QFrame()
        summary_card.setObjectName("Card")
        sc_layout = QHBoxLayout(summary_card)
        sc_layout.setContentsMargins(16, 12, 16, 12)
        sc_layout.addWidget(
            QLabel(
                f"POST /v1/inventory: {len(create_rows)}   ·   "
                f"PATCH /v1/inventory/:id: {len(update_rows)}   ·   "
                f"POST /v1/inventory/confirm: {len(confirm_rows)}   ·   "
                f"Skipped/Errors: {len(skip_rows)}"
            )
        )
        layout.addWidget(summary_card)

        sample_payloads = [
            {
                "internal_product_id": r.assigned_internal_id or "(pending part-xxxxx)",
                "endpoint": (
                    "POST /v1/inventory"
                    if r.sync_action == "create"
                    else f"PATCH /v1/inventory/{r.matched_product.remote_item_id or ':id'}"
                    if r.matched_product is not None
                    else "POST /v1/inventory/confirm"
                ),
                "headers": {"X-Organization-Id": shop.organization_id},
                "body": _to_spare_setu_item_payload(r),
            }
            for r in (create_rows + update_rows)[:5]
        ]

        preview_card = QFrame()
        preview_card.setObjectName("Card")
        pc_layout = QVBoxLayout(preview_card)
        pc_layout.setContentsMargins(14, 12, 14, 12)
        pc_layout.setSpacing(6)
        pc_layout.addWidget(QLabel("Sample Request Payloads (first 5 items):"))
        editor = QTextEdit()
        editor.setReadOnly(True)
        editor.setPlainText(json.dumps(sample_payloads, indent=2, ensure_ascii=False))
        pc_layout.addWidget(editor, 1)
        layout.addWidget(preview_card, 1)

        btn_row = QHBoxLayout()
        btn_row.addStretch(1)
        close_btn = QPushButton("Close")
        close_btn.setObjectName("PrimaryButton")
        close_btn.clicked.connect(self.accept)
        btn_row.addWidget(close_btn)
        layout.addLayout(btn_row)


class ProductMatchingWidget(QWidget):
    """Phase 3 screen: review matched/new/uncertain products and assign part-00001 IDs."""

    back_to_mapping_requested = Signal()
    go_to_import_requested = Signal()
    identity_saved = Signal(int, int)
    toast_requested = Signal(str)

    def __init__(self, db: LocalDatabase, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._db = db
        self._matcher = ProductMatcher(db)
        self._id_gen = ProductIdGenerator(db)
        self._active_shop: ShopMembership | None = None
        self._source: InventorySourceRecord | None = None
        self._preview: SheetPreview | None = None
        self._selections: list[ColumnMappingSelection] = []
        self._import_mode: ImportMode = "initial_import"
        self._results: list[ProductMatchResult] = []
        self._summary: MatchSummary | None = None
        self._status_filter: str = "all"

        self._build_ui()

    def _build_ui(self) -> None:
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)

        self._view_stack = QStackedWidget()
        self._view_stack.setObjectName("MainArea")

        # Page 0: Empty state
        empty_page = QWidget()
        empty_page.setObjectName("MainArea")
        empty_layout = QVBoxLayout(empty_page)
        empty_layout.setContentsMargins(24, 20, 24, 24)
        empty_card = QFrame()
        empty_card.setObjectName("Card")
        apply_card_shadow(empty_card)
        ec_layout = QVBoxLayout(empty_card)
        ec_layout.setContentsMargins(28, 36, 28, 36)
        ec_layout.setSpacing(10)
        ec_layout.setAlignment(Qt.AlignmentFlag.AlignCenter)
        ec_title = QLabel("No mapped sheet ready for product matching")
        ec_title.setObjectName("SectionTitle")
        ec_sub = QLabel(
            "Select an Excel workbook in Inventory sync and complete Column mapping first."
        )
        ec_sub.setObjectName("MutedText")
        go_btn = QPushButton("Go to Inventory sync")
        go_btn.setObjectName("PrimaryButton")
        go_btn.setIcon(make_svg_icon("sync", "#000000", 14))
        go_btn.clicked.connect(self.go_to_import_requested.emit)
        ec_layout.addWidget(ec_title, 0, Qt.AlignmentFlag.AlignCenter)
        ec_layout.addWidget(ec_sub, 0, Qt.AlignmentFlag.AlignCenter)
        ec_layout.addSpacing(6)
        ec_layout.addWidget(go_btn, 0, Qt.AlignmentFlag.AlignCenter)
        empty_layout.addWidget(empty_card)
        empty_layout.addStretch(1)

        # Page 1: Matching Workspace
        work_page = QWidget()
        work_page.setObjectName("MainArea")
        root = QVBoxLayout(work_page)
        root.setContentsMargins(24, 20, 24, 20)
        root.setSpacing(12)

        # Header
        header_row = QHBoxLayout()
        title_col = QVBoxLayout()
        title_col.setSpacing(4)
        title = QLabel("Product matching & sync preview")
        title.setObjectName("PageTitle")
        self.meta_label = QLabel("")
        self.meta_label.setObjectName("PageSubtitle")
        title_col.addWidget(title)
        title_col.addWidget(self.meta_label)

        mode_lbl = QLabel("Mode:")
        mode_lbl.setObjectName("MutedText")
        self.mode_combo = QComboBox()
        self.mode_combo.addItem("Initial Import", userData="initial_import")
        self.mode_combo.addItem("Stock Reconciliation", userData="stock_reconciliation")
        self.mode_combo.currentIndexChanged.connect(self._on_mode_changed)

        self.shop_badge = QLabel("No shop")
        self.shop_badge.setObjectName("InfoPill")

        header_row.addLayout(title_col, 1)
        header_row.addWidget(mode_lbl, 0, Qt.AlignmentFlag.AlignVCenter)
        header_row.addWidget(self.mode_combo, 0, Qt.AlignmentFlag.AlignVCenter)
        header_row.addWidget(self.shop_badge, 0, Qt.AlignmentFlag.AlignVCenter)
        root.addLayout(header_row)

        # Summary strip card
        strip_card = QFrame()
        strip_card.setObjectName("Card")
        apply_card_shadow(strip_card)
        strip_layout = QHBoxLayout(strip_card)
        strip_layout.setContentsMargins(16, 10, 16, 10)
        strip_layout.setSpacing(16)
        self.summary_strip_label = QLabel("0 rows")
        self.summary_strip_label.setStyleSheet("font-weight: 600; color: #171717;")
        strip_layout.addWidget(self.summary_strip_label, 1)

        # Filter pills
        self.filter_buttons: dict[str, QPushButton] = {}
        for key, label in [
            ("all", "All"),
            ("new", "New"),
            ("matched", "Existing"),
            ("uncertain", "Needs Confirmation"),
            ("invalid", "Errors"),
        ]:
            btn = QPushButton(label)
            btn.setObjectName("FilterPill")
            btn.setProperty("selected", key == "all")
            btn.clicked.connect(lambda _c=False, k=key: self.set_filter(k))
            self.filter_buttons[key] = btn
            strip_layout.addWidget(btn)
        root.addWidget(strip_card)

        # Missing / Warning / Success banners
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

        # Matching table card
        table_card = QFrame()
        table_card.setObjectName("Card")
        apply_card_shadow(table_card)
        tc_layout = QVBoxLayout(table_card)
        tc_layout.setContentsMargins(0, 0, 0, 0)

        self.match_table = QTableWidget(0, 9)
        self.match_table.setHorizontalHeaderLabels(
            [
                "Row",
                "Internal ID",
                "SKU",
                "Product Name",
                "Qty",
                "Price",
                "Match Status",
                "Sync Action",
                "Resolve",
            ]
        )
        self.match_table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
        self.match_table.setSelectionMode(QTableWidget.SelectionMode.NoSelection)
        self.match_table.verticalHeader().setVisible(False)
        self.match_table.horizontalHeader().setSectionResizeMode(
            0, QHeaderView.ResizeMode.ResizeToContents
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            1, QHeaderView.ResizeMode.ResizeToContents
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            2, QHeaderView.ResizeMode.ResizeToContents
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            3, QHeaderView.ResizeMode.Stretch
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            4, QHeaderView.ResizeMode.ResizeToContents
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            5, QHeaderView.ResizeMode.ResizeToContents
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            6, QHeaderView.ResizeMode.ResizeToContents
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            7, QHeaderView.ResizeMode.ResizeToContents
        )
        self.match_table.horizontalHeader().setSectionResizeMode(
            8, QHeaderView.ResizeMode.ResizeToContents
        )
        tc_layout.addWidget(self.match_table)
        root.addWidget(table_card, 1)

        # Footer action bar
        footer = QHBoxLayout()
        footer.setSpacing(10)

        self.back_button = QPushButton("Back to Column Mapping")
        self.back_button.setIcon(make_svg_icon("arrow_left", "#171717", 14))
        self.back_button.clicked.connect(self.back_to_mapping_requested.emit)

        self.assign_ids_button = QPushButton("Assign Part IDs && Save Identity")
        self.assign_ids_button.setIcon(make_svg_icon("save", "#171717", 14))
        self.assign_ids_button.clicked.connect(self.assign_and_save_identities)

        self.sync_preview_button = QPushButton("Preview Backend Sync")
        self.sync_preview_button.setObjectName("PrimaryButton")
        self.sync_preview_button.setIcon(make_svg_icon("cloud", "#000000", 14))
        self.sync_preview_button.clicked.connect(self._on_sync_preview_clicked)

        footer.addWidget(self.back_button)
        footer.addStretch(1)
        footer.addWidget(self.assign_ids_button)
        footer.addWidget(self.sync_preview_button)
        root.addLayout(footer)

        self._view_stack.addWidget(empty_page)
        self._view_stack.addWidget(work_page)
        self._view_stack.setCurrentIndex(0)
        outer.addWidget(self._view_stack)

    @property
    def has_context(self) -> bool:
        return self._source is not None and self._preview is not None

    def set_active_shop(self, shop: ShopMembership | None) -> None:
        """Update the active shop context and re-run matching if a sheet is open."""
        self._active_shop = shop
        if shop is not None:
            self.shop_badge.setText(f"{shop.name} · {shop.role}")
        else:
            self.shop_badge.setText("No shop")
        if self.has_context:
            self.run_matching()

    def load_matching_context(
        self,
        *,
        source: InventorySourceRecord,
        preview: SheetPreview,
        selections: list[ColumnMappingSelection],
        active_shop: ShopMembership,
    ) -> None:
        """Load mapped workbook rows and run company-scoped product matching."""
        self._source = source
        self._preview = preview
        self._selections = selections
        self._active_shop = active_shop
        self.success_banner.setVisible(False)
        self.shop_badge.setText(f"{active_shop.name} · {active_shop.role}")
        self.meta_label.setText(
            f"Workbook: {Path(source.file_path).name}  ·  Worksheet: {source.worksheet_name}  ·  "
            f"Header Row: {source.header_row}"
        )
        self._view_stack.setCurrentIndex(1)
        self.run_matching()

    def _on_mode_changed(self, _index: int) -> None:
        mode = self.mode_combo.currentData()
        if mode in ("initial_import", "stock_reconciliation"):
            self._import_mode = mode
            if self.has_context:
                self.run_matching()

    def run_matching(self) -> bool:
        """Stream rows from Excel, normalize, and run ProductMatcher."""
        if self._source is None or self._preview is None or self._active_shop is None:
            return False
        try:
            rows_iter = iter_data_rows(
                self._source.file_path,
                self._source.worksheet_name,
                self._source.header_row,
                column_count=len(self._preview.columns),
            )
            normalized = normalize_rows(rows_iter, self._selections)
        except ExcelReaderError as exc:
            QMessageBox.critical(self, "Excel Read Error", str(exc))
            return False

        self._results, self._summary = self._matcher.match_rows(
            company_id=self._active_shop.organization_id,
            source_id=self._source.id,
            normalized_rows=normalized,
            import_mode=self._import_mode,
        )
        self._refresh_table_and_summary()
        return True

    def set_filter(self, filter_key: str) -> None:
        """Filter the matching table by status pill."""
        self._status_filter = filter_key
        for key, btn in self.filter_buttons.items():
            btn.setProperty("selected", key == filter_key)
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        self._refresh_table_and_summary()

    def _refresh_table_and_summary(self) -> None:
        if self._summary is None:
            return
        self._summary = self._matcher.summarize(
            self._results,
            duplicate_row_count=self._summary.duplicate_row_count,
            missing_from_excel=self._summary.missing_from_excel,
        )
        s = self._summary
        self.summary_strip_label.setText(
            f"Total: {s.total_rows}  ·  Valid: {s.valid_rows}  ·  "
            f"New: {s.new_count}  ·  Existing: {s.existing_count}  ·  "
            f"Needs Confirmation: {s.uncertain_count}  ·  Errors: {s.invalid_count}  ·  "
            f"Duplicates: {s.duplicate_row_count}"
        )

        warnings: list[str] = []
        if s.uncertain_count > 0:
            warnings.append(
                f"{s.uncertain_count} row(s) have uncertain product matches — confirm before saving."
            )
        if s.missing_from_excel:
            names = ", ".join(p.product_name for p in s.missing_from_excel[:4])
            extra = (
                f" (+{len(s.missing_from_excel) - 4} more)"
                if len(s.missing_from_excel) > 4
                else ""
            )
            warnings.append(
                f"{len(s.missing_from_excel)} previously synced item(s) not present in this Excel file "
                f"({names}{extra}) — flagged for review, never auto-deleted."
            )
        if warnings:
            self.warning_banner.setText(" • ".join(warnings))
            self.warning_banner.setVisible(True)
        else:
            self.warning_banner.setVisible(False)

        filtered = [
            r
            for r in self._results
            if self._status_filter == "all" or r.status == self._status_filter
        ]
        self.match_table.clearContents()
        self.match_table.setRowCount(len(filtered))

        for row_idx, res in enumerate(filtered):
            self.match_table.setRowHeight(row_idx, 42)
            d = res.normalized_data
            id_text = (
                res.assigned_internal_id
                if res.assigned_internal_id
                else ("(New part ID)" if res.status == "new" else "—")
            )
            sku_text = str(d.get("sku", "") or "—")
            name_text = str(d.get("product_name", "") or "—")
            qty_val = d.get("quantity")
            qty_text = "—" if qty_val is None else str(qty_val)
            price_val = d.get("selling_price")
            price_text = "—" if price_val is None else f"₹ {price_val:,.2f}"

            self.match_table.setItem(row_idx, 0, QTableWidgetItem(str(res.excel_row_number)))
            self.match_table.setItem(row_idx, 1, QTableWidgetItem(id_text))
            self.match_table.setItem(row_idx, 2, QTableWidgetItem(sku_text))
            self.match_table.setItem(row_idx, 3, QTableWidgetItem(name_text))
            self.match_table.setItem(row_idx, 4, QTableWidgetItem(qty_text))
            self.match_table.setItem(row_idx, 5, QTableWidgetItem(price_text))

            status_map = {
                "matched": ("Existing", "#16865b"),
                "new": ("New", "#b45309"),
                "uncertain": ("Confirm Match", "#b45309"),
                "invalid": ("Error", "#dc2626"),
                "skipped": ("Skipped", "#4b5563"),
            }
            st_text, st_color = status_map.get(res.status, (res.status, "#262626"))
            st_item = QTableWidgetItem(st_text)
            st_item.setForeground(QColor(st_color))
            st_item.setToolTip(res.match_reason)
            self.match_table.setItem(row_idx, 6, st_item)

            action_labels = {
                "create": "POST /v1/inventory",
                "update": "PATCH /v1/inventory/:id",
                "confirm": "POST /confirm",
                "skip": "Skip",
                "error": "; ".join(res.validation_errors) or "Invalid",
            }
            self.match_table.setItem(
                row_idx,
                7,
                QTableWidgetItem(action_labels.get(res.sync_action, res.sync_action)),
            )

            if res.status == "uncertain" and res.candidates:
                wrap = QWidget()
                wl = QHBoxLayout(wrap)
                wl.setContentsMargins(4, 4, 4, 4)
                wl.setSpacing(4)
                top_cand = res.candidates[0]
                match_btn = QPushButton(f"Match {top_cand.internal_product_id}")
                match_btn.setObjectName("ConfirmPillButton")
                match_btn.setToolTip(
                    f"{top_cand.product_name} ({top_cand.reason})"
                )
                match_btn.clicked.connect(
                    lambda _c=False, r=res, cid=top_cand.local_product_id: self._resolve_existing(
                        r, cid
                    )
                )
                new_btn = QPushButton("New")
                new_btn.clicked.connect(
                    lambda _c=False, r=res: self._resolve_new(r)
                )
                skip_btn = QPushButton("Skip")
                skip_btn.clicked.connect(
                    lambda _c=False, r=res: self._resolve_skip(r)
                )
                wl.addWidget(match_btn)
                wl.addWidget(new_btn)
                wl.addWidget(skip_btn)
                self.match_table.setCellWidget(row_idx, 8, wrap)
            else:
                self.match_table.setItem(
                    row_idx,
                    8,
                    QTableWidgetItem("Duplicate in sheet" if res.is_duplicate_in_sheet else "—"),
                )

    def _resolve_existing(self, res: ProductMatchResult, local_product_id: int) -> None:
        prod = self._db.get_local_product_by_id(local_product_id)
        if prod is None:
            return
        self._matcher.resolve_as_existing(res, prod, self._import_mode)
        self._refresh_table_and_summary()

    def _resolve_new(self, res: ProductMatchResult) -> None:
        self._matcher.resolve_as_new(res)
        self._refresh_table_and_summary()

    def _resolve_skip(self, res: ProductMatchResult) -> None:
        self._matcher.resolve_as_skip(res)
        self._refresh_table_and_summary()

    def assign_and_save_identities(self) -> tuple[int, int] | None:
        """Allocate part-00001+ IDs for new products and persist identities to SQLite."""
        if self._source is None or self._active_shop is None:
            return None
        try:
            created, updated = self._matcher.apply_matches_and_assign_ids(
                company_id=self._active_shop.organization_id,
                source_id=self._source.id,
                results=self._results,
                id_generator=self._id_gen,
            )
        except ValueError as exc:
            QMessageBox.warning(self, "Resolve Uncertain Matches", str(exc))
            return None

        self._db.add_activity_log(
            activity="Product IDs assigned",
            details=f"{self._active_shop.name} · {created} new, {updated} existing",
            records_label=f"{created + updated} parts",
            status="success",
            source_id=self._source.id,
        )
        self.success_banner.setText(
            f"Saved {created} new part ID(s) and updated {updated} existing product identity mapping(s) "
            f"for '{self._active_shop.name}'."
        )
        self.success_banner.setVisible(True)
        self._refresh_table_and_summary()
        self.identity_saved.emit(created, updated)
        self.toast_requested.emit(
            f"Assigned {created} new part ID(s) · {updated} existing updated"
        )
        return (created, updated)

    def _on_sync_preview_clicked(self) -> None:
        if self._active_shop is None:
            return
        if not self._active_shop.can_sync_inventory:
            QMessageBox.warning(
                self,
                "Insufficient Shop Role",
                f"Your role ({self._active_shop.role}) only has read access to inventory.",
            )
            return
        dlg = SyncPreviewDialog(self._active_shop, self._results, parent=self)
        dlg.exec()
