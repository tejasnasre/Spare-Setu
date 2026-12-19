# DataBridge

Desktop Excel Inventory Synchronization application (Python 3.12+, PySide6, OpenPyXL, SQLite).

## Stack & Commands

Run all commands from inside `DataBridge/` using the local virtual environment (`.venv`).

- Create venv (if missing): `python -m venv .venv`
- Install dependencies: `.\.venv\Scripts\python -m pip install -r requirements.txt`
- Run desktop app: `.\.venv\Scripts\python app.py`
- Run tests: `$env:QT_QPA_PLATFORM="offscreen"; .\.venv\Scripts\python -m pytest -v`
- Compile / syntax check: `.\.venv\Scripts\python -m compileall app.py config core database desktop tests`

## Architecture Rules

- Keep UI (`desktop/`), business logic (`core/`), persistence (`database/`), API/auth services (`services/`), and configuration (`config/`) strictly separated.
- Use Python type hints, explicit error handling, and `logging` (configured in `config/settings.py`).
- Never silently discard user data or modify source Excel files during read/mapping operations.
- Use SQLite transactions for all state writes.
