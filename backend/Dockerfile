# Production image for the API. Built by Heroku from ../heroku.yml (build context = backend/).
# Local check: docker build -t sparesetu-api . && docker run --env-file .env.prod -p 3000:3000 sparesetu-api
FROM oven/bun:1.4.5-slim

WORKDIR /app
ENV NODE_ENV=production

# curl lets Heroku stream release-phase (migration) logs.
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

COPY tsconfig.json ./
COPY drizzle ./drizzle
COPY src ./src

USER bun
# Heroku injects PORT; env.ts reads it.
CMD ["bun", "src/index.ts"]
