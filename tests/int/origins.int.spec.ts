import { describe, expect, it } from 'vitest'

import { Users } from '@/collections/Users'
import { allowedOrigins, secureCookies } from '@/lib/origins'
import config from '@/payload.config'

describe('allowedOrigins', () => {
  it('splits on commas, trims, and drops empty entries and trailing slashes', () => {
    expect(allowedOrigins(' https://a.example , https://b.example/ ,,')).toEqual(['https://a.example', 'https://b.example'])
  })
  it.each([[undefined], ['']])('is empty for %j', (value) => {
    expect(allowedOrigins(value)).toEqual([])
  })
})

describe('secureCookies', () => {
  it.each([
    [['https://a.example', 'https://b.example'], true],
    [['https://a.example', 'http://localhost:3000'], false],
    [[], false],
  ])('%j → %s', (origins, expected) => {
    expect(secureCookies(origins)).toBe(expected)
  })
})

it('takes the CSRF origins and the cookie flag from ALLOWED_ORIGINS (test.env: http://localhost:3000)', async () => {
  expect((await config).csrf).toEqual(['http://localhost:3000'])
  expect(typeof Users.auth === 'object' && Users.auth.cookies?.secure).toBe(false)
})
