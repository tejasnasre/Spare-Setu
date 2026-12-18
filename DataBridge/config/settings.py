"""Application settings and logging configuration for DataBridge."""

from __future__ import annotations

import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path

APP_NAME = "DataBridge"
APP_VERSION = "0.3.0"

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
LOG_DIR = BASE_DIR / "logs"

DEFAULT_API_BASE_URL = os.environ.get("DATABRIDGE_API_URL", "http://localhost:3000")

PREVIEW_ROW_LIMIT = 100
HEADER_SCAN_LIMIT = 30
SAMPLE_VALUES_PER_COLUMN = 3


def get_db_path() -> Path:
    """Return the configured SQLite database path, ensuring parent directory exists."""
    env_override = os.environ.get("DATABRIDGE_DB_PATH")
    path = Path(env_override) if env_override else DATA_DIR / "databridge.db"
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def get_session_store_path() -> Path:
    """Return the protected session cookie store path."""
    env_override = os.environ.get("DATABRIDGE_SESSION_PATH")
    path = Path(env_override) if env_override else DATA_DIR / "session.dpapi"
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def configure_logging(level: int = logging.INFO) -> logging.Logger:
    """Configure application-wide file and console logging."""
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log_file = LOG_DIR / "databridge.log"

    root_logger = logging.getLogger("databridge")
    if root_logger.handlers:
        return root_logger

    root_logger.setLevel(level)
    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    file_handler = RotatingFileHandler(
        log_file, maxBytes=2 * 1024 * 1024, backupCount=3, encoding="utf-8"
    )
    file_handler.setFormatter(formatter)
    root_logger.addHandler(file_handler)

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(formatter)
    root_logger.addHandler(stream_handler)

    return root_logger
