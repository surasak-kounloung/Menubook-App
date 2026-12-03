import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

import { exitCodeFor, main, parseArgs, writeReportFiles } from '@/migration/cli'
import { MigrationError } from '@/migration/import/errors'
import { formatReport, type ImportReport } from '@/migration/report'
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
    mediaDir: path.resolve('media'),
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

const REPORT_FILES = ['report.json', 'report.txt', 'missing-legacy-files.txt', 'missing-wp-uploads.txt']

/** The report files that exist in `dir`. */
const reportFilesIn = (dir: string) => REPORT_FILES.filter((name) => fs.existsSync(path.join(dir, name)))

/**
 * Runs the command in this process with its console output captured. Every call stops before connecting
 * to the database; `--dry-run` keeps even a regression from writing into the test database.
 */
async function runMain(argv: string[]): Promise<{ code: number; errors: string }> {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    const code = await main(argv)
    return { code, errors: error.mock.calls.map((call) => call.join(' ')).join('\n') }
  } finally {
    error.mockRestore()
    log.mockRestore()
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
const SKIP = { what: 'slide', where: '/promotion/', reason: 'r' }
it.each<[string, Partial<ImportReport>, string]>([
  ['a dry run that finds every image file', { dryRun: true }, 'ผล: ตรวจแล้ว ไฟล์รูปครบ พร้อมนำเข้าจริง'],
  ['a dry run with missing image files', { dryRun: true, missingLegacyFiles: ['a.webp'], missingWpFiles: ['2024/04/b.jpg', '2024/04/c.jpg'] }, 'ผล: ตรวจแล้ว ยังขาดไฟล์รูป 3 ไฟล์ (ต้องคัดลอกให้ครบก่อนนำเข้าจริงในวันย้ายระบบ)'],
  ['a complete real run', { dryRun: false }, 'ผล: เรียบร้อย นำเข้าครบทุกรายการ'],
  ['a real run with skipped entries', { dryRun: false, skipped: [SKIP, SKIP] }, 'ผล: นำเข้าเสร็จแต่ยังไม่ครบ — ข้าม 2 รายการ ขาดไฟล์รูป 0 ไฟล์ (ยังไม่พร้อมสำหรับวันย้ายระบบ)'],
  ['a real run with missing image files', { dryRun: false, missingLegacyFiles: ['a.webp'], missingWpFiles: ['2024/04/b.jpg'], skipped: [SKIP] }, 'ผล: นำเข้าเสร็จแต่ยังไม่ครบ — ข้าม 1 รายการ ขาดไฟล์รูป 2 ไฟล์ (ยังไม่พร้อมสำหรับวันย้ายระบบ)'],
  ['a stop on fatal legacy data', { ok: false, dryRun: false, missingWpFiles: ['2024/04/b.jpg'] }, 'ผล: หยุดโดยไม่อ่านและไม่เขียนฐานข้อมูล เพราะพบปัญหาร้ายแรงในข้อมูลเว็บเดิม (ดูหัวข้อปัญหาที่พบ)'],
])('states the outcome of %s', (_, over, verdict) => {
  const lines = formatReport(sampleReport(over)).split('\n')
  expect(lines.filter((line) => line.startsWith('ผล:'))).toEqual([verdict])
})
it('runs end to end as a command in dry-run mode', async () => {
  const fx = await buildLegacyFixture(tmp)
  const result = spawnSync('npm', ['run', 'migrate:legacy', '--', '--legacy', fx.root, '--dry-run', '--report-dir', reportDir], { encoding: 'utf8', shell: true, env: process.env })
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('gone.webp')
  expect(fs.existsSync(path.join(reportDir, 'report.json'))).toBe(true)
}, 120_000)

it('stops before the database with a Thai message when the --legacy folder does not exist', async () => {
  const legacy = path.join(tmpDir, 'no-such-legacy')
  const reports = path.join(tmpDir, 'reports-legacy')
  const { code, errors } = await runMain(['--legacy', legacy, '--dry-run', '--report-dir', reports])
  expect(code).toBe(1)
  expect(errors).toContain(legacy)
  expect(errors).toMatch(/[ก-๙]/)
  expect(reportFilesIn(reports)).toEqual([])
})
it('stops before the database with a Thai message when the --wp-uploads folder does not exist', async () => {
  const legacy = path.join(tmpDir, 'empty-legacy')
  await mkdir(legacy, { recursive: true })
  const uploads = path.join(tmpDir, 'no-such-uploads')
  const reports = path.join(tmpDir, 'reports-uploads')
  const { code, errors } = await runMain(['--legacy', legacy, '--wp-uploads', uploads, '--dry-run', '--report-dir', reports])
  expect(code).toBe(1)
  expect(errors).toContain(uploads)
  expect(errors).toMatch(/[ก-๙]/)
  expect(reportFilesIn(reports)).toEqual([])
})
it('stops before the database with a Thai message when the report folder cannot be created', async () => {
  const legacy = path.join(tmpDir, 'empty-legacy')
  await mkdir(legacy, { recursive: true })
  const reports = path.join(tmpDir, 'a-file-not-a-folder')
  await writeFile(reports, '')
  const { code, errors } = await runMain(['--legacy', legacy, '--dry-run', '--report-dir', reports])
  expect(code).toBe(1)
  expect(errors).toContain(reports)
  expect(errors).toMatch(/[ก-๙]/)
})
