import { APIError } from 'payload'

export type MigrationErrorCode = 'wipe-not-confirmed' | 'content-exists' | 'database-unnamed' | 'legacy-invalid' | 'bad-arguments'

export class MigrationError extends Error {
  constructor(
    public code: MigrationErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'MigrationError'
  }
}

/**
 * The messages Payload gives for each refused field (a `ValidationError` keeps them in `data.errors`; its own
 * message only names the fields). Empty for any other error.
 */
export function payloadMessages(error: unknown): string[] {
  if (!(error instanceof APIError) || !error.data || !('errors' in error.data)) return []
  const entries: unknown = error.data.errors
  if (!Array.isArray(entries)) return []
  return entries.flatMap((entry: unknown) =>
    typeof entry === 'object' && entry !== null && 'message' in entry && typeof entry.message === 'string' ? [entry.message] : [],
  )
}
