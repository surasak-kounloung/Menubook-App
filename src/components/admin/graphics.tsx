import Link from 'next/link'
import React from 'react'

const LOGO_SRC = '/assets/admin/logo-vsq.png'
const LOGO_ALT = 'V Square Clinic'

/** Login-page logo: the legacy 68x56 file at 2x, on the dark-blue background. */
export function AdminLogo(): React.JSX.Element {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a static admin logo, not a public page image
    <img alt={LOGO_ALT} height={112} src={LOGO_SRC} style={{ height: 112, width: 136 }} width={136} />
  )
}

/** Header icon: the logo inside a navy rounded box, because the header is white. */
export function AdminIcon(): React.JSX.Element {
  return (
    <span
      style={{
        alignItems: 'center',
        background: '#1f3f6b',
        borderRadius: 8,
        display: 'inline-flex',
        padding: '4px 6px',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a static admin logo, not a public page image */}
      <img alt={LOGO_ALT} src={LOGO_SRC} style={{ display: 'block', height: 28, width: 'auto' }} />
    </span>
  )
}

/** Brand block at the top of the navigation. */
export function NavBrand(): React.JSX.Element {
  return (
    <Link className="mb-nav-brand" href="/admin">
      {/* eslint-disable-next-line @next/next/no-img-element -- a static admin logo, not a public page image */}
      <img alt={LOGO_ALT} src={LOGO_SRC} style={{ display: 'block', height: 28, width: 'auto' }} />
      <span>Menubook</span>
    </Link>
  )
}
