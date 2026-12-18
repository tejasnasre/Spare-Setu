# Backend deploy (Heroku)

- App: `spare-setu` → https://spare-setu-703291f54fc9.herokuapp.com (health: `/health`)
- Stack: `container`. Heroku builds `backend/Dockerfile` from the root `heroku.yml`; `app/` is not deployed.
- CI/CD: `.github/workflows/ci.yml`.
  - On every PR and every push to `main`, it runs backend typecheck, migrations, and all tests (E2E included) against Postgres (pgvector) and Redis service containers, plus app typecheck and lint.
  - After a green push to `main`, if `backend/` or `heroku.yml` changed, it pushes to Heroku and polls `/health`.
  - The deploy uses the `HEROKU_API_KEY` repo secret, a dedicated token from `heroku authorizations` named "GitHub Actions deploy (Spare-Setu)". To revoke it: `heroku authorizations:revoke <id>`.
- Manual deploy: from the repo root, `git push heroku main` (remote added with `heroku git:remote -a spare-setu`).
- Migrations run in the release phase (`bun src/scripts/migrate.ts`). If they fail, the new release doesn't go live.
  In `heroku.yml`, each `release.command` entry must be one complete command string. Heroku runs only the first list item, so splitting the args runs bare `bun`.
- Config vars come from `backend/.env.prod` (gitignored), except `PORT`, which Heroku sets. `TRUST_PROXY=true` is set because the Heroku router sits in front of the app.
- Manual migration: `heroku run -a spare-setu "bun src/scripts/migrate.ts"`.
- Logs: `heroku logs -a spare-setu --tail`.
