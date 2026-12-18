# Backend deploy (Heroku)

- App: `spare-setu` → https://spare-setu-703291f54fc9.herokuapp.com (health: `/health`)
- Stack: `container`. Heroku builds `backend/Dockerfile` from the root `heroku.yml`; `app/` is not deployed.
- Deploy: from the repo root, `git push heroku main` (remote added with `heroku git:remote -a spare-setu`).
- Migrations run in the release phase (`bun src/scripts/migrate.ts`). If they fail, the new release doesn't go live.
  In `heroku.yml`, each `release.command` entry must be one complete command string. Heroku runs only the first list item, so splitting the args runs bare `bun`.
- Config vars come from `backend/.env.prod` (gitignored), except `PORT`, which Heroku sets. `TRUST_PROXY=true` is set because the Heroku router sits in front of the app.
- Manual migration: `heroku run -a spare-setu "bun src/scripts/migrate.ts"`.
- Logs: `heroku logs -a spare-setu --tail`.
