"""Tests for core.data_mapper (Phase 2)."""

from __future__ import annotations

from core.data_mapper import normalize_rows, suggest_mappings, validate_mapping
from database.models import ColumnInfo, ColumnMappingSelection


def _cols(*names: str) -> list[ColumnInfo]:
    letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    return [
        ColumnInfo(
            index=i,
            col_letter=letters[i],
            raw_name=name,
            display_name=name or f"Unnamed Column (Col {letters[i]})",
            is_blank=(name.strip() == ""),
            is_duplicate=False,
        )
        for i, name in enumerate(names)
    ]


def test_plan_example_1_mapping() -> None:
    cols = _cols("Product ID", "Item Description", "Closing Qty", "Unit Price")
    samples = [(2, ["P001", "Cement 50kg", 100, 350])]
    sugs = {s.standard_field: s for s in suggest_mappings(cols, samples)}

    assert sugs["sku"].suggested_column_index == 0
    assert sugs["sku"].status == "confident"
    assert sugs["product_name"].suggested_column_index == 1
    assert sugs["product_name"].status == "confident"
    assert sugs["quantity"].suggested_column_index == 2
    assert sugs["quantity"].status == "confident"
    assert sugs["selling_price"].suggested_column_index == 3
    assert sugs["selling_price"].status == "confident"


def test_plan_example_2_ambiguous_rate_and_example_3() -> None:
    cols2 = _cols("Item", "Stock", "Rate", "UOM")
    sugs2 = {
        s.standard_field: s
        for s in suggest_mappings(cols2, [(2, ["Bearing 6205", 12, 420, "PCS"])])
    }
    assert sugs2["product_name"].suggested_column_index == 0
    assert sugs2["product_name"].status == "confident"
    assert sugs2["quantity"].suggested_column_index == 1
    assert sugs2["quantity"].status == "confident"
    assert sugs2["unit"].suggested_column_index == 3
    assert sugs2["unit"].status == "confident"
    # Generic "Rate" should be flagged as ambiguous for user confirmation
    assert sugs2["selling_price"].suggested_column_index == 2
    assert sugs2["selling_price"].status == "ambiguous"

    cols3 = _cols("Material Name", "Available", "Purchase Rate")
    sugs3 = {
        s.standard_field: s
        for s in suggest_mappings(cols3, [(2, ["Copper Wire", 20, 900])])
    }
    assert sugs3["product_name"].suggested_column_index == 0
    assert sugs3["quantity"].suggested_column_index == 1
    assert sugs3["purchase_price"].suggested_column_index == 2
    assert sugs3["purchase_price"].status == "confident"


def test_spare_setu_domain_fields_and_standalone_description_ambiguity() -> None:
    cols = _cols("Description", "Qty in Hand", "Condition", "GST %", "HSN/SAC", "Godown")
    sugs = {s.standard_field: s for s in suggest_mappings(cols)}

    assert sugs["product_name"].suggested_column_index == 0
    assert sugs["product_name"].status == "ambiguous"
    assert sugs["quantity"].suggested_column_index == 1
    assert sugs["condition"].suggested_column_index == 2
    assert sugs["gst_rate"].suggested_column_index == 3
    assert sugs["hsn_code"].suggested_column_index == 4
    assert sugs["warehouse"].suggested_column_index == 5

    # When an explicit Product Name column exists, Description maps confidently to description
    cols_both = _cols("Product Name", "Description", "Qty")
    sugs_both = {s.standard_field: s for s in suggest_mappings(cols_both)}
    assert sugs_both["product_name"].suggested_column_index == 0
    assert sugs_both["product_name"].status == "confident"
    assert sugs_both["description"].suggested_column_index == 1
    assert sugs_both["description"].status == "confident"

    # Duplicate generic "Price" column must not falsely map to sku
    cols_dup_price = _cols("Description", "Stock", "Price", "Price")
    sugs_dup = {s.standard_field: s for s in suggest_mappings(cols_dup_price)}
    assert sugs_dup["sku"].suggested_column_index is None


def test_validate_mapping_strict_one_to_one_and_required_fields() -> None:
    cols = _cols("Name", "Qty", "Code")

    missing_req = validate_mapping(
        [ColumnMappingSelection("product_name", 0, "Name", True)], cols
    )
    assert not missing_req.is_valid
    assert "quantity" in missing_req.field_errors

    duplicate_col = validate_mapping(
        [
            ColumnMappingSelection("product_name", 0, "Name", True),
            ColumnMappingSelection("quantity", 1, "Qty", True),
            ColumnMappingSelection("sku", 1, "Qty", True),
        ],
        cols,
    )
    assert not duplicate_col.is_valid
    assert "quantity" in duplicate_col.field_errors
    assert "sku" in duplicate_col.field_errors

    unconfirmed = validate_mapping(
        [
            ColumnMappingSelection("product_name", 0, "Name", True),
            ColumnMappingSelection("quantity", 1, "Qty", True),
            ColumnMappingSelection("selling_price", 2, "Code", confirmed=False),
        ],
        cols,
    )
    assert not unconfirmed.is_valid
    assert unconfirmed.unconfirmed_fields == ["selling_price"]


def test_normalize_rows_indian_formats_and_validation() -> None:
    selections = [
        ColumnMappingSelection("product_name", 0, "Item", True),
        ColumnMappingSelection("quantity", 1, "Qty", True),
        ColumnMappingSelection("selling_price", 2, "Price", True),
        ColumnMappingSelection("unit", 3, "UOM", True),
        ColumnMappingSelection("condition", 4, "Condition", True),
        ColumnMappingSelection("hsn_code", 5, "HSN", True),
        ColumnMappingSelection("gst_rate", 6, "GST", True),
    ]
    rows = [
        (2, ["SKF 6205-2RS", "10", "₹ 1,250.50", "Nos.", "Surplus", "84821011", "18%"]),
        (3, ["", -5, "Rs. 300", "kg", "used", "84", "35%"]),
    ]

    normalized = normalize_rows(rows, selections)
    assert len(normalized) == 2

    r0 = normalized[0]
    assert r0.is_valid
    assert r0.data["product_name"] == "SKF 6205-2RS"
    assert r0.data["quantity"] == 10
    assert r0.data["selling_price"] == 1250.50
    assert r0.data["unit"] == "piece"
    assert r0.data["condition"] == "new_old_stock"
    assert r0.data["hsn_code"] == "84821011"
    assert r0.data["gst_rate"] == 18.0

    r1 = normalized[1]
    assert not r1.is_valid
    assert any("Missing Product Name" in e for e in r1.errors)
    assert any("negative" in e.lower() for e in r1.errors)
    assert any("gst" in e.lower() for e in r1.errors)
    assert any("hsn" in w.lower() for w in r1.warnings)
