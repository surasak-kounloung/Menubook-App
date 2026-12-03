import { HTMLElement, TextNode } from 'node-html-parser'

import { commentedElements, parseDocument, text } from './dom'
import type {
  HomeLayout,
  HotspotBox,
  LegacyForm,
  LegacyFormField,
  LegacyHome,
  LegacyLink,
  LegacyMenuButton,
  LegacyPosition,
  LegacySlide,
} from './types'

/** Where each home layout keeps its background image and its menu buttons. */
const HOME_SELECTORS: Record<HomeLayout, { background: string | null; buttons: string }> = {
  main: { background: null, buttons: '.section-menu .menu-item a' },
  coolyag: { background: '.menu-wrapper img', buttons: '.menu-item a' },
  picolaser: { background: '.menu-bg img', buttons: '.menu-item a' },
}

export function parseHome(html: string, layout: HomeLayout): LegacyHome {
  const doc = parseDocument(html)
  const selectors = HOME_SELECTORS[layout]
  const menuButtons: LegacyMenuButton[] = []
  for (const a of doc.querySelectorAll(selectors.buttons)) {
    const image = srcOf(a.querySelector('img'))
    if (!image) continue
    const p = layout === 'picolaser' ? a.querySelector('p') : null
    menuButtons.push({
      image,
      link: linkOf(a),
      label: p ? text(ownText(p)) : null,
      labelAccent: p ? text(p.querySelector('span')) : null,
    })
  }
  return {
    layout,
    banners: doc.querySelectorAll('.banner-slide-item img').map(srcOf).filter((src) => src !== ''),
    background: selectors.background ? srcOf(doc.querySelector(selectors.background)) || null : null,
    menuButtons,
  }
}

/** Slides in file order; items commented out stay in their place with `visible: false`. */
export function parseSlides(html: string): LegacySlide[] {
  const list = parseDocument(html).querySelector('.promotion-list')
  if (!list) return []
  const slides = list.querySelectorAll(':scope > .promotion-item').map((item) => slideOf(item, true))
  for (const { element, indexAmongSiblings } of commentedElements(list, '.promotion-item')) {
    slides.splice(indexAmongSiblings, 0, slideOf(element, false))
  }
  return slides
}

function slideOf(item: HTMLElement, visible: boolean): LegacySlide {
  return {
    image: srcOf(item.querySelector('img')),
    visible,
    hotspots: item.querySelectorAll('.promotion-link a.promotion-link-item').map((a) => ({
      name: a.classList.value.find((c) => c !== 'promotion-link-item') ?? '',
      href: a.getAttribute('href')?.trim() ?? '',
    })),
  }
}

export function parsePosition(html: string): LegacyPosition {
  const doc = parseDocument(html)
  return { image: srcOf(doc.querySelector('.position-img img')), backLabel: text(doc.querySelector('.position-back-btn')) }
}

export function parseForm(html: string): LegacyForm {
  const doc = parseDocument(html)
  const form = doc.querySelector('form#googleForm')
  const fields: LegacyFormField[] = []
  let label: string | null = null
  for (const el of form?.querySelectorAll('label, input, select') ?? []) {
    if (el.tagName === 'LABEL') {
      label = text(el)
      continue
    }
    const entryName = el.getAttribute('name')?.trim()
    if (label === null || !entryName || el.getAttribute('type') === 'submit') continue
    const isSelect = el.tagName === 'SELECT'
    fields.push({
      label,
      entryName,
      type: isSelect ? 'select' : 'text',
      options: isSelect ? el.querySelectorAll('option').map((o) => o.getAttribute('value') ?? text(o)) : [],
    })
    label = null
  }
  const script = doc.querySelectorAll('script').map((s) => s.textContent).join('\n')
  const alerts = [...script.matchAll(/\balert\(\s*(['"`])(.*?)\1\s*\)/g)].map((m) => m[2])
  return {
    heading: text(doc.querySelector('.evaluation-title')),
    actionUrl: /\baction\s*=\s*(['"`])(.*?)\1/.exec(script)?.[2] ?? '',
    fields,
    submitLabel: text(form?.querySelector('button[type="submit"]') ?? null),
    successMessage: alerts[0] ?? '',
    errorMessage: alerts[1] ?? '',
  }
}

/** Reads only the desktop rules, which come before the first `@media`. */
export function parseHotspotCss(css: string): Record<string, HotspotBox> {
  const rules = cssRules(plainCss(css).split('@media')[0])
  const size = rules.get('.promotion-link-item')
  const boxes: Record<string, HotspotBox> = {}
  for (const [selector, declarations] of rules) {
    const name = /^\.promotion-link-item\.([\w-]+)$/.exec(selector)?.[1]
    if (!name) continue
    boxes[name] = {
      x: px(declarations.left),
      y: px(declarations.top),
      width: px(size?.width),
      height: px(size?.height),
    }
  }
  return boxes
}

export function parseHomeBackgroundCss(css: string): string | null {
  const declarations = cssRules(plainCss(css)).get('.bg-home')
  const url = /url\(\s*(['"]?)(.*?)\1\s*\)/.exec(declarations?.['background-image'] ?? '')
  return url?.[2] || null
}

/**
 * The stylesheet without comments and without `@charset` and `@import` statements, which `cssRules` would
 * otherwise read as part of the selector that follows them.
 */
function plainCss(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@(?:charset|import)\b[^;]*;/gi, '')
}

/** Selector to declarations; a later rule for the same selector overrides the properties it sets. Expects `plainCss`. */
function cssRules(css: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>()
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const declarations: Record<string, string> = {}
    for (const declaration of body.split(';')) {
      const colon = declaration.indexOf(':')
      if (colon > 0) declarations[declaration.slice(0, colon).trim().toLowerCase()] = declaration.slice(colon + 1).trim()
    }
    for (const selector of selectors.split(',')) {
      const key = selector.trim()
      rules.set(key, { ...rules.get(key), ...declarations })
    }
  }
  return rules
}

function px(value: string | undefined): number {
  return value ? Number.parseFloat(value) : 0
}

function srcOf(img: HTMLElement | null): string {
  return img?.getAttribute('src')?.trim() ?? ''
}

function linkOf(a: HTMLElement): LegacyLink {
  return { href: a.getAttribute('href')?.trim() ?? '', newTab: a.getAttribute('target')?.toLowerCase() === '_blank' }
}

/** A copy of `el` holding only its own text, without the child elements. */
function ownText(el: HTMLElement): HTMLElement {
  const copy = new HTMLElement(el.rawTagName, {}, '')
  copy.childNodes = el.childNodes.filter((node): node is TextNode => node instanceof TextNode)
  return copy
}
