import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, expect, it } from 'vitest'

import { checkProductionEnv, EXAMPLE_SECRET } from '@/cli/checkEnv'

const appDir = path.resolve('.')
const media = mkdtempSync(path.join(os.tmpdir(), 'menubook-media-'))
afterAll(() => rmSync(media, { recursive: true, force: true }))

const good: NodeJS.ProcessEnv = {
  NODE_ENV: 'production', // required by the ProcessEnv type of this Next setup
  DATABASE_URL: 'postgres://app:secret@127.0.0.1:5432/menubook_prod',
  PAYLOAD_SECRET: 'a'.repeat(64),
  MEDIA_DIR: media,
  ALLOWED_ORIGINS: 'https://menubook.example,https://menubook-test.example',
}

it('a complete production environment has no problems', () => {
  expect(checkProductionEnv(good, appDir)).toEqual([])
})

it('knows the placeholder secret of .env.example', () => {
  expect(readFileSync('.env.example', 'utf8')).toContain(`PAYLOAD_SECRET=${EXAMPLE_SECRET}`)
})

it.each([
  [{ DATABASE_URL: undefined }, 'DATABASE_URL'],
  [{ DATABASE_URL: 'postgres://app:secret@127.0.0.1:5432/' }, 'อ่านชื่อฐานข้อมูล'],
  [{ DATABASE_URL: 'postgres://menubook:menubook@127.0.0.1:5433/menubook' }, 'menubook_test'],
  [{ PAYLOAD_SECRET: 'short' }, '32'],
  [{ PAYLOAD_SECRET: EXAMPLE_SECRET }, 'ค่าตัวอย่าง'],
  [{ MEDIA_DIR: undefined }, 'path เต็ม'],
  [{ MEDIA_DIR: 'media' }, 'path เต็ม'],
  [{ MEDIA_DIR: path.join(appDir, 'media') }, 'นอกโฟลเดอร์ของ App'],
  [{ MEDIA_DIR: path.join(media, 'missing') }, 'เขียน'],
  [{ ALLOWED_ORIGINS: undefined }, 'ALLOWED_ORIGINS'],
  [{ ALLOWED_ORIGINS: 'https://menubook.example,http://menubook.example' }, 'http://menubook.example'],
  [{ ALLOWED_ORIGINS: 'https://menubook.example/admin' }, 'https://menubook.example/admin'],
])('reports %j', (change, expected) => {
  const problems = checkProductionEnv({ ...good, ...change }, appDir)
  expect(problems).toHaveLength(1)
  expect(problems[0]).toContain(expected)
})

it('`npm run check:env` prints the problems in Thai and exits 1', () => {
  const env = { ...process.env, ...good, DATABASE_URL: 'postgres://menubook:menubook@127.0.0.1:5433/menubook_test' }
  const result = spawnSync('npm', ['run', 'check:env'], { encoding: 'utf8', shell: true, env })
  expect(result.status).toBe(1)
  expect(result.stdout).toContain('menubook_test')
})

it('`npm run check:env` exits 0 when the environment is complete', () => {
  const result = spawnSync('npm', ['run', 'check:env'], { encoding: 'utf8', shell: true, env: { ...process.env, ...good } })
  expect(result.status, result.stdout + result.stderr).toBe(0)
  expect(result.stdout).toContain('พร้อม')
})
