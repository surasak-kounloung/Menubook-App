import { ValidationError } from 'payload'
import { expect } from 'vitest'

/** Expects the promise to reject with a ValidationError on the single field `field` whose message matches; returns the error. */
export async function expectFieldError(promise: Promise<unknown>, field: string, message: string | RegExp): Promise<ValidationError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error, 'expected the promise to reject').toBeDefined()
  expect(error).toBeInstanceOf(ValidationError)
  const errors = (error as ValidationError).data.errors as { path: string; message: string }[]
  expect(errors.map((e) => e.path)).toEqual([field])
  if (typeof message === 'string') expect(errors[0].message).toContain(message)
  else expect(errors[0].message).toMatch(message)
  return error as ValidationError
}

/** Expects the promise to reject with a ValidationError on the field `slug` whose message matches. */
export const expectSlugError = (promise: Promise<unknown>, message: string | RegExp): Promise<ValidationError> => expectFieldError(promise, 'slug', message)
