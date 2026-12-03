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
 * Any error `runImport` meets once it has begun to change the database (the wipe included): the database may
 * hold part of the import. The original error is the `cause`.
 */
export class WriteFailedError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
    this.name = 'WriteFailedError'
  }
}

/**
 * What Payload said about each refused field (a `ValidationError` keeps it in `data.errors`; its own message only
 * names the fields). Empty for any other error.
 */
export function payloadFieldErrors(error: unknown): Array<{ path: string; message: string }> {
  if (!(error instanceof APIError) || !error.data || !('errors' in error.data)) return []
  const entries: unknown = error.data.errors
  if (!Array.isArray(entries)) return []
  return entries.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null || !('message' in entry) || typeof entry.message !== 'string') return []
    return [{ path: 'path' in entry && typeof entry.path === 'string' ? entry.path : '', message: entry.message }]
  })
}
