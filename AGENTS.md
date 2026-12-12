# Spare-Setu

Monorepo containing the mobile app, the backend API, and project docs.

## Layout

| Folder      | What it is                                  | Agent guide          |
| ----------- | ------------------------------------------- | -------------------- |
| `app/`      | Expo / React Native mobile app (Expo Router) | `app/AGENTS.md`      |
| `backend/`  | Bun + TypeScript API (Elysia)                | `backend/AGENTS.md`  |
| `docs/`     | Architecture notes, API contracts, decisions | —                    |

Each subfolder has its own `AGENTS.md` with stack-specific rules and commands. Read it before working in that folder.

## Shared rules

- Package manager is **Bun** everywhere (`bun install`, `bun run`, `bunx`). Run commands from inside `app/` or `backend/`, not the root.
- TypeScript everywhere. Run the folder's typecheck/lint before declaring a task done.
- When an API changes, update the backend, the app callers, and `docs/` together.
- Never commit secrets. `.env` files stay local.
- Write lasting architecture/API decisions into `docs/`.

## Auto-commit

- After every meaningful change (feature built, bug fixed, refactor, docs update), commit automatically without asking. One logical change per commit.
- Before committing: run the affected folder's typecheck/lint and make sure it passes. Don't commit broken code.
- Stage only the files for that change (no `git add -A` blindly). Never stage `.env*` (except `.env.example`) or other secrets.
- Message format: short imperative summary, prefixed with scope, e.g. `app: add order details screen`, `backend: fix OTP expiry check`, `docs: document requests API`.
- Commit only — do not push unless asked.
