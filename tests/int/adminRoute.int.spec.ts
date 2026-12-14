import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { ADMIN_ROUTE } from '@/lib/adminRoute'
import { RESERVED_BOOK_SLUGS } from '@/lib/urls'
import config from '@/payload.config'
import { config as proxyConfig } from '@/proxy'

describe('the address of the back office', () => {
  it('is the one Payload uses', async () => {
    expect((await config).routes.admin).toBe('/vsq-backoffice')
    expect(ADMIN_ROUTE).toBe('/vsq-backoffice')
  })

  it('has its route folder, and the old one is gone', () => {
    const folder = (route: string) => path.resolve(`src/app/(payload)${route}/[[...segments]]/page.tsx`)
    expect(existsSync(folder(ADMIN_ROUTE))).toBe(true)
    expect(existsSync(folder('/admin'))).toBe(false)
  })

  it('is left alone by the proxy of the public pages; the old address is a public URL like any other', () => {
    const matcher = new RegExp(`^${proxyConfig.matcher[0]}$`)
    for (const url of [ADMIN_ROUTE, `${ADMIN_ROUTE}/login`, `${ADMIN_ROUTE}/collections/books`]) expect(matcher.test(url), url).toBe(false)
    for (const url of ['/admin', '/admin/login', `${ADMIN_ROUTE}-2/`, '/promotion/']) expect(matcher.test(url), url).toBe(true)
  })

  it('cannot be taken by a book', () => {
    expect(RESERVED_BOOK_SLUGS).toContain('vsq-backoffice')
  })
})
