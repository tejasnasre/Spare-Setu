"""Tests for Phase 3 product ID generation (part-00001) and product matching."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from core.product_id_generator import ProductIdGenerator
from core.product_matcher import ProductMatcher
from database.local_db import LocalDatabase
from database.models import NormalizedRowResult


def _norm_row(
    row_num: int,
    name: str,
    qty: int | float,
    *,
    sku: str = "",
    brand: str = "",
    unit: str = "",
    barcode: str = "",
    price: float | None = None,
) -> NormalizedRowResult:
    data: dict[str, object] = {
        "product_name": name,
        "quantity": qty,
        "sku": sku,
        "brand": brand,
        "unit": unit,
        "barcode": barcode,
    }
    if price is not None:
        data["selling_price"] = price
    return NormalizedRowResult(excel_row_number=row_num, data=data)


def test_part_id_generator_format_persistence_and_concurrency(
    tmp_path: Path,
) -> None:
    db_path = tmp_path / "ids.db"
    db1 = LocalDatabase(db_path)
    gen1 = ProductIdGenerator(db1)

    assert gen1.allocate_next_id("shop_1") == "part-00001"
    assert gen1.allocate_next_id("shop_1") == "part-00002"
    assert gen1.allocate_next_id("shop_2") == "part-00001"
    db1.close()

    # Restart persistence + custom prefix
    db2 = LocalDatabase(db_path)
    gen2 = ProductIdGenerator(db2)
    assert gen2.allocate_next_id("shop_1") == "part-00003"

    custom_gen = ProductIdGenerator(db2, prefix="INV", padding=6)
    assert custom_gen.allocate_next_id("shop_1") == "INV-000001"

    # Simultaneous multi-threaded allocations must never collide
    def worker(_i: int) -> str:
        return gen2.allocate_next_id("shop_concurrent")

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(worker, range(40)))

    assert len(results) == 40
    assert len(set(results)) == 40
    assert sorted(results)[0] == "part-00001"
    assert sorted(results)[-1] == "part-00040"
    db2.close()


def test_matcher_without_sku_reordered_rows_and_new_additions(
    temp_db: LocalDatabase, tmp_path: Path
) -> None:
    src = temp_db.upsert_source(
        "ShopStock", tmp_path / "nosku.xlsx", "Inventory", header_row=1
    )
    matcher = ProductMatcher(temp_db)
    gen = ProductIdGenerator(temp_db)

    # First import (no SKU column)
    rows1 = [
        _norm_row(2, "Cement 50kg", 100, price=350.0),
        _norm_row(3, "Steel Rod 10mm", 50, price=620.0),
    ]
    res1, sum1 = matcher.match_rows(
        company_id="shop_a", source_id=src.id, normalized_rows=rows1
    )
    assert sum1.new_count == 2
    created1, updated1 = matcher.apply_matches_and_assign_ids(
        company_id="shop_a", source_id=src.id, results=res1, id_generator=gen
    )
    assert (created1, updated1) == (2, 0)
    assert res1[0].assigned_internal_id == "part-00001"
    assert res1[1].assigned_internal_id == "part-00002"

    # Second import: rows reordered, quantities changed, 1 brand-new product added
    rows2 = [
        _norm_row(2, "Steel Rod 10mm", 45, price=620.0),
        _norm_row(3, "Cement 50kg", 95, price=350.0),
        _norm_row(4, "Copper Wire", 20, price=900.0),
    ]
    res2, sum2 = matcher.match_rows(
        company_id="shop_a",
        source_id=src.id,
        normalized_rows=rows2,
        import_mode="stock_reconciliation",
    )
    assert sum2.existing_count == 2
    assert sum2.new_count == 1
    assert res2[0].assigned_internal_id == "part-00002"
    assert res2[1].assigned_internal_id == "part-00001"
    assert res2[0].sync_action == "create"  # remote_item_id is None until live sync

    created2, updated2 = matcher.apply_matches_and_assign_ids(
        company_id="shop_a", source_id=src.id, results=res2, id_generator=gen
    )
    assert (created2, updated2) == (1, 2)
    assert res2[2].assigned_internal_id == "part-00003"


def test_matcher_sku_description_update_uncertain_fuzzy_and_missing(
    temp_db: LocalDatabase, tmp_path: Path
) -> None:
    src = temp_db.upsert_source(
        "WithSKU", tmp_path / "sku.xlsx", "Stock", header_row=1
    )
    matcher = ProductMatcher(temp_db)
    gen = ProductIdGenerator(temp_db)

    # First import with SKU & Barcode
    rows1 = [
        _norm_row(2, "SKF Bearing 6205-2RS", 10, sku="BRG-6205", barcode="890111"),
        _norm_row(3, "Fenner V-Belt B52", 25, sku="BLT-B52", barcode="890222"),
    ]
    res1, _ = matcher.match_rows(
        company_id="shop_sku", source_id=src.id, normalized_rows=rows1
    )
    matcher.apply_matches_and_assign_ids(
        company_id="shop_sku", source_id=src.id, results=res1, id_generator=gen
    )

    # Second import:
    # - BRG-6205 has modified description -> matched by SKU
    # - BLT-B52 removed from Excel -> flagged in missing_from_excel (never deleted!)
    # - Fuzzy similar name without SKU -> flagged as uncertain
    rows2 = [
        _norm_row(2, "SKF Bearing 6205-2RS Sealed Pack", 14, sku="BRG-6205"),
        _norm_row(3, "Fenner V-Belt B52 Industrial", 12, sku=""),
    ]
    res2, sum2 = matcher.match_rows(
        company_id="shop_sku", source_id=src.id, normalized_rows=rows2
    )
    assert res2[0].status == "matched"
    assert res2[0].assigned_internal_id == "part-00001"
    assert res2[1].status == "uncertain"
    assert len(res2[1].candidates) == 1
    assert res2[1].candidates[0].internal_product_id == "part-00002"
    assert len(sum2.missing_from_excel) == 1
    assert sum2.missing_from_excel[0].internal_product_id == "part-00002"

    # Cannot apply while uncertain matches remain unresolved
    with pytest.raises(ValueError):
        matcher.apply_matches_and_assign_ids(
            company_id="shop_sku", source_id=src.id, results=res2, id_generator=gen
        )

    # Resolve uncertain match as existing & verify company isolation
    prod_b52 = temp_db.get_local_product_by_id(res2[1].candidates[0].local_product_id)
    assert prod_b52 is not None
    matcher.resolve_as_existing(res2[1], prod_b52)
    assert res2[1].status == "matched"
    assert res2[1].assigned_internal_id == "part-00002"

    # A different company must NOT match shop_sku's products
    res_other, sum_other = matcher.match_rows(
        company_id="other_shop",
        source_id=None,
        normalized_rows=[_norm_row(2, "SKF Bearing 6205-2RS", 5, sku="BRG-6205")],
    )
    assert sum_other.new_count == 1
    assert res_other[0].status == "new"


def test_duplicate_rows_in_sheet_deduplicated_during_id_allocation(
    temp_db: LocalDatabase, tmp_path: Path
) -> None:
    src = temp_db.upsert_source(
        "Dups", tmp_path / "dups.xlsx", "Sheet1", header_row=1
    )
    matcher = ProductMatcher(temp_db)
    gen = ProductIdGenerator(temp_db)

    rows = [
        _norm_row(2, "Copper Nut", 10, sku="CN-01"),
        _norm_row(3, "Copper Nut", 15, sku="CN-01"),
    ]
    res, summary = matcher.match_rows(
        company_id="shop_dup", source_id=src.id, normalized_rows=rows
    )
    assert summary.duplicate_row_count == 1
    assert res[1].is_duplicate_in_sheet is True

    created, _ = matcher.apply_matches_and_assign_ids(
        company_id="shop_dup", source_id=src.id, results=res, id_generator=gen
    )
    assert created == 1
    assert res[0].assigned_internal_id == "part-00001"
    assert res[1].assigned_internal_id == "part-00001"
