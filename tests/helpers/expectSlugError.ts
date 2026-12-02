import { ValidationError } from 'payload'
import { expect } from 'vitest'

/** Expects the promise to reject with a ValidationError on the field `slug` whose message matches. */
export async function expectSlugError(promise: Promise<unknown>, message: string | RegExp): Promise<void> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error, 'expected the promise to reject').toBeDefined()
  expect(error).toBeInstanceOf(ValidationError)
  const errors = (error as ValidationError).data.errors as { path: string; message: string }[]
  expect(errors.map((e) => e.path)).toEqual(['slug'])
  if (typeof message === 'string') expect(errors[0].message).toContain(message)
  else expect(errors[0].message).toMatch(message)
}
