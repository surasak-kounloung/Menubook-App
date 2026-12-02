import config from '@payload-config'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { resolvePage } from '@/lib/resolvePage'

// Plan 3 replaces this with cached rendering.
export const dynamic = 'force-dynamic'

export default async function PublicPage({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params
  const payload = await getPayload({ config })
  const page = await resolvePage(
    payload,
    path.map((segment) => decodeURIComponent(segment)),
  )
  if (!page) notFound()

  return <main data-page-type={page.type} data-book={page.book.slug} data-locale={page.locale} />
}
