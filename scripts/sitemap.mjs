// Генерирует public/sitemap.xml по страницам из src/pages (кроме служебных) и каталогу. Адрес сайта берётся из src/data/site.json.
// Запуск: npm run sitemap (выполняется и перед сборкой).
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

const { site } = JSON.parse(readFileSync('src/data/site.json', 'utf8'))

const pages = readdirSync('src/pages')
  .filter((file) => file.endsWith('.njk'))
  .filter(
    (file) =>
      !/{%\s*set\s+pageRobots\s*=\s*["'][^"']*\bnoindex\b/i.test(
        readFileSync(`src/pages/${file}`, 'utf8'),
      ),
  )
  .map((file) => file.replace(/\.njk$/, ''))
  .filter((name) => name !== 'index')
  .filter((name) => !['catalog', 'product'].includes(name))
  .sort()
  .map((name) => `/${name}.html`)

const blog = JSON.parse(readFileSync('src/data/blog.json', 'utf8')).blog
const dates = new Map(blog.posts.map((post) => [post.url, post.datetime]))

// Страницы моделей создаёт scripts/prerender-models.mjs после сборки
const models = []
const newModels = ['semitrailers', 'chassis'].flatMap((name) => {
  const collection = Object.values(
    JSON.parse(readFileSync(`src/data/catalog-cards/${name}.json`, 'utf8')),
  )[0]
  return collection.categories.flatMap((category) =>
    category.cards.map((card) => `/models/${encodeURIComponent(card.id)}.html`),
  )
})
const escapeXml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')

const paths = [...new Set(['/', ...pages, ...models, ...newModels])]
const urls = paths
  .map((path) => {
    const lastmod = dates.get(path)

    return `  <url><loc>${escapeXml(`${site.url}${path}`)}</loc>${lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : ''}</url>`
  })
  .join('\n')

writeFileSync(
  'public/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
)
// Не закрываем noindex-страницы в robots: робот должен прочитать их meta robots.
writeFileSync('public/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`)
// JSON-LD содержит абсолютный URL логотипа; Vite не обрабатывает пути внутри JSON.
copyFileSync('src/assets/images/logo.svg', `public${site.logo}`)
console.log(
  `sitemap: ${paths.length} URL (${models.length + newModels.length} моделей); robots.txt обновлён`,
)
