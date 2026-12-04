import type { Metadata, Viewport } from 'next'

import type { PageView } from './types'

/** Page types of the public site; each one links its own legacy stylesheets. */
export type StyleKind =
  | 'home-main'
  | 'home-coolyag'
  | 'home-picolaser'
  | 'slides'
  | 'reviews'
  | 'position'
  | 'form'
  | 'not-found'

const css = (name: string): string => `/assets/css/${name}.css`

// Order matters: legacy files first, carousel.css in place of flickity.min.css, app.css last.
const STYLESHEETS: Record<StyleKind, string[]> = {
  'home-main': [css('fonts'), css('carousel'), css('main'), css('home'), css('app')],
  'home-coolyag': [css('fonts'), css('main'), css('home-yag'), css('app')],
  'home-picolaser': [css('fonts'), css('main'), css('home-picolaser'), css('app')],
  slides: [css('fonts'), css('carousel'), css('main'), css('promotion'), css('app')],
  reviews: [css('fonts'), css('main'), css('reviews'), css('app')],
  position: [css('fonts'), css('main'), css('position'), css('app')],
  form: [css('fonts'), css('main'), css('app')],
  'not-found': [css('fonts'), css('main'), css('app')],
}

export function stylesheetsFor(kind: StyleKind): string[] {
  return [...STYLESHEETS[kind]]
}

export function viewportFor(kind: StyleKind): Viewport {
  // The legacy site disabled zoom (user-scalable=no) on slide pages only.
  if (kind === 'slides') return { width: 'device-width', initialScale: 1, userScalable: false }
  return { width: 'device-width', initialScale: 1 }
}

/** The stylesheet set of a page; no page (404) has its own. */
export function styleKindOf(view: PageView | null): StyleKind {
  if (!view) return 'not-found'
  return view.type === 'home' ? `home-${view.layout}` : view.type
}

/** The head tags of the legacy pages: title, description, canonical, Open Graph, Twitter card and icons. Empty values are left out. */
export function metadataFor(view: PageView): Metadata {
  const { title, description, canonical, ogImage, favicon } = view.meta
  const texts = { ...(title ? { title } : {}), ...(description ? { description } : {}) }
  const ogImages = ogImage
    ? [{ url: ogImage.absoluteUrl, ...(ogImage.width ? { width: ogImage.width } : {}), ...(ogImage.height ? { height: ogImage.height } : {}) }]
    : null

  return {
    ...texts,
    ...(canonical ? { alternates: { canonical } } : {}),
    openGraph: { type: 'website', ...texts, ...(canonical ? { url: canonical } : {}), ...(ogImages ? { images: ogImages } : {}) },
    twitter: { card: 'summary_large_image', ...texts },
    ...(favicon
      ? {
          icons: {
            icon: [
              { url: favicon.url, sizes: '32x32' },
              { url: favicon.url, sizes: '192x192' },
            ],
            apple: favicon.url,
          },
          other: { 'msapplication-TileImage': favicon.url },
        }
      : {}),
  }
}
