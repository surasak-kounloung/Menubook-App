import { expect, test } from '@playwright/test'

import { createUser, getTestPayload, TEST_PASSWORD } from '../helpers/testPayload'

const EMAIL = 'origin-e2e@test.local'

test.beforeAll(async () => {
  const payload = await getTestPayload()
  const { totalDocs } = await payload.count({ collection: 'users', where: { email: { equals: EMAIL } }, overrideAccess: true })
  if (totalDocs === 0) await createUser(payload, 'editor', EMAIL)
})

for (const url of ['/', '/no-such-page/', '/api/users/me', '/assets/css/app.css']) {
  test(`security headers on ${url}`, async ({ request }) => {
    const headers = (await request.get(url, { maxRedirects: 0 })).headers()
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
  })
}

test('the trailing-slash redirect is relative, so it keeps the scheme and host the visitor used', async ({ request }) => {
  const res = await request.get('/promotion?x=1', { maxRedirects: 0 })
  expect(res.status()).toBe(308)
  expect(res.headers()['location']).toBe('/promotion/?x=1')
})

test('a login cookie counts only when the request comes from an allowed origin', async ({ request, baseURL }) => {
  expect((await request.post('/api/users/login', { data: { email: EMAIL, password: TEST_PASSWORD } })).status()).toBe(200)
  // The site's own origin: each Playwright config allows the address it serves the site on.
  const fromSite = await request.get('/api/users/me', { headers: { Origin: new URL(baseURL ?? '').origin } })
  expect((await fromSite.json()).user?.email).toBe(EMAIL)
  const fromElsewhere = await request.get('/api/users/me', { headers: { Origin: 'https://evil.example' } })
  expect((await fromElsewhere.json()).user).toBeNull()
})
