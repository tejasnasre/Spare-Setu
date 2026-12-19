"""Application settings and logging configuration for DataBridge."""

from __future__ import annotations

import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sys

APP_NAME = "DataBridge"
APP_VERSION = "0.3.0"
APP_ORG = "SpareSetu"

IS_FROZEN = bool(getattr(sys, "frozen", False))
_SOURCE_DIR = Path(__file__).resolve().parent.parent

if IS_FROZEN:
    RESOURCE_DIR = Path(getattr(sys, "_MEIPASS", Path(sys.executable).resolve().parent))
    EXECUTABLE_DIR = Path(sys.executable).resolve().parent
    _local_appdata = Path(
        os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local")
    )
    APP_DATA_ROOT = _local_appdata / APP_ORG / APP_NAME
else:
    RESOURCE_DIR = _SOURCE_DIR
    EXECUTABLE_DIR = _SOURCE_DIR
    APP_DATA_ROOT = _SOURCE_DIR

BASE_DIR = RESOURCE_DIR
SAMPLES_DIR = RESOURCE_DIR / "samples"
DATA_DIR = APP_DATA_ROOT / "data"
LOG_DIR = APP_DATA_ROOT / "logs"
ENV_FILE_PATH = (
    EXECUTABLE_DIR / ".env"
    if (EXECUTABLE_DIR / ".env").exists()
    else (APP_DATA_ROOT / ".env" if IS_FROZEN and (APP_DATA_ROOT / ".env").exists() else RESOURCE_DIR / ".env")
)

DEFAULT_DEV_API_URL = "http://localhost:3000"
DEFAULT_PROD_API_URL = "https://spare-setu-703291f54fc9.herokuapp.com"

ENV_ALIASES: dict[str, str] = {
    "dev": "development",
    "development": "development",
    "local": "development",
    "prod": "production",
    "production": "production",
    "hosted": "production",
}


def load_env_file(env_path: Path | None = None, *, override: bool = False) -> dict[str, str]:
    """Load key=value pairs from a .env file into os.environ without external dependencies."""
    target = env_path or ENV_FILE_PATH
    loaded: dict[str, str] = {}
    if not target.exists():
        return loaded

    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        key, _, val = line.partition("=")
        key = key.strip()
        val = val.strip()
        if not key:
            continue
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
            val = val[1:-1]
        loaded[key] = val
        if override or key not in os.environ:
            os.environ[key] = val
    return loaded


def get_active_env() -> str:
    """Return normalized active environment ('development' or 'production')."""
    default_env = "production" if IS_FROZEN else "development"
    raw = (os.environ.get("DATABRIDGE_ENV") or default_env).strip().lower()
    return ENV_ALIASES.get(raw, default_env)


def get_env_urls() -> dict[str, str]:
    """Return normalized base URLs configured for development and production."""
    dev_url = (os.environ.get("DATABRIDGE_DEV_API_URL") or DEFAULT_DEV_API_URL).strip().rstrip("/")
    prod_url = (os.environ.get("DATABRIDGE_PROD_API_URL") or DEFAULT_PROD_API_URL).strip().rstrip("/")
    return {
        "development": dev_url or DEFAULT_DEV_API_URL,
        "production": prod_url or DEFAULT_PROD_API_URL,
    }


def get_api_base_url(env_name: str | None = None) -> str:
    """Resolve the active Spare Setu backend API base URL."""
    urls = get_env_urls()
    if env_name is not None:
        normalized = ENV_ALIASES.get(env_name.strip().lower(), "development")
        return urls[normalized]

    explicit = (os.environ.get("DATABRIDGE_API_URL") or "").strip().rstrip("/")
    if explicit:
        return explicit
    return urls[get_active_env()]


def _load_default_env_files() -> None:
    """Load .env overrides in precedence order (exe dir -> AppData -> bundled resource)."""
    candidates: list[Path] = [EXECUTABLE_DIR / ".env"]
    if IS_FROZEN:
        candidates.append(APP_DATA_ROOT / ".env")
    if RESOURCE_DIR != EXECUTABLE_DIR:
        candidates.append(RESOURCE_DIR / ".env")
    for candidate in candidates:
        load_env_file(candidate, override=False)


_load_default_env_files()
DEFAULT_API_BASE_URL = get_api_base_url()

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
