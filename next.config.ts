import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

import { FAVICON_URL } from './src/lib/favicon'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // Public URLs keep their trailing slash; src/proxy.ts handles it. Never use `trailingSlash: true`: it would also affect /admin and /api.
  skipTrailingSlashRedirect: true,
  experimental: {
    // The ISR cache of the public pages stays in memory. A disk cache names its files after the URL path, and on a
    // case-insensitive filesystem (Windows) `/EN/` and `/en/` share one file, so one could be served as the other.
    // Tests and production run this same configuration.
    isrFlushToDisk: false,
  },
  // Browsers and crawlers ask for /favicon.ico on their own: answer with the icon the pages name.
  async rewrites() {
    return [{ source: '/favicon.ico', destination: FAVICON_URL }]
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
