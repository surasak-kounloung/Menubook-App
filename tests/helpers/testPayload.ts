import { mkdir, readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPayload, type Payload } from 'payload'

import type { Role } from '@/access/roles'
import { SiteSettings } from '@/globals/SiteSettings'
import { LOCALES } from '@/lib/urls'
import config from '@/payload.config'
import type { Book, User } from '@/payload-types'

function assertTestDatabase(): void {
  if (!/\/menubook_test$/.test(process.env.DATABASE_URL ?? '')) {
    throw new Error('Refusing to run: DATABASE_URL must point to the menubook_test database')
  }
}

const PROJECT_TMP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.tmp')

/** MEDIA_DIR, resolved; resetDb empties it, so it must lie inside the project's .tmp folder. */
function testMediaDir(): string {
  const dir = path.resolve(process.env.MEDIA_DIR ?? '')
  const relative = path.relative(PROJECT_TMP, dir)
  const inside = relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
  if (!process.env.MEDIA_DIR || !inside) {
    throw new Error(`Refusing to run: MEDIA_DIR must be a folder inside ${PROJECT_TMP} because resetDb empties it (MEDIA_DIR is "${process.env.MEDIA_DIR ?? ''}")`)
  }
  return dir
}

export async function getTestPayload(): Promise<Payload> {
  assertTestDatabase()
  return getPayload({ config })
}

/** The site URL a fresh database has: the default of the settings field. */
function defaultSiteUrl(): string {
  const field = SiteSettings.fields.find((f) => 'name' in f && f.name === 'siteUrl')
  const value = field && 'defaultValue' in field ? field.defaultValue : undefined
  if (typeof value !== 'string') throw new Error('resetDb: site-settings field siteUrl has no default text')
  return value
}

/**
 * Returns the site-settings global to the state of a fresh database: no images, no texts in any
 * language, the default site URL. `fallbackLocale: false` keeps Thai texts from being copied into
 * the other languages while they are written.
 */
async function resetSiteSettings(payload: Payload): Promise<void> {
  const ui = { backLabel: null, clearLabel: null, submitLabel: null, noResultText: null, searchPrefix: null }
  for (const locale of LOCALES) {
    const shared = locale === 'th' ? { logo: null, favicon: null, ogImage: null, siteUrl: defaultSiteUrl() } : {}
    await payload.updateGlobal({
      slug: 'site-settings',
      locale,
      fallbackLocale: false,
      data: { ...shared, metaTitle: null, metaDescription: null, ui },
      overrideAccess: true,
    })
  }
}

/**
 * Resets the site-settings global, then deletes every document: content collections (reverse
 * config order), then media, then users. `payload-*` collections are skipped. MEDIA_DIR is emptied.
 */
export async function resetDb(payload: Payload): Promise<void> {
  assertTestDatabase()
  const mediaDir = testMediaDir()

  // First, so that no settings image is left pointing at a deleted media document.
  await resetSiteSettings(payload)

  const slugs = payload.config.collections
    .map((collection) => collection.slug as string)
    .filter((slug) => !slug.startsWith('payload-'))
  const content = slugs.filter((slug) => slug !== 'media' && slug !== 'users').reverse()
  const order = [...content, ...slugs.filter((s) => s === 'media'), ...slugs.filter((s) => s === 'users')]

  for (const slug of order) {
    const { errors } = await payload.delete({
      collection: slug as never,
      where: { id: { exists: true } },
      context: { skipDeleteGuards: true },
      overrideAccess: true,
    })
    if (errors.length > 0) {
      throw new Error(`resetDb: could not delete from ${slug}: ${errors.map((e) => `#${String(e.id)} ${e.message}`).join('; ')}`)
    }
  }

  await mkdir(mediaDir, { recursive: true })
  for (const entry of await readdir(mediaDir)) {
    await rm(path.join(mediaDir, entry), { recursive: true, force: true })
  }
}

export const TEST_PASSWORD = 'Test-pass-1234'

let userCounter = 0

/**
 * Creates a user with exactly the requested role, even as the first user in the
 * database (the first-user hook would otherwise promote it to admin).
 */
export async function createUser(payload: Payload, role: Role, email?: string): Promise<User> {
  userCounter += 1
  const user = await payload.create({
    collection: 'users',
    data: {
      email: email ?? `${role}-${userCounter}@test.local`,
      password: TEST_PASSWORD,
      name: `Test ${role} ${userCounter}`,
      role,
    },
    overrideAccess: true,
  })
  if (user.role === role) return user
  // The app refuses to demote its only administrator; tests sometimes need a database with no administrator.
  await payload.db.updateOne({ collection: 'users', id: user.id, data: { role } })
  return payload.findByID({ collection: 'users', id: user.id, overrideAccess: true })
}

/** Creates a book whose name is derived from its slug. */
export async function createBook(
  payload: Payload,
  slug: string,
  opts: { isRoot?: boolean; homeLayout?: 'main' | 'coolyag' | 'picolaser' } = {},
): Promise<Book> {
  return payload.create({
    collection: 'books',
    data: {
      name: slug,
      slug,
      isRoot: opts.isRoot ?? false,
      homeLayout: opts.homeLayout ?? (opts.isRoot ? 'main' : 'coolyag'),
    },
    overrideAccess: true,
  })
}
