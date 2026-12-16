import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { sql } from '@payloadcms/db-postgres'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { isDevDatabase } from '@/lib/database'
import { buildLegacyFixture } from '../helpers/legacyFixture'
import { getTestPayload } from '../helpers/testPayload'

const MIGRATIONS_DIR = path.resolve('src/migrations')
const SCRATCH_DB = 'menubook_migrate_test'
const MISSING_DB = 'menubook_missing_test'

describe('isDevDatabase', () => {
  it.each([
    ['postgres://menubook:menubook@127.0.0.1:5433/menubook', true],
    ['postgres://menubook:menubook@127.0.0.1:5433/menubook_test', true],
    ['postgres://menubook:menubook@127.0.0.1:5433/menubook_test?sslmode=disable', true],
    ['postgres://app:secret@127.0.0.1:5432/menubook_prod', false],
    [`postgres://menubook:menubook@127.0.0.1:5433/${SCRATCH_DB}`, false],
    ['postgres://menubook:menubook@127.0.0.1:5433/', false],
    ['', false],
    [undefined, false],
  ])('%s → %s', (url, expected) => {
    expect(isDevDatabase(url)).toBe(expected)
  })
})

describe('migrations', () => {
  let payload: Payload
  const newPool = (options: { connectionString?: string }) => {
    if (!payload.db.pg) throw new Error('the test database is not a node-postgres one')
    return new payload.db.pg.Pool(options)
  }
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  it('the latest migration snapshot matches the collections (after changing them: npm run payload -- migrate:create <name>)', async () => {
    const latest = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.json')).sort().at(-1) ?? ''
    expect(latest).not.toBe('')
    const snapshot = JSON.parse(readFileSync(path.join(MIGRATIONS_DIR, latest), 'utf8'))
    const { generateDrizzleJson, generateMigration } = payload.db.requireDrizzleKit()
    const current = await generateDrizzleJson(payload.db.schema)
    expect(await generateMigration(snapshot, current)).toEqual([])
  })

  describe('on an empty database', () => {
    const scratchUrl = (process.env.DATABASE_URL ?? '').replace(/\/menubook_test$/, `/${SCRATCH_DB}`)
    const dropScratch = () => payload.db.drizzle.execute(sql.raw(`DROP DATABASE IF EXISTS "${SCRATCH_DB}" WITH (FORCE)`))

    beforeAll(async () => {
      await dropScratch()
      await payload.db.drizzle.execute(sql.raw(`CREATE DATABASE "${SCRATCH_DB}"`))
    })
    afterAll(dropScratch)

    it('`npm run migrate` records its migrations there and builds the schema the pushed test database has', async () => {
      const result = spawnSync('npm', ['run', 'migrate'], { encoding: 'utf8', shell: true, env: { ...process.env, DATABASE_URL: scratchUrl } })
      expect(result.status, result.stdout + result.stderr).toBe(0)

      const scratch = newPool({ connectionString: scratchUrl })
      const test = newPool({ connectionString: process.env.DATABASE_URL })
      try {
        const ran = await scratch.query('SELECT batch FROM payload_migrations')
        expect(ran.rows.length).toBeGreaterThan(0)
        expect(ran.rows.every((row) => Number(row.batch) === 1)).toBe(true)
        for (const query of [COLUMNS, ENUMS]) {
          expect((await scratch.query(query)).rows).toEqual((await test.query(query)).rows)
        }
      } finally {
        await scratch.end()
        await test.end()
      }
    }, 180_000)

    it('the review languages migration shows a review in every language unless it was hidden, and keeps its list column', async () => {
      const file = readdirSync(MIGRATIONS_DIR).find((f) => f.endsWith('_review_show_in.ts'))
      expect(file, 'npm run payload -- migrate:create review_show_in').toBeDefined()
      type Step = (args: never) => Promise<void>
      const migration = (await import(pathToFileURL(path.join(MIGRATIONS_DIR, file!)).href)) as { up: Step; down: Step }
      const scratch = newPool({ connectionString: scratchUrl })
      const args = { db: drizzle({ client: scratch }), payload, req: {} } as never
      const preference = (key: string) => scratch.query('SELECT value FROM payload_preferences WHERE key = $1', [key]).then((r) => r.rows[0].value)
      try {
        await migration.down(args)
        const book = (await scratch.query(`INSERT INTO books (name, slug, home_layout) VALUES ('main', 'main', 'main') RETURNING id`)).rows[0].id
        const media = (await scratch.query('INSERT INTO media DEFAULT VALUES RETURNING id')).rows[0].id
        const reviews = (
          await scratch.query('INSERT INTO reviews (book_id, card_image_id, visible) VALUES ($1, $2, true), ($1, $2, false), ($1, $2, NULL) RETURNING id', [book, media])
        ).rows.map((row) => row.id)
        const otherColumns = { columns: [{ accessor: 'visible', active: true }] }
        await scratch.query(`INSERT INTO payload_preferences (key, value) VALUES ('collection-reviews', $1), ('collection-slide-pages', $2)`, [
          { columns: [{ accessor: 'alt', active: true }, { accessor: 'visible', active: false }], sort: '-visible', limit: 10 },
          otherColumns,
        ])

        await migration.up(args)

        const shown = await scratch.query(
          'SELECT parent_id, array_agg(value::text ORDER BY "order") AS show_in FROM reviews_show_in GROUP BY parent_id ORDER BY parent_id',
        )
        expect(shown.rows).toEqual([
          { parent_id: reviews[0], show_in: ['th', 'en', 'cn'] },
          { parent_id: reviews[2], show_in: ['th', 'en', 'cn'] },
        ])
        expect(await preference('collection-reviews')).toEqual({ columns: [{ accessor: 'alt', active: true }, { accessor: 'showIn', active: false }], limit: 10 })
        expect(await preference('collection-slide-pages')).toEqual(otherColumns)
      } finally {
        await scratch.query('TRUNCATE reviews, books, media, payload_preferences CASCADE').catch(() => undefined)
        await scratch.end()
      }
    }, 60_000)

    it('a `payload run` command (a dry-run import) does not push the schema to it', async () => {
      const dir = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
      try {
        const fx = await buildLegacyFixture(dir)
        const args = ['run', 'migrate:legacy', '--', '--legacy', fx.root, '--dry-run', '--report-dir', path.join(dir, 'report')]
        const result = spawnSync('npm', args, { encoding: 'utf8', shell: true, env: { ...process.env, DATABASE_URL: scratchUrl } })
        expect(result.status, result.stdout + result.stderr).toBe(0)
        const scratch = newPool({ connectionString: scratchUrl })
        try {
          expect((await scratch.query('SELECT count(*)::int AS n FROM payload_migrations WHERE batch = -1')).rows[0].n).toBe(0)
        } finally {
          await scratch.end()
        }
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    }, 180_000)
  })

  describe('with a database name that does not exist', () => {
    const missingUrl = (process.env.DATABASE_URL ?? '').replace(/\/menubook_test$/, `/${MISSING_DB}`)
    const exists = async () =>
      (await payload.db.drizzle.execute(sql.raw(`SELECT 1 FROM pg_database WHERE datname = '${MISSING_DB}'`))).rows.length > 0
    afterAll(() => payload.db.drizzle.execute(sql.raw(`DROP DATABASE IF EXISTS "${MISSING_DB}" WITH (FORCE)`)))

    it('`npm run migrate` fails instead of creating it', async () => {
      expect(await exists()).toBe(false)
      const result = spawnSync('npm', ['run', 'migrate'], { encoding: 'utf8', shell: true, env: { ...process.env, DATABASE_URL: missingUrl } })
      expect(result.status).not.toBe(0)
      expect(await exists()).toBe(false)
    }, 180_000)
  })
})

const COLUMNS = `SELECT table_name, column_name, data_type, udt_name, is_nullable FROM information_schema.columns
  WHERE table_schema = 'public' ORDER BY table_name, column_name`
const ENUMS = `SELECT t.typname, e.enumlabel FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid ORDER BY t.typname, e.enumsortorder`
