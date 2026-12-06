/** Origins allowed to use the back office, from a comma-separated list such as `https://a.example,https://b.example`. */
export function allowedOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin !== '')
}

/** Login cookies are `Secure` only when every allowed origin is https (http://localhost in tests and development). */
export function secureCookies(origins: string[]): boolean {
  return origins.length > 0 && origins.every((origin) => origin.startsWith('https://'))
}
