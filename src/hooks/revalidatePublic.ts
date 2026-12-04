// With its extension: Node's own resolver, used by the Playwright worker and `payload run`, rejects the bare `next/cache`.
import { revalidatePath } from 'next/cache.js'
import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, GlobalAfterChangeHook } from 'payload'

/** The route of every public page: revalidating its layout clears the cached render of every public URL, 404s included. */
const PUBLIC_ROUTE = '/(frontend)/[[...path]]'

/**
 * What Next.js throws when `revalidatePath` runs outside a request it is handling: the CLI import (`payload run`),
 * Vitest and the seeding of the browser tests write through Payload with no Next.js server around them.
 */
const OUTSIDE_NEXT_REQUEST = /static generation store missing/

/**
 * Marks every public page stale, so that the next visit renders it again from the database.
 * Outside a Next.js request there is no cache to clear in this process: it does nothing and never throws.
 * A server that another process wrote to is refreshed with POST /api/public-cache/revalidate.
 */
export function revalidatePublicPages(): void {
  try {
    revalidatePath(PUBLIC_ROUTE, 'layout')
  } catch (error) {
    if (error instanceof Error && OUTSIDE_NEXT_REQUEST.test(error.message)) return
    throw error
  }
}

export const revalidatePublicAfterChange: CollectionAfterChangeHook = () => {
  revalidatePublicPages()
}

export const revalidatePublicAfterDelete: CollectionAfterDeleteHook = () => {
  revalidatePublicPages()
}

export const revalidatePublicAfterGlobalChange: GlobalAfterChangeHook = () => {
  revalidatePublicPages()
}
