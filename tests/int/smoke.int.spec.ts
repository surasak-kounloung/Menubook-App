import { describe, expect, it } from 'vitest'

import { getTestPayload, resetDb } from '../helpers/testPayload'

describe('test harness', () => {
  it('uses the test database', () => {
    expect(process.env.DATABASE_URL).toMatch(/\/menubook_test$/)
  })

  it('boots Payload and resets to an empty database', async () => {
    const payload = await getTestPayload()
    await resetDb(payload)
    expect((await payload.count({ collection: 'users' })).totalDocs).toBe(0)
  })
})
