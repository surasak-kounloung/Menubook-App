'use client'

import Autoplay from 'embla-carousel-autoplay'
import useEmblaCarousel from 'embla-carousel-react'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import type { PickedImage } from '@/lib/mediaUrl'

/**
 * The home banner slider: the legacy Flickity DOM and class names driven by Embla (loop, autoplay every 6 s, page dots).
 * Like Flickity, the mouse pausing over the banner pauses autoplay and leaving resumes it, while a real interaction
 * (a drag, a dot, keyboard focus) stops it for good. Embla's own `stopOnMouseEnter` cannot do both, so the hover is handled here.
 */
export function BannerCarousel({ banners }: { banners: PickedImage[] }): React.JSX.Element {
  const [viewportRef, embla] = useEmblaCarousel({ loop: true, align: 'start' }, [
    Autoplay({ delay: 6000, stopOnInteraction: true }),
  ])
  const [selected, setSelected] = useState(0)
  const [pointerDown, setPointerDown] = useState(false)
  const interacted = useRef(false)

  useEffect(() => {
    if (!embla) return
    const onSelect = (): void => setSelected(embla.selectedScrollSnap())
    const onDown = (): void => {
      interacted.current = true
      setPointerDown(true)
    }
    const onFocus = (): void => {
      interacted.current = true
    }
    const onUp = (): void => setPointerDown(false)
    onSelect()
    const root = embla.rootNode()
    const onEnter = (): void => embla.plugins().autoplay?.stop()
    // With a single banner the autoplay plugin never starts, and its `play()` would throw.
    const onLeave = (): void => {
      if (embla.scrollSnapList().length > 1 && !interacted.current) embla.plugins().autoplay?.play()
    }
    root.addEventListener('mouseenter', onEnter)
    root.addEventListener('mouseleave', onLeave)
    embla.on('select', onSelect).on('reInit', onSelect).on('pointerDown', onDown).on('pointerUp', onUp).on('slideFocusStart', onFocus)
    return () => {
      root.removeEventListener('mouseenter', onEnter)
      root.removeEventListener('mouseleave', onLeave)
      embla.off('select', onSelect).off('reInit', onSelect).off('pointerDown', onDown).off('pointerUp', onUp).off('slideFocusStart', onFocus)
    }
  }, [embla])

  const goTo = useCallback(
    (index: number) => {
      interacted.current = true
      embla?.plugins().autoplay?.stop()
      embla?.scrollTo(index)
    },
    [embla],
  )

  return (
    <div className="banner-slide-list flickity-enabled is-draggable">
      <div className={`flickity-viewport${pointerDown ? ' is-pointer-down' : ''}`} ref={viewportRef}>
        <div className="flickity-slider">
          {banners.map((banner, i) => (
            <div className={`banner-slide-item${i === selected ? ' is-selected' : ''}`} key={`${banner.url}-${i}`}>
              <div className="banner-slide-img">
                <img src={banner.url} alt="" fetchPriority={i === 0 ? 'high' : undefined} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <ol className="flickity-page-dots">
        {banners.map((banner, i) => (
          <li className={`dot${i === selected ? ' is-selected' : ''}`} key={`${banner.url}-${i}`} onClick={() => goTo(i)}></li>
        ))}
      </ol>
    </div>
  )
}
