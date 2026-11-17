import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.mp4': 'video/mp4',
}
const LIMITS = {
  kind: 50,
  name: 100,
  phone: 40,
  comment: 4000,
  model: 200,
  configuration: 10000,
  type: 100,
  cargo: 500,
  position: 200,
  experience: 2000,
  age: 10,
  city: 200,
  messenger: 30,
  page: 500,
}
const json = (response, status, body) => {
  response.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}
export const createApp = ({
  directory = 'dist',
  requestsDirectory = 'output/requests',
  maxRequests = 10,
} = {}) => {
  const root = resolve(directory)
  const inbox = resolve(requestsDirectory)
  const inboxRelative = relative(root, inbox)
  if (!inboxRelative.startsWith('..') && !isAbsolute(inboxRelative))
    throw new Error('Заявки должны храниться вне публичного каталога')
  const attempts = new Map()
  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    try {
      const url = new URL(request.url, 'http://localhost')
      if (url.pathname === '/api/requests') {
        if (request.method !== 'POST') {
          response.setHeader('Allow', 'POST')
          return json(response, 405, { error: 'method' })
        }
        if (request.headers.origin && new URL(request.headers.origin).host !== request.headers.host)
          return json(response, 403, { error: 'origin' })
        if (!request.headers['content-type']?.startsWith('application/json'))
          return json(response, 415, { error: 'content_type' })
        const now = Date.now()
        for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key)
        const key = request.socket.remoteAddress
        const count = attempts.get(key) ?? { count: 0, until: now + 60000 }
        attempts.set(key, count)
        if (++count.count > maxRequests) {
          response.setHeader('Retry-After', '60')
          return json(response, 429, { error: 'rate_limit' })
        }
        const chunks = []
        let size = 0
        for await (const chunk of request) {
          size += chunk.length
          if (size > 32768) return json(response, 413, { error: 'body_size' })
          chunks.push(chunk)
        }
        let body
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          return json(response, 400, { error: 'json' })
        }
        if (!body || typeof body !== 'object' || Array.isArray(body))
          return json(response, 422, { error: 'fields' })
        const phone = typeof body.phone === 'string' ? body.phone.replace(/\D/g, '') : ''
        if (phone.length < 10 || phone.length > 15 || body.consent !== 'on')
          return json(response, 422, { error: 'phone_or_consent' })
        const data = {}
        for (const [field, max] of Object.entries(LIMITS)) {
          if (body[field] === undefined) continue
          const value =
            Array.isArray(body[field]) && field === 'cargo' ? body[field].join(', ') : body[field]
          if (typeof value !== 'string' || value.length > max)
            return json(response, 422, { error: 'fields' })
          data[field] = value.trim()
        }
        if (
          data.kind === 'vacancy' &&
          (!data.name ||
            !data.city ||
            !['Telegram', 'WhatsApp', 'Max'].includes(data.messenger) ||
            !/^\d{2}$/.test(data.age ?? '') ||
            Number(data.age) < 16 ||
            Number(data.age) > 80)
        )
          return json(response, 422, { error: 'vacancy_fields' })
        const id = randomUUID()
        await mkdir(inbox, { recursive: true })
        await writeFile(
          resolve(inbox, `${id}.json`),
          JSON.stringify(
            { id, createdAt: new Date().toISOString(), status: 'received', consent: true, ...data },
            null,
            2,
          ),
          { flag: 'wx', mode: 0o600, flush: true },
        )
        return json(response, 201, { accepted: true, id })
      }
      if (!['GET', 'HEAD'].includes(request.method)) return json(response, 405, { error: 'method' })
      let path
      try {
        path = decodeURIComponent(url.pathname)
      } catch {
        return json(response, 400, { error: 'path' })
      }
      const file = resolve(root, `.${path === '/' ? '/index.html' : path}`)
      const local = relative(root, file)
      if (
        local.startsWith('..') ||
        isAbsolute(local) ||
        path.split(/[\\/]/).some((part) => part.startsWith('.')) ||
        path.includes('\0')
      )
        return json(response, 404, { error: 'not_found' })
      let buffer
      try {
        if (!(await stat(file)).isFile()) throw new Error('not a file')
        buffer = await readFile(file)
      } catch {
        response.statusCode = 404
        response.setHeader('Content-Type', MIME['.html'])
        try {
          buffer = await readFile(resolve(root, '404.html'))
        } catch {
          buffer = Buffer.from('Not found')
        }
        return response.end(request.method === 'HEAD' ? undefined : buffer)
      }
      response.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream')
      response.setHeader(
        'Cache-Control',
        path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      )
      if (
        /\bgzip\b/.test(request.headers['accept-encoding'] ?? '') &&
        /\.(?:html|css|js|json|svg|xml|txt)$/.test(file)
      ) {
        buffer = gzipSync(buffer)
        response.setHeader('Content-Encoding', 'gzip')
        response.setHeader('Vary', 'Accept-Encoding')
      }
      response.setHeader('Content-Length', buffer.length)
      response.end(request.method === 'HEAD' ? undefined : buffer)
    } catch {
      if (!response.headersSent) json(response, 500, { error: 'server' })
      else response.end()
    }
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8787)
  const host = process.env.HOST ?? '127.0.0.1'
  createApp({ requestsDirectory: process.env.REQUESTS_DIR ?? 'output/requests' }).listen(
    port,
    host,
    () => console.log(`Local site and requests API: http://${host}:${port}`),
  )
}
