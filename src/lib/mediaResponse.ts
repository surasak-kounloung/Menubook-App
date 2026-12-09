import { readFile } from 'node:fs/promises'
import path from 'node:path'

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

// Errors that mean "no such image for this name"; anything else is a real I/O failure.
const NOT_FOUND_CODES = new Set(['ENOENT', 'ENOTDIR', 'EISDIR', 'ENAMETOOLONG', 'EINVAL'])

const notFound = () => new Response(null, { status: 404 })

/**
 * The one way an uploaded image is answered, for the public /media route and the back office's
 * /api/media/file handler: same content types, same caching, same 404s. `filePath` is the result of
 * `mediaFilePath` (null when the request names no safe path). A real I/O failure is logged and thrown.
 */
export async function mediaFileResponse(filePath: string | null, filename: string, withBody: boolean): Promise<Response> {
  if (!filePath) return notFound()
  const contentType = CONTENT_TYPES[path.extname(filename).toLowerCase()]
  if (!contentType) return notFound()

  let data: Buffer
  try {
    data = await readFile(filePath)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code && NOT_FOUND_CODES.has(code)) return notFound()
    console.error(`media: cannot read "${filename}" (${code ?? 'unknown error'})`, error)
    throw error
  }
  return new Response(withBody ? new Uint8Array(data) : null, {
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(data.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
}
