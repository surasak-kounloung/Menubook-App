import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { th } from '@payloadcms/translations/languages/th'
import sharp from 'sharp'

import { isDevDatabase } from './lib/database'
import { Books } from './collections/Books'
import { SlidePages } from './collections/SlidePages'
import { ReviewPages } from './collections/ReviewPages'
import { Reviews } from './collections/Reviews'
import { ReviewCategories } from './collections/ReviewCategories'
import { PositionPages } from './collections/PositionPages'
import { FormPages } from './collections/FormPages'
import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { revalidatePublicEndpoint } from './endpoints/revalidatePublic'
import { SiteSettings } from './globals/SiteSettings'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const databaseUrl = process.env.DATABASE_URL || ''

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [Books, SlidePages, ReviewPages, Reviews, ReviewCategories, PositionPages, FormPages, Media, Users],
  globals: [SiteSettings],
  endpoints: [revalidatePublicEndpoint],
  localization: {
    locales: [
      { code: 'th', label: 'ไทย' },
      { code: 'en', label: 'English' },
      { code: 'cn', label: '中文' },
    ],
    defaultLocale: 'th',
    fallback: true,
  },
  // The back office is in Thai for every user, whatever the browser's language.
  i18n: {
    supportedLanguages: { th },
    fallbackLanguage: 'th',
    // The back office's link to the public page of the document being edited.
    translations: { th: { version: { preview: 'ดูหน้าเว็บ' } } },
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    // `payload run` commands do not set NODE_ENV=production, so Payload would push the schema to, and create, any
    // database they are pointed at; only the dev and test databases may be changed that way (the rest use migrations).
    push: isDevDatabase(databaseUrl),
    disableCreateDatabase: !isDevDatabase(databaseUrl),
    migrationDir: path.resolve(dirname, 'migrations'),
    pool: {
      connectionString: databaseUrl,
    },
  }),
  upload: { limits: { fileSize: 20 * 1024 * 1024 } },
  sharp,
  plugins: [],
})
