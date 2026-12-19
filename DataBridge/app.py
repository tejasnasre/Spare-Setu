"""Desktop application entrypoint for DataBridge."""

from __future__ import annotations

from pathlib import Path
import sys

# Ensure DataBridge/ is importable regardless of working directory.
_BASE_DIR = Path(__file__).resolve().parent
if str(_BASE_DIR) not in sys.path:
    sys.path.insert(0, str(_BASE_DIR))

from PySide6.QtWidgets import QApplication

from config.settings import APP_NAME, configure_logging
from database.local_db import LocalDatabase
from desktop.main_window import MainWindow


def main() -> int:
    """Initialize logging, SQLite persistence, and the PySide6 desktop GUI."""
    logger = configure_logging()
    logger.info("Starting %s", APP_NAME)

    app = QApplication(sys.argv)
    app.setApplicationName(APP_NAME)
    app.setStyle("Fusion")

    with LocalDatabase() as db:
        window = MainWindow(db)
        window.show()
        return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
