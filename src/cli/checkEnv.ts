import fs from 'node:fs'
import path from 'node:path'

import { databaseName, DEV_DATABASES } from '../lib/database'
import { allowedOrigins } from '../lib/origins'

/** The PAYLOAD_SECRET placeholder of .env.example. */
export const EXAMPLE_SECRET = 'change-me-to-a-random-32-byte-hex-string'

const MIN_SECRET_LENGTH = 32

function isHttpsOrigin(entry: string): boolean {
  try {
    const url = new URL(entry)
    return url.protocol === 'https:' && url.origin === entry
  } catch {
    return false
  }
}

function databaseProblem(databaseUrl: string | undefined): string | undefined {
  if (!databaseUrl) return 'ยังไม่ได้ตั้ง DATABASE_URL ให้ตั้งเป็นที่อยู่ของฐานข้อมูลเครื่องจริง'
  const name = databaseName(databaseUrl)
  if (name === '') {
    return 'อ่านชื่อฐานข้อมูลจาก DATABASE_URL ไม่ได้ ให้ใส่ชื่อฐานข้อมูลต่อท้ายที่อยู่ เช่น .../menubook_prod'
  }
  if (DEV_DATABASES.includes(name)) {
    return `ฐานข้อมูลของเครื่องจริงห้ามชื่อ ${DEV_DATABASES.join(' หรือ ')} (ตอนนี้ DATABASE_URL ชี้ไปที่ "${name}") ให้สร้างฐานข้อมูลชื่ออื่น`
  }
  return undefined
}

function secretProblem(secret: string | undefined): string | undefined {
  if (!secret) return 'ยังไม่ได้ตั้ง PAYLOAD_SECRET ให้ตั้งเป็นสายอักขระสุ่มยาวอย่างน้อย 32 ตัวอักษร'
  if (secret === EXAMPLE_SECRET) {
    return 'PAYLOAD_SECRET ยังเป็นค่าตัวอย่างจาก .env.example ให้เปลี่ยนเป็นสายอักขระสุ่มยาวอย่างน้อย 32 ตัวอักษร'
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    return `PAYLOAD_SECRET สั้นเกินไป ต้องยาวอย่างน้อย ${MIN_SECRET_LENGTH} ตัวอักษร`
  }
  return undefined
}

function mediaProblem(mediaDir: string | undefined, appDir: string): string | undefined {
  if (!mediaDir || !path.isAbsolute(mediaDir)) {
    return 'MEDIA_DIR ต้องตั้งเป็น path เต็มของโฟลเดอร์รูป เช่น /var/lib/menubook/media'
  }
  const relative = path.relative(appDir, mediaDir)
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    return `MEDIA_DIR (${mediaDir}) ต้องอยู่นอกโฟลเดอร์ของ App (${appDir}) ไม่เช่นนั้น deploy ครั้งถัดไปจะแทนที่รูป ให้ย้ายไปโฟลเดอร์อื่น`
  }
  try {
    if (!fs.statSync(mediaDir).isDirectory()) throw new Error('not a directory')
    fs.accessSync(mediaDir, fs.constants.W_OK)
  } catch {
    return `MEDIA_DIR (${mediaDir}) ต้องเป็นโฟลเดอร์ที่มีอยู่และเขียนได้ ให้สร้างโฟลเดอร์และให้สิทธิ์เขียนแก่ผู้ใช้ที่รัน App`
  }
  return undefined
}

function originsProblem(value: string | undefined): string | undefined {
  const origins = allowedOrigins(value)
  if (origins.length === 0) {
    return 'ยังไม่ได้ตั้ง ALLOWED_ORIGINS ให้ใส่โดเมนของเว็บแบบ https คั่นด้วยจุลภาค เช่น https://menubook.example'
  }
  const bad = origins.filter((origin) => !isHttpsOrigin(origin))
  if (bad.length === 0) return undefined
  return `ALLOWED_ORIGINS ต้องเป็น origin แบบ https เท่านั้น (ไม่มี path) แต่พบ ${bad.map((origin) => `"${origin}"`).join(', ')} ให้แก้เป็นรูปแบบ https://โดเมน`
}

/** Problems that would hurt production silently, in Thai; an empty list means the environment is ready. */
export function checkProductionEnv(env: NodeJS.ProcessEnv, appDir: string): string[] {
  return [
    databaseProblem(env.DATABASE_URL),
    secretProblem(env.PAYLOAD_SECRET),
    mediaProblem(env.MEDIA_DIR, appDir),
    originsProblem(env.ALLOWED_ORIGINS),
  ].filter((problem): problem is string => problem !== undefined)
}

export function main(): number {
  const problems = checkProductionEnv(process.env, process.cwd())
  if (problems.length === 0) {
    console.log('environment พร้อมสำหรับเครื่องจริง')
    return 0
  }
  for (const problem of problems) console.log(problem)
  return 1
}
