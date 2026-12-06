/** The databases whose schema Payload pushes; every other database is changed by migrations only. */
export const DEV_DATABASES: readonly string[] = ['menubook', 'menubook_test']

/** The database name of a connection string, or '' when there is none. */
export function databaseName(databaseUrl: string | undefined): string {
  // The name is the first path segment after the host; a URL without one has no readable name.
  const match = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*\/([^/?#]+)/i.exec(databaseUrl ?? '')
  if (!match) return ''
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export function isDevDatabase(databaseUrl: string | undefined): boolean {
  return DEV_DATABASES.includes(databaseName(databaseUrl))
}
