"""Tests for core.excel_reader (Phase 1)."""

from __future__ import annotations

import builtins
from pathlib import Path
import zipfile

import pytest

from core.excel_reader import (
    WorkbookLockedError,
    WorkbookNotFoundError,
    UnsupportedWorkbookFormatError,
    detect_header_candidates,
    iter_data_rows,
    list_worksheets,
    read_sheet_preview,
)
from tests.conftest import create_test_workbook


def test_list_worksheets_and_shifted_header_detection(tmp_path: Path) -> None:
    wb_path = create_test_workbook(
        tmp_path / "shifted.xlsx",
        sheets={
            "Summary": [["Report Generated", "2026-12-01"]],
            "Inventory": [
                ["ACME INDUSTRIAL SPARES", None, None, None],
                ["Godown Stock Sheet", None, None, None],
                [None, None, None, None],
                ["Part No", "Product Name", "Closing Qty", "Unit Price"],
                ["BRG-6205", "SKF Bearing 6205-2RS", 25, 420],
                [None, None, None, None],
                ["BLT-M10", "Hex Bolt M10", 150, 12.5],
            ],
        },
        merges={"Inventory": ["A1:D1"]},
    )

    sheets = list_worksheets(wb_path)
    assert sheets == ["Summary", "Inventory"]

    candidates = detect_header_candidates(wb_path, "Inventory")
    assert candidates[0].row_number == 4

    preview = read_sheet_preview(wb_path, "Inventory")
    assert preview.header_row == 4
    assert [c.display_name for c in preview.columns] == [
        "Part No",
        "Product Name",
        "Closing Qty",
        "Unit Price",
    ]
    # Empty row 6 is skipped, preserving row numbers 5 and 7
    assert [r_num for r_num, _vals in preview.sample_rows] == [5, 7]
    assert preview.sample_rows[0][1] == ["BRG-6205", "SKF Bearing 6205-2RS", 25, 420]


def test_blank_and_duplicate_column_headers(tmp_path: Path) -> None:
    wb_path = create_test_workbook(
        tmp_path / "headers.xlsx",
        sheets={
            "Sheet1": [
                ["Product Name", "", "Price", "Price", "Qty"],
                ["Valve 2 inch", "Brass", 500, 650, 10],
            ]
        },
    )

    preview = read_sheet_preview(wb_path, "Sheet1", header_row=1)
    names = [c.display_name for c in preview.columns]
    assert names == [
        "Product Name",
        "Unnamed Column (Col B)",
        "Price (Col C)",
        "Price (Col D)",
        "Qty",
    ]
    assert preview.columns[1].is_blank is True
    assert preview.columns[2].is_duplicate is True
    assert preview.columns[3].is_duplicate is True
    assert len(preview.warnings) >= 2


def test_merged_cells_in_headers_and_data_rows(tmp_path: Path) -> None:
    wb_path = create_test_workbook(
        tmp_path / "merged.xlsx",
        sheets={
            "Stock": [
                ["Brand", "Product Name", "Qty", "Warehouse"],
                ["SKF", "Bearing 6204", 10, "Rack A"],
                [None, "Bearing 6205", 20, "Rack A"],
            ]
        },
        merges={"Stock": ["A2:A3"]},
    )

    preview = read_sheet_preview(wb_path, "Stock", header_row=1)
    assert preview.sample_rows[0][1][0] == "SKF"
    assert preview.sample_rows[1][1][0] == "SKF"


def test_uncached_formula_warning_and_cached_formula_value(tmp_path: Path) -> None:
    # Uncached formula written by openpyxl has no <v> cached result in XML
    uncached_path = create_test_workbook(
        tmp_path / "formulas.xlsx",
        sheets={
            "Items": [
                ["Product Name", "Qty", "Total"],
                ["Gearbox Oil", 5, "=B2*100"],
            ]
        },
    )
    preview = read_sheet_preview(uncached_path, "Items", header_row=1)
    assert preview.sample_rows[0][1][2] is None
    assert any("formula" in w.lower() for w in preview.warnings)

    # Inject a cached <v>500</v> into sheet1.xml to simulate an Excel-saved formula
    cached_path = tmp_path / "formulas_cached.xlsx"
    with zipfile.ZipFile(uncached_path, "r") as zin, zipfile.ZipFile(
        cached_path, "w"
    ) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == "xl/worksheets/sheet1.xml":
                xml_text = data.decode("utf-8").replace(
                    "<f>B2*100</f>", "<f>B2*100</f><v>500</v>"
                )
                data = xml_text.encode("utf-8")
            zout.writestr(item, data)

    cached_preview = read_sheet_preview(cached_path, "Items", header_row=1)
    assert cached_preview.sample_rows[0][1][2] == 500
    assert not any("formula" in w.lower() for w in cached_preview.warnings)


def test_xlsm_macro_enabled_workbook_supported(tmp_path: Path) -> None:
    xlsm_path = create_test_workbook(
        tmp_path / "macro_inventory.xlsm",
        sheets={
            "MacrosStock": [
                ["Item", "Stock", "Rate"],
                ["Hydraulic Hose", 14, 890],
            ]
        },
    )
    assert list_worksheets(xlsm_path) == ["MacrosStock"]
    preview = read_sheet_preview(xlsm_path, "MacrosStock", header_row=1)
    assert preview.sample_rows[0][1] == ["Hydraulic Hose", 14, 890]


def test_missing_unsupported_and_locked_errors(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    with pytest.raises(WorkbookNotFoundError):
        list_worksheets(tmp_path / "does_not_exist.xlsx")

    csv_file = tmp_path / "legacy.xls"
    csv_file.write_text("a,b\n1,2\n", encoding="utf-8")
    with pytest.raises(UnsupportedWorkbookFormatError):
        list_worksheets(csv_file)

    real_xlsx = create_test_workbook(
        tmp_path / "locked.xlsx",
        sheets={"Sheet1": [["Product Name", "Qty"], ["Bolt", 5]]},
    )

    real_open = builtins.open

    def locked_open(file: object, *args: object, **kwargs: object) -> object:
        if Path(str(file)) == real_xlsx:
            raise PermissionError("WinError 32: file in use")
        return real_open(file, *args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr(builtins, "open", locked_open)
    with pytest.raises(WorkbookLockedError):
        list_worksheets(real_xlsx)


def test_streaming_iter_data_rows_large_sheet(tmp_path: Path) -> None:
    rows: list[list[object]] = [["Product Name", "Qty"]]
    rows.extend([[f"Part {i}", i] for i in range(1, 1201)])
    wb_path = create_test_workbook(tmp_path / "large.xlsx", sheets={"Data": rows})

    streamed = list(iter_data_rows(wb_path, "Data", header_row=1, column_count=2))
    assert len(streamed) == 1200
    assert streamed[0] == (2, ["Part 1", 1])
    assert streamed[-1] == (1201, ["Part 1200", 1200])
