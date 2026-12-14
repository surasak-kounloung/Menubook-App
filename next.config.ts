import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

import { ADMIN_ROUTE } from './src/lib/adminRoute'
import { FAVICON_URL } from './src/lib/favicon'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

// The slash form of a public URL that src/proxy.ts lets through, `path` being its path between the first and the last
// slash: not `/`, not a last segment with a dot (a file such as /favicon.ico), and not the first segments the proxy's
// matcher leaves out (change both together). Next.js matches it ignoring case, so `/Admin/x/` is not rewritten; it
// answers 404 either way.
const PUBLIC_SLASH_FORM = `/:path((?!(?:${ADMIN_ROUTE.slice(1)}|api|_next|media|assets)(?:/|$))(?:[^/]+/)*[^/.]+)/`

const nextConfig: NextConfig = {
  // Public URLs keep their trailing slash; src/proxy.ts and the `beforeFiles` rewrite below handle it. Never use
  // `trailingSlash: true`: it would also affect the back office and /api.
  skipTrailingSlashRedirect: true,
  experimental: {
    // The ISR cache of the public pages stays in memory. A disk cache names its files after the URL path, and on a
    // case-insensitive filesystem (Windows) `/EN/` and `/en/` share one file, so one could be served as the other.
    // Tests and production run this same configuration.
    isrFlushToDisk: false,
    // When on (the default), Next.js writes the names of the route folders beside the public catch-all into every
    // public page, the back office's included. It only helps client-side navigation, which the public pages never use.
    optimisticRouting: false,
  },
  async rewrites() {
    return {
      // A public URL keeps its trailing slash, but its route is the path without it: `/{book}/{language}/{page}/`
      // is served from `/{book}/{language}/{page}`. Next.js runs `beforeFiles` after src/proxy.ts, which has already
      // answered every other public URL (308 or 404) and set `Cache-Control` on this one. The proxy must not do this
      // rewrite itself: see the note in src/proxy.ts.
      beforeFiles: [{ source: PUBLIC_SLASH_FORM, destination: '/:path' }],
      // Browsers and crawlers ask for /favicon.ico on their own: answer with the icon the pages name.
      afterFiles: [{ source: '/favicon.ico', destination: FAVICON_URL }],
    }
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
