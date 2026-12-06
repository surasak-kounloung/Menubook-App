'use client'

import useEmblaCarousel from 'embla-carousel-react'
import React, { useCallback, useEffect, useState } from 'react'

import { hotspotStyle } from '@/public/hotspot'
import { initialSlides, slidesNear } from '@/public/slideLoading'
import type { SlidesPageView } from '@/public/types'

import { SiteHeader } from './SiteHeader'

const viewportClass = (pointerDown: boolean): string => (pointerDown ? 'flickity-viewport is-pointer-down' : 'flickity-viewport')

/**
 * The promotion and knowledge pages: the legacy Flickity DOM driven by two Embla carousels, the slides (looping) and the
 * thumbnail strip that follows them (Flickity's `asNavFor`). A tap in the section, other than on an image link, shows or
 * hides the header and the strip together. Slide images load in stages; thumbnails only once the strip has been shown.
 */
export function SlidesView({ view }: { view: SlidesPageView }): React.JSX.Element {
  const { slides } = view
  const count = slides.length
  const [mainRef, mainApi] = useEmblaCarousel({ loop: true, align: 'start' })
  const [navRef, navApi] = useEmblaCarousel({ align: 'center', containScroll: 'trimSnaps', dragFree: true })
  const [selected, setSelected] = useState(0)
  const [loaded, setLoaded] = useState(() => initialSlides(count))
  const [active, setActive] = useState(false)
  const [thumbsShown, setThumbsShown] = useState(false)
  const [mainPointerDown, setMainPointerDown] = useState(false)
  const [navPointerDown, setNavPointerDown] = useState(false)

  const loadNear = useCallback(
    (index: number) =>
      setLoaded((current) => {
        const near = slidesNear(index, count)
        return near.every((i) => current.has(i)) ? current : new Set([...current, ...near])
      }),
    [count],
  )

  useEffect(() => {
    if (!mainApi) return
    const sync = (): void => setSelected(mainApi.selectedScrollSnap())
    const onSelect = (): void => {
      const index = mainApi.selectedScrollSnap()
      setSelected(index)
      loadNear(index)
      // trimSnaps leaves fewer snaps than thumbnails (the ones that cannot be centred share the first or last snap),
      // so the thumbnail's index is not its snap's index: go to the snap that holds it.
      if (navApi) {
        const snap = navApi.internalEngine().slideRegistry.findIndex((group) => group.includes(index))
        navApi.scrollTo(snap < 0 ? index : snap)
      }
    }
    const onDown = (): void => {
      setMainPointerDown(true)
      loadNear(mainApi.selectedScrollSnap())
    }
    const onUp = (): void => setMainPointerDown(false)
    sync()
    mainApi.on('select', onSelect).on('reInit', sync).on('pointerDown', onDown).on('pointerUp', onUp)
    return () => {
      mainApi.off('select', onSelect).off('reInit', sync).off('pointerDown', onDown).off('pointerUp', onUp)
    }
  }, [mainApi, navApi, loadNear])

  useEffect(() => {
    if (!navApi) return
    const onDown = (): void => setNavPointerDown(true)
    const onUp = (): void => setNavPointerDown(false)
    navApi.on('pointerDown', onDown).on('pointerUp', onUp)
    return () => {
      navApi.off('pointerDown', onDown).off('pointerUp', onUp)
    }
  }, [navApi])

  // Tap versus drag: Embla 8.6 has no clickAllowed() (an Embla 7 API). Instead it swallows the click that ends a drag in
  // a capture listener on its viewport, so any click that reaches this handler is a tap (ruling T5-2).
  const onSectionClick = (event: React.MouseEvent<HTMLElement>): void => {
    if (event.target instanceof Element && event.target.closest('.promotion-link-item')) return
    const next = !active
    setActive(next)
    if (next) setThumbsShown(true)
  }

  return (
    <>
      <SiteHeader header={view.header} active={active} />
      <main className="main">
        <section className="section-promotion" onClick={onSectionClick}>
          <div className="promotion-list flickity-enabled is-draggable">
            <div className={viewportClass(mainPointerDown)} ref={mainRef}>
              <div className="flickity-slider">
                {slides.map((slide, i) => (
                  <div className={i === selected ? 'promotion-item is-selected' : 'promotion-item'} key={i}>
                    <img
                      src={loaded.has(i) ? slide.image.url : undefined}
                      alt={slide.alt}
                      width={slide.image.width}
                      height={slide.image.height}
                      fetchPriority={i === 0 ? 'high' : undefined}
                    />
                    {slide.hotspots.length > 0 ? (
                      <div className="promotion-link">
                        {slide.hotspots.map((hotspot, j) => (
                          <a
                            key={j}
                            href={hotspot.href}
                            className="promotion-link-item"
                            style={hotspotStyle(hotspot)}
                            {...(hotspot.newTab ? { target: '_blank', rel: 'noopener' } : {})}
                          ></a>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className={active ? 'promotion-nav flickity-enabled is-draggable is-active' : 'promotion-nav flickity-enabled is-draggable'}>
            <div className={viewportClass(navPointerDown)} ref={navRef}>
              <div className="flickity-slider">
                {slides.map((slide, i) => (
                  <div className={i === selected ? 'promotion-nav-item is-nav-selected' : 'promotion-nav-item'} key={i} onClick={() => mainApi?.scrollTo(i)}>
                    <img
                      src={thumbsShown ? slide.thumb.url : undefined}
                      alt={slide.alt}
                      width={slide.thumb.width}
                      height={slide.thumb.height}
                      loading="lazy"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  )
}
