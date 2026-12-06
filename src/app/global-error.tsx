'use client'

import type { JSX } from 'react'

// Replaces the root layout when it fails (e.g. the database is down and a page is not in the
// ISR cache). The language is unknown at this point, so one page carries all three languages.
// Inline styles only: the site CSS is not loaded here. Next also passes `error` and `retry`,
// but a database outage needs a fresh page load from the server, so neither is used.
export default function GlobalError(): JSX.Element {
  return (
    <html lang="th">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: '24px',
          boxSizing: 'border-box',
          fontFamily: 'system-ui, "Noto Sans Thai", "Noto Sans SC", sans-serif',
          lineHeight: 1.6,
        }}
      >
        <title>ขออภัย ระบบขัดข้อง</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <main>
          <p style={{ fontSize: '1.25rem', margin: '0 0 8px' }}>
            ขออภัย ระบบเมนูขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง
          </p>
          <p style={{ margin: '0 0 8px' }}>
            Sorry, the menu is temporarily unavailable. Please try again.
          </p>
          <p style={{ margin: '0 0 24px' }}>抱歉，菜单暂时无法使用，请稍后再试。</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ fontSize: '1rem', padding: '8px 20px', cursor: 'pointer' }}
          >
            ลองใหม่ / Try again / 重试
          </button>
        </main>
      </body>
    </html>
  )
}
