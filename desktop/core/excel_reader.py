"""Read-only, streaming Excel workbook reader with XML merged-cell resolution."""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass
import logging
from pathlib import Path
import re
from typing import Any
import xml.etree.ElementTree as ET
import zipfile

import openpyxl
from openpyxl.utils import get_column_letter, range_boundaries
from openpyxl.utils.exceptions import InvalidFileException

from config.settings import HEADER_SCAN_LIMIT, PREVIEW_ROW_LIMIT
from database.models import ColumnInfo, HeaderCandidate, SheetPreview

logger = logging.getLogger("databridge.excel_reader")

SUPPORTED_EXTENSIONS = {".xlsx", ".xlsm"}

_HEADER_HINT_TOKENS = {
    "sku",
    "part",
    "item",
    "product",
    "name",
    "description",
    "desc",
    "particulars",
    "material",
    "qty",
    "quantity",
    "stock",
    "available",
    "balance",
    "closing",
    "price",
    "rate",
    "mrp",
    "cost",
    "unit",
    "uom",
    "brand",
    "make",
    "category",
    "barcode",
    "hsn",
    "gst",
    "tax",
    "warehouse",
    "location",
    "bin",
    "rack",
    "condition",
    "code",
    "id",
}


class ExcelReaderError(Exception):
    """Base error for workbook reading failures."""


class WorkbookNotFoundError(ExcelReaderError):
    """Raised when the specified workbook file does not exist."""


class UnsupportedWorkbookFormatError(ExcelReaderError):
    """Raised when the file extension is not .xlsx or .xlsm."""


class WorkbookLockedError(ExcelReaderError):
    """Raised when the workbook is locked or inaccessible due to permissions."""


class WorkbookReadError(ExcelReaderError):
    """Raised when a workbook cannot be parsed or a worksheet is missing."""


@dataclass(frozen=True, slots=True)
class _MergedRange:
    min_col: int  # 1-based
    min_row: int  # 1-based
    max_col: int  # 1-based
    max_row: int  # 1-based


def _validate_workbook_path(file_path: str | Path) -> Path:
    path = Path(file_path)
    if not path.exists() or not path.is_file():
        raise WorkbookNotFoundError(f"Workbook not found: {path}")
    if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise UnsupportedWorkbookFormatError(
            f"Unsupported file format '{path.suffix}'. Please select an .xlsx or .xlsm file."
        )
    # Check file readability early to surface Windows file locks cleanly.
    try:
        with open(path, "rb") as fh:
            fh.read(4)
    except PermissionError as exc:
        raise WorkbookLockedError(
            f"'{path.name}' is currently locked or open in another program. "
            "Close it in Excel and try again."
        ) from exc
    except OSError as exc:
        raise WorkbookReadError(f"Unable to open '{path.name}': {exc}") from exc
    return path


def _open_readonly_workbook(path: Path, *, data_only: bool) -> openpyxl.Workbook:
    try:
        return openpyxl.load_workbook(
            filename=path, read_only=True, data_only=data_only
        )
    except PermissionError as exc:
        raise WorkbookLockedError(
            f"'{path.name}' is locked by another process. Close it and try again."
        ) from exc
    except (InvalidFileException, zipfile.BadZipFile, KeyError, ValueError) as exc:
        raise WorkbookReadError(
            f"'{path.name}' is not a valid Excel (.xlsx/.xlsm) workbook: {exc}"
        ) from exc
    except OSError as exc:
        raise WorkbookReadError(f"Failed to read '{path.name}': {exc}") from exc


def _resolve_worksheet_xml_path(zf: zipfile.ZipFile, worksheet_name: str) -> str | None:
    """Locate the internal zip XML path for a named worksheet."""
    try:
        workbook_xml = zf.read("xl/workbook.xml")
        rels_xml = zf.read("xl/_rels/workbook.xml.rels")
    except KeyError:
        return None

    rel_map: dict[str, str] = {}
    rels_root = ET.fromstring(rels_xml)
    for rel in rels_root:
        rel_id = rel.attrib.get("Id")
        target = rel.attrib.get("Target")
        if rel_id and target:
            normalized = target.lstrip("/")
            if not normalized.startswith("xl/"):
                normalized = f"xl/{normalized}"
            rel_map[rel_id] = normalized

    wb_root = ET.fromstring(workbook_xml)
    for elem in wb_root.iter():
        if elem.tag.endswith("}sheet") or elem.tag == "sheet":
            if elem.attrib.get("name") == worksheet_name:
                for attr_name, attr_val in elem.attrib.items():
                    if attr_name.endswith("}id") or attr_name == "r:id":
                        return rel_map.get(attr_val)
    return None


def _extract_merged_ranges(path: Path, worksheet_name: str) -> list[_MergedRange]:
    """Parse <mergeCells> from the worksheet XML without loading full DOM in openpyxl."""
    ranges: list[_MergedRange] = []
    try:
        with zipfile.ZipFile(path, "r") as zf:
            sheet_xml_path = _resolve_worksheet_xml_path(zf, worksheet_name)
            if not sheet_xml_path or sheet_xml_path not in zf.namelist():
                return []
            with zf.open(sheet_xml_path, "r") as xml_stream:
                for _event, elem in ET.iterparse(xml_stream, events=("end",)):
                    if elem.tag.endswith("}mergeCell") or elem.tag == "mergeCell":
                        ref = elem.attrib.get("ref")
                        if ref:
                            min_col, min_row, max_col, max_row = range_boundaries(ref)
                            if (
                                min_col is not None
                                and min_row is not None
                                and max_col is not None
                                and max_row is not None
                            ):
                                ranges.append(
                                    _MergedRange(min_col, min_row, max_col, max_row)
                                )
                    elem.clear()
    except (zipfile.BadZipFile, ET.ParseError, KeyError, ValueError) as exc:
        logger.warning(
            "Could not parse merged cells for '%s' in %s: %s",
            worksheet_name,
            path.name,
            exc,
        )
        return []
    ranges.sort(key=lambda r: (r.min_row, r.min_col))
    return ranges


class _MergePropagator:
    """Streams rows 1..N while propagating top-left values across merged ranges."""

    def __init__(self, merged_ranges: list[_MergedRange]) -> None:
        self._sorted_ranges = merged_ranges
        self._cursor = 0
        self._active: list[tuple[_MergedRange, Any]] = []
        self._max_merge_col = max((r.max_col for r in merged_ranges), default=0)

    def max_col_for_row(self, row_num: int, raw_len: int) -> int:
        if not self._sorted_ranges:
            return raw_len
        relevant_max = max(
            (r.max_col for r, _ in self._active if r.min_row <= row_num <= r.max_row),
            default=0,
        )
        return max(raw_len, relevant_max)

    def apply(self, row_num: int, raw_values: tuple[Any, ...]) -> list[Any]:
        if not self._sorted_ranges:
            return list(raw_values)

        # Prune expired ranges
        self._active = [
            (rng, val) for rng, val in self._active if row_num <= rng.max_row
        ]

        # Activate ranges starting on this row
        while (
            self._cursor < len(self._sorted_ranges)
            and self._sorted_ranges[self._cursor].min_row <= row_num
        ):
            rng = self._sorted_ranges[self._cursor]
            self._cursor += 1
            if row_num <= rng.max_row:
                top_left_val = (
                    raw_values[rng.min_col - 1]
                    if rng.min_col - 1 < len(raw_values)
                    else None
                )
                self._active.append((rng, top_left_val))

        if not self._active:
            return list(raw_values)

        target_len = max(
            len(raw_values), max(rng.max_col for rng, _ in self._active)
        )
        out = list(raw_values) + [None] * max(0, target_len - len(raw_values))
        for rng, top_left_val in self._active:
            if top_left_val is None:
                continue
            for col in range(rng.min_col, rng.max_col + 1):
                idx = col - 1
                if out[idx] is None:
                    out[idx] = top_left_val
        return out


def _is_row_empty(values: list[Any]) -> bool:
    for val in values:
        if val is None:
            continue
        if isinstance(val, str):
            if val.strip():
                return False
        else:
            return False
    return True


def _clean_cell_text(val: Any) -> str:
    if val is None:
        return ""
    return re.sub(r"\s+", " ", str(val)).strip()


def _is_numeric_like(val: Any) -> bool:
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return True
    if isinstance(val, str):
        cleaned = re.sub(r"[₹$,\s]|rs\.?", "", val.strip(), flags=re.IGNORECASE)
        if not cleaned:
            return False
        try:
            float(cleaned)
            return True
        except ValueError:
            return False
    return False


def _score_header_row(
    row_num: int,
    values: list[Any],
    max_width: int,
    merged_ranges: list[_MergedRange],
) -> HeaderCandidate:
    cleaned = [_clean_cell_text(v) for v in values]
    non_empty_indices = [i for i, txt in enumerate(cleaned) if txt]
    non_empty_vals = [cleaned[i] for i in non_empty_indices]
    non_empty_count = len(non_empty_vals)

    if non_empty_count == 0:
        return HeaderCandidate(row_number=row_num, score=0.0, non_empty_count=0)

    text_cells = sum(
        1 for i in non_empty_indices if not _is_numeric_like(values[i])
    )
    text_ratio = text_cells / non_empty_count
    uniqueness_ratio = len({v.lower() for v in non_empty_vals}) / non_empty_count
    width_coverage = non_empty_count / max(max_width, 1)

    keyword_hits = 0
    for val in non_empty_vals:
        tokens = set(re.findall(r"[a-z0-9]+", val.lower()))
        if tokens & _HEADER_HINT_TOKENS:
            keyword_hits += 1
    keyword_ratio = keyword_hits / non_empty_count

    # Penalize wide horizontal merged title banners on this row
    banner_penalty = 0.0
    for rng in merged_ranges:
        if rng.min_row <= row_num <= rng.max_row:
            span = rng.max_col - rng.min_col + 1
            if span >= max(3, int(max_width * 0.6)):
                banner_penalty = 35.0
                break

    single_cell_penalty = 30.0 if non_empty_count == 1 else 0.0

    score = (
        (text_ratio * 30.0)
        + (uniqueness_ratio * 20.0)
        + (width_coverage * 20.0)
        + (keyword_ratio * 30.0)
        + min(non_empty_count, 10) * 1.2
        - banner_penalty
        - single_cell_penalty
        - (row_num - 1) * 0.15
    )
    return HeaderCandidate(
        row_number=row_num,
        score=round(score, 2),
        non_empty_count=non_empty_count,
        preview_values=tuple(v for v in non_empty_vals[:6]),
    )


def _trim_trailing_none(values: list[Any], target_width: int) -> list[Any]:
    if len(values) < target_width:
        return values + [None] * (target_width - len(values))
    return values[:target_width]


def list_worksheets(file_path: str | Path) -> list[str]:
    """Return all worksheet names in an .xlsx or .xlsm workbook without modifying it."""
    path = _validate_workbook_path(file_path)
    wb = _open_readonly_workbook(path, data_only=True)
    try:
        sheets = list(wb.sheetnames)
        if not sheets:
            raise WorkbookReadError(f"Workbook '{path.name}' contains no worksheets.")
        return sheets
    finally:
        wb.close()


def detect_header_candidates(
    file_path: str | Path,
    worksheet_name: str,
    scan_limit: int = HEADER_SCAN_LIMIT,
) -> list[HeaderCandidate]:
    """Scan top rows and rank candidate header rows."""
    path = _validate_workbook_path(file_path)
    merged_ranges = _extract_merged_ranges(path, worksheet_name)
    propagator = _MergePropagator(merged_ranges)

    wb = _open_readonly_workbook(path, data_only=True)
    try:
        if worksheet_name not in wb.sheetnames:
            raise WorkbookReadError(
                f"Worksheet '{worksheet_name}' not found in '{path.name}'."
            )
        ws = wb[worksheet_name]
        raw_rows: list[tuple[int, list[Any]]] = []
        max_width = 0
        non_empty_seen = 0
        for row_num, raw_vals in enumerate(ws.iter_rows(values_only=True), start=1):
            resolved = propagator.apply(row_num, raw_vals)
            if not _is_row_empty(resolved):
                raw_rows.append((row_num, resolved))
                last_non_empty = max(
                    (i + 1 for i, v in enumerate(resolved) if _clean_cell_text(v)),
                    default=0,
                )
                max_width = max(max_width, last_non_empty)
                non_empty_seen += 1
                if non_empty_seen >= scan_limit:
                    break
    finally:
        wb.close()

    if not raw_rows:
        return [HeaderCandidate(row_number=1, score=0.0, non_empty_count=0)]

    candidates = [
        _score_header_row(row_num, vals, max_width, merged_ranges)
        for row_num, vals in raw_rows
    ]
    candidates.sort(key=lambda c: (-c.score, c.row_number))
    return candidates


def _build_columns(header_values: list[Any], effective_width: int) -> list[ColumnInfo]:
    padded = _trim_trailing_none(header_values, effective_width)
    raw_names = [_clean_cell_text(v) for v in padded]
    counts = Counter(name.lower() for name in raw_names if name)

    columns: list[ColumnInfo] = []
    for idx, raw_name in enumerate(raw_names):
        col_letter = get_column_letter(idx + 1)
        is_blank = raw_name == ""
        is_duplicate = (not is_blank) and counts[raw_name.lower()] > 1
        if is_blank:
            display_name = f"Unnamed Column (Col {col_letter})"
        elif is_duplicate:
            display_name = f"{raw_name} (Col {col_letter})"
        else:
            display_name = raw_name
        columns.append(
            ColumnInfo(
                index=idx,
                col_letter=col_letter,
                raw_name=raw_name,
                display_name=display_name,
                is_blank=is_blank,
                is_duplicate=is_duplicate,
            )
        )
    return columns


def _check_uncached_formulas(
    path: Path,
    worksheet_name: str,
    header_row: int,
    sample_rows: list[tuple[int, list[Any]]],
) -> bool:
    """Check whether any None cell in preview rows is actually an uncached formula."""
    if not sample_rows:
        return False
    max_preview_row = max(r_num for r_num, _ in sample_rows)
    has_missing_candidate = any(
        cell is None for _r, row_vals in sample_rows for cell in row_vals
    )
    if not has_missing_candidate:
        return False

    sample_lookup = {r_num: row_vals for r_num, row_vals in sample_rows}
    wb = _open_readonly_workbook(path, data_only=False)
    try:
        ws = wb[worksheet_name]
        for row_num, raw_vals in enumerate(
            ws.iter_rows(max_row=max_preview_row, values_only=True), start=1
        ):
            if row_num <= header_row or row_num not in sample_lookup:
                continue
            cached_vals = sample_lookup[row_num]
            for idx, formula_val in enumerate(raw_vals):
                if (
                    isinstance(formula_val, str)
                    and formula_val.startswith("=")
                    and (idx >= len(cached_vals) or cached_vals[idx] is None)
                ):
                    return True
    finally:
        wb.close()
    return False


def read_sheet_preview(
    file_path: str | Path,
    worksheet_name: str,
    header_row: int | None = None,
    preview_limit: int = PREVIEW_ROW_LIMIT,
) -> SheetPreview:
    """Read worksheet metadata, detected columns, and sample data rows safely."""
    path = _validate_workbook_path(file_path)
    candidates = detect_header_candidates(path, worksheet_name)
    chosen_header_row = header_row if header_row is not None else candidates[0].row_number
    if chosen_header_row < 1:
        raise ValueError("header_row must be >= 1")

    merged_ranges = _extract_merged_ranges(path, worksheet_name)
    propagator = _MergePropagator(merged_ranges)

    wb = _open_readonly_workbook(path, data_only=True)
    header_vals: list[Any] = []
    raw_samples: list[tuple[int, list[Any]]] = []
    empty_rows_skipped = 0
    total_non_empty_data_rows = 0

    try:
        if worksheet_name not in wb.sheetnames:
            raise WorkbookReadError(
                f"Worksheet '{worksheet_name}' not found in '{path.name}'."
            )
        ws = wb[worksheet_name]
        for row_num, raw_vals in enumerate(ws.iter_rows(values_only=True), start=1):
            resolved = propagator.apply(row_num, raw_vals)
            if row_num < chosen_header_row:
                continue
            if row_num == chosen_header_row:
                header_vals = resolved
                continue
            if _is_row_empty(resolved):
                empty_rows_skipped += 1
                continue
            total_non_empty_data_rows += 1
            if len(raw_samples) < preview_limit:
                raw_samples.append((row_num, resolved))
    finally:
        wb.close()

    # Determine effective column width across header + preview rows
    header_width = max(
        (i + 1 for i, v in enumerate(header_vals) if _clean_cell_text(v)),
        default=0,
    )
    sample_width = max(
        (
            max((i + 1 for i, v in enumerate(vals) if _clean_cell_text(v)), default=0)
            for _r, vals in raw_samples
        ),
        default=0,
    )
    effective_width = max(header_width, sample_width, 1)

    columns = _build_columns(header_vals, effective_width)
    normalized_samples = [
        (r_num, _trim_trailing_none(vals, effective_width))
        for r_num, vals in raw_samples
    ]

    warnings: list[str] = []
    blank_cols = [c.col_letter for c in columns if c.is_blank]
    if blank_cols:
        warnings.append(
            f"Blank header(s) detected in column(s): {', '.join(blank_cols)}. "
            "Labeled automatically."
        )
    dup_names = sorted({c.raw_name for c in columns if c.is_duplicate})
    if dup_names:
        warnings.append(
            f"Duplicate column header(s) detected ({', '.join(dup_names)}). "
            "Column letters appended."
        )
    if _check_uncached_formulas(path, worksheet_name, chosen_header_row, normalized_samples):
        warnings.append(
            "Some formula cells have no cached values. Open and save the workbook in Excel "
            "if calculated values appear blank."
        )
    if not normalized_samples:
        warnings.append("No non-empty data rows were found below the selected header row.")

    return SheetPreview(
        worksheet_name=worksheet_name,
        header_row=chosen_header_row,
        columns=columns,
        sample_rows=normalized_samples,
        total_rows_scanned=total_non_empty_data_rows,
        warnings=warnings,
        detected_header_candidates=candidates,
    )


def iter_data_rows(
    file_path: str | Path,
    worksheet_name: str,
    header_row: int,
    column_count: int | None = None,
    max_rows: int | None = None,
) -> Iterator[tuple[int, list[Any]]]:
    """Lazily yield (excel_row_number, values) for non-empty rows below header_row."""
    if header_row < 1:
        raise ValueError("header_row must be >= 1")
    path = _validate_workbook_path(file_path)
    merged_ranges = _extract_merged_ranges(path, worksheet_name)
    propagator = _MergePropagator(merged_ranges)

    wb = _open_readonly_workbook(path, data_only=True)
    yielded = 0
    try:
        if worksheet_name not in wb.sheetnames:
            raise WorkbookReadError(
                f"Worksheet '{worksheet_name}' not found in '{path.name}'."
            )
        ws = wb[worksheet_name]
        for row_num, raw_vals in enumerate(ws.iter_rows(values_only=True), start=1):
            resolved = propagator.apply(row_num, raw_vals)
            if row_num <= header_row:
                continue
            if _is_row_empty(resolved):
                continue
            row_out = (
                _trim_trailing_none(resolved, column_count)
                if column_count is not None
                else resolved
            )
            yield (row_num, row_out)
            yielded += 1
            if max_rows is not None and yielded >= max_rows:
                break
    finally:
        wb.close()
