import { formatFixSummary, type FixReport } from './fixes/applyFixes'
import type { Issue, LegacyPageKind } from './legacy/types'

/**
 * Something of the legacy site that was not imported. `what` is one of 'slide', 'banner', 'menu-button',
 * 'nav-item', 'hotspot', 'review', 'popup-image', 'position-image', 'background', 'site-image';
 * `where` is the URL path of the legacy page in its language (e.g. `/cn/`, `/picolaser/en/`);
 * `reason` names the legacy href or the missing file, so a person can find it.
 */
export type Skipped = { what: string; where: string; reason: string }

/** Collects what an import run skipped, in the order it happened. */
export class Collector {
  readonly skipped: Skipped[] = []

  skip(what: Skipped['what'], where: string, reason: string): void {
    this.skipped.push({ what, where, reason })
  }
}

/**
 * One page of the legacy site in one language. `legacyItems` counts the slides or reviews on the legacy page,
 * commented-out ones included; `imported` is read back from the database after the import: the slides of the
 * page in that language, or the reviews of the book. Both are null for other kinds of page; `imported` is
 * also null when nothing was imported (dry run, or legacy data with a fatal issue).
 */
export type PageRow = { urlPath: string; kind: LegacyPageKind; legacyItems: number | null; imported: number | null }

export type ImportReport = {
  ok: boolean
  dryRun: boolean
  database: string
  /** The folder the media library writes image files to (resolved). */
  mediaDir: string
  legacyRoot: string
  wpUploadsRoot: string | null
  counts: {
    books: number
    slidePages: number
    reviewPages: number
    reviewCategories: number
    reviews: number
    positionPages: number
    formPages: number
    mediaCreated: number
    mediaReused: number
  }
  pages: PageRow[]
  missingLegacyFiles: string[]
  missingWpFiles: string[]
  skipped: Skipped[]
  issues: Issue[]
  /** The corrections made after a real import by the command (`migrate:legacy`); absent otherwise. */
  fixes?: FixReport
}

/** How many entries of each long list (missing files, skipped items) the summary shows; the report files hold them all. */
const SUMMARY_LIST_LIMIT = 20

const COUNT_LABELS: Array<[keyof ImportReport['counts'], string]> = [
  ['books', 'สมุด'],
  ['slidePages', 'หน้าสไลด์'],
  ['reviewPages', 'หน้ารีวิว'],
  ['reviewCategories', 'หมวดรีวิว'],
  ['reviews', 'รีวิว'],
  ['positionPages', 'หน้าตำแหน่ง'],
  ['formPages', 'หน้าแบบฟอร์ม'],
  ['mediaCreated', 'รูปที่เพิ่มเข้าคลังรูป'],
  ['mediaReused', 'รูปที่ไฟล์ซ้ำกับรูปในคลัง (ใช้รูปเดิม)'],
]

const SKIPPED_LABELS: Record<string, string> = {
  slide: 'สไลด์',
  banner: 'แบนเนอร์หน้าแรก',
  'menu-button': 'ปุ่มเมนูหน้าแรก',
  'nav-item': 'รายการในเมนูนำทาง',
  hotspot: 'จุดลิงก์บนสไลด์',
  review: 'รีวิว',
  'popup-image': 'รูป popup ของรีวิว',
  'position-image': 'รูปหน้าตำแหน่ง',
  background: 'รูปพื้นหลังหน้าแรก',
  'site-image': 'รูปของเว็บ (โลโก้ รูปสำหรับแชร์)',
}

const LEVELS: Array<[Issue['level'], string]> = [
  ['fatal', 'ร้ายแรง'],
  ['warning', 'คำเตือน'],
  ['info', 'ข้อมูล'],
]

/** A Thai summary for the person who runs the import. */
export function formatReport(report: ImportReport): string {
  const wrote = report.ok && !report.dryRun
  const lines = [
    'รายงานการนำเข้าข้อมูลจากเว็บเดิม',
    `ฐานข้อมูล: ${report.database || '(อ่านชื่อจาก DATABASE_URL ไม่ได้)'}`,
    `แบบ: ${report.dryRun ? 'ทดลองรัน (dry run) ตรวจไฟล์อย่างเดียว ไม่เขียนฐานข้อมูล' : 'นำเข้าจริง'}`,
    `เว็บเดิม: ${report.legacyRoot}`,
    `สำเนา WordPress uploads: ${report.wpUploadsRoot ?? 'ไม่ได้ระบุ (รูปจาก WordPress ทุกรูปนับเป็นไฟล์ที่ขาด)'}`,
    `โฟลเดอร์ไฟล์รูปของคลังรูป (รูปอยู่ในโฟลเดอร์ย่อย ปี/เดือน/วัน ตามวันที่นำเข้า เวลาไทย): ${report.mediaDir}`,
    `ผล: ${verdict(report)}`,
    '',
    `หน้าเดิม: ${report.pages.length} หน้า`,
  ]

  if (wrote) {
    const short = report.pages.filter((p) => p.legacyItems !== null && p.imported !== null && p.imported < p.legacyItems)
    if (short.length > 0) {
      lines.push(`หน้าที่นำเข้าสไลด์หรือรีวิวได้ไม่ครบ: ${short.length} หน้า`)
      for (const p of short) lines.push(`  - ${p.urlPath} : เว็บเดิม ${p.legacyItems} รายการ นำเข้าได้ ${p.imported} รายการ`)
    }
    lines.push('', 'จำนวนในฐานข้อมูลหลังนำเข้า:')
    for (const [key, label] of COUNT_LABELS) lines.push(`  ${label}: ${report.counts[key]}`)
  } else {
    lines.push('', 'ไม่ได้สร้างข้อมูลใดในฐานข้อมูล')
  }

  lines.push('', ...issueLines(report.issues))
  lines.push('', ...listLines('ไฟล์รูปที่หาไม่เจอในเว็บเดิม', report.missingLegacyFiles, 'ไฟล์'))
  lines.push('', ...listLines('ไฟล์รูปที่หาไม่เจอในสำเนา WordPress uploads', report.missingWpFiles, 'ไฟล์'))
  lines.push('', ...skippedLines(report.skipped))
  if (report.fixes) lines.push('', ...formatFixSummary(report.fixes), '  รายการที่แก้ทั้งหมดอยู่ในไฟล์ content-fixes.txt')
  return lines.join('\n')
}

/**
 * Whether the run is good enough for the switch-over: only a complete run says so. A run with missing image files
 * or skipped entries still exits 0 without `--strict`, so this line is what tells the person it is not complete.
 */
function verdict(report: ImportReport): string {
  if (!report.ok) return 'หยุดโดยไม่อ่านและไม่เขียนฐานข้อมูล เพราะพบปัญหาร้ายแรงในข้อมูลเว็บเดิม (ดูหัวข้อปัญหาที่พบ)'
  const missing = report.missingLegacyFiles.length + report.missingWpFiles.length
  if (report.dryRun) {
    const unsupported = report.issues.filter((issue) => issue.code === 'image-unsupported').length
    if (unsupported > 0) {
      return `ตรวจแล้ว ยังไม่พร้อมนำเข้าจริง: รูป ${unsupported} รายการใช้ไม่ได้ และขาดไฟล์รูป ${missing} ไฟล์ (รายการที่ใช้รูปเหล่านี้จะถูกข้าม ดูหัวข้อปัญหาที่พบ)`
    }
    return missing === 0 ? 'ตรวจแล้ว ไฟล์รูปครบ พร้อมนำเข้าจริง' : `ตรวจแล้ว ยังขาดไฟล์รูป ${missing} ไฟล์ (ต้องคัดลอกให้ครบก่อนนำเข้าจริงในวันย้ายระบบ)`
  }
  const skipped = report.skipped.length
  if (skipped === 0 && missing === 0) return 'เรียบร้อย นำเข้าครบทุกรายการ'
  return `นำเข้าเสร็จแต่ยังไม่ครบ — ข้าม ${skipped} รายการ ขาดไฟล์รูป ${missing} ไฟล์ (ยังไม่พร้อมสำหรับวันย้ายระบบ)`
}

function issueLines(issues: Issue[]): string[] {
  if (issues.length === 0) return ['ปัญหาที่พบในข้อมูลเว็บเดิม: ไม่มี']
  const lines = [`ปัญหาที่พบในข้อมูลเว็บเดิม: ${issues.length} รายการ`]
  for (const [level, label] of LEVELS) {
    for (const issue of issues.filter((i) => i.level === level)) lines.push(`  - [${label}] ${issue.code} ${issue.where} : ${issue.detail}`)
  }
  return lines
}

/** The total, then at most `SUMMARY_LIST_LIMIT` entries and how many more there are. */
function listLines(title: string, entries: string[], unit: string): string[] {
  if (entries.length === 0) return [`${title}: ไม่มี`]
  const shown = entries.slice(0, SUMMARY_LIST_LIMIT)
  return [`${title}: ${entries.length} ${unit}`, ...shown.map((entry) => `  - ${entry}`), ...moreLine(entries.length - shown.length, unit)]
}

/** Grouped by `what`, each group with its count; at most `SUMMARY_LIST_LIMIT` entries in all, then how many more there are. */
function skippedLines(skipped: Skipped[]): string[] {
  if (skipped.length === 0) return ['รายการที่ข้าม: ไม่มี']
  const groups = new Map<string, Skipped[]>()
  for (const entry of skipped) {
    const group = groups.get(entry.what) ?? []
    group.push(entry)
    groups.set(entry.what, group)
  }
  const lines = [`รายการที่ข้าม: ${skipped.length} รายการ`]
  let shown = 0
  for (const [what, entries] of groups) {
    lines.push(`  ${SKIPPED_LABELS[what] ?? what} (${what}): ${entries.length} รายการ`)
    const room = entries.slice(0, Math.max(0, SUMMARY_LIST_LIMIT - shown))
    for (const entry of room) lines.push(`    - ${entry.where} : ${entry.reason}`)
    shown += room.length
  }
  return [...lines, ...moreLine(skipped.length - shown, 'รายการ')]
}

function moreLine(rest: number, unit: string): string[] {
  return rest > 0 ? [`  ... และอีก ${rest} ${unit} (ดูรายการทั้งหมดในไฟล์รายงาน)`] : []
}
