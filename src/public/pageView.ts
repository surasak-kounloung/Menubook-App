import type { Payload } from 'payload'

import { pickImage, type PickedImage } from '@/lib/mediaUrl'
import { resolvePage, type ResolvedPage } from '@/lib/resolvePage'
import { DEFAULT_UI } from '@/lib/uiDefaults'
import { buildPath, LOCALES, type Locale } from '@/lib/urls'
import type { Book, ReviewCategory, SiteSetting } from '@/payload-types'

import { bookHomePath, linkView, loadSiteIndex, type SiteIndex } from './siteIndex'
import type {
  FilterGroupView,
  FormFieldView,
  HeaderView,
  HomePageView,
  HotspotView,
  MenuButtonView,
  MetaView,
  NavItemView,
  PageView,
  ReviewView,
  SlideView,
  UiTexts,
} from './types'

const LANGUAGE_LABELS = { th: 'TH', en: 'EN', cn: 'CN' } as const

const isDoc = <T extends object>(value: T | number | string | null | undefined): value is T => typeof value === 'object' && value !== null
const present = <T>(value: T | null | undefined): value is T => value !== null && value !== undefined

function pathOf(page: ResolvedPage, locale: Locale): string {
  const base = { bookSlug: page.book.slug, isRootBook: page.book.isRoot === true, locale }
  return page.type === 'home' ? buildPath({ ...base, type: 'home' }) : buildPath({ ...base, type: page.type, slug: page.doc.slug })
}

function headerView(index: SiteIndex, page: ResolvedPage, settings: SiteSetting, path: string): HeaderView {
  const { book, locale } = page
  const bookId = String(book.id)
  const homeHref = bookHomePath(index, bookId, locale) ?? '/'
  const languages = LOCALES.map((code) => ({
    label: LANGUAGE_LABELS[code],
    href: page.type === 'home' || page.doc.locales.includes(code) ? pathOf(page, code) : (bookHomePath(index, bookId, code) ?? '/'),
    active: code === locale,
  }))

  const items = (book.nav ?? []).flatMap((item) => {
    const link = linkView(index, item.link, locale)
    return link ? [{ label: item.label ?? '', ...link }] : []
  })
  const current = items.some((item) => item.href === path) ? path : homeHref
  const nav: NavItemView[] = items.map((item) => ({ ...item, active: item.href === current }))

  return { logo: pickImage(settings.logo, 'slide'), homeHref, languages, nav }
}

function metaView(page: ResolvedPage, settings: SiteSetting, path: string): MetaView {
  const own = page.type === 'home' ? page.book.meta : page.doc.meta
  const base = settings.siteUrl.replace(/\/+$/, '')
  const og = pickImage(settings.ogImage, 'slide')
  return {
    title: own?.title || settings.metaTitle || '',
    description: own?.description || settings.metaDescription || '',
    canonical: base + path,
    ogImage: og ? { ...og, absoluteUrl: base + og.url } : null,
    favicon: pickImage(settings.favicon, 'slide'),
  }
}

function uiTexts(settings: SiteSetting, locale: Locale): UiTexts {
  const defaults = DEFAULT_UI[locale]
  const ui = settings.ui
  return {
    backLabel: ui?.backLabel || defaults.backLabel,
    clearLabel: ui?.clearLabel || defaults.clearLabel,
    submitLabel: ui?.submitLabel || defaults.submitLabel,
    noResultText: ui?.noResultText || defaults.noResultText,
    searchPrefix: ui?.searchPrefix || defaults.searchPrefix,
  }
}

function homeContent(index: SiteIndex, book: Book, locale: Locale): Pick<HomePageView, 'type' | 'layout' | 'banners' | 'background' | 'buttons'> {
  const buttons = (book.home?.menuButtons ?? []).flatMap((button): MenuButtonView[] => {
    const image = pickImage(button.image, 'slide')
    const link = linkView(index, button.link, locale)
    return image && link ? [{ ...link, image, label: button.label ?? '', labelAccent: button.labelAccent ?? '' }] : []
  })
  return {
    type: 'home',
    layout: book.homeLayout,
    banners: (book.home?.banners ?? []).map((banner) => pickImage(banner.image, 'slide')).filter(present),
    background: pickImage(book.home?.background, 'slide'),
    buttons,
  }
}

async function reviewViews(payload: Payload, bookId: Book['id'], locale: Locale): Promise<ReviewView[]> {
  const { docs } = await payload.find({
    collection: 'reviews',
    where: { book: { equals: bookId } },
    sort: '_order',
    locale,
    depth: 1,
    pagination: false,
    overrideAccess: true,
  })
  return docs.flatMap((review): ReviewView[] => {
    const card = pickImage(review.cardImage, 'card')
    if (review.visible === false || !card) return []
    const categories = (review.categories ?? []).filter(isDoc<ReviewCategory>)
    return [
      {
        id: String(review.id),
        codes: categories.map((category) => category.code),
        categoryIds: categories.map((category) => String(category.id)),
        tags: (review.tags ?? []).map((tag) => tag.text),
        card,
        popup: pickImage(review.popupImage, 'slide') ?? pickImage(review.cardImage, 'slide') ?? card,
        alt: review.alt ?? '',
      },
    ]
  })
}

/** Everything one page renders, as plain data: links, images and texts already resolved for the language of the URL. */
export async function loadPageView(payload: Payload, segments: string[]): Promise<PageView | null> {
  const page = await resolvePage(payload, segments)
  if (!page) return null
  const { book, locale } = page

  const [index, settings] = await Promise.all([
    loadSiteIndex(payload),
    payload.findGlobal({ slug: 'site-settings', locale, depth: 1, overrideAccess: true }),
  ])
  const path = pathOf(page, locale)
  const common = {
    locale,
    bookSlug: book.slug,
    path,
    header: headerView(index, page, settings, path),
    meta: metaView(page, settings, path),
    ui: uiTexts(settings, locale),
  }

  switch (page.type) {
    case 'home':
      return { ...common, ...homeContent(index, book, locale) }
    case 'slides': {
      const slides = (page.doc.slides ?? []).flatMap((slide): SlideView[] => {
        const image = pickImage(slide.image, 'slide')
        const thumb = pickImage(slide.image, 'thumb')
        if (slide.visible === false || !image || !thumb) return []
        const hotspots = (slide.hotspots ?? []).flatMap((hotspot): HotspotView[] => {
          const link = linkView(index, hotspot.link, locale)
          return link ? [{ ...link, x: hotspot.x, y: hotspot.y, width: hotspot.width, height: hotspot.height }] : []
        })
        return [{ image, thumb, alt: '', hotspots }]
      })
      return { ...common, type: 'slides', slides }
    }
    case 'reviews': {
      const groups = (page.doc.filterGroups ?? []).map(
        (group): FilterGroupView => ({
          label: group.label ?? '',
          twoColumn: group.twoColumn === true,
          options: (group.categories ?? []).filter(isDoc<ReviewCategory>).map((category) => ({ id: String(category.id), label: category.label })),
        }),
      )
      return { ...common, type: 'reviews', heading: page.doc.heading ?? '', groups, reviews: await reviewViews(payload, book.id, locale) }
    }
    case 'position': {
      const image: PickedImage | null = pickImage(page.doc.image, 'slide')
      return { ...common, type: 'position', image }
    }
    case 'form': {
      const { doc } = page
      const fields = (doc.fields ?? []).map(
        (field, i): FormFieldView => ({
          id: `field-${i + 1}`,
          label: field.label ?? '',
          name: field.entryName ?? '',
          type: field.type === 'select' ? 'select' : 'text',
          options: (field.options ?? []).map((option) => option.value),
        }),
      )
      return {
        ...common,
        type: 'form',
        heading: doc.heading ?? '',
        actionUrl: doc.formActionUrl,
        fields,
        submitLabel: doc.submitLabel ?? '',
        successMessage: doc.successMessage ?? '',
        errorMessage: doc.errorMessage ?? '',
      }
    }
  }
}
