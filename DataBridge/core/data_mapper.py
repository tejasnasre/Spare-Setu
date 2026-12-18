"""Intelligent column mapping suggestions, validation, and row normalization."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from difflib import SequenceMatcher
import re
from typing import Any

from database.models import (
    ColumnInfo,
    ColumnMappingSelection,
    MappingSuggestion,
    MappingValidationResult,
    NormalizedRowResult,
    StandardFieldSpec,
)

STANDARD_FIELDS: tuple[StandardFieldSpec, ...] = (
    StandardFieldSpec(
        key="product_name",
        label="Product Name",
        required=True,
        description="Primary name or item description of the part/product.",
        data_type="text",
    ),
    StandardFieldSpec(
        key="quantity",
        label="Quantity",
        required=True,
        description="Available stock quantity.",
        data_type="number",
    ),
    StandardFieldSpec(
        key="sku",
        label="SKU / Part Number",
        required=False,
        description="External SKU, part number, or item code from Excel.",
        data_type="text",
    ),
    StandardFieldSpec(
        key="unit",
        label="Unit / UOM",
        required=False,
        description="Unit of measurement (PCS, KG, BOX, LTR, etc.).",
        data_type="enum",
    ),
    StandardFieldSpec(
        key="selling_price",
        label="Selling Price",
        required=False,
        description="Selling rate / unit price.",
        data_type="currency",
    ),
    StandardFieldSpec(
        key="purchase_price",
        label="Purchase Price",
        required=False,
        description="Purchase or cost rate.",
        data_type="currency",
    ),
    StandardFieldSpec(
        key="brand",
        label="Brand / Make",
        required=False,
        description="Manufacturer or brand name.",
        data_type="text",
    ),
    StandardFieldSpec(
        key="category",
        label="Category",
        required=False,
        description="Product category or group.",
        data_type="text",
    ),
    StandardFieldSpec(
        key="description",
        label="Description",
        required=False,
        description="Additional technical description or remarks.",
        data_type="text",
    ),
    StandardFieldSpec(
        key="barcode",
        label="Barcode",
        required=False,
        description="EAN/UPC/internal barcode if present.",
        data_type="text",
    ),
    StandardFieldSpec(
        key="hsn_code",
        label="HSN Code",
        required=False,
        description="4 to 8 digit HSN/SAC tax classification code.",
        data_type="text",
    ),
    StandardFieldSpec(
        key="gst_rate",
        label="GST Rate (%)",
        required=False,
        description="Applicable GST percentage (e.g. 5, 12, 18, 28).",
        data_type="number",
    ),
    StandardFieldSpec(
        key="condition",
        label="Condition",
        required=False,
        description="Item condition (new, refurbished, used, etc.).",
        data_type="enum",
    ),
    StandardFieldSpec(
        key="warehouse",
        label="Warehouse / Location",
        required=False,
        description="Warehouse, bin, or rack location.",
        data_type="text",
    ),
)

STANDARD_FIELD_MAP: dict[str, StandardFieldSpec] = {
    f.key: f for f in STANDARD_FIELDS
}

# Exact normalized phrases (highest precision)
_EXACT_SYNONYMS: dict[str, tuple[str, ...]] = {
    "sku": (
        "sku",
        "sku code",
        "product id",
        "item id",
        "item code",
        "product code",
        "material code",
        "part no",
        "part number",
        "part code",
        "partno",
        "pn",
        "model no",
        "model number",
        "code",
    ),
    "product_name": (
        "product name",
        "product",
        "item name",
        "item",
        "item description",
        "material name",
        "material",
        "stock item",
        "part name",
        "title",
        "particulars",
        "goods description",
    ),
    "quantity": (
        "quantity",
        "qty",
        "stock",
        "available",
        "available qty",
        "available stock",
        "closing stock",
        "closing qty",
        "balance",
        "inventory",
        "qty in hand",
        "stock in hand",
        "in stock",
        "on hand",
        "count",
    ),
    "unit": (
        "unit",
        "uom",
        "units",
        "measurement",
        "unit of measure",
        "measuring unit",
    ),
    "selling_price": (
        "selling price",
        "sale price",
        "sales price",
        "sales rate",
        "selling rate",
        "unit price",
        "mrp",
        "retail price",
        "offer price",
    ),
    "purchase_price": (
        "purchase price",
        "purchase rate",
        "cost price",
        "cost rate",
        "cost",
        "buying price",
        "buy rate",
        "landing cost",
    ),
    "brand": ("brand", "make", "manufacturer", "mfg", "company", "oem"),
    "category": ("category", "group", "item group", "product group", "segment", "type"),
    "description": (
        "remarks",
        "specification",
        "specifications",
        "specs",
        "notes",
        "additional description",
    ),
    "barcode": ("barcode", "bar code", "ean", "upc", "gtin"),
    "hsn_code": ("hsn", "hsn code", "hsn sac", "sac code"),
    "gst_rate": ("gst", "gst rate", "gst percent", "tax rate", "tax percent", "igst"),
    "condition": ("condition", "item condition", "grade", "quality"),
    "warehouse": (
        "warehouse",
        "location",
        "store location",
        "godown",
        "bin",
        "rack",
        "rack no",
        "bin location",
    ),
}

# Headers that are inherently ambiguous without stronger context
_AMBIGUOUS_PHRASES: dict[str, tuple[str, ...]] = {
    "price": ("selling_price", "purchase_price"),
    "rate": ("selling_price", "purchase_price"),
    "amount": ("selling_price", "purchase_price"),
    "value": ("selling_price", "purchase_price"),
    "description": ("description", "product_name"),
    "desc": ("description", "product_name"),
    "details": ("description", "product_name"),
}

_UNIT_MAP: dict[str, str] = {
    "pc": "piece",
    "pcs": "piece",
    "nos": "piece",
    "no": "piece",
    "piece": "piece",
    "pieces": "piece",
    "ea": "piece",
    "each": "piece",
    "set": "set",
    "sets": "set",
    "pair": "pair",
    "pr": "pair",
    "m": "metre",
    "mtr": "metre",
    "metre": "metre",
    "meter": "metre",
    "kg": "kg",
    "kgs": "kg",
    "l": "litre",
    "ltr": "litre",
    "litre": "litre",
    "liter": "litre",
    "box": "box",
    "boxes": "box",
    "roll": "roll",
    "rolls": "roll",
}

_CONDITION_MAP: dict[str, str] = {
    "new": "new",
    "fresh": "new",
    "sealed": "new",
    "nos": "new_old_stock",
    "surplus": "new_old_stock",
    "unused": "new_old_stock",
    "refurbished": "refurbished",
    "refurb": "refurbished",
    "reconditioned": "refurbished",
    "used": "used_working",
    "used working": "used_working",
    "second hand": "used_working",
    "repair": "for_repair",
    "faulty": "for_repair",
    "scrap": "for_repair",
}


def normalize_header_text(text: str) -> str:
    """Normalize an Excel header into lowercase space-separated alphanumeric tokens."""
    cleaned = text.replace("%", " percent ").replace("/", " ")
    cleaned = re.sub(r"[^a-zA-Z0-9\s]", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip().lower()


def _column_sample_profile(
    col_index: int, sample_rows: Sequence[tuple[int, Sequence[Any]]]
) -> dict[str, float]:
    """Summarize sample data types for a column as a lightweight tie-breaker."""
    values = [
        row[col_index]
        for _r, row in sample_rows[:25]
        if col_index < len(row) and row[col_index] is not None and str(row[col_index]).strip() != ""
    ]
    if not values:
        return {"numeric_ratio": 0.0, "text_ratio": 0.0}

    numeric = 0
    for val in values:
        if isinstance(val, (int, float)) and not isinstance(val, bool):
            numeric += 1
        else:
            txt = re.sub(r"[₹$,\s]|rs\.?", "", str(val).strip(), flags=re.IGNORECASE)
            try:
                float(txt)
                numeric += 1
            except ValueError:
                pass
    n = len(values)
    return {"numeric_ratio": numeric / n, "text_ratio": (n - numeric) / n}


def _score_pair(
    field_key: str,
    col: ColumnInfo,
    profile: dict[str, float],
    has_explicit_product_name_col: bool,
) -> tuple[float, bool, str]:
    """Return (score 0..1, force_ambiguous, reason) for a (field, column) pair."""
    if col.is_blank:
        return (0.0, False, "")

    norm_header = normalize_header_text(col.raw_name)
    if not norm_header:
        return (0.0, False, "")

    synonyms = _EXACT_SYNONYMS.get(field_key, ())
    force_ambiguous = False
    reason = ""

    # Check exact synonym match
    if norm_header in synonyms:
        score = 0.96
        reason = f"Exact keyword match ('{col.raw_name}')"
    elif norm_header in _AMBIGUOUS_PHRASES:
        if field_key not in _AMBIGUOUS_PHRASES[norm_header]:
            return (0.0, False, "")
        # Ambiguous generic phrase such as "Price", "Rate", or standalone "Description"
        if norm_header in ("description", "desc", "details"):
            if field_key == "product_name" and not has_explicit_product_name_col:
                score = 0.78
                force_ambiguous = True
                reason = f"'{col.raw_name}' may represent Product Name or Description"
            elif field_key == "description" and has_explicit_product_name_col:
                score = 0.94
                reason = f"Exact keyword match ('{col.raw_name}')"
            elif field_key == "description":
                score = 0.74
                force_ambiguous = True
                reason = f"'{col.raw_name}' may represent Product Name or Description"
            else:
                score = 0.35
        else:
            # Generic price / rate
            score = 0.76 if field_key == "selling_price" else 0.72
            force_ambiguous = True
            reason = f"Generic price header ('{col.raw_name}') could be Selling or Purchase Price"
    else:
        # Token overlap & fuzzy similarity against synonyms
        header_tokens = set(norm_header.split())
        best_sim = 0.0
        best_syn = ""
        for syn in synonyms:
            syn_tokens = set(syn.split())
            jaccard = len(header_tokens & syn_tokens) / max(
                len(header_tokens | syn_tokens), 1
            )
            seq = SequenceMatcher(None, norm_header, syn).ratio()
            combined = max(seq, 0.55 * seq + 0.45 * jaccard)
            if syn in norm_header or norm_header in syn:
                combined = max(combined, 0.76)
            if combined > best_sim:
                best_sim = combined
                best_syn = syn
        score = best_sim
        if score >= 0.65:
            reason = f"Fuzzy match with '{best_syn}' ({int(score * 100)}%)"

    # Lightweight sample-data compatibility adjustment
    spec = STANDARD_FIELD_MAP[field_key]
    if score >= 0.65 and (profile["numeric_ratio"] + profile["text_ratio"]) > 0:
        if spec.data_type in ("number", "currency"):
            score += (profile["numeric_ratio"] - 0.5) * 0.06
        elif field_key == "product_name":
            score += (profile["text_ratio"] - 0.5) * 0.05

    return (max(0.0, min(1.0, round(score, 4))), force_ambiguous, reason)


def suggest_mappings(
    columns: Sequence[ColumnInfo],
    sample_rows: Sequence[tuple[int, Sequence[Any]]] = (),
) -> list[MappingSuggestion]:
    """Generate intelligent 1-to-1 column mapping suggestions for all standard fields."""
    explicit_name_headers = set(_EXACT_SYNONYMS["product_name"])
    has_explicit_product_name = any(
        normalize_header_text(c.raw_name) in explicit_name_headers
        for c in columns
        if not c.is_blank
    )

    profiles = {
        c.index: _column_sample_profile(c.index, sample_rows) for c in columns
    }

    # Build score matrix
    candidates_by_field: dict[str, list[tuple[int, float, bool, str]]] = {}
    all_pairs: list[tuple[float, int, str, bool, str]] = []

    for spec in STANDARD_FIELDS:
        field_scores: list[tuple[int, float, bool, str]] = []
        for col in columns:
            score, force_amb, reason = _score_pair(
                spec.key, col, profiles[col.index], has_explicit_product_name
            )
            if score >= 0.65:
                field_scores.append((col.index, score, force_amb, reason))
                all_pairs.append((score, col.index, spec.key, force_amb, reason))
        field_scores.sort(key=lambda item: (-item[1], item[0]))
        candidates_by_field[spec.key] = field_scores

    # Greedy 1-to-1 global assignment (highest score first; required fields tie-break first)
    all_pairs.sort(
        key=lambda item: (
            -item[0],
            0 if STANDARD_FIELD_MAP[item[2]].required else 1,
            item[1],
        )
    )
    assigned_field_to_col: dict[str, tuple[int, float, bool, str]] = {}
    used_cols: set[int] = set()

    for score, col_idx, field_key, force_amb, reason in all_pairs:
        if field_key in assigned_field_to_col or col_idx in used_cols:
            continue
        assigned_field_to_col[field_key] = (col_idx, score, force_amb, reason)
        used_cols.add(col_idx)

    suggestions: list[MappingSuggestion] = []
    for spec in STANDARD_FIELDS:
        field_candidates = tuple(
            (col_idx, sc) for col_idx, sc, _fa, _rs in candidates_by_field[spec.key][:3]
        )
        if spec.key not in assigned_field_to_col:
            suggestions.append(
                MappingSuggestion(
                    standard_field=spec.key,
                    suggested_column_index=None,
                    confidence=0.0,
                    status="unmapped",
                    candidate_columns=field_candidates,
                    reason="",
                )
            )
            continue

        col_idx, score, force_amb, reason = assigned_field_to_col[spec.key]

        # Check if two candidates for this same field are almost tied
        close_runner_up = (
            len(candidates_by_field[spec.key]) >= 2
            and (score - candidates_by_field[spec.key][1][1]) < 0.08
            and score < 0.90
        )
        if force_amb or close_runner_up or score < 0.80:
            status = "ambiguous"
            if not reason:
                reason = f"Moderate confidence ({int(score * 100)}%); please confirm"
        else:
            status = "confident"

        suggestions.append(
            MappingSuggestion(
                standard_field=spec.key,
                suggested_column_index=col_idx,
                confidence=score,
                status=status,
                candidate_columns=field_candidates,
                reason=reason,
            )
        )

    return suggestions


def validate_mapping(
    selections: Sequence[ColumnMappingSelection],
    columns: Sequence[ColumnInfo],
) -> MappingValidationResult:
    """Validate required fields, 1-to-1 column uniqueness, and ambiguity confirmation."""
    col_by_index = {c.index: c for c in columns}
    errors: list[str] = []
    warnings: list[str] = []
    field_errors: dict[str, str] = {}
    unconfirmed_fields: list[str] = []

    by_field: dict[str, ColumnMappingSelection] = {}
    col_to_fields: dict[int, list[str]] = {}

    for sel in selections:
        if sel.standard_field not in STANDARD_FIELD_MAP:
            errors.append(f"Unknown standard field: {sel.standard_field}")
            continue
        by_field[sel.standard_field] = sel
        if sel.column_index is not None:
            if sel.column_index not in col_by_index:
                msg = "Selected Excel column no longer exists in the worksheet."
                field_errors[sel.standard_field] = msg
                errors.append(f"{STANDARD_FIELD_MAP[sel.standard_field].label}: {msg}")
            else:
                col_to_fields.setdefault(sel.column_index, []).append(
                    sel.standard_field
                )
                if not sel.confirmed:
                    unconfirmed_fields.append(sel.standard_field)

    # Check required fields
    for spec in STANDARD_FIELDS:
        if spec.required:
            sel = by_field.get(spec.key)
            if sel is None or sel.column_index is None:
                msg = f"{spec.label} is required and must be mapped."
                field_errors[spec.key] = msg
                errors.append(msg)

    # Check strict 1-to-1 mapping
    for col_idx, mapped_fields in col_to_fields.items():
        if len(mapped_fields) > 1:
            col_label = col_by_index[col_idx].display_name
            field_labels = [STANDARD_FIELD_MAP[f].label for f in mapped_fields]
            msg = (
                f"Excel column '{col_label}' is mapped multiple times "
                f"({', '.join(field_labels)})."
            )
            errors.append(msg)
            for f in mapped_fields:
                field_errors[f] = f"Duplicate assignment of '{col_label}'."

    if unconfirmed_fields:
        labels = [STANDARD_FIELD_MAP[f].label for f in unconfirmed_fields]
        warnings.append(
            f"Please confirm ambiguous auto-suggested mapping(s): {', '.join(labels)}."
        )

    return MappingValidationResult(
        is_valid=(len(errors) == 0 and len(unconfirmed_fields) == 0),
        errors=errors,
        warnings=warnings,
        field_errors=field_errors,
        unconfirmed_fields=unconfirmed_fields,
    )


def _clean_text(val: Any) -> str:
    if val is None:
        return ""
    return re.sub(r"\s+", " ", str(val)).strip()


def _parse_quantity(val: Any) -> tuple[float | int | None, str | None]:
    if val is None or (isinstance(val, str) and not val.strip()):
        return (None, "Missing quantity")
    if isinstance(val, bool):
        return (None, f"Invalid quantity: {val}")
    if isinstance(val, (int, float)):
        num = float(val)
    else:
        txt = str(val).strip().replace(",", "")
        try:
            num = float(txt)
        except ValueError:
            return (None, f"Invalid quantity '{val}'")
    if num < 0:
        return (None, f"Quantity cannot be negative ({num:g})")
    if num.is_integer():
        return (int(num), None)
    return (round(num, 3), None)


def _parse_price(val: Any) -> tuple[float | None, str | None]:
    if val is None or (isinstance(val, str) and not val.strip()):
        return (None, None)
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        num = float(val)
    else:
        cleaned = re.sub(r"[₹$,\s]|rs\.?", "", str(val).strip(), flags=re.IGNORECASE)
        if not cleaned:
            return (None, None)
        try:
            num = float(cleaned)
        except ValueError:
            return (None, f"Invalid price '{val}'")
    if num < 0:
        return (None, f"Price cannot be negative ({num:g})")
    return (round(num, 2), None)


def _parse_gst_rate(val: Any) -> tuple[float | None, str | None]:
    if val is None or (isinstance(val, str) and not val.strip()):
        return (None, None)
    cleaned = str(val).replace("%", "").strip()
    try:
        num = float(cleaned)
    except ValueError:
        return (None, f"Invalid GST rate '{val}'")
    if num < 0 or num > 28:
        return (None, f"GST rate out of range ({num:g}%)")
    return (round(num, 2), None)


def normalize_rows(
    rows: Iterable[tuple[int, Sequence[Any]]],
    selections: Sequence[ColumnMappingSelection],
) -> list[NormalizedRowResult]:
    """Normalize raw Excel rows using active column mappings for preview/validation."""
    field_to_col = {
        sel.standard_field: sel.column_index
        for sel in selections
        if sel.column_index is not None
    }

    results: list[NormalizedRowResult] = []
    for excel_row_num, row_values in rows:
        data: dict[str, Any] = {}
        errors: list[str] = []
        warnings: list[str] = []

        def _raw(field_key: str) -> Any:
            idx = field_to_col.get(field_key)
            if idx is None or idx >= len(row_values):
                return None
            return row_values[idx]

        # Product Name (Required)
        name_val = _clean_text(_raw("product_name"))
        if not name_val:
            errors.append("Missing Product Name")
        data["product_name"] = name_val

        # Quantity (Required)
        qty_val, qty_err = _parse_quantity(_raw("quantity"))
        if qty_err:
            errors.append(qty_err)
        data["quantity"] = qty_val

        # Optional text fields
        for text_field in (
            "sku",
            "brand",
            "category",
            "description",
            "barcode",
            "warehouse",
        ):
            if text_field in field_to_col:
                data[text_field] = _clean_text(_raw(text_field))

        # Prices
        for price_field in ("selling_price", "purchase_price"):
            if price_field in field_to_col:
                parsed, err = _parse_price(_raw(price_field))
                if err:
                    errors.append(f"{STANDARD_FIELD_MAP[price_field].label}: {err}")
                data[price_field] = parsed

        # Unit
        if "unit" in field_to_col:
            raw_unit = _clean_text(_raw("unit")).lower().replace(".", "")
            if raw_unit:
                normalized_unit = _UNIT_MAP.get(raw_unit)
                if normalized_unit:
                    data["unit"] = normalized_unit
                else:
                    data["unit"] = raw_unit
                    warnings.append(f"Unrecognized unit '{raw_unit}' kept as-is")
            else:
                data["unit"] = ""

        # Condition
        if "condition" in field_to_col:
            raw_cond = _clean_text(_raw("condition")).lower()
            if raw_cond:
                normalized_cond = _CONDITION_MAP.get(raw_cond)
                if normalized_cond:
                    data["condition"] = normalized_cond
                else:
                    data["condition"] = raw_cond
                    warnings.append(f"Unrecognized condition '{raw_cond}' kept as-is")
            else:
                data["condition"] = ""

        # HSN Code
        if "hsn_code" in field_to_col:
            raw_hsn = re.sub(r"[^0-9]", "", _clean_text(_raw("hsn_code")))
            raw_hsn_orig = _clean_text(_raw("hsn_code"))
            if raw_hsn_orig and not (4 <= len(raw_hsn) <= 8):
                warnings.append(f"HSN code '{raw_hsn_orig}' should be 4-8 digits")
            data["hsn_code"] = raw_hsn if raw_hsn else raw_hsn_orig

        # GST Rate
        if "gst_rate" in field_to_col:
            gst_val, gst_err = _parse_gst_rate(_raw("gst_rate"))
            if gst_err:
                errors.append(gst_err)
            data["gst_rate"] = gst_val

        results.append(
            NormalizedRowResult(
                excel_row_number=excel_row_num,
                data=data,
                errors=errors,
                warnings=warnings,
            )
        )

    return results
