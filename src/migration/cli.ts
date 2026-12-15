import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getPayload, type Payload } from 'payload'

import config from '@/payload.config'
import { MigrationError, payloadFieldErrors, WriteFailedError, type MigrationErrorCode } from './import/errors'
import { applyContentFixes, formatFixDetails } from './fixes/applyFixes'
import { databaseName } from './import/guard'
import { runImport, type ImportOptions } from './import/runImport'
import { formatReport, type ImportReport } from './report'

export type CliArgs = ImportOptions & { reportDir: string; strict: boolean }

const DEFAULT_REPORT_DIR = '.tmp/migration'

/** The files every run writes into the report folder. */
const REPORT_FILES = ['report.json', 'report.txt', 'missing-legacy-files.txt', 'missing-wp-uploads.txt'] as const
/** Every correction made after a real import, one per line; written only then. */
const FIXES_FILE = 'content-fixes.txt'

const VALUE_FLAGS = ['--legacy', '--wp-uploads', '--confirm-wipe', '--report-dir']
const SWITCHES = ['--fresh', '--dry-run', '--strict']

const USAGE = [
  'วิธีใช้: npm run migrate:legacy -- --legacy <โฟลเดอร์เว็บเดิม> [ตัวเลือก]',
  '  --wp-uploads <โฟลเดอร์>        สำเนาโฟลเดอร์ wp-content/uploads ของเว็บ WordPress',
  '  --dry-run                      ตรวจเว็บเดิมและไฟล์รูปอย่างเดียว ไม่เขียนฐานข้อมูล',
  '  --fresh                        ลบเนื้อหาและรูปทั้งหมดในฐานข้อมูลก่อนนำเข้า (ไม่ลบผู้ใช้)',
  '  --confirm-wipe <ชื่อฐานข้อมูล>   ยืนยัน --fresh ด้วยชื่อฐานข้อมูลที่กำลังต่ออยู่',
  '  --strict                       ออกด้วยรหัส 2 เมื่อมีไฟล์รูปที่ขาด รูปที่ใช้ไม่ได้ (image-unsupported) หรือมีรายการที่ถูกข้าม',
  `  --report-dir <โฟลเดอร์>         โฟลเดอร์ของไฟล์รายงาน (ค่าเริ่มต้น ${DEFAULT_REPORT_DIR})`,
].join('\n')

/** An error about what the person typed: the problem, then how to use the command. */
function argumentError(problem: string, code: MigrationErrorCode = 'bad-arguments'): MigrationError {
  return new MigrationError(code, `${problem}\n\n${USAGE}`)
}

/** Reads the command's arguments; relative paths are resolved against the current folder. */
export function parseArgs(argv: string[]): CliArgs {
  const values = new Map<string, string>()
  const switches = new Set<string>()
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (values.has(arg) || switches.has(arg)) throw argumentError(`ระบุ ${arg} ซ้ำ`)
    if (SWITCHES.includes(arg)) {
      switches.add(arg)
    } else if (VALUE_FLAGS.includes(arg)) {
      const value = argv[i + 1]
      if (value === undefined || value === '' || value.startsWith('--')) throw argumentError(`${arg} ต้องตามด้วยค่า`)
      values.set(arg, value)
      i++
    } else {
      throw argumentError(`ไม่รู้จักอาร์กิวเมนต์ "${arg}"`)
    }
  }

  const legacy = values.get('--legacy')
  if (legacy === undefined) throw argumentError('ต้องระบุ --legacy ตามด้วยโฟลเดอร์ของเว็บเดิม')
  const wpUploads = values.get('--wp-uploads')
  return {
    legacyRoot: path.resolve(legacy),
    wpUploadsRoot: wpUploads === undefined ? null : path.resolve(wpUploads),
    fresh: switches.has('--fresh'),
    confirmWipe: values.get('--confirm-wipe') ?? null,
    dryRun: switches.has('--dry-run'),
    strict: switches.has('--strict'),
    reportDir: path.resolve(values.get('--report-dir') ?? DEFAULT_REPORT_DIR),
  }
}

/** One path per line with no heading, so that the file can be used as a copy list as it is; empty when there is none. */
function pathList(paths: string[]): string {
  return paths.map((entry) => `${entry}\n`).join('')
}

/**
 * Writes the full report, its summary and the two missing-file lists into `reportDir`, and the list of corrections when
 * the report has them; returns the paths written.
 */
export async function writeReportFiles(report: ImportReport, reportDir: string): Promise<string[]> {
  await mkdir(reportDir, { recursive: true })
  const contents: Record<(typeof REPORT_FILES)[number], string> = {
    'report.json': `${JSON.stringify(report, null, 2)}\n`,
    'report.txt': `${formatReport(report)}\n`,
    'missing-legacy-files.txt': pathList(report.missingLegacyFiles),
    'missing-wp-uploads.txt': pathList(report.missingWpFiles),
  }
  const written: string[] = []
  for (const name of REPORT_FILES) {
    const file = path.join(reportDir, name)
    await writeFile(file, contents[name], 'utf8')
    written.push(file)
  }
  if (report.fixes) {
    const file = path.join(reportDir, FIXES_FILE)
    await writeFile(file, formatFixDetails(report.fixes).map((line) => `${line}\n`).join(''), 'utf8')
    written.push(file)
  }
  return written
}

/**
 * 1 when the legacy data stopped the import; 2 under `strict` when a file is missing, an image is one the media library
 * cannot take, or something was skipped; else 0.
 */
export function exitCodeFor(report: ImportReport, strict: boolean): 0 | 1 | 2 {
  if (!report.ok) return 1
  const incomplete =
    report.missingLegacyFiles.length > 0 ||
    report.missingWpFiles.length > 0 ||
    report.skipped.length > 0 ||
    report.issues.some((issue) => issue.code === 'image-unsupported')
  return strict && incomplete ? 2 : 0
}

async function isFolder(dir: string): Promise<boolean> {
  try {
    return (await stat(dir)).isDirectory()
  } catch {
    return false
  }
}

/**
 * Before any database work: the source folders must exist, or a mistyped path would read as "every image
 * is missing", and the report folder must be creatable, or the report would be lost after the import.
 */
async function prepareFolders(args: CliArgs): Promise<void> {
  if (!(await isFolder(args.legacyRoot))) {
    throw argumentError(`ไม่พบโฟลเดอร์ของเว็บเดิม "${args.legacyRoot}": --legacy ต้องเป็นโฟลเดอร์ที่มีอยู่`, 'legacy-invalid')
  }
  if (args.wpUploadsRoot !== null && !(await isFolder(args.wpUploadsRoot))) {
    throw argumentError(`ไม่พบโฟลเดอร์สำเนา WordPress uploads "${args.wpUploadsRoot}": --wp-uploads ต้องเป็นโฟลเดอร์ที่มีอยู่`)
  }
  try {
    await mkdir(args.reportDir, { recursive: true })
  } catch (error) {
    throw argumentError(`สร้างโฟลเดอร์รายงาน "${args.reportDir}" ไม่ได้ (${errorCode(error)}): --report-dir ต้องเป็นโฟลเดอร์ที่สร้างและเขียนได้`)
  }
}

function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : String(error)
}

/**
 * Deletes the report files of an earlier run (those files only, never the folder or anything else in it), so that
 * a run that stops later cannot leave an older report looking like its own.
 */
async function removeOldReportFiles(reportDir: string): Promise<void> {
  for (const name of [...REPORT_FILES, FIXES_FILE]) {
    const file = path.join(reportDir, name)
    try {
      await rm(file, { force: true })
    } catch (error) {
      throw argumentError(`ลบไฟล์รายงานของครั้งก่อน "${file}" ไม่ได้ (${errorCode(error)}): --report-dir ต้องเป็นโฟลเดอร์ที่สร้างและเขียนได้`)
    }
  }
}

/** A command-line argument as it can be pasted back into a shell. */
function shellArg(value: string): string {
  return /^[\w.:/\\-]+$/.test(value) ? value : `"${value}"`
}

/**
 * The Thai message for an error the import did not expect: the database (by name, never its URL), whether it may now
 * hold part of the import, and the command that runs it again from a clean state with the same folders, `--strict`
 * and report folder (the report folder only when it is not the default).
 */
export function failureMessage({
  database,
  writeStarted,
  args,
}: {
  database: string
  writeStarted: boolean
  args: Pick<CliArgs, 'legacyRoot' | 'wpUploadsRoot' | 'dryRun' | 'strict' | 'reportDir'>
}): string {
  const shown = database === '' ? '(อ่านชื่อจาก DATABASE_URL ไม่ได้)' : `"${database}"`
  const folders = ['--legacy', shellArg(args.legacyRoot), ...(args.wpUploadsRoot === null ? [] : ['--wp-uploads', shellArg(args.wpUploadsRoot)])]
  const again = [
    ...(args.dryRun ? ['--dry-run'] : ['--fresh', '--confirm-wipe', database === '' ? '<ชื่อฐานข้อมูล>' : shellArg(database)]),
    ...(args.strict ? ['--strict'] : []),
    ...(args.reportDir === path.resolve(DEFAULT_REPORT_DIR) ? [] : ['--report-dir', shellArg(args.reportDir)]),
  ]
  return [
    `การนำเข้าหยุดกลางคันเพราะเกิดข้อผิดพลาดที่ไม่คาดไว้ (ฐานข้อมูล ${shown})`,
    writeStarted
      ? `ฐานข้อมูล ${shown} อาจมีเนื้อหาจากการนำเข้าครั้งนี้เพียงบางส่วน เพราะข้อผิดพลาดเกิดหลังเริ่มเขียนฐานข้อมูลแล้ว อย่าใช้ฐานข้อมูลนี้จนกว่าจะนำเข้าใหม่สำเร็จ`
      : `ยังไม่ได้เขียนอะไรลงฐานข้อมูล ${shown} เพราะข้อผิดพลาดเกิดก่อนเริ่มเขียน`,
    args.dryRun
      ? 'แก้สาเหตุตามข้อผิดพลาดด้านล่าง แล้วรันใหม่ด้วยคำสั่งนี้:'
      : 'แก้สาเหตุตามข้อผิดพลาดด้านล่าง แล้วรันใหม่ด้วยคำสั่งนี้ (ล้างเนื้อหาในฐานข้อมูลนี้แล้วนำเข้าใหม่ทั้งหมด):',
    `  npm run migrate:legacy -- ${[...folders, ...again].join(' ')}`,
  ].join('\n')
}

/** The error as a person can pass it on: its stack, then what Payload said about each refused field. */
function errorText(error: unknown): string {
  const head = error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error)
  return [head, ...payloadFieldErrors(error).map(({ path: field, message }) => `  ${field}: ${message}`)].join('\n')
}

/** Prints the message of an unexpected import error, writes it with the error itself to report.txt, and gives exit code 1. */
async function reportFailure(error: unknown, args: CliArgs): Promise<1> {
  const cause = error instanceof WriteFailedError ? error.cause : error
  const message = failureMessage({ database: databaseName(process.env.DATABASE_URL), writeStarted: error instanceof WriteFailedError, args })
  const file = path.join(args.reportDir, 'report.txt')
  await writeFile(file, `${message}\n\nข้อผิดพลาด:\n${errorText(cause)}\n`, 'utf8')
  const summary = [cause instanceof Error ? cause.message : String(cause), ...payloadFieldErrors(cause).map(({ path: field, message: text }) => `${field}: ${text}`)]
  console.error([message, '', `ข้อผิดพลาด: ${summary.join(' — ')}`, `รายละเอียดทั้งหมดอยู่ในไฟล์ ${file}`].join('\n'))
  return 1
}

/** The corrections of `CONTENT_FIXES`, made right after the import; an error here leaves the database half written. */
async function correctContent(payload: Payload): Promise<NonNullable<ImportReport['fixes']>> {
  try {
    return await applyContentFixes(payload)
  } catch (error) {
    throw new WriteFailedError(error)
  }
}

/**
 * Everything the command does; returns its exit code. A `MigrationError` is printed. Any other error of the import
 * is reported by `reportFailure`; an error before it (the database cannot be reached) is thrown on.
 */
export async function main(argv: string[]): Promise<0 | 1 | 2> {
  try {
    const args = parseArgs(argv)
    await prepareFolders(args)
    await removeOldReportFiles(args.reportDir)
    const { reportDir, strict, ...opts } = args
    const payload = await getPayload({ config })
    let report: ImportReport
    try {
      report = await runImport(payload, opts)
      if (report.ok && !opts.dryRun) report = { ...report, fixes: await correctContent(payload) }
    } catch (error) {
      if (error instanceof MigrationError) throw error
      return await reportFailure(error, args)
    }
    console.log(formatReport(report))
    const files = await writeReportFiles(report, reportDir)
    console.log(['', 'ไฟล์รายงาน:', ...files.map((file) => `  ${file}`)].join('\n'))
    return exitCodeFor(report, strict)
  } catch (error) {
    if (!(error instanceof MigrationError)) throw error
    console.error(error.message)
    return 1
  }
}
