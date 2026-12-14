import Link from 'next/link'
import React from 'react'

import { ADMIN_ROUTE } from '@/lib/adminRoute'

const LOGO_SRC = '/assets/images/logo-vsq.png'
const LOGO_ALT = 'V Square Clinic'

/**
 * Page logo (login, verify): 112px high in its own proportions, on its own navy backing, so it never sits on white.
 * The width follows the file, so a new logo-vsq.png of another shape is never stretched.
 */
export function AdminLogo(): React.JSX.Element {
  return (
    <span
      style={{
        background: 'var(--mb-navy, #1f3f6b)',
        borderRadius: 12,
        display: 'inline-flex',
        padding: 16,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a static admin logo, not a public page image */}
      <img alt={LOGO_ALT} height={112} src={LOGO_SRC} style={{ display: 'block', height: 112, maxWidth: 136, objectFit: 'contain', width: 'auto' }} />
    </span>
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
    <Link className="mb-nav-brand" href={ADMIN_ROUTE}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a static admin logo, not a public page image */}
      <img alt={LOGO_ALT} src={LOGO_SRC} style={{ display: 'block', height: 28, width: 'auto' }} />
      <span>Menubook</span>
    </Link>
  )
}
