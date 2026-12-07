'use client'

import { useConfig, useLocale, useRouteTransition } from '@payloadcms/ui'
import { useRouter, useSearchParams } from 'next/navigation'
import React from 'react'

import { localeHref } from '@/lib/admin/localeHref'

import { FlagCN, FlagGB, FlagTH } from './flags'

const FLAGS: Record<string, (props: { className?: string }) => React.JSX.Element> = { cn: FlagCN, en: FlagGB, th: FlagTH }

/**
 * Flag language bar. Real links so Payload's unsaved-changes guard can intercept them. The bar is busy while Payload's
 * route transition runs (another language loading, or any other page): the slide cards lock on the same state.
 */
export function LocaleFlags(): React.JSX.Element | null {
  const { config } = useConfig()
  const locale = useLocale()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { isTransitioning, startRouteTransition } = useRouteTransition()

  const locales = config.localization ? config.localization.locales : []
  if (locales.length === 0) return null
  const search = searchParams.toString()

  return (
    <nav
      aria-busy={isTransitioning || undefined}
      aria-label="ภาษา"
      className={isTransitioning ? 'locale-flags locale-flags--loading' : 'locale-flags'}
    >
      {locales.map((item) => {
        const Flag = FLAGS[item.code]
        const current = item.code === locale.code
        // The language being edited links to the page itself (`?locale=` may be absent from its URL): Payload's guard
        // does not count that as leaving, so clicking it does nothing, even with unsaved changes.
        const href = current ? '' : localeHref(search, item.code)
        const label = typeof item.label === 'string' ? item.label : item.code
        return (
          <a
            aria-current={current ? 'true' : undefined}
            className="locale-flags__item"
            data-locale={item.code}
            href={href}
            key={item.code}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
              event.preventDefault()
              if (current) return
              startRouteTransition(() => router.push(href))
            }}
          >
            {Flag ? <Flag /> : null}
            <span className="locale-flags__label">{label}</span>
            <span className="locale-flags__code">{item.code.toUpperCase()}</span>
          </a>
        )
      })}
    </nav>
  )
}
