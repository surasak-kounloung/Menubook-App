import { spawnSync } from 'node:child_process'

import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createAdmin, parseCreateAdminArgs } from '@/cli/createAdmin'
import { createUser, getTestPayload, resetDb } from '../helpers/testPayload'

const PASSWORD = 'Long-enough-pass-1'
let payload: Payload

beforeAll(async () => {
  payload = await getTestPayload()
})
beforeEach(async () => {
  await resetDb(payload)
})

describe('parseCreateAdminArgs', () => {
  it('reads --email and --name', () => {
    expect(parseCreateAdminArgs(['--email', 'boss@clinic.test', '--name', 'ผู้ดูแล'])).toEqual({ email: 'boss@clinic.test', name: 'ผู้ดูแล' })
  })
  it.each([[['--email', 'boss@clinic.test']], [['--name', 'ผู้ดูแล']], [['--email', 'a@b.test', '--name', 'x', '--role', 'editor']]])('refuses %j', (argv) => {
    expect(() => parseCreateAdminArgs(argv)).toThrow(/--email|--name|--role/)
  })
})

describe('createAdmin', () => {
  it('creates an administrator who can log in, even when other users exist', async () => {
    await createUser(payload, 'editor')
    const user = await createAdmin(payload, { email: 'boss@clinic.test', name: 'ผู้ดูแล' }, PASSWORD)
    expect(user.role).toBe('admin')
    const login = await payload.login({ collection: 'users', data: { email: 'boss@clinic.test', password: PASSWORD } })
    expect(login.user?.email).toBe('boss@clinic.test')
  })

  it('refuses an e-mail that already has a user', async () => {
    await createAdmin(payload, { email: 'boss@clinic.test', name: 'ผู้ดูแล' }, PASSWORD)
    await expect(createAdmin(payload, { email: 'boss@clinic.test', name: 'อีกคน' }, PASSWORD)).rejects.toThrow('มีผู้ใช้อีเมล boss@clinic.test อยู่แล้ว')
  })

  it('compares e-mails without case, as Payload stores them lowercased', async () => {
    await createAdmin(payload, { email: 'boss@example.com', name: 'ผู้ดูแล' }, PASSWORD)
    await expect(createAdmin(payload, { email: 'Boss@Example.com', name: 'อีกคน' }, PASSWORD)).rejects.toThrow('มีผู้ใช้อีเมล boss@example.com อยู่แล้ว')
    expect(parseCreateAdminArgs(['--email', ' Boss@Example.com ', '--name', 'x']).email).toBe('boss@example.com')
  })

  it.each([[undefined], ['short-pass']])('refuses a missing or short password (%s)', async (password) => {
    await expect(createAdmin(payload, { email: 'boss@clinic.test', name: 'ผู้ดูแล' }, password)).rejects.toThrow(/ADMIN_PASSWORD.*12/)
  })
})

describe('npm run create-admin', () => {
  const run = (env: NodeJS.ProcessEnv) =>
    spawnSync('npm', ['run', 'create-admin', '--', '--email', 'cli@clinic.test', '--name', 'CLI'], { encoding: 'utf8', shell: true, env })

  it('creates the administrator, names the database, and never prints the password', async () => {
    const result = run({ ...process.env, ADMIN_PASSWORD: PASSWORD })
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain('cli@clinic.test')
    expect(result.stdout).toContain('menubook_test')
    expect(result.stdout + result.stderr).not.toContain(PASSWORD)
    const { docs } = await payload.find({ collection: 'users', where: { email: { equals: 'cli@clinic.test' } }, overrideAccess: true })
    expect(docs[0]?.role).toBe('admin')
  }, 120_000)

  it('exits 1 with a Thai message when ADMIN_PASSWORD is not set', () => {
    const env = { ...process.env }
    delete env.ADMIN_PASSWORD
    const result = run(env)
    expect(result.status).toBe(1)
    expect(result.stdout + result.stderr).toContain('ADMIN_PASSWORD')
  }, 120_000)
})
