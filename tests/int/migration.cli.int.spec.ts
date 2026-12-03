import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { exitCodeFor, parseArgs, writeReportFiles } from '@/migration/cli'
import { MigrationError } from '@/migration/import/errors'
import type { ImportReport } from '@/migration/report'
import { buildLegacyFixture } from '../helpers/legacyFixture'

/** Holds the fake legacy site and the report folder of the command run. */
let tmp: string
/** Where `writeReportFiles` writes in the report-file test. */
let tmpDir: string
let reportDir: string

beforeAll(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
  tmpDir = await mkdtemp(path.join(os.tmpdir(), 'menubook-report-'))
  reportDir = path.join(tmp, 'report')
})

afterAll(async () => {
  await rm(tmp, { recursive: true, force: true })
  await rm(tmpDir, { recursive: true, force: true })
})

/** The report of a successful dry run with nothing missing, skipped or wrong, with `over` applied. */
function sampleReport(over: Partial<ImportReport>): ImportReport {
  return {
    ok: true,
    dryRun: true,
    database: 'menubook_test',
    legacyRoot: path.resolve('legacy'),
    wpUploadsRoot: null,
    counts: { books: 0, slidePages: 0, reviewPages: 0, reviewCategories: 0, reviews: 0, positionPages: 0, formPages: 0, mediaCreated: 0, mediaReused: 0 },
    pages: [],
    missingLegacyFiles: [],
    missingWpFiles: [],
    skipped: [],
    issues: [],
    ...over,
  }
}

it('parses arguments with defaults', () => {
  expect(parseArgs(['--legacy', '..'])).toEqual({ legacyRoot: path.resolve('..'), wpUploadsRoot: null, fresh: false, confirmWipe: null, dryRun: false, strict: false, reportDir: path.resolve('.tmp/migration') })
  expect(parseArgs(['--legacy', 'a', '--wp-uploads', 'b', '--fresh', '--confirm-wipe', 'menubook', '--dry-run', '--strict', '--report-dir', 'r'])).toMatchObject({ wpUploadsRoot: path.resolve('b'), fresh: true, confirmWipe: 'menubook', dryRun: true, strict: true, reportDir: path.resolve('r') })
})
it.each([[[]], [['--legacy']], [['--legacy', '..', '--unknown']], [['--legacy', '..', '--confirm-wipe']]])('rejects bad arguments %j', (argv) => {
  expect(() => parseArgs(argv)).toThrow(MigrationError)
})
it('writes the four report files with copy-ready lists', async () => {
  const report = sampleReport({ missingLegacyFiles: ['a/b.webp', 'c d.webp'], missingWpFiles: [] })
  const files = await writeReportFiles(report, tmpDir)
  expect(files.map((f) => path.basename(f)).sort()).toEqual(['missing-legacy-files.txt', 'missing-wp-uploads.txt', 'report.json', 'report.txt'])
  expect(fs.readFileSync(path.join(tmpDir, 'missing-legacy-files.txt'), 'utf8')).toBe('a/b.webp\nc d.webp\n')
  expect(fs.readFileSync(path.join(tmpDir, 'missing-wp-uploads.txt'), 'utf8')).toBe('')
  expect(JSON.parse(fs.readFileSync(path.join(tmpDir, 'report.json'), 'utf8')).missingLegacyFiles).toEqual(['a/b.webp', 'c d.webp'])
})
it('chooses the exit code', () => {
  expect(exitCodeFor(sampleReport({ ok: false }), false)).toBe(1)
  expect(exitCodeFor(sampleReport({ missingWpFiles: ['x'] }), false)).toBe(0)
  expect(exitCodeFor(sampleReport({ missingWpFiles: ['x'] }), true)).toBe(2)
  expect(exitCodeFor(sampleReport({ skipped: [{ what: 'slide', where: '/', reason: 'r' }] }), true)).toBe(2)
  expect(exitCodeFor(sampleReport({}), true)).toBe(0)
})
it('runs end to end as a command in dry-run mode', async () => {
  const fx = await buildLegacyFixture(tmp)
  const result = spawnSync('npm', ['run', 'migrate:legacy', '--', '--legacy', fx.root, '--dry-run', '--report-dir', reportDir], { encoding: 'utf8', shell: true, env: process.env })
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('gone.webp')
  expect(fs.existsSync(path.join(reportDir, 'report.json'))).toBe(true)
}, 120_000)
