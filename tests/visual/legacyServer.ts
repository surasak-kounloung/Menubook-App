import { createReadStream, realpathSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
}

/** The folder of the app itself sits inside the legacy folder and holds secrets (`.env`): it is never served. */
const PRIVATE_DIR = 'menubook-app'

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** Same as `isInside`, with the case-insensitive file names of Windows and macOS in mind. */
function isInsideIgnoringCase(parent: string, child: string): boolean {
  return isInside(parent.toLowerCase(), child.toLowerCase())
}

/** The file a request path names, or null when there is none or it may not be served. */
function resolveFile(root: string, requestPath: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(requestPath)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const segments = decoded.split('/').filter((segment) => segment !== '')
  // Dot segments cover `..` and every hidden file or folder; `:` and `\` cover Windows stream and separator tricks.
  if (segments.some((segment) => segment.startsWith('.') || segment.includes(':') || segment.includes('\\'))) return null
  if (segments[0]?.toLowerCase() === PRIVATE_DIR) return null

  const relative = decoded.endsWith('/') ? [...segments, 'index.html'] : segments
  const candidate = path.join(root, ...relative)
  let real: string
  try {
    real = realpathSync.native(candidate)
    if (!statSync(real).isFile()) return null
  } catch {
    return null
  }
  // Checked on the real path as well, so links and short names cannot lead out of the folder or into the app.
  if (!isInside(realpathSync.native(root), real)) return null
  if (isInsideIgnoringCase(path.join(realpathSync.native(root), PRIVATE_DIR), real)) return null
  return real
}

/** A static file server over the legacy site: GET and HEAD only, a folder path ends in `/` and serves its index.html. */
export function createLegacyServer(root: string): http.Server {
  const absoluteRoot = path.resolve(root)
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const file = resolveFile(absoluteRoot, new URL(req.url ?? '/', 'http://localhost').pathname)
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
      return
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': statSync(file).size,
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })
}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

// Started on its own: `tsx tests/visual/legacyServer.ts --root .. --port 3100`.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(argument('root') ?? '..')
  const port = Number(argument('port') ?? 3100)
  // Loopback only: the folder holds the app's own files too.
  createLegacyServer(root).listen(port, 'localhost', () => console.log(`Legacy site ${root} on http://localhost:${port}/`))
}
