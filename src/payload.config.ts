import { postgresAdapter } from '@payloadcms/db-postgres'
import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { th } from '@payloadcms/translations/languages/th'
import sharp from 'sharp'

import { ADMIN_ROUTE } from './lib/adminRoute'
import { isDevDatabase } from './lib/database'
import { withListRelationshipCells } from './lib/admin/listRelationshipCells'
import { FAVICON_URL } from './lib/favicon'
import { dateFolderStorage } from './lib/mediaStorage'
import { allowedOrigins } from './lib/origins'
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
  routes: { admin: ADMIN_ROUTE },
  admin: {
    user: Users.slug,
    theme: 'light',
    components: {
      // Payload shows these in reverse: the flags, then the log-out button next to the account picture.
      actions: ['/components/admin/LogoutButton#LogoutButton', '/components/admin/LocaleFlags#LocaleFlags'],
      graphics: {
        Logo: '/components/admin/graphics#AdminLogo',
        Icon: '/components/admin/graphics#AdminIcon',
      },
      beforeDashboard: ['/components/admin/SlidePagesOverview#SlidePagesOverview'],
      beforeNavLinks: ['/components/admin/graphics#NavBrand'],
      // "จัดลำดับรีวิว": drawn from this slot (after all the menu groups) into its place right after "รีวิว".
      afterNavLinks: ['/components/admin/reviewOrder/ReviewOrderNavLink#ReviewOrderNavLink'],
      logout: { Button: '/components/admin/LogoutButton#NavLogoutButton' },
      views: {
        // All the reviews of one book on one page, to put in order (a book can have more reviews than a list page shows).
        reviewOrder: {
          Component: '/components/admin/reviewOrder/ReviewOrderView#ReviewOrderView',
          path: '/review-order',
          exact: true,
          meta: { title: 'จัดลำดับรีวิว' },
        },
      },
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      icons: [{ rel: 'icon', type: 'image/x-icon', url: FAVICON_URL }],
    },
  },
  // Every relationship and upload column gets a list cell that always loads what it shows (see the helper).
  collections: withListRelationshipCells([Books, SlidePages, ReviewPages, Reviews, ReviewCategories, PositionPages, FormPages, Media, Users]),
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
    // `version.preview`: the back office's link to the public page of the document being edited.
    // `general.true`/`general.false`: what yes/no fields show in lists and filters (Payload's Thai is จริง/เท็จ).
    // `authentication.loggingOut`: the text while logging out (Payload's Thai is the same as the button's, ออกจากระบบ...).
    translations: {
      th: {
        authentication: { loggingOut: 'กำลังออกจากระบบ...' },
        general: { true: 'enable', false: 'disable' },
        version: { preview: 'ดูหน้าเว็บ' },
      },
    },
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  // With a non-empty list, Payload accepts the login cookie only from these origins. `serverURL` stays unset on purpose:
  // before the cut-over the app answers on more than one domain.
  csrf: allowedOrigins(process.env.ALLOWED_ORIGINS),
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
  plugins: [
    // Uploads go into <MEDIA_DIR>/YYYY/MM/DD. `prefix: ''` makes the plugin save each document's own folder in a
    // `prefix` field while the collection itself has no folder. Payload access control stays on, so
    // /api/media/file/<filename> is still for staff only.
    cloudStoragePlugin({ collections: { media: { adapter: dateFolderStorage, prefix: '' } } }),
  ],
})
