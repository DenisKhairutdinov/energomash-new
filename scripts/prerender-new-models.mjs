import { initialName } from './catalog-model-name.mjs'
// Одна готовая модель вместо HTML всех моделей и настройки скрытых конфигураторов.
// В dev и для сохранённых ссылок продолжает работать product-new.html?id=.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = process.argv[2] ?? 'dist'
const { site } = JSON.parse(readFileSync('src/data/site.json', 'utf8'))
const template = readFileSync(join(dist, 'product-new.html'), 'utf8')
const articlePattern = /<article\b[^>]*\bdata-new-product="([^"]+)"[^>]*>[\s\S]*?<\/article>/g
const articles = [...template.matchAll(articlePattern)]
const collections = ['semitrailers', 'chassis'].map(
  (name) =>
    Object.values(JSON.parse(readFileSync(`src/data/catalog-cards/${name}.json`, 'utf8')))[0],
)
const cards = new Map(
  collections.flatMap((collection) =>
    collection.categories.flatMap((category) =>
      category.cards.map((card) => [card.id, { card, category, type: collection.type }]),
    ),
  ),
)

if (articles.length !== cards.size)
  throw new Error('prerender-new-models: не все модели найдены в HTML')

const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const jsonLd = (value) =>
  `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`

mkdirSync(join(dist, 'models'), { recursive: true })
let totalBytes = 0
for (const [article, id] of articles) {
  const entry = cards.get(id)
  if (!entry) throw new Error(`prerender-new-models: нет данных для ${id}`)
  const { card, category, type } = entry
  const model = initialName(card, category)
  const name = escape(model)
  const url = `${site.url}/models/${encodeURIComponent(id)}.html`
  const title = `${model} — ${site.name}`
  const description = `${category.typeLabel} ${model}: ${card.volume} м³${card.sections ? `, секций: ${card.sections}` : ''}. Фото и характеристики. Запросите КП завода «${site.name}».`
  let selected = article
    .replace(/^(<article\b[^>]*?)\s+hidden(?=[\s>])/, '$1')
    .replace('data-new-product=', `data-new-product-id="${id}" data-new-product=`)
    .replace(/(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/, (_, start, end) => `${start}${name}${end}`)
    .replace(
      /(<img\b[^>]*\bdata-gallery-photo\b[^>]*?)loading="lazy"/,
      '$1loading="eager" fetchpriority="high"',
    )
  if (['АКН', 'ППЦВ'].includes(entry.category.modelPrefix)) {
    selected = selected.replace(
      /(<p class="product-specifications__model">)[\s\S]*?(<\/p>)/g,
      (_, start, end) => `${start}${name}${end}`,
    )
  }
  // URL фотографии берём из собранного HTML: Vite уже заменил исходный путь на хешированный.
  const photo = /<img\b[^>]*\bdata-gallery-photo\b[^>]*\bsrc="([^"]+)"/.exec(selected)?.[1]
  const image = new URL(photo ?? site.ogImage, site.url).href
  const schema = [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: model,
      description,
      category: category.typeLabel,
      sku: id,
      url,
      ...(photo ? { image } : {}),
      brand: { '@type': 'Brand', name: site.name },
      manufacturer: { '@type': 'Organization', name: site.legalName, url: site.url },
      additionalProperty: [
        { '@type': 'PropertyValue', name: 'Объём', value: card.volume, unitText: 'м³' },
        ...(card.sections
          ? [
              {
                '@type': 'PropertyValue',
                name: type === 'semitrailer' ? 'Секции' : 'Количество секций',
                value: card.sections,
              },
            ]
          : []),
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Главная', item: `${site.url}/` },
        { '@type': 'ListItem', position: 2, name: 'Каталог', item: `${site.url}/catalog-new.html` },
        { '@type': 'ListItem', position: 3, name: model, item: url },
      ],
    },
  ]
  const html = template
    .replace(articlePattern, (_, articleId) => (articleId === id ? selected : ''))
    .replace(/<meta name="robots"[^>]*>\s*/, '')
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escape(title)}</title>`)
    .replace(
      /<meta name="description" content="[^"]*"\s*\/>/,
      () =>
        `<meta name="description" content="${escape(description)}" />\n    <link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />`,
    )
    .replace(
      /<meta property="og:title" content="[^"]*"\s*\/>/,
      () => `<meta property="og:title" content="${escape(title)}" />`,
    )
    .replace(
      /<meta property="og:description" content="[^"]*"\s*\/>/,
      () => `<meta property="og:description" content="${escape(description)}" />`,
    )
    .replace(
      /<meta property="og:image" content="[^"]*"\s*\/>/,
      () => `<meta property="og:image" content="${escape(image)}" />`,
    )
    .replace('</head>', () => `${schema.map(jsonLd).join('\n    ')}\n  </head>`)
    .replace(/(<p\b[^>]*\bdata-new-product-missing)([^>]*>)/, '$1 hidden$2')
  writeFileSync(join(dist, 'models', `${id}.html`), html)
  totalBytes += Buffer.byteLength(html)
}

// Адреса меняем только в сборке: локальный Vite использует прежнюю оболочку.
const rewriteLinks = (directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) rewriteLinks(path)
    else if (entry.name.endsWith('.html')) {
      const html = readFileSync(path, 'utf8')
      const updated = html.replace(/\/product-new\.html\?id=([a-z0-9-]+)/g, (url, id) =>
        cards.has(id) ? `/models/${id}.html` : url,
      )
      if (updated !== html) writeFileSync(path, updated)
    }
  }
}
rewriteLinks(dist)
console.log(
  `prerender-new-models: ${articles.length} страниц, в среднем ${Math.round(totalBytes / articles.length / 1024)} КБ вместо ${Math.round(Buffer.byteLength(template) / 1024)} КБ`,
)
