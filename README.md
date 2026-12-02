# Menubook

Digital menu back office (Payload CMS) and public pages, built on Next.js 16 and PostgreSQL.

## Requirements

- Node.js `>=26.13.1` (or `^24.22.3`)
- npm (do not use yarn or pnpm)
- Docker (for the development database)

## Getting started

```bash
npm install
cp .env.example .env        # then set PAYLOAD_SECRET to a random 32-byte hex string
docker compose up -d        # Postgres 17 on host port 5433 (databases: menubook, menubook_test)
npm run dev                 # http://localhost:3000, admin at /admin
```

## Tests

Tests use the `menubook_test` database (settings in `test.env`).

```bash
npm run test:int            # Vitest integration tests
npx playwright install chromium   # once
npm run test:e2e            # Playwright e2e tests (starts its own dev server on port 3000)
```
