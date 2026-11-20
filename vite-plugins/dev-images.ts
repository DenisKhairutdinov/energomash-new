import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import sharp from 'sharp'
import type { Plugin } from 'vite'

/** Keep local previews within the same pixel budget as production images. */
export function devImages(): Plugin {
  return {
    name: 'dev-image-previews',
    apply: 'serve',
    configureServer(server) {
      const assets = resolve(server.config.root, 'src/assets') + sep
      const cache = resolve(server.config.root, 'output/image-cache/dev')
      const { blog } = JSON.parse(
        readFileSync(resolve(server.config.root, 'src/data/blog.json'), 'utf8'),
      ) as {
        blog: { posts: { coverPath?: string }[] }
      }
      // An explicit blog cover can live in thumbs while serving as the original illustration.
      const covers = new Set(blog.posts.map((post) => post.coverPath).filter(Boolean))
      // Decode one source at a time: the original hero alone contains 75M pixels.
      let queue: Promise<unknown> = Promise.resolve()
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://local')
        if (
          request.method !== 'GET' ||
          url.search ||
          !/^\/src\/assets\/.*\.(?:webp|png|jpe?g)$/i.test(url.pathname)
        ) {
          next()
          return
        }
        const serve = async (): Promise<void> => {
          const pathname = decodeURIComponent(url.pathname)
          const file = resolve(server.config.root, '.' + pathname)
          if (!file.startsWith(assets)) return next()
          // Editorial templates use full sources; retain detail on large and HiDPI screens.
          const editorial =
            covers.has(pathname) ||
            (/\/(?:models|catalog-cards)\//.test(pathname) && !pathname.includes('/thumbs/'))
          const quality = editorial ? 92 : 82
          const width =
            editorial || pathname.includes('/hero/')
              ? 2560
              : pathname.includes('/thumbs/')
                ? 640
                : 1920
          const source = await stat(file)
          const key = createHash('sha256')
            .update(`${file}:${source.size}:${source.mtimeMs}:${width}:webp${quality}-v1`)
            .digest('hex')
          const cached = resolve(cache, `${key}.webp`)
          let buffer: Buffer
          try {
            buffer = await readFile(cached)
          } catch {
            const metadata = await sharp(file).metadata()
            if (!metadata.width || metadata.width <= width || (metadata.pages ?? 1) > 1) {
              next()
              return
            }
            buffer = await sharp(file)
              .rotate()
              .resize({ width, withoutEnlargement: true })
              .webp({ quality })
              .toBuffer()
            await mkdir(cache, { recursive: true })
            await writeFile(cached, buffer)
          }
          response.setHeader('Content-Type', 'image/webp')
          response.setHeader('Cache-Control', 'no-cache')
          response.setHeader('Content-Length', buffer.length)
          response.end(buffer)
        }
        queue = queue.then(serve).catch(next)
      })
    },
  }
}
