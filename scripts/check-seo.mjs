// Проверяем именно результат сборки, включая пререндер карточек.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const dist = process.argv[2] ?? 'dist'
const base = process.argv[3] ?? '/'
const assetPath = (path) => (base !== '/' && path.startsWith(base) ? path.slice(base.length) : path)
const { site } = JSON.parse(readFileSync('src/data/site.json', 'utf8'))
const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8')
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) =>
  url.replaceAll('&amp;', '&'),
)
assert(locations.length > 0, 'Пустой sitemap')
assert.equal(new Set(locations).size, locations.length, 'Повторяющиеся URL в sitemap')
const robots = readFileSync(join(dist, 'robots.txt'), 'utf8')
assert(robots.includes(`Sitemap: ${site.url}/sitemap.xml`), 'Неверный Sitemap в robots.txt')
assert(!/^Disallow:\s*\/\s*$/im.test(robots), 'Сайт закрыт в robots.txt')
assert(existsSync(join(dist, site.logo)), 'Логотип Organization отсутствует в сборке')

const decode = (text) => text.replaceAll('&amp;', '&').replaceAll('&quot;', '"')
const meta = (html, name) =>
  decode(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1] ?? '')
const titles = new Set()
const descriptions = new Set()
const sitemapUrls = new Set(locations)
for (const location of locations) {
  const url = new URL(location)
  assert.equal(url.origin, new URL(site.url).origin, `Чужой домен: ${location}`)
  assert(!url.search && !url.hash, `Параметры в sitemap: ${location}`)
  const path = join(dist, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname))
  assert(existsSync(path), `URL из sitemap не собран: ${location}`)
  const html = readFileSync(path, 'utf8')
  assert(!/\bnoindex\b/i.test(meta(html, 'robots')), `noindex в sitemap: ${location}`)
  const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)]
  assert.equal(canonicals.length, 1, `Нужен один canonical: ${location}`)
  assert.equal(decode(canonicals[0][1]), location, `Canonical расходится с sitemap: ${location}`)
  const title = /<title>([^<]+)<\/title>/.exec(html)?.[1]
  assert(title?.trim(), `Нет title: ${location}`)
  assert(meta(html, 'description').trim(), `Нет description: ${location}`)
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `Нужен один H1: ${location}`)
  assert.equal(meta(html, 'og:url'), location, `Неверный og:url: ${location}`)
  if (url.pathname.startsWith('/models/')) {
    assert(!titles.has(title), `Дублирующий title новой модели: ${location}`)
    const description = meta(html, 'description')
    assert(!descriptions.has(description), `Дублирующий description новой модели: ${location}`)
    titles.add(title)
    descriptions.add(description)
    const image = new URL(meta(html, 'og:image'))
    assert(
      existsSync(join(dist, assetPath(decodeURIComponent(image.pathname)))),
      `Нет og:image: ${location}`,
    )
    const data = [
      ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    ].map(([, json]) => JSON.parse(json))
    assert(
      data.some((item) => item['@type'] === 'Product' && item.url === location),
      `Нет Product: ${location}`,
    )
    assert(
      data.some((item) => item['@type'] === 'BreadcrumbList'),
      `Нет BreadcrumbList: ${location}`,
    )
  }
}

// В том числе служебные страницы: любой JSON-LD должен оставаться валидным JSON.
const checkJson = (directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) checkJson(path)
    else if (entry.name.endsWith('.html')) {
      const html = readFileSync(path, 'utf8')
      if (!/\bnoindex\b/i.test(meta(html, 'robots'))) {
        const canonical = decode(/<link rel="canonical" href="([^"]+)"/.exec(html)?.[1] ?? '')
        assert(sitemapUrls.has(canonical), `Индексируемая страница отсутствует в sitemap: ${path}`)
      }
      for (const [, json] of html.matchAll(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
      )) {
        assert.doesNotThrow(() => JSON.parse(json), `Невалидный JSON-LD: ${path}`)
      }
    }
  }
}
checkJson(dist)
for (const name of ['403', '404', '500', '503', 'product-new']) {
  assert(
    /\bnoindex\b/i.test(meta(readFileSync(join(dist, `${name}.html`), 'utf8'), 'robots')),
    `Оболочка или ошибка без noindex: ${name}`,
  )
}
for (const path of ['catalog.html', 'product.html', 'model', 'data/catalog.json']) {
  assert(!existsSync(join(dist, path)), `Старый каталог попал в сборку: ${path}`)
}
console.log(
  `SEO OK: ${locations.length} URL; canonical, индексация, H1, метаданные, JSON-LD и изображения новых моделей`,
)
