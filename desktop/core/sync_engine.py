"""Inventory synchronization engine between DataBridge SQLite and Spare Setu API."""

from __future__ import annotations

from collections.abc import Callable, Sequence
import csv
from dataclasses import dataclass, field
import io
import logging
import time
from typing import Any

from core.product_id_generator import ProductIdGenerator
from core.product_matcher import normalize_identity_token, normalize_sku_token
from database.local_db import LocalDatabase
from database.models import LocalProductRecord, ProductMatchResult
from services.api_client import ApiError, SpareSetuApiClient
from services.auth_service import ShopMembership

logger = logging.getLogger("databridge.sync_engine")

ALLOWED_GST_RATES = (0, 0.25, 3, 5, 12, 18, 28)
ALLOWED_UNITS = {"piece", "set", "pair", "metre", "kg", "litre", "box", "roll"}
ALLOWED_CONDITIONS = {
    "new",
    "new_old_stock",
    "refurbished",
    "used_working",
    "for_repair",
}
BULK_IMPORT_THRESHOLD = 100


@dataclass(slots=True)
class CloudPullReport:
    """Result of pulling a shop's existing inventory from Spare Setu."""

    total_cloud_items: int
    linked_existing: int
    imported_new: int


@dataclass(slots=True)
class SyncRowOutcome:
    """Per-row API sync outcome."""

    excel_row_number: int
    internal_product_id: str
    product_name: str
    action: str
    success: bool
    remote_item_id: str | None = None
    error_message: str = ""


@dataclass(slots=True)
class SyncExecutionReport:
    """Summary returned after listing/updating inventory on Spare Setu."""

    created_count: int = 0
    updated_count: int = 0
    confirmed_count: int = 0
    failed_count: int = 0
    used_bulk_import: bool = False
    bulk_job_id: str | None = None
    outcomes: list[SyncRowOutcome] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


def build_inventory_item_payload(res: ProductMatchResult) -> dict[str, Any]:
    """Convert a matched/normalized row into Spare Setu ItemFields JSON."""
    d = res.normalized_data
    qty_raw = d.get("quantity")
    qty = max(0, min(1_000_000, int(round(float(qty_raw))))) if qty_raw is not None else 0

    title = str(d.get("product_name", "") or "").strip()[:200]
    sku = str(d.get("sku", "") or "").strip()[:80]
    brand = str(d.get("brand", "") or "").strip()[:80]
    desc = str(d.get("description", "") or "").strip()[:2000]
    warehouse = str(d.get("warehouse", "") or "").strip()[:60]

    unit_raw = str(d.get("unit", "") or "").strip().lower()
    unit = unit_raw if unit_raw in ALLOWED_UNITS else "piece"

    cond_raw = str(d.get("condition", "") or "").strip().lower()
    condition = cond_raw if cond_raw in ALLOWED_CONDITIONS else "new"

    payload: dict[str, Any] = {
        "title": title,
        "quantity": qty,
        "condition": condition,
        "unit": unit,
        "source": "manual",
    }
    if sku:
        payload["rawPartNumber"] = sku
    if brand:
        payload["brandText"] = brand
    if desc:
        payload["description"] = desc
    if warehouse:
        payload["storeLocation"] = warehouse

    selling = d.get("selling_price")
    if selling is not None:
        paise = max(0, int(round(float(selling) * 100)))
        payload["unitPricePaise"] = paise

    gst_raw = d.get("gst_rate")
    if gst_raw is not None:
        gst_num = float(gst_raw)
        if gst_num in ALLOWED_GST_RATES:
            payload["gstRatePercent"] = int(gst_num) if gst_num.is_integer() else gst_num

    hsn = str(d.get("hsn_code", "") or "").strip()
    if hsn.isdigit() and 4 <= len(hsn) <= 8:
        payload["hsnCode"] = hsn

    return payload


def build_bulk_csv(rows: Sequence[ProductMatchResult]) -> str:
    """Build a UTF-8 CSV compatible with POST /v1/inventory/import."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Part No",
            "Description",
            "Qty",
            "Brand",
            "Condition",
            "Unit",
            "Price",
            "GST %",
            "HSN",
            "Location",
        ]
    )
    for res in rows:
        p = build_inventory_item_payload(res)
        price_rs = (
            f"{p['unitPricePaise'] / 100:.2f}"
            if p.get("unitPricePaise") is not None
            else ""
        )
        writer.writerow(
            [
                p.get("rawPartNumber", ""),
                p["title"],
                p["quantity"],
                p.get("brandText", ""),
                p["condition"],
                p["unit"],
                price_rs,
                p.get("gstRatePercent", 18),
                p.get("hsnCode", ""),
                p.get("storeLocation", ""),
            ]
        )
    return buf.getvalue()


class InventorySyncEngine:
    """Coordinates cloud inventory pulls and live inventory listing to Spare Setu."""

    def __init__(self, db: LocalDatabase, api: SpareSetuApiClient) -> None:
        self._db = db
        self._api = api
        self._id_gen = ProductIdGenerator(db)

    def pull_cloud_inventory(
        self, company_id: str, shop_name: str = ""
    ) -> CloudPullReport:
        """Fetch existing cloud items for the shop and reconcile local_products."""
        cloud_items = self._api.list_all_inventory(limit=100)
        local_products = self._db.list_local_products(company_id)

        by_remote: dict[str, LocalProductRecord] = {}
        by_sku: dict[str, LocalProductRecord] = {}
        by_spec: dict[tuple[str, str, str], LocalProductRecord] = {}

        for lp in local_products:
            if lp.remote_item_id:
                by_remote[lp.remote_item_id] = lp
            nsku = normalize_sku_token(lp.sku)
            if nsku and nsku not in by_sku:
                by_sku[nsku] = lp
            spec = (
                normalize_identity_token(lp.product_name),
                normalize_identity_token(lp.brand),
                normalize_identity_token(lp.unit),
            )
            if spec not in by_spec:
                by_spec[spec] = lp

        linked_updates: list[dict[str, object]] = []
        to_insert: list[dict[str, object]] = []

        for item in cloud_items:
            remote_id = str(item.get("id") or "")
            if not remote_id:
                continue
            title = str(item.get("title") or "").strip()
            raw_pn = str(item.get("rawPartNumber") or "").strip()
            brand_txt = str(item.get("brandText") or "").strip()
            unit = str(item.get("unit") or "").strip()
            qty = item.get("quantity")
            price_paise = item.get("unitPricePaise")
            price_rs = (
                round(float(price_paise) / 100.0, 2)
                if price_paise is not None
                else None
            )

            matched = by_remote.get(remote_id)
            if matched is None and raw_pn:
                matched = by_sku.get(normalize_sku_token(raw_pn))
            if matched is None:
                spec = (
                    normalize_identity_token(title),
                    normalize_identity_token(brand_txt),
                    normalize_identity_token(unit),
                )
                matched = by_spec.get(spec)

            if matched is not None:
                linked_updates.append(
                    {
                        "local_product_id": matched.id,
                        "remote_item_id": remote_id,
                        "product_name": title or matched.product_name,
                        "sku": raw_pn or matched.sku,
                        "brand": brand_txt or matched.brand,
                        "unit": unit or matched.unit,
                        "last_quantity": float(qty) if qty is not None else matched.last_quantity,
                        "last_selling_price": (
                            price_rs if price_rs is not None else matched.last_selling_price
                        ),
                    }
                )
            else:
                to_insert.append(
                    {
                        "remote_item_id": remote_id,
                        "product_name": title or raw_pn or "Unnamed Part",
                        "sku": raw_pn,
                        "brand": brand_txt,
                        "unit": unit,
                        "last_quantity": float(qty) if qty is not None else None,
                        "last_selling_price": price_rs,
                    }
                )

        new_ids = self._id_gen.allocate_batch(company_id, len(to_insert))
        for item_dict, part_id in zip(to_insert, new_ids):
            item_dict["internal_product_id"] = part_id

        inserted, linked = self._db.upsert_cloud_products_batch(
            company_id=company_id,
            new_cloud_products=to_insert,
            linked_updates=linked_updates,
        )

        self._db.add_activity_log(
            activity="Cloud inventory synced",
            details=f"{shop_name or company_id}: {linked} linked, {inserted} pulled from Spare Setu",
            records_label=f"{len(cloud_items)} cloud items",
            status="success",
        )
        return CloudPullReport(
            total_cloud_items=len(cloud_items),
            linked_existing=linked,
            imported_new=inserted,
        )

    def sync_to_backend(
        self,
        *,
        shop: ShopMembership,
        source_id: int,
        filename: str,
        results: Sequence[ProductMatchResult],
        on_progress: Callable[[int, int, str], None] | None = None,
    ) -> SyncExecutionReport:
        """Execute live create/update/confirm calls against Spare Setu /v1/inventory."""
        if not shop.can_sync_inventory:
            raise PermissionError(
                f"Your role ({shop.role}) does not have permission to create or update inventory."
            )

        self._api.active_organization_id = shop.organization_id
        report = SyncExecutionReport()

        creates = [
            r
            for r in results
            if r.sync_action == "create"
            and r.status in ("matched", "new")
            and not r.is_duplicate_in_sheet
        ]
        updates = [
            r
            for r in results
            if r.sync_action == "update"
            and r.status == "matched"
            and r.matched_product is not None
            and r.matched_product.remote_item_id is not None
            and not r.is_duplicate_in_sheet
        ]
        confirms = [
            r
            for r in results
            if r.sync_action == "confirm"
            and r.status == "matched"
            and r.matched_product is not None
            and r.matched_product.remote_item_id is not None
            and not r.is_duplicate_in_sheet
        ]

        # Bulk CSV path when >100 new items and role allows inventory:import
        if len(creates) > BULK_IMPORT_THRESHOLD and shop.can_bulk_import:
            bulk_rows = creates + updates
            total = len(bulk_rows)
            if on_progress:
                on_progress(0, total, "Uploading bulk CSV import...")
            csv_text = build_bulk_csv(bulk_rows)
            job = self._api.import_inventory_csv(filename, csv_text)
            job_id = str(job.get("id") or "")
            report.used_bulk_import = True
            report.bulk_job_id = job_id

            # Poll briefly if still processing
            for _ in range(15):
                if job.get("status") in ("completed", "failed"):
                    break
                time.sleep(0.5)
                if job_id:
                    job = self._api.get_import_job(job_id)

            if job.get("status") == "failed":
                report.failed_count = len(bulk_rows)
                report.errors.append("Bulk CSV import failed on server.")
            else:
                report.created_count = int(job.get("createdRows", len(creates)))
                report.updated_count = int(job.get("updatedRows", len(updates)))
                report.failed_count = int(job.get("failedRows", 0))
                for err in job.get("errors") or []:
                    report.errors.append(
                        f"Row {err.get('row', '?')}: {err.get('message', 'Error')}"
                    )
                self.pull_cloud_inventory(shop.organization_id, shop.name)

            if confirms:
                confirm_ids = [
                    str(r.matched_product.remote_item_id)
                    for r in confirms
                    if r.matched_product and r.matched_product.remote_item_id
                ]
                report.confirmed_count = self._api.confirm_inventory_items(confirm_ids)

            if on_progress:
                on_progress(total, total, "Bulk import completed")
            self._finalize_sync_record(shop, source_id, report)
            return report

        total_ops = len(creates) + len(updates) + (1 if confirms else 0)
        done = 0

        # 1. Create new items (POST /v1/inventory)
        for res in creates:
            done += 1
            if on_progress:
                on_progress(
                    done,
                    total_ops,
                    f"Creating {res.normalized_data.get('product_name', 'item')}...",
                )
            payload = build_inventory_item_payload(res)
            try:
                created_item = self._api.create_inventory_item(payload)
                remote_id = str(created_item.get("id") or "")
                if res.matched_product is not None and remote_id:
                    self._db.set_remote_item_id(res.matched_product.id, remote_id)
                    res.matched_product = self._db.get_local_product_by_id(
                        res.matched_product.id
                    )
                report.created_count += 1
                report.outcomes.append(
                    SyncRowOutcome(
                        excel_row_number=res.excel_row_number,
                        internal_product_id=res.assigned_internal_id or "",
                        product_name=payload["title"],
                        action="create",
                        success=True,
                        remote_item_id=remote_id,
                    )
                )
            except ApiError as exc:
                report.failed_count += 1
                msg = f"Row {res.excel_row_number} ({payload['title']}): {exc.message}"
                report.errors.append(msg)
                report.outcomes.append(
                    SyncRowOutcome(
                        excel_row_number=res.excel_row_number,
                        internal_product_id=res.assigned_internal_id or "",
                        product_name=payload["title"],
                        action="create",
                        success=False,
                        error_message=exc.message,
                    )
                )
                if exc.status == 429:
                    report.errors.append(
                        f"Rate limit reached ({exc.retry_after_sec or '?'}s). Remaining items paused."
                    )
                    break

        # 2. Update existing items (PATCH /v1/inventory/:id)
        for res in updates:
            done += 1
            assert res.matched_product is not None
            remote_id = str(res.matched_product.remote_item_id)
            payload = build_inventory_item_payload(res)
            if on_progress:
                on_progress(done, total_ops, f"Updating {payload['title']}...")
            try:
                self._api.update_inventory_item(remote_id, payload)
                report.updated_count += 1
                report.outcomes.append(
                    SyncRowOutcome(
                        excel_row_number=res.excel_row_number,
                        internal_product_id=res.assigned_internal_id or "",
                        product_name=payload["title"],
                        action="update",
                        success=True,
                        remote_item_id=remote_id,
                    )
                )
            except ApiError as exc:
                if exc.status == 404:
                    self._db.set_remote_item_id(res.matched_product.id, None)
                report.failed_count += 1
                msg = f"Row {res.excel_row_number} ({payload['title']}): {exc.message}"
                report.errors.append(msg)
                report.outcomes.append(
                    SyncRowOutcome(
                        excel_row_number=res.excel_row_number,
                        internal_product_id=res.assigned_internal_id or "",
                        product_name=payload["title"],
                        action="update",
                        success=False,
                        remote_item_id=remote_id,
                        error_message=exc.message,
                    )
                )

        # 3. Confirm unchanged active items (POST /v1/inventory/confirm)
        if confirms:
            done += 1
            if on_progress:
                on_progress(done, total_ops, "Confirming unchanged stock...")
            confirm_ids = [
                str(r.matched_product.remote_item_id)
                for r in confirms
                if r.matched_product and r.matched_product.remote_item_id
            ]
            try:
                report.confirmed_count = self._api.confirm_inventory_items(confirm_ids)
            except ApiError as exc:
                report.failed_count += len(confirm_ids)
                report.errors.append(f"Batch confirm failed: {exc.message}")

        self._finalize_sync_record(shop, source_id, report)
        return report

    def _finalize_sync_record(
        self,
        shop: ShopMembership,
        source_id: int,
        report: SyncExecutionReport,
    ) -> None:
        if report.failed_count == 0:
            self._db.mark_source_synced(source_id)
        status = "warning" if report.failed_count > 0 else "success"
        total_ok = report.created_count + report.updated_count + report.confirmed_count
        self._db.add_activity_log(
            activity="Inventory listed to Spare Setu",
            details=(
                f"{shop.name}: {report.created_count} created, "
                f"{report.updated_count} updated, {report.confirmed_count} confirmed"
                + (f", {report.failed_count} failed" if report.failed_count else "")
            ),
            records_label=f"{total_ok} synced",
            status=status,
            source_id=source_id,
        )
