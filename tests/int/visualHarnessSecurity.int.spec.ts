import type { AddressInfo } from 'node:net'
import { existsSync } from 'node:fs'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createLegacyServer } from '../visual/legacyServer'

const LEGACY = path.resolve('..')
const hasEnvFile = existsSync(path.join(LEGACY, 'menubook-app', '.env'))

describe.runIf(hasEnvFile)('legacy server keeps the app folder and hidden files private', () => {
  let base = ''
  const server = createLegacyServer(LEGACY)
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
    base = `http://localhost:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it.each([
    '/menubook-app/.env',
    '/Menubook-App/.env',
    '/MENUBOOK-APP/package.json',
    '/menubook-app/',
    '/menubook-app/tests/visual/legacyServer.ts',
    '/menubook-app%2F.env',
    '/%6Denubook-app/package.json',
    '/menubook-app./package.json',
    '/menubook-app::$DATA',
    '/assets/../menubook-app/.env',
    '/.git/config',
    '/.env',
  ])('answers 404 for %s', async (urlPath) => {
    expect((await fetch(base + urlPath)).status).toBe(404)
  })

  it('refuses methods other than GET and HEAD', async () => {
    expect((await fetch(`${base}/promotion/`, { method: 'POST' })).status).toBe(405)
  })
})
