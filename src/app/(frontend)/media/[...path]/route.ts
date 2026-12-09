import { mediaDir } from '@/lib/mediaDir'
import { mediaFilePath } from '@/lib/mediaFolder'
import { mediaFileResponse } from '@/lib/mediaResponse'

const notFound = () => new Response(null, { status: 404 })

/**
 * Serves uploaded images straight from the media folder (no database, no Payload):
 * `/media/<file>` or `/media/YYYY/MM/DD/<file>`.
 */
async function serve(params: Promise<{ path: string[] }>, withBody: boolean): Promise<Response> {
  const segments = (await params).path
  if (segments.length !== 1 && segments.length !== 4) return notFound()

  // Next already decoded the param once; decoding again would break names containing %.
  const filename = segments[segments.length - 1]
  const prefix = segments.slice(0, -1).join('/')
  return mediaFileResponse(mediaFilePath(mediaDir(), prefix, filename), filename, withBody)
}

type Context = { params: Promise<{ path: string[] }> }

export const GET = (_request: Request, { params }: Context) => serve(params, true)
export const HEAD = (_request: Request, { params }: Context) => serve(params, false)
