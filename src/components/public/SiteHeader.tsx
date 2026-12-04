'use client'

import React, { useState } from 'react'

import type { HeaderView } from '@/public/types'

/** The legacy header: logo, language buttons, and the nav that the menu button opens and closes. */
export function SiteHeader({ header, active = false }: { header: HeaderView; active?: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false)

  return (
    <header className={active ? 'header is-active' : 'header'}>
      <div className="header-logo">
        <a href={header.homeHref}>{header.logo ? <img src={header.logo.url} alt="" /> : null}</a>
      </div>
      <div className="header-menu">
        <div className="header-menu-language">
          {header.languages.map((language) => (
            <a key={language.label} href={language.href} className={language.active ? 'btn-language active' : 'btn-language'}>
              {language.label}
            </a>
          ))}
        </div>
        <button className={open ? 'header-navigation-toggle-icon active' : 'header-navigation-toggle-icon'} onClick={() => setOpen((value) => !value)}>
          <span></span>
        </button>
      </div>
      <ul className={open ? 'header-navigation is-open' : 'header-navigation'}>
        {header.nav.map((item, i) => (
          <li key={i}>
            <a href={item.href} className={item.active ? 'active' : undefined} {...(item.newTab ? { target: '_blank', rel: 'noopener' } : {})}>
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </header>
  )
}
