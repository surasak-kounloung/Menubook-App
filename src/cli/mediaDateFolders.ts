import { existsSync } from 'node:fs'
import { mkdir, rename } from 'node:fs/promises'
import path from 'node:path'
import type { Payload } from 'payload'
import { getPayload } from 'payload'

import config from '@/payload.config'
import { dateFolder, mediaFilePath } from '@/lib/mediaFolder'
import { mediaDir } from '@/lib/mediaDir'

export type MoveReport = {
  moved: number
  dbOnly: number
  skipped: number
  missing: Array<{ id: number | string; files: string[] }>
}

type Options = { folder: string; dryRun: boolean; root?: string }

const REMINDER = 'รีสตาร์ต App หลังย้าย เพื่อให้หน้าเว็บใช้ที่อยู่รูปใหม่'
const USAGE = 'วิธีใช้: npm run media:date-folders -- [--date YYYY-MM-DD] [--dry-run]'

/**
 * Moves the files of every image with an empty prefix into `folder` and sets its prefix. The files move first and
 * the prefix last, so a run that stops half-way is finished by running it again: files already in the folder only
 * get the prefix. A document whose file is in neither place, or whose file at the root would overwrite a
 * different file in the folder, is left whole and reported in `missing`.
 */
export async function moveMediaToDateFolders(payload: Payload, { folder, dryRun, root = mediaDir() }: Options): Promise<MoveReport> {
  const report: MoveReport = { moved: 0, dbOnly: 0, skipped: 0, missing: [] }
  let page = 1
  for (;;) {
    const result = await payload.find({ collection: 'media', depth: 0, limit: 100, page, sort: 'id', pagination: true })
    for (const doc of result.docs) {
      if (doc.prefix) {
        report.skipped++
        continue
      }
      const names = [...new Set([doc.filename, doc.sizes?.slide?.filename, doc.sizes?.thumb?.filename, doc.sizes?.card?.filename])].filter(
        (name): name is string => !!name,
      )
      const unusable: string[] = []
      const toMove: Array<[string, string]> = []
      for (const name of names) {
        const from = mediaFilePath(root, '', name)
        const to = mediaFilePath(root, folder, name)
        const atRoot = from !== null && existsSync(from)
        const atTarget = to !== null && existsSync(to)
        // Both places hold a file, or neither does: nothing safe to do with this name.
        if (from === null || to === null || atRoot === atTarget) unusable.push(name)
        else if (atRoot) toMove.push([from, to])
      }
      if (unusable.length > 0) {
        report.missing.push({ id: doc.id, files: unusable })
        continue
      }
      if (!dryRun) {
        for (const [from, to] of toMove) {
          await mkdir(path.dirname(to), { recursive: true })
          await rename(from, to)
        }
        // updateOne runs no hooks, so nothing is uploaded or deleted again.
        await payload.db.updateOne({ collection: 'media', id: doc.id, data: { prefix: folder } })
      }
      if (toMove.length > 0) report.moved++
      else report.dbOnly++
    }
    if (!result.hasNextPage) break
    page++
  }
  return report
}

/** `YYYY-MM-DD` as `YYYY/MM/DD`, or null when it is not a real date. */
function folderFromDate(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  return real ? `${match[1]}/${match[2]}/${match[3]}` : null
}

/** Everything the command does; returns its exit code (0 done, 1 bad arguments, 2 some image has a missing file). */
export async function main(argv: string[]): Promise<number> {
  let folder = dateFolder(new Date())
  let dryRun = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--date') {
      const value = argv[++i]
      const parsed = value === undefined ? null : folderFromDate(value)
      if (parsed === null) {
        console.error(`--date ต้องตามด้วยวันที่จริงในรูปแบบ YYYY-MM-DD\n${USAGE}`)
        return 1
      }
      folder = parsed
    } else {
      console.error(`ไม่รู้จักอาร์กิวเมนต์ "${arg}"\n${USAGE}`)
      return 1
    }
  }

  const payload = await getPayload({ config })
  const report = await moveMediaToDateFolders(payload, { folder, dryRun })
  console.log(
    `${dryRun ? 'ตรวจอย่างเดียว ไม่ได้ย้ายจริง: ' : ''}โฟลเดอร์ ${folder}: ย้ายแล้ว ${report.moved}, แก้ฐานข้อมูลอย่างเดียว ${report.dbOnly}, ข้าม ${report.skipped}, ไฟล์ขาด ${report.missing.length}`,
  )
  for (const { id, files } of report.missing) console.log(`รูป id ${id}: ย้ายไม่ได้ เพราะไฟล์ขาดหรือซ้ำกับไฟล์อื่นในโฟลเดอร์ปลายทาง: ${files.join(', ')}`)
  console.log(REMINDER)
  return report.missing.length > 0 ? 2 : 0
}
