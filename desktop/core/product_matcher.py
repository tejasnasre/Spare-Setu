"""Company-scoped product matching engine preventing duplicate inventory creation."""

from __future__ import annotations

from collections.abc import Sequence
from difflib import SequenceMatcher
import re
from typing import Any

from core.product_id_generator import ProductIdGenerator
from database.local_db import LocalDatabase
from database.models import (
    ImportMode,
    LocalProductRecord,
    MatchCandidate,
    MatchSummary,
    NormalizedRowResult,
    ProductMatchResult,
)

FUZZY_MATCH_THRESHOLD = 0.78


def normalize_identity_token(value: str | None) -> str:
    """Normalize a string for deterministic identity comparisons."""
    if not value:
        return ""
    cleaned = re.sub(r"[^a-zA-Z0-9\s]", " ", value)
    return re.sub(r"\s+", " ", cleaned).strip().lower()


def normalize_sku_token(sku: str | None) -> str:
    """Normalize SKU/part number consistently with Spare-Setu's alphanumeric key."""
    if not sku:
        return ""
    return re.sub(r"[^A-Za-z0-9]", "", sku).upper()


def build_external_product_key(
    *,
    sku: str = "",
    product_name: str = "",
    brand: str = "",
    unit: str = "",
) -> str:
    """Build a row-order-independent identity key for source_product_mappings."""
    norm_sku = normalize_sku_token(sku)
    if norm_sku:
        return f"sku:{norm_sku}"
    return (
        f"name:{normalize_identity_token(product_name)}"
        f"|brand:{normalize_identity_token(brand)}"
        f"|unit:{normalize_identity_token(unit)}"
    )


class ProductMatcher:
    """Matches normalized Excel rows against locally stored products for a shop."""

    def __init__(self, db: LocalDatabase) -> None:
        self._db = db

    def match_rows(
        self,
        *,
        company_id: str,
        source_id: int | None,
        normalized_rows: Sequence[NormalizedRowResult],
        import_mode: ImportMode = "initial_import",
    ) -> tuple[list[ProductMatchResult], MatchSummary]:
        """Classify each normalized row as matched, new, uncertain, or invalid."""
        products = self._db.list_local_products(company_id)
        by_id = {p.id: p for p in products}
        by_sku: dict[str, list[LocalProductRecord]] = {}
        by_barcode: dict[str, list[LocalProductRecord]] = {}
        by_spec: dict[tuple[str, str, str], list[LocalProductRecord]] = {}

        for prod in products:
            nsku = normalize_sku_token(prod.sku)
            if nsku:
                by_sku.setdefault(nsku, []).append(prod)
            nbar = prod.barcode.strip()
            if nbar:
                by_barcode.setdefault(nbar, []).append(prod)
            spec_key = (
                normalize_identity_token(prod.product_name),
                normalize_identity_token(prod.brand),
                normalize_identity_token(prod.unit),
            )
            by_spec.setdefault(spec_key, []).append(prod)

        source_mappings = (
            self._db.get_source_product_mappings(source_id)
            if source_id is not None
            else []
        )
        map_by_key = {m.external_product_key: m for m in source_mappings}
        map_by_sku = {
            normalize_sku_token(m.external_sku): m
            for m in source_mappings
            if normalize_sku_token(m.external_sku)
        }

        seen_keys_in_sheet: dict[str, int] = {}
        matched_local_ids: set[int] = set()
        results: list[ProductMatchResult] = []
        duplicate_row_count = 0

        for row_res in normalized_rows:
            data = dict(row_res.data)
            sku_val = str(data.get("sku", "") or "")
            name_val = str(data.get("product_name", "") or "")
            brand_val = str(data.get("brand", "") or "")
            unit_val = str(data.get("unit", "") or "")
            barcode_val = str(data.get("barcode", "") or "").strip()

            ext_key = build_external_product_key(
                sku=sku_val,
                product_name=name_val,
                brand=brand_val,
                unit=unit_val,
            )

            if not row_res.is_valid:
                results.append(
                    ProductMatchResult(
                        excel_row_number=row_res.excel_row_number,
                        normalized_data=data,
                        external_product_key=ext_key,
                        status="invalid",
                        match_reason="Row failed validation",
                        sync_action="error",
                        validation_errors=list(row_res.errors),
                        validation_warnings=list(row_res.warnings),
                    )
                )
                continue

            warnings = list(row_res.warnings)
            is_dup = False
            if ext_key in seen_keys_in_sheet:
                is_dup = True
                duplicate_row_count += 1
                warnings.append(
                    f"Duplicate product row in sheet (first seen at Row {seen_keys_in_sheet[ext_key]})"
                )
            else:
                seen_keys_in_sheet[ext_key] = row_res.excel_row_number

            norm_sku = normalize_sku_token(sku_val)
            matched_prod: LocalProductRecord | None = None
            reason = ""
            candidates: list[MatchCandidate] = []

            # Priority 1: Existing stored source-to-product mapping
            src_map = map_by_key.get(ext_key) or (
                map_by_sku.get(norm_sku) if norm_sku else None
            )
            if src_map is not None and src_map.local_product_id in by_id:
                matched_prod = by_id[src_map.local_product_id]
                reason = "Matched via saved source mapping"

            # Priority 2: Exact SKU match within company
            if matched_prod is None and norm_sku and norm_sku in by_sku:
                sku_hits = by_sku[norm_sku]
                if len(sku_hits) == 1:
                    matched_prod = sku_hits[0]
                    reason = f"Exact SKU match ({matched_prod.sku})"
                else:
                    candidates = [
                        MatchCandidate(
                            local_product_id=p.id,
                            internal_product_id=p.internal_product_id,
                            product_name=p.product_name,
                            sku=p.sku,
                            brand=p.brand,
                            unit=p.unit,
                            score=1.0,
                            reason="Multiple products share this SKU",
                        )
                        for p in sku_hits
                    ]
                    reason = "Multiple existing products share this SKU"

            # Priority 3: Exact barcode match
            if (
                matched_prod is None
                and not candidates
                and barcode_val
                and barcode_val in by_barcode
            ):
                bar_hits = by_barcode[barcode_val]
                if len(bar_hits) == 1:
                    matched_prod = bar_hits[0]
                    reason = f"Exact barcode match ({barcode_val})"
                else:
                    candidates = [
                        MatchCandidate(
                            local_product_id=p.id,
                            internal_product_id=p.internal_product_id,
                            product_name=p.product_name,
                            sku=p.sku,
                            brand=p.brand,
                            unit=p.unit,
                            score=1.0,
                            reason="Multiple products share this barcode",
                        )
                        for p in bar_hits
                    ]
                    reason = "Multiple existing products share this barcode"

            # Priority 4: Exact normalized (product_name, brand, unit)
            if matched_prod is None and not candidates:
                spec_key = (
                    normalize_identity_token(name_val),
                    normalize_identity_token(brand_val),
                    normalize_identity_token(unit_val),
                )
                spec_hits = by_spec.get(spec_key, [])
                if len(spec_hits) == 1:
                    matched_prod = spec_hits[0]
                    reason = "Exact product name, brand, and unit match"
                elif len(spec_hits) > 1:
                    candidates = [
                        MatchCandidate(
                            local_product_id=p.id,
                            internal_product_id=p.internal_product_id,
                            product_name=p.product_name,
                            sku=p.sku,
                            brand=p.brand,
                            unit=p.unit,
                            score=1.0,
                            reason="Multiple products match name/brand/unit",
                        )
                        for p in spec_hits
                    ]
                    reason = "Multiple existing products match name/brand/unit"

            # Priority 5: Fuzzy name suggestion (never auto-merged)
            if matched_prod is None and not candidates:
                norm_name = normalize_identity_token(name_val)
                name_tokens = set(norm_name.split())
                fuzzy_hits: list[MatchCandidate] = []
                for prod in products:
                    prod_norm = normalize_identity_token(prod.product_name)
                    seq = SequenceMatcher(None, norm_name, prod_norm).ratio()
                    prod_tokens = set(prod_norm.split())
                    jaccard = len(name_tokens & prod_tokens) / max(
                        len(name_tokens | prod_tokens), 1
                    )
                    containment = (
                        len(name_tokens & prod_tokens)
                        / max(min(len(name_tokens), len(prod_tokens)), 1)
                        if name_tokens and prod_tokens
                        else 0.0
                    )
                    sim = max(seq, 0.55 * seq + 0.45 * jaccard)
                    if containment >= 0.99 and min(len(name_tokens), len(prod_tokens)) >= 2:
                        sim = max(sim, 0.84)
                    if sim >= FUZZY_MATCH_THRESHOLD:
                        fuzzy_hits.append(
                            MatchCandidate(
                                local_product_id=prod.id,
                                internal_product_id=prod.internal_product_id,
                                product_name=prod.product_name,
                                sku=prod.sku,
                                brand=prod.brand,
                                unit=prod.unit,
                                score=round(sim, 3),
                                reason=f"Similar name ({int(sim * 100)}%)",
                            )
                        )
                fuzzy_hits.sort(key=lambda c: -c.score)
                if fuzzy_hits:
                    candidates = fuzzy_hits[:3]
                    reason = f"Possible match ({int(candidates[0].score * 100)}% similar) — confirm required"

            if matched_prod is not None:
                matched_local_ids.add(matched_prod.id)
                sync_action = self._determine_sync_action(
                    matched_prod, data, import_mode
                )
                results.append(
                    ProductMatchResult(
                        excel_row_number=row_res.excel_row_number,
                        normalized_data=data,
                        external_product_key=ext_key,
                        status="matched",
                        match_reason=reason,
                        matched_product=matched_prod,
                        assigned_internal_id=matched_prod.internal_product_id,
                        sync_action=sync_action,
                        validation_warnings=warnings,
                        is_duplicate_in_sheet=is_dup,
                    )
                )
            elif candidates:
                results.append(
                    ProductMatchResult(
                        excel_row_number=row_res.excel_row_number,
                        normalized_data=data,
                        external_product_key=ext_key,
                        status="uncertain",
                        match_reason=reason,
                        candidates=candidates,
                        sync_action="skip",
                        validation_warnings=warnings,
                        is_duplicate_in_sheet=is_dup,
                    )
                )
            else:
                results.append(
                    ProductMatchResult(
                        excel_row_number=row_res.excel_row_number,
                        normalized_data=data,
                        external_product_key=ext_key,
                        status="new",
                        match_reason="New product — will receive a part ID",
                        sync_action="create",
                        validation_warnings=warnings,
                        is_duplicate_in_sheet=is_dup,
                    )
                )

        # Flag previously known products for this source missing from current Excel sheet
        missing_products: list[LocalProductRecord] = []
        if source_id is not None:
            for mp in source_mappings:
                if mp.local_product_id not in matched_local_ids:
                    prod = by_id.get(mp.local_product_id)
                    if prod is not None and prod not in missing_products:
                        missing_products.append(prod)

        summary = self.summarize(results, duplicate_row_count, missing_products)
        return (results, summary)

    @staticmethod
    def _determine_sync_action(
        prod: LocalProductRecord,
        data: dict[str, Any],
        import_mode: ImportMode,
    ) -> str:
        qty = data.get("quantity")
        price = data.get("selling_price")
        name = str(data.get("product_name", "") or "")
        sku = str(data.get("sku", "") or "")
        brand = str(data.get("brand", "") or "")

        changed = (
            (qty is not None and prod.last_quantity != float(qty))
            or (price is not None and prod.last_selling_price != float(price))
            or (name and prod.product_name != name)
            or (sku and prod.sku != sku)
            or (brand and prod.brand != brand)
        )
        if prod.remote_item_id is None:
            return "create" if import_mode == "initial_import" or changed else "update"
        return "update" if changed else "confirm"

    @staticmethod
    def summarize(
        results: Sequence[ProductMatchResult],
        duplicate_row_count: int = 0,
        missing_from_excel: Sequence[LocalProductRecord] = (),
    ) -> MatchSummary:
        """Recompute summary counts after user confirmations/resolutions."""
        new_cnt = sum(1 for r in results if r.status == "new")
        existing_cnt = sum(1 for r in results if r.status == "matched")
        uncertain_cnt = sum(1 for r in results if r.status == "uncertain")
        invalid_cnt = sum(1 for r in results if r.status == "invalid")
        skipped_cnt = sum(1 for r in results if r.status == "skipped")
        valid_cnt = len(results) - invalid_cnt
        return MatchSummary(
            total_rows=len(results),
            valid_rows=valid_cnt,
            new_count=new_cnt,
            existing_count=existing_cnt,
            uncertain_count=uncertain_cnt,
            invalid_count=invalid_cnt,
            skipped_count=skipped_cnt,
            duplicate_row_count=duplicate_row_count,
            missing_from_excel=list(missing_from_excel),
        )

    def resolve_as_existing(
        self,
        result: ProductMatchResult,
        product: LocalProductRecord,
        import_mode: ImportMode = "initial_import",
    ) -> None:
        """Manually link an uncertain row to an existing local product."""
        result.status = "matched"
        result.matched_product = product
        result.assigned_internal_id = product.internal_product_id
        result.match_reason = f"Confirmed match to {product.internal_product_id}"
        result.sync_action = self._determine_sync_action(
            product, result.normalized_data, import_mode
        )

    @staticmethod
    def resolve_as_new(result: ProductMatchResult) -> None:
        """Mark an uncertain row to be created as a brand-new product."""
        result.status = "new"
        result.matched_product = None
        result.assigned_internal_id = None
        result.match_reason = "Confirmed as new product"
        result.sync_action = "create"

    @staticmethod
    def resolve_as_skip(result: ProductMatchResult) -> None:
        """Skip an uncertain row so it is neither created nor synced."""
        result.status = "skipped"
        result.sync_action = "skip"
        result.match_reason = "Skipped by user"

    def apply_matches_and_assign_ids(
        self,
        *,
        company_id: str,
        source_id: int,
        results: Sequence[ProductMatchResult],
        id_generator: ProductIdGenerator,
    ) -> tuple[int, int]:
        """Assign part IDs to new products and save all identities in SQLite.

        Returns (created_count, updated_count).
        """
        unresolved = [r for r in results if r.status == "uncertain"]
        if unresolved:
            raise ValueError(
                f"{len(unresolved)} uncertain product match(es) must be confirmed or skipped first."
            )

        new_rows = [r for r in results if r.status == "new"]
        unique_new_count = len({r.external_product_key for r in new_rows})
        allocated_ids = id_generator.allocate_batch(company_id, unique_new_count)

        new_payloads: list[dict[str, object]] = []
        updated_payloads: list[dict[str, object]] = []
        mapping_payloads: list[dict[str, object]] = []
        seen_new_keys: dict[str, str] = {}
        seen_existing_keys: set[str] = set()

        new_idx = 0
        for row_res in results:
            if row_res.status == "new":
                data = row_res.normalized_data
                # Deduplicate identical new keys within the same Excel sheet
                if row_res.external_product_key in seen_new_keys:
                    existing_new_id = seen_new_keys[row_res.external_product_key]
                    row_res.assigned_internal_id = existing_new_id
                    continue

                internal_id = allocated_ids[new_idx]
                new_idx += 1
                row_res.assigned_internal_id = internal_id
                seen_new_keys[row_res.external_product_key] = internal_id

                qty = data.get("quantity")
                price = data.get("selling_price")
                new_payloads.append(
                    {
                        "internal_product_id": internal_id,
                        "product_name": str(data.get("product_name", "")),
                        "sku": str(data.get("sku", "") or ""),
                        "brand": str(data.get("brand", "") or ""),
                        "unit": str(data.get("unit", "") or ""),
                        "barcode": str(data.get("barcode", "") or ""),
                        "last_quantity": float(qty) if qty is not None else None,
                        "last_selling_price": float(price) if price is not None else None,
                    }
                )
                mapping_payloads.append(
                    {
                        "internal_product_id": internal_id,
                        "external_sku": str(data.get("sku", "") or ""),
                        "external_product_key": row_res.external_product_key,
                        "last_seen_row": row_res.excel_row_number,
                    }
                )
            elif row_res.status == "matched" and row_res.matched_product is not None:
                prod = row_res.matched_product
                row_res.assigned_internal_id = prod.internal_product_id
                if row_res.external_product_key in seen_existing_keys:
                    continue
                seen_existing_keys.add(row_res.external_product_key)

                data = row_res.normalized_data
                qty = data.get("quantity")
                price = data.get("selling_price")
                updated_payloads.append(
                    {
                        "local_product_id": prod.id,
                        "product_name": str(data.get("product_name", "") or prod.product_name),
                        "sku": str(data.get("sku", "") or prod.sku),
                        "brand": str(data.get("brand", "") or prod.brand),
                        "unit": str(data.get("unit", "") or prod.unit),
                        "barcode": str(data.get("barcode", "") or prod.barcode),
                        "last_quantity": float(qty) if qty is not None else prod.last_quantity,
                        "last_selling_price": (
                            float(price) if price is not None else prod.last_selling_price
                        ),
                    }
                )
                mapping_payloads.append(
                    {
                        "local_product_id": prod.id,
                        "external_sku": str(data.get("sku", "") or prod.sku),
                        "external_product_key": row_res.external_product_key,
                        "last_seen_row": row_res.excel_row_number,
                    }
                )

        created_map, updated_count = self._db.save_product_identity_batch(
            company_id=company_id,
            source_id=source_id,
            new_products=new_payloads,
            updated_products=updated_payloads,
            source_mappings=mapping_payloads,
        )
        # Attach newly persisted LocalProductRecord references back onto results
        for row_res in results:
            if (
                row_res.status == "new"
                and row_res.assigned_internal_id in created_map
            ):
                row_res.matched_product = created_map[row_res.assigned_internal_id]
                row_res.status = "matched"
                row_res.match_reason = f"Saved with ID {row_res.assigned_internal_id}"

        return (len(created_map), updated_count)
