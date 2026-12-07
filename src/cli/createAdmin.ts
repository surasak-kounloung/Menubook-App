import { getPayload, type Payload } from 'payload'

import config from '@/payload.config'
import { databaseName } from '@/lib/database'
import type { User } from '@/payload-types'

export type CreateAdminArgs = { email: string; name: string }

/** An error for the person running the command; its message is Thai and is printed as it is. */
export class CreateAdminError extends Error {}

const MIN_PASSWORD_LENGTH = 12
const USAGE = 'ใช้แบบนี้: npm run create-admin -- --email <อีเมล> --name <ชื่อ>'
const FLAGS = ['--email', '--name']

/** Reads `--email` and `--name`; anything else, a repeat or a missing value is refused. */
export function parseCreateAdminArgs(argv: string[]): CreateAdminArgs {
  const values = new Map<string, string>()
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (!FLAGS.includes(flag)) throw new CreateAdminError(`${USAGE} (ไม่รู้จัก ${flag})`)
    const value = argv[i + 1]
    if (values.has(flag) || value === undefined || value === '' || value.startsWith('--')) {
      throw new CreateAdminError(`${USAGE} (${flag} ต้องระบุครั้งเดียวและตามด้วยค่า)`)
    }
    values.set(flag, value)
    i++
  }
  for (const flag of FLAGS) {
    if (!values.has(flag)) throw new CreateAdminError(`${USAGE} (ขาด ${flag})`)
  }
  // Payload stores the e-mail trimmed and lowercased, so the duplicate check has to compare it the same way.
  return { email: values.get('--email')!.trim().toLowerCase(), name: values.get('--name')! }
}

/** Creates an administrator whether or not other users exist; the password is checked first, then the e-mail. */
export async function createAdmin(payload: Payload, args: CreateAdminArgs, password: string | undefined): Promise<User> {
  if (password === undefined || password.length < MIN_PASSWORD_LENGTH) {
    throw new CreateAdminError(
      `ตั้งรหัสผ่านในตัวแปร ADMIN_PASSWORD ให้ยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษรก่อนรันคำสั่งนี้ (ตัวอย่างบน Linux: read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD)`,
    )
  }
  const email = args.email.trim().toLowerCase()
  const { totalDocs } = await payload.count({ collection: 'users', where: { email: { equals: email } }, overrideAccess: true })
  if (totalDocs > 0) throw new CreateAdminError(`มีผู้ใช้อีเมล ${email} อยู่แล้ว`)
  return payload.create({
    collection: 'users',
    data: { email, name: args.name, password, role: 'admin' },
    overrideAccess: true,
  })
}

/** Everything the command does; returns its exit code (0 done, 1 not done). The password is never printed. */
export async function main(argv: string[]): Promise<number> {
  try {
    const args = parseCreateAdminArgs(argv)
    const payload = await getPayload({ config })
    await createAdmin(payload, args, process.env.ADMIN_PASSWORD)
    console.log(`สร้างผู้ดูแลระบบ ${args.email} ในฐานข้อมูล "${databaseName(process.env.DATABASE_URL)}" แล้ว`)
    return 0
  } catch (error) {
    if (error instanceof CreateAdminError) console.error(error.message)
    else console.error(error)
    return 1
  }
}
