"""Shared pytest fixtures and Excel workbook builders for DataBridge tests."""

from __future__ import annotations

import os
from pathlib import Path
import sys
from typing import Any

import openpyxl
import pytest
from PySide6.QtWidgets import QApplication

# Ensure DataBridge root is on sys.path
_DATABRIDGE_ROOT = Path(__file__).resolve().parent.parent
if str(_DATABRIDGE_ROOT) not in sys.path:
    sys.path.insert(0, str(_DATABRIDGE_ROOT))

from database.local_db import LocalDatabase  # noqa: E402


@pytest.fixture(scope="session")
def qapp() -> QApplication:
    """Provide a single headless QApplication for PySide6 widget tests."""
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    app = QApplication.instance()
    if app is None:
        app = QApplication([])
    assert isinstance(app, QApplication)
    return app


@pytest.fixture()
def temp_db(tmp_path: Path) -> LocalDatabase:
    """Provide an isolated SQLite database in a temporary directory."""
    db_path = tmp_path / "test_databridge.db"
    db = LocalDatabase(db_path)
    yield db
    db.close()


def create_test_workbook(
    path: Path,
    sheets: dict[str, list[list[Any]]],
    merges: dict[str, list[str]] | None = None,
) -> Path:
    """Create an .xlsx or .xlsm workbook from sheet-name -> rows mappings."""
    wb = openpyxl.Workbook()
    # Remove default sheet after creating custom ones
    default_sheet = wb.active
    for idx, (sheet_name, rows) in enumerate(sheets.items()):
        ws = default_sheet if idx == 0 else wb.create_sheet(title=sheet_name)
        ws.title = sheet_name
        for row in rows:
            ws.append(row)
        if merges and sheet_name in merges:
            for ref in merges[sheet_name]:
                ws.merge_cells(ref)
    wb.save(path)
    wb.close()
    return path
