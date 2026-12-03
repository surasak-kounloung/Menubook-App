# Menubook

Digital menu back office (Payload CMS) and public pages, built on Next.js 16 and PostgreSQL.

## Requirements

- Node.js `^22.23.5 || ^24.22.3 || >=26.13.1` (the `engines` field in `package.json`)
- npm (do not use yarn or pnpm)
- Docker (for the development database)

## Getting started

```bash
npm install
cp .env.example .env        # then set PAYLOAD_SECRET to a random 32-byte hex string
docker compose up -d        # Postgres 17 on 127.0.0.1:5433 (databases: menubook, menubook_test)
npm run dev                 # http://localhost:3000, admin at /admin
```

The first administrator: open `/admin` on an empty database and register. The first user registered
becomes an administrator (`admin`); every later user is created by an administrator and is an
editor (`editor`) unless the administrator chooses otherwise. The last administrator can be neither
deleted nor changed to an editor.

## Commands

```bash
npm run typecheck           # TypeScript, no output files
npm run lint                # ESLint (must report no errors and no warnings)
npm run generate:types      # after a collection or field change: rewrites src/payload-types.ts
npm run generate:importmap  # after adding an admin component: rewrites the admin import map
npm run build               # production build
```

## Tests

Tests use the `menubook_test` database (settings in `test.env`).

```bash
npm run test:int            # Vitest integration tests
npx playwright install chromium   # once
npm run test:e2e            # Playwright e2e tests (starts its own dev server on port 3000)
```

## Notes for later plans

- Pages have a read-only `title`, `<slug> (<book name>)`, written on every save of the page and used in link pickers. Renaming a book does not update the titles of its pages until each page is saved again.
- `reviews` uses Payload's `orderable: true`. The order key is the hidden text field `_order` (fractional index); new reviews are added at the end. Sort with `sort: '_order'`.
