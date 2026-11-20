import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const dist = process.argv[2] ?? 'dist'
const base = process.argv[3] ?? '/'
const { site } = JSON.parse(readFileSync('src/data/site.json', 'utf8'))
const pages = []
const walk = (directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) walk(path)
    else if (entry.name.endsWith('.html')) pages.push(path)
  }
}
walk(dist)
const decode = (value) =>
  value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'")
const ids = new Map()
const errors = []
let links = 0
for (const path of pages) {
  const html = readFileSync(path, 'utf8')
  const local = relative(dist, path).replaceAll('\\', '/')
  const values = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id)
  if (new Set(values).size !== values.length) errors.push({ page: local, error: 'duplicate_id' })
  ids.set(local, new Set(values))
}
for (const path of pages) {
  const html = readFileSync(path, 'utf8')
  const local = relative(dist, path).replaceAll('\\', '/')
  const targets = [...html.matchAll(/\s(?:href|src|poster|data-gallery-src)="([^"]*)"/g)].map(
    ([, value]) => value,
  )
  for (const [, candidates] of html.matchAll(/\s(?:srcset|data-gallery-srcset)="([^"]*)"/g)) {
    targets.push(...candidates.split(',').map((candidate) => candidate.trim().split(/\s+/)[0]))
  }
  for (const raw of targets) {
    const value = decode(raw)
    if (!value || /^(?:tel:|mailto:|data:|blob:|javascript:)/i.test(value)) continue
    const url = new URL(value, `${site.url}/${local}`)
    if (url.origin !== site.url) continue
    links++
    let target = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname).slice(1)
    if (base !== '/' && target.startsWith(base.slice(1))) target = target.slice(base.length - 1)
    if (!existsSync(join(dist, target)))
      errors.push({ page: local, target: value, error: 'missing_file' })
    else if (
      url.hash &&
      ids.has(target) &&
      !ids.get(target).has(decodeURIComponent(url.hash.slice(1)))
    )
      errors.push({ page: local, target: value, error: 'missing_anchor' })
  }
}
mkdirSync('reports', { recursive: true })
writeFileSync('reports/links.json', JSON.stringify({ pages: pages.length, links, errors }, null, 2))
console.log(
  `Links: ${pages.length} HTML, ${links} ссылок и ресурсов, ${errors.length} ошибок; reports/links.json`,
)
if (errors.length) {
  console.log(JSON.stringify(errors.slice(0, 25), null, 2))
  process.exitCode = 1
}
