'use client'

import { Link, LogOutIcon, useConfig, useTranslation } from '@payloadcms/ui'
import { formatAdminURL } from 'payload/shared'
import React from 'react'

/** Icon and text. A real link, so Payload's unsaved-changes guard can intercept it. */
function LogoutLink({ className }: { className: string }): React.JSX.Element {
  const { config } = useConfig()
  const { t } = useTranslation()
  const label = t('authentication:logOut')

  return (
    <Link
      aria-label={label}
      className={className}
      href={formatAdminURL({ adminRoute: config.routes.admin, path: config.admin.routes.logout })}
      prefetch={false}
      title={label}
    >
      <LogOutIcon />
      <span className={`${className}__label`}>{label}</span>
    </Link>
  )
}

/** Log-out button in the header, on every page and at every width: the menu starts folded on screens up to 1440px. */
export function LogoutButton(): React.JSX.Element {
  return <LogoutLink className="logout-button" />
}

/** Log-out button at the foot of the menu, in place of Payload's bare icon. Keeps Payload's own class name. */
export function NavLogoutButton(): React.JSX.Element {
  return <LogoutLink className="nav__log-out" />
}
