import type { Endpoint } from 'payload'

import { revalidatePublicPages } from '@/hooks/revalidatePublic'

/**
 * POST /api/public-cache/revalidate: clears the cached public pages. Saves in the back office do this by themselves;
 * this is for writes from another process (an import on the server, the browser tests' seeding). Administrators only.
 */
export const revalidatePublicEndpoint: Endpoint = {
  path: '/public-cache/revalidate',
  method: 'post',
  handler: (req) => {
    if (req.user?.role !== 'admin') return Response.json({ message: 'ต้องเป็นผู้ดูแลระบบ' }, { status: 403 })
    revalidatePublicPages()
    return Response.json({ revalidated: true })
  },
}
