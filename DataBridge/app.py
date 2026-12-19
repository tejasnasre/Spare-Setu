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
from desktop.icons import make_svg_icon
from desktop.main_window import MainWindow


def _set_windows_app_id() -> None:
    if sys.platform == "win32":
        try:
            import ctypes

            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(
                "SpareSetu.DataBridge.Desktop"
            )
        except Exception:
            pass


def main() -> int:
    """Initialize logging, SQLite persistence, and the PySide6 desktop GUI."""
    _set_windows_app_id()
    logger = configure_logging()
    logger.info("Starting %s", APP_NAME)

    app = QApplication(sys.argv)
    app.setApplicationName(APP_NAME)
    app.setStyle("Fusion")
    app.setWindowIcon(make_svg_icon("brand", "#d97706", 32))

    with LocalDatabase() as db:
        window = MainWindow(db)
        window.show()
        return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
