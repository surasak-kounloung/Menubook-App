import { getPayload } from 'payload'

import config from '@/payload.config'
import { databaseName } from '../import/guard'
import { payloadFieldErrors } from '../import/errors'
import { applyContentFixes, formatFixDetails, formatFixSummary } from './applyFixes'

const USAGE = 'วิธีใช้: npm run migrate:fixes [-- --dry-run]  (--dry-run แสดงสิ่งที่จะแก้ โดยไม่เขียนฐานข้อมูล)'

/**
 * `npm run migrate:fixes`: the corrections `migrate:legacy` makes after every import, for a database imported before
 * they existed. Prints every correction and a summary; returns the exit code.
 */
export async function main(argv: string[]): Promise<0 | 1> {
  const unknown = argv.filter((arg) => arg !== '--dry-run')
  if (unknown.length > 0) {
    console.error(`ไม่รู้จักอาร์กิวเมนต์ "${unknown.join(' ')}"\n${USAGE}`)
    return 1
  }
  const dryRun = argv.includes('--dry-run')
  const payload = await getPayload({ config })
  const database = databaseName(process.env.DATABASE_URL) || '(อ่านชื่อจาก DATABASE_URL ไม่ได้)'
  console.log(`ฐานข้อมูล: ${database}`)
  try {
    const report = await applyContentFixes(payload, { dryRun })
    const details = formatFixDetails(report)
    console.log([...(details.length > 0 ? [...details, ''] : []), ...formatFixSummary(report)].join('\n'))
    return 0
  } catch (error) {
    const fields = payloadFieldErrors(error).map(({ path, message }) => `  ${path}: ${message}`)
    console.error(
      [
        `แก้ข้อมูลไม่สำเร็จ (ฐานข้อมูล ${database})${dryRun ? '' : ' บางรายการอาจถูกแก้ไปแล้ว รันคำสั่งเดิมซ้ำได้ เพราะรายการที่แก้แล้วจะไม่ถูกแก้ซ้ำ'}`,
        error instanceof Error ? (error.stack ?? error.message) : String(error),
        ...fields,
      ].join('\n'),
    )
    return 1
  }
}
