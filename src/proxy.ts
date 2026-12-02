import { NextResponse, type NextRequest } from 'next/server'

/**
 * Public URLs keep a trailing slash (`/{book}/{language}/{page}/`) and answer 200 directly.
 * Next.js is configured with skipTrailingSlashRedirect, so this proxy:
 * - redirects a missing trailing slash (308, query kept),
 * - rewrites the slash form to the route without the slash,
 * - never lets a doubled slash through to a page.
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl
  if (pathname === '/') return NextResponse.next()

  const lastSegment = pathname.split('/').filter(Boolean).pop() ?? ''
  if (lastSegment.includes('.')) return NextResponse.next()

  if (pathname.includes('//')) return new NextResponse('Not Found', { status: 404 })

  if (!pathname.endsWith('/')) {
    // Built from a string: NextURL would drop the trailing slash again.
    return NextResponse.redirect(new URL(`${pathname}/${request.nextUrl.search}`, request.url), 308)
  }
  const url = request.nextUrl.clone()
  url.pathname = pathname.slice(0, -1)
  return NextResponse.rewrite(url)
}

// Everything except /admin, /api, /_next, /media and /assets (whole first segments only).
export const config = {
  matcher: ['/((?!(?:admin|api|_next|media|assets)(?:/|$)).*)'],
}
