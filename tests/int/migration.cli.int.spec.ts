import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { exitCodeFor, failureMessage, main, parseArgs, writeReportFiles } from '@/migration/cli'
import { MigrationError } from '@/migration/import/errors'
import { formatReport, type ImportReport } from '@/migration/report'
import { buildLegacyFixture, replaceInFile } from '../helpers/legacyFixture'
import { createBook, getTestPayload, resetDb } from '../helpers/testPayload'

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

/** The files a run may write: the four of every run, and the corrections a real import makes. */
const REPORT_FILES = ['report.json', 'report.txt', 'missing-legacy-files.txt', 'missing-wp-uploads.txt', 'content-fixes.txt']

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
it('a dry run with an image the library cannot take is not ready, and fails under --strict', () => {
  const report = sampleReport({ issues: [{ level: 'warning', code: 'image-unsupported', where: 'https://example.com/x.jpg', detail: 'ไม่ใช่ไฟล์ของเว็บเดิม' }] })
  expect(formatReport(report)).toContain('ยังไม่พร้อมนำเข้าจริง: รูป 1 รายการใช้ไม่ได้')
  expect(formatReport(report)).not.toContain('ไฟล์รูปครบ พร้อมนำเข้าจริง')
  expect(exitCodeFor(report, true)).toBe(2)
  expect(exitCodeFor(report, false)).toBe(0)
})
it('runs end to end as a command in dry-run mode', async () => {
  const fx = await buildLegacyFixture(tmp)
  const result = spawnSync('npm', ['run', 'migrate:legacy', '--', '--legacy', fx.root, '--dry-run', '--report-dir', reportDir], { encoding: 'utf8', shell: true, env: process.env })
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('gone.webp')
  expect(fs.existsSync(path.join(reportDir, 'report.json'))).toBe(true)
  expect(JSON.parse(fs.readFileSync(path.join(reportDir, 'report.json'), 'utf8')).database).toBe('menubook_test')
}, 120_000)

it('words the message of a failed import with the database, whether it was written, and the exact re-run command', () => {
  const legacyRoot = path.resolve('legacy')
  const wpUploadsRoot = path.resolve('wp uploads')
  const reportDir = path.resolve('.tmp/migration')
  const written = failureMessage({ database: 'menubook_test', writeStarted: true, args: { legacyRoot, wpUploadsRoot, dryRun: false, strict: false, reportDir } })
  expect(written).toContain('menubook_test')
  expect(written).toContain('บางส่วน')
  expect(written).toContain(`npm run migrate:legacy -- --legacy ${legacyRoot} --wp-uploads "${wpUploadsRoot}" --fresh --confirm-wipe menubook_test`)
  expect(written).toMatch(/[ก-๙]/)
  const notWritten = failureMessage({ database: 'menubook_test', writeStarted: false, args: { legacyRoot, wpUploadsRoot: null, dryRun: false, strict: false, reportDir } })
  expect(notWritten).not.toContain('บางส่วน')
  expect(notWritten).toContain('ยังไม่ได้เขียน')
  expect(notWritten).toContain(`npm run migrate:legacy -- --legacy ${legacyRoot} --fresh --confirm-wipe menubook_test`)
})

it('the re-run command keeps --strict and a report folder other than the default', () => {
  const reportDir = path.resolve('my reports')
  const text = failureMessage({ database: 'menubook_test', writeStarted: true, args: { legacyRoot: path.resolve('legacy'), wpUploadsRoot: null, dryRun: false, strict: true, reportDir } })
  expect(text).toContain(`--fresh --confirm-wipe menubook_test --strict --report-dir "${reportDir}"`)
})

it('the re-run command leaves out --strict and the default report folder when they were not given', () => {
  const text = failureMessage({ database: 'menubook_test', writeStarted: true, args: { legacyRoot: path.resolve('legacy'), wpUploadsRoot: null, dryRun: false, strict: false, reportDir: path.resolve('.tmp/migration') } })
  expect(text).not.toContain('--strict')
  expect(text).not.toContain('--report-dir')
})

describe('the command against the test database', () => {
  let payload: Payload
  let dbTmp: string

  beforeAll(async () => {
    payload = await getTestPayload()
    dbTmp = await mkdtemp(path.join(os.tmpdir(), 'menubook-legacy-'))
  })

  afterAll(async () => {
    await resetDb(payload)
    await rm(dbTmp, { recursive: true, force: true })
  })

  /** A report folder holding the report files of an earlier run and a file of the person's own. */
  async function staleReportDir(name: string): Promise<string> {
    const dir = path.join(dbTmp, name)
    await mkdir(dir, { recursive: true })
    for (const file of REPORT_FILES) await writeFile(path.join(dir, file), 'from an earlier run')
    await writeFile(path.join(dir, 'notes.txt'), 'kept')
    return dir
  }

  it('deletes the report files of an earlier run, and nothing else, once the folders are checked', async () => {
    await resetDb(payload)
    await createBook(payload, 'main', { isRoot: true })
    const fx = await buildLegacyFixture(dbTmp)
    const reports = await staleReportDir('reports-stale')
    const { code, errors } = await runMain(['--legacy', fx.root, '--wp-uploads', fx.wpUploads, '--report-dir', reports])
    expect(code).toBe(1)
    expect(errors).toContain('ฐานข้อมูล "menubook_test" มีเนื้อหาอยู่แล้ว')
    expect(reportFilesIn(reports)).toEqual([])
    expect(fs.readFileSync(path.join(reports, 'notes.txt'), 'utf8')).toBe('kept')
  }, 120_000)

  it('a real import corrects the content afterwards, sums it up in report.txt and lists it in content-fixes.txt', async () => {
    await resetDb(payload)
    const fx = await buildLegacyFixture(dbTmp)
    const reports = await staleReportDir('reports-fixed')
    const { code } = await runMain(['--legacy', fx.root, '--wp-uploads', fx.wpUploads, '--report-dir', reports])
    expect(code).toBe(0)
    expect(reportFilesIn(reports)).toEqual(REPORT_FILES)
    expect(fs.readFileSync(path.join(reports, 'report.txt'), 'utf8')).toContain('แก้ข้อมูลที่ผิดจากเว็บเดิม:')
    // The fixture's "sculptra" class has no filter option, so the import labels its category with the code.
    expect(fs.readFileSync(path.join(reports, 'content-fixes.txt'), 'utf8')).toContain('หมวด sculptra (สมุด main) [th]: "sculptra" → "Sculptra"')
    expect(JSON.parse(fs.readFileSync(path.join(reports, 'report.json'), 'utf8')).fixes.dryRun).toBe(false)
    const sculptra = await payload.find({ collection: 'review-categories', where: { code: { equals: 'sculptra' } }, locale: 'cn', fallbackLocale: false })
    expect(sculptra.docs.map((doc) => doc.label)).toEqual(['童颜针'])
  }, 180_000)

  it('refuses a real import with exit 1 when the database name cannot be read', async () => {
    await resetDb(payload)
    const fx = await buildLegacyFixture(dbTmp)
    const original = process.env.DATABASE_URL
    try {
      process.env.DATABASE_URL = 'postgres://u:secret@127.0.0.1:5433/'
      const { code, errors } = await runMain(['--legacy', fx.root, '--report-dir', path.join(dbTmp, 'reports-unnamed')])
      expect(code).toBe(1)
      expect(errors).toContain('DATABASE_URL')
      expect(errors).toMatch(/[ก-๙]/)
      expect(errors).not.toContain('secret')
    } finally {
      process.env.DATABASE_URL = original
    }
    expect((await payload.count({ collection: 'books' })).totalDocs).toBe(0)
  }, 120_000)

  it('reports a write the back office refuses mid-import: database, partial state, re-run command, report.txt, exit 1', async () => {
    await resetDb(payload)
    const fx = await buildLegacyFixture(dbTmp)
    // Not empty, so the legacy check lets it through; the form page's URL field refuses it during the import.
    await replaceInFile(fx.root, 'coolyag/evaluation-form/index.html', 'https://docs.google.com/forms/u/0/d/e/FORM_KEY/formResponse', '/form/submit')
    const reports = await staleReportDir('reports-failed')
    const { code, errors } = await runMain(['--legacy', fx.root, '--wp-uploads', fx.wpUploads, '--report-dir', reports])
    expect(code).toBe(1)
    const rerun = `npm run migrate:legacy -- --legacy ${fx.root} --wp-uploads ${fx.wpUploads} --fresh --confirm-wipe menubook_test`
    expect(errors).toContain('menubook_test')
    expect(errors).toContain('บางส่วน')
    expect(errors).toContain(rerun)
    expect(errors).not.toMatch(/postgres:|menubook:menubook/)
    expect(reportFilesIn(reports)).toEqual(['report.txt'])
    const text = fs.readFileSync(path.join(reports, 'report.txt'), 'utf8')
    expect(text).toContain(rerun)
    expect(text).toContain('formActionUrl')
    expect(text).not.toMatch(/postgres:|menubook:menubook/)
    expect(fs.readFileSync(path.join(reports, 'notes.txt'), 'utf8')).toBe('kept')
    expect((await payload.count({ collection: 'books' })).totalDocs).toBe(3)
  }, 180_000)
})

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
