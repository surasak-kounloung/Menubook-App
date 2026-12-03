import { mkdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getPayload } from 'payload'

import config from '@/payload.config'
import { MigrationError, type MigrationErrorCode } from './import/errors'
import { runImport, type ImportOptions } from './import/runImport'
import { formatReport, type ImportReport } from './report'

export type CliArgs = ImportOptions & { reportDir: string; strict: boolean }

const DEFAULT_REPORT_DIR = '.tmp/migration'

const VALUE_FLAGS = ['--legacy', '--wp-uploads', '--confirm-wipe', '--report-dir']
const SWITCHES = ['--fresh', '--dry-run', '--strict']

const USAGE = [
  'วิธีใช้: npm run migrate:legacy -- --legacy <โฟลเดอร์เว็บเดิม> [ตัวเลือก]',
  '  --wp-uploads <โฟลเดอร์>        สำเนาโฟลเดอร์ wp-content/uploads ของเว็บ WordPress',
  '  --dry-run                      ตรวจเว็บเดิมและไฟล์รูปอย่างเดียว ไม่เขียนฐานข้อมูล',
  '  --fresh                        ลบเนื้อหาและรูปทั้งหมดในฐานข้อมูลก่อนนำเข้า (ไม่ลบผู้ใช้)',
  '  --confirm-wipe <ชื่อฐานข้อมูล>   ยืนยัน --fresh ด้วยชื่อฐานข้อมูลที่กำลังต่ออยู่',
  '  --strict                       ออกด้วยรหัส 2 เมื่อมีไฟล์รูปที่ขาดหรือมีรายการที่ถูกข้าม',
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

/** Writes the full report, its summary and the two missing-file lists into `reportDir`; returns the paths written. */
export async function writeReportFiles(report: ImportReport, reportDir: string): Promise<string[]> {
  await mkdir(reportDir, { recursive: true })
  const contents: Array<[string, string]> = [
    ['report.json', `${JSON.stringify(report, null, 2)}\n`],
    ['report.txt', `${formatReport(report)}\n`],
    ['missing-legacy-files.txt', pathList(report.missingLegacyFiles)],
    ['missing-wp-uploads.txt', pathList(report.missingWpFiles)],
  ]
  const written: string[] = []
  for (const [name, content] of contents) {
    const file = path.join(reportDir, name)
    await writeFile(file, content, 'utf8')
    written.push(file)
  }
  return written
}

/** 1 when the legacy data stopped the import; 2 under `strict` when a file is missing or something was skipped; else 0. */
export function exitCodeFor(report: ImportReport, strict: boolean): 0 | 1 | 2 {
  if (!report.ok) return 1
  const incomplete = report.missingLegacyFiles.length > 0 || report.missingWpFiles.length > 0 || report.skipped.length > 0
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
    const reason = error instanceof Error && 'code' in error ? String(error.code) : String(error)
    throw argumentError(`สร้างโฟลเดอร์รายงาน "${args.reportDir}" ไม่ได้ (${reason}): --report-dir ต้องเป็นโฟลเดอร์ที่สร้างและเขียนได้`)
  }
}

/** Everything the command does; returns its exit code. A `MigrationError` is printed; any other error is thrown on. */
export async function main(argv: string[]): Promise<0 | 1 | 2> {
  try {
    const args = parseArgs(argv)
    await prepareFolders(args)
    const { reportDir, strict, ...opts } = args
    const payload = await getPayload({ config })
    const report = await runImport(payload, opts)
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
