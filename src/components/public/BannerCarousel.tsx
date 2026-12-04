'use client'

import Autoplay from 'embla-carousel-autoplay'
import useEmblaCarousel from 'embla-carousel-react'
import React, { useCallback, useEffect, useState } from 'react'

import type { PickedImage } from '@/lib/mediaUrl'

/** The home banner slider: the legacy Flickity DOM and class names driven by Embla (loop, autoplay every 6 s, page dots). */
export function BannerCarousel({ banners }: { banners: PickedImage[] }): React.JSX.Element {
  const [viewportRef, embla] = useEmblaCarousel({ loop: true, align: 'start' }, [
    Autoplay({ delay: 6000, stopOnInteraction: true, stopOnMouseEnter: true }),
  ])
  const [selected, setSelected] = useState(0)
  const [pointerDown, setPointerDown] = useState(false)

  useEffect(() => {
    if (!embla) return
    const onSelect = (): void => setSelected(embla.selectedScrollSnap())
    const onDown = (): void => setPointerDown(true)
    const onUp = (): void => setPointerDown(false)
    onSelect()
    embla.on('select', onSelect).on('reInit', onSelect).on('pointerDown', onDown).on('pointerUp', onUp)
    return () => {
      embla.off('select', onSelect).off('reInit', onSelect).off('pointerDown', onDown).off('pointerUp', onUp)
    }
  }, [embla])

  const goTo = useCallback(
    (index: number) => {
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
