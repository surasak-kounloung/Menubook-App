import type { Metadata } from 'next'
import React from 'react'

import { NotFoundView } from '@/components/public/NotFoundView'
import { FAVICON_URL } from '@/lib/favicon'
import { DEFAULT_LOCALE, htmlLang } from '@/lib/urls'
import { getHomePath, getPageView } from '@/public/getPageView'
import { styleKindOf, stylesheetsFor } from '@/public/head'

type Props = { children: React.ReactNode; params: Promise<{ path?: string[] }> }

// Every public page, the 404 included, shows the same icon.
export const metadata: Metadata = { icons: { icon: FAVICON_URL } }

/**
 * Root layout of the public site. It sits under the catch-all route so that it knows the page of the URL: the language,
 * the legacy stylesheets and the body attributes follow that page. An unknown URL gets the Thai 404 page, drawn here
 * rather than in not-found.tsx: that file is not told the URL, and Next.js sends its content along with every page.
 */
export default async function PublicLayout({ children, params }: Props): Promise<React.JSX.Element> {
  const { path = [] } = await params
  const view = await getPageView(path)

  return (
    <html lang={htmlLang(view?.locale ?? DEFAULT_LOCALE)}>
      <head>
        {stylesheetsFor(styleKindOf(view)).map((href) => (
          // The server answers a 404 with an empty page that the browser fills in. With a precedence, React waits for the
          // stylesheets before it shows anything; a page the server renders needs no such care.
          <link key={href} rel="stylesheet" href={href} precedence={view ? undefined : 'site'} />
        ))}
      </head>
      <body data-page-type={view?.type} data-book={view?.bookSlug} data-locale={view?.locale}>
        {view ? null : <NotFoundView homeHref={await getHomePath(path)} />}
        {children}
      </body>
    </html>
  )
}
