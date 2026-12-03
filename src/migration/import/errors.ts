export type MigrationErrorCode = 'wipe-not-confirmed' | 'content-exists' | 'legacy-invalid' | 'bad-arguments'

export class MigrationError extends Error {
  constructor(
    public code: MigrationErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'MigrationError'
  }
}
