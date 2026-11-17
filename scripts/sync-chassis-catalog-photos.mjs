import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifest = path.join(root, 'output/imagegen/chassis-water-oil/jobs.json')
const jobs = JSON.parse(fs.readFileSync(manifest, 'utf8'))
assert(
  jobs.every((job) => job.status === 'done'),
  'Finish all retouch jobs before publishing photos',
)
const cards = JSON.parse(
  fs.readFileSync(path.join(root, 'src/data/catalog-cards/chassis.json'), 'utf8'),
).chassisCards.categories.flatMap((category) => category.cards)
const allowedIds = new Set(
  cards
    .filter((card) => /^chassis-(oil|tech-water)-/u.test(card.id))
    .flatMap((card) => card.sourceItems.map((item) => item.id)),
)
const replacements = new Map(
  jobs.flatMap((job) => job.sourcePhotos.map((photo) => [photo, `${job.id}.webp`])),
)
for (const job of jobs) {
  assert(
    fs.existsSync(path.join(root, 'src/assets/models/thumbs', `${job.id}.webp`)),
    `Missing thumbnail: ${job.id}`,
  )
}
const catalogPath = path.join(root, 'public/data/catalog.json')
let source = fs.readFileSync(catalogPath, 'utf8')
const catalog = JSON.parse(source)
let changed = 0
for (const item of catalog.items) {
  if (!allowedIds.has(item.id) && !(item.type === 'chassis' && item.purpose === 'drinking-water'))
    continue
  const marker = `      "id": ${JSON.stringify(item.id)},`
  const start = source.indexOf(marker)
  assert(start !== -1, `Missing item: ${item.id}`)
  const next = source.indexOf('\n    },\n    {', start)
  const end = next === -1 ? source.lastIndexOf('\n    }\n  ]') : next + 7
  const original = source.slice(start, end)
  let updated = original
  for (const [oldPhoto, newPhoto] of replacements)
    updated = updated.replaceAll(JSON.stringify(oldPhoto), JSON.stringify(newPhoto))
  if (updated !== original) changed += 1
  source = source.slice(0, start) + updated + source.slice(end)
}
JSON.parse(source)
fs.writeFileSync(catalogPath, source)
console.log(`Updated photographs in ${changed} catalog items.`)
