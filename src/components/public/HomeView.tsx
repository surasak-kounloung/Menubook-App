import React from 'react'

import type { HomePageView, MenuButtonView } from '@/public/types'

import { BannerCarousel } from './BannerCarousel'

const linkProps = (button: MenuButtonView): { target?: string; rel?: string } =>
  button.newTab ? { target: '_blank', rel: 'noopener' } : {}

/** The three legacy home layouts: main (banners + image buttons), coolyag (background + image buttons), picolaser (icon buttons with a two-part label). */
export function HomeView({ view }: { view: HomePageView }): React.JSX.Element {
  const { layout, background, banners, buttons } = view

  if (layout === 'picolaser') {
    return (
      <main className="main">
        <section className="section-menu">
          {background ? (
            <div className="menu-bg">
              <img src={background.url} alt="" />
            </div>
          ) : null}
          <div className="menu-wrapper">
            {buttons.map((button, i) => (
              <div className="menu-item" key={i}>
                <a href={button.href} className="menu-item-btn" {...linkProps(button)}>
                  <div className="menu-item-img">
                    <img src={button.image.url} alt="" />
                  </div>
                  <p>
                    {button.label}
                    <span>{button.labelAccent}</span>
                  </p>
                </a>
              </div>
            ))}
          </div>
        </section>
      </main>
    )
  }

  const imageButtons = buttons.map((button, i) => (
    <div className="menu-item" key={i}>
      <a href={button.href} className="menu-img" {...linkProps(button)}>
        <img src={button.image.url} alt="" />
      </a>
    </div>
  ))

  if (layout === 'coolyag') {
    return (
      <main className="main">
        <section className="section-menu">
          {background ? (
            <div className="menu-wrapper">
              <img src={background.url} alt="" />
            </div>
          ) : null}
          {imageButtons}
        </section>
      </main>
    )
  }

  return (
    <main className="main bg-home" style={background ? { backgroundImage: `url("${background.url}")` } : undefined}>
      <section className="section-banner-slide">
        <BannerCarousel banners={banners} />
      </section>
      <section className="section-menu">{imageButtons}</section>
    </main>
  )
}
