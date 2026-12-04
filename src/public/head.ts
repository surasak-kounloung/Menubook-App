import type { Viewport } from 'next'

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
