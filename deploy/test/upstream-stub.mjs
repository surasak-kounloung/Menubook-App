// Stand-in for the app on 127.0.0.1:3000, for the local Nginx test only.
import http from 'node:http'

const html = '<!doctype html><title>stub</title><p>menubook stub</p>'

http
  .createServer((req, res) => {
    if (req.method === 'POST') {
      req.on('data', () => {})
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        res.end('ok')
      })
      return
    }
    const path = (req.url ?? '/').split('?')[0]
    if (path === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(html)
    } else if (path === '/__headers') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(req.headers))
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' })
      res.end('app-404')
    }
  })
  .listen(3000, '127.0.0.1', () => console.log('stub listening on 127.0.0.1:3000'))
