import type { PickedImage } from '@/lib/mediaUrl'
import type { Locale } from '@/lib/urls'

export type LinkView = { href: string; newTab: boolean }
export type NavItemView = LinkView & { label: string; active: boolean }
export type HeaderView = {
  logo: PickedImage | null
  homeHref: string
  languages: Array<{ label: 'TH' | 'EN' | 'CN'; href: string; active: boolean }>
  nav: NavItemView[]
}
export type UiTexts = { backLabel: string; clearLabel: string; submitLabel: string; noResultText: string; searchPrefix: string }
export type MetaView = {
  title: string
  description: string
  canonical: string
  ogImage: (PickedImage & { absoluteUrl: string }) | null
  favicon: PickedImage | null
}
export type MenuButtonView = LinkView & { image: PickedImage; label: string; labelAccent: string }
export type HotspotView = LinkView & { x: number; y: number; width: number; height: number }
export type SlideView = { image: PickedImage; thumb: PickedImage; alt: string; hotspots: HotspotView[] }
export type FilterOptionView = { id: string; label: string }
export type FilterGroupView = { label: string; twoColumn: boolean; options: FilterOptionView[] }
export type ReviewView = { id: string; codes: string[]; categoryIds: string[]; tags: string[]; card: PickedImage; popup: PickedImage; alt: string }
export type FormFieldView = { id: string; label: string; name: string; type: 'text' | 'select'; options: string[] }

type PageViewBase = { locale: Locale; bookSlug: string; path: string; header: HeaderView; meta: MetaView; ui: UiTexts }
export type HomePageView = PageViewBase & {
  type: 'home'
  layout: 'main' | 'coolyag' | 'picolaser'
  banners: PickedImage[]
  background: PickedImage | null
  buttons: MenuButtonView[]
}
export type SlidesPageView = PageViewBase & { type: 'slides'; slides: SlideView[] }
export type ReviewsPageView = PageViewBase & { type: 'reviews'; heading: string; groups: FilterGroupView[]; reviews: ReviewView[] }
export type PositionPageView = PageViewBase & { type: 'position'; image: PickedImage | null }
export type FormPageView = PageViewBase & {
  type: 'form'
  heading: string
  actionUrl: string
  fields: FormFieldView[]
  submitLabel: string
  successMessage: string
  errorMessage: string
}
export type PageView = HomePageView | SlidesPageView | ReviewsPageView | PositionPageView | FormPageView
