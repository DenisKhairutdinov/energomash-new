import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import sharp from 'sharp'

// Derive display sizes from the originals; gallery links retain the full-size files.
const root = resolve(process.argv[2] ?? 'dist')
const base = process.argv[3] ?? '/'
const cache = resolve('output/image-cache')
mkdirSync(cache, { recursive: true })
sharp.concurrency(2)
const variants = new Map()
let generated = 0
const attribute = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1]
const set = (tag, name, value) => {
  const pattern = new RegExp(`(\\s${name}=")[^"]*(")`)
  return pattern.test(tag)
    ? tag.replace(pattern, () => ` ${name}="${value}"`)
    : tag.replace(/\s*\/?>$/, (end) => ` ${name}="${value}"${end}`)
}
const localFile = (url) => {
  if (!url || !url.startsWith('/') || url.startsWith('//')) return null
  let pathname = decodeURIComponent(url.split(/[?#]/)[0])
  if (base !== '/' && pathname.startsWith(base)) pathname = '/' + pathname.slice(base.length)
  const file = resolve(root, '.' + pathname)
  return file.startsWith(root + '/') || file.startsWith(root + '\\') ? file : null
}
const gallery = {
  widths: [480, 960, 1600, 2400],
  fallback: 960,
  sizes: '(min-width: 1024px) 60vw, 100vw',
}
const profile = (tag) => {
  const cls = attribute(tag, 'class') ?? ''
  if (cls.includes('bl__image--feature'))
    return {
      widths: [640, 960, 1440, 1920, 2560],
      fallback: 1440,
      sizes: '(min-width: 900px) 42vw, 100vw',
      quality: 92,
    }
  // The first feed card spans two columns; sorting can change which photo is first.
  if (cls.includes('bl__image--feed'))
    return {
      widths: [640, 960, 1600, 2400, 3200],
      fallback: 1600,
      sizes: '(min-width: 1300px) 67vw, 100vw',
      quality: 92,
    }
  if (cls.includes('hero__bg'))
    return { widths: [640, 1280, 1920, 2560], fallback: 1280, sizes: '100vw' }
  if (tag.includes('data-gallery-photo')) return gallery
  if (Number(attribute(tag, 'width')) <= 160)
    return { widths: [160, 320], fallback: 160, sizes: `${attribute(tag, 'width')}px` }
  if (/ccard__image/.test(cls))
    return {
      widths: [320, 640, 960],
      fallback: 640,
      sizes: '(min-width: 1200px) 33vw, (min-width: 900px) 50vw, 100vw',
    }
  if (cls.includes('category-tiles__image'))
    return {
      widths: [480, 960, 1440],
      fallback: 960,
      sizes: '(min-width: 1100px) 25vw, (min-width: 640px) 50vw, 100vw',
    }
  if (cls.includes('bl__image'))
    return {
      widths: [480, 960, 1440],
      fallback: 960,
      sizes: '(min-width: 1300px) 33vw, (min-width: 900px) 50vw, 100vw',
      quality: 92,
    }
  if (tag.includes('data-editorial-photo'))
    return {
      widths: [640, 960, 1600, 2400, 3200],
      fallback: 1600,
      sizes: '100vw',
      quality: 92,
    }
  return { widths: [480, 960, 1600], fallback: 960, sizes: '100vw' }
}
const resize = async (url, config) => {
  const file = localFile(url)
  if (!file || !/\.(?:png|jpe?g|webp|avif)$/i.test(file)) return null
  const quality = config.quality ?? 82
  const key = `${file}:${config.widths.join(',')}:q${quality}`
  if (variants.has(key)) return variants.get(key)
  const task = (async () => {
    const source = readFileSync(file)
    const meta = await sharp(source).metadata()
    if (meta.pages > 1 || !meta.width) return null
    const sourceWidth = meta.orientation >= 5 ? meta.height : meta.width
    const widths = [...new Set(config.widths.map((width) => Math.min(width, sourceWidth)))]
    const images = []
    for (const width of widths) {
      const hash = createHash('sha256')
        .update(source)
        .update(`webp-${quality}-v1-${width}`)
        .digest('hex')
        .slice(0, 16)
      const name = `${basename(file).replace(/\.[^.]+$/, '')}-${hash}-${width}w.webp`
      const stored = join(cache, `${hash}.webp`)
      if (!existsSync(stored)) {
        await sharp(source)
          .rotate()
          .resize({ width, withoutEnlargement: true })
          .webp({ quality })
          .toFile(stored)
        generated++
      }
      const buffer = readFileSync(stored)
      writeFileSync(join(root, 'assets', name), buffer)
      images.push({ width, url: base + 'assets/' + encodeURIComponent(name), bytes: buffer.length })
    }
    return images
  })()
  variants.set(key, task)
  return task
}
const applyImages = async (html) => {
  // Sequential processing bounds native image decoder memory, including the 12K hero.
  for (const tag of new Set(html.match(/<img\b[^>]*>/g) ?? [])) {
    if (attribute(tag, 'srcset')) continue
    const config = profile(tag)
    const images = await resize(attribute(tag, 'src'), config)
    if (!images) continue
    const fallback = images.find((image) => image.width >= config.fallback) ?? images.at(-1)
    let updated = set(tag, 'src', fallback.url)
    updated = set(
      updated,
      'srcset',
      images.map((image) => `${image.url} ${image.width}w`).join(', '),
    )
    updated = set(updated, 'sizes', config.sizes)
    html = html.replaceAll(tag, updated)
  }
  for (const tag of new Set(html.match(/<button\b[^>]*\bdata-gallery-src="[^"]+"[^>]*>/g) ?? [])) {
    const images = await resize(attribute(tag, 'data-gallery-src'), gallery)
    if (!images) continue
    let updated = set(
      tag,
      'data-gallery-srcset',
      images.map((image) => `${image.url} ${image.width}w`).join(', '),
    )
    updated = set(updated, 'data-gallery-sizes', gallery.sizes)
    html = html.replaceAll(tag, updated)
  }
  return html
}
const walk = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name)
    return entry.isDirectory() ? walk(file) : [file]
  })
const files = walk(root)
for (const file of files.filter((file) => file.endsWith('.html'))) {
  writeFileSync(file, await applyImages(readFileSync(file, 'utf8')))
}
// The repeated sky texture is a CSS background, separate from the hero img.
for (const file of files.filter((file) => file.endsWith('.css'))) {
  const original = readFileSync(file, 'utf8')
  let css = original
  for (const match of css.matchAll(/url\((['"]?)([^)'"\s]*sky_tile_natural[^)'"\s]*\.webp)\1\)/g)) {
    if (/-\d+w\.webp$/.test(match[2])) continue
    const url = new URL(match[2], 'https://local/assets/' + basename(file)).pathname
    const images = await resize(url, { widths: [1600] })
    if (images) css = css.replaceAll(match[0], `url("${images[0].url}")`)
  }
  if (css !== original) {
    const hash = createHash('sha256').update(css).digest('hex').slice(0, 12)
    const name = basename(file).replace(/-[^-]+\.css$/, `-${hash}.css`)
    writeFileSync(file, css)
    renameSync(file, join(dirname(file), name))
    // CSS content changed after Vite: update its fingerprint for immutable caching.
    for (const document of files.filter((candidate) => candidate.endsWith('.html'))) {
      const content = readFileSync(document, 'utf8')
      if (content.includes(basename(file)))
        writeFileSync(document, content.replaceAll(basename(file), name))
    }
  }
}
const manifest = [...variants.entries()].map(([source, task]) =>
  task.then((images) => ({ source, images })),
)
mkdirSync('reports', { recursive: true })
writeFileSync(
  'reports/responsive-images.json',
  JSON.stringify(await Promise.all(manifest), null, 2),
)
console.log(`Images: ${variants.size} наборов, ${generated} новых вариантов; оригиналы сохранены`)
