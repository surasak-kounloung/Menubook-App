import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { mediaDir } from '@/lib/mediaDir'

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

// Errors that mean "no such image for this name"; anything else is a real I/O failure.
const NOT_FOUND_CODES = new Set(['ENOENT', 'ENOTDIR', 'EISDIR', 'ENAMETOOLONG', 'EINVAL'])
const BAD_FRAGMENTS = ['/', '\\', '\0']

const notFound = () => new Response(null, { status: 404 })

/** Serves uploaded images straight from the media folder (no database, no Payload). */
async function serve(params: Promise<{ path: string[] }>, withBody: boolean): Promise<Response> {
  const segments = (await params).path
  if (segments.length !== 1) return notFound()

  // Next already decoded the param once; decoding again would break names containing %.
  const filename = segments[0]
  if (!filename || filename === '.' || filename === '..' || filename.startsWith('.') || BAD_FRAGMENTS.some((bad) => filename.includes(bad))) {
    return notFound()
  }

  const contentType = CONTENT_TYPES[path.extname(filename).toLowerCase()]
  if (!contentType) return notFound()

  const root = mediaDir()
  const filePath = path.resolve(root, filename)
  if (!filePath.startsWith(root + path.sep)) return notFound()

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

type Context = { params: Promise<{ path: string[] }> }

export const GET = (_request: Request, { params }: Context) => serve(params, true)
export const HEAD = (_request: Request, { params }: Context) => serve(params, false)
