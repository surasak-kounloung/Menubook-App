import { NextResponse, type NextRequest } from 'next/server'

/**
 * Public URLs keep a trailing slash (`/{book}/{language}/{page}/`) and answer 200 directly.
 * Next.js is configured with skipTrailingSlashRedirect, so this proxy:
 * - redirects a missing trailing slash (308, query kept),
 * - lets the slash form through; the `beforeFiles` rewrite in next.config.ts, which Next.js runs right after this
 *   proxy, then serves it from the route without the slash,
 * - never lets a doubled slash through to a page,
 * - answers 404 to a path that is not valid percent-encoding (Next itself would answer 400, or 500 in production),
 * - marks every public page `Cache-Control: no-cache`: the server keeps the rendered page (ISR) and clears it on every
 *   save, so browsers and Cloudflare must ask again each time instead of keeping their own copy.
 *
 * Never `NextResponse.rewrite` here. Next.js makes the target an absolute URL on `localhost` (NextURL turns every
 * 127.x host into `localhost`), while the router compares it with the address the server was started on. Under
 * `next start -H 127.0.0.1` (deploy/systemd/menubook.service) the two differ, so the router takes the rewrite for
 * another server and proxies the request to itself until it fails with 500.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl
  if (pathname === '/') return publicPage(NextResponse.next())
  if (!isDecodable(pathname)) return new NextResponse('Not Found', { status: 404 })

  const lastSegment = pathname.split('/').filter(Boolean).pop() ?? ''
  if (lastSegment.includes('.')) return NextResponse.next()

  if (pathname.includes('//')) return new NextResponse('Not Found', { status: 404 })

  if (!pathname.endsWith('/')) {
    // Built from a string: NextURL would drop the trailing slash again.
    return NextResponse.redirect(new URL(`${pathname}/${request.nextUrl.search}`, request.url), 308)
  }
  return publicPage(NextResponse.next())
}

/** `no-cache` rather than `no-store`: a stored page that is checked before reuse keeps the back-forward cache working. */
function publicPage(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-cache')
  return response
}

function isDecodable(pathname: string): boolean {
  try {
    for (const segment of pathname.split('/')) decodeURIComponent(segment)
    return true
  } catch {
    return false
  }
}

// Everything except the back office (ADMIN_ROUTE in src/lib/adminRoute.ts; Next.js wants a literal here), /api, /_next,
// /media and /assets (whole first segments only). The slash rewrite in next.config.ts leaves out the same first segments:
// change both together.
export const config = {
  matcher: ['/((?!(?:vsq-backoffice|api|_next|media|assets)(?:/|$)).*)'],
}
