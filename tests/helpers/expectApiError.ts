import { APIError } from 'payload'
import { expect } from 'vitest'

/** Expects the promise to reject with an APIError of the given HTTP status whose message matches. */
export async function expectApiError(promise: Promise<unknown>, status: number, message: string | RegExp): Promise<APIError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error, 'expected the promise to reject').toBeDefined()
  expect(error).toBeInstanceOf(APIError)
  const apiError = error as APIError
  expect(apiError.status).toBe(status)
  if (typeof message === 'string') expect(apiError.message).toContain(message)
  else expect(apiError.message).toMatch(message)
  return apiError
}
