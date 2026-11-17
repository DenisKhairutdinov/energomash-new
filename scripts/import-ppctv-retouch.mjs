import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(new URL('../.tmp-assistant-tools/package.json', import.meta.url))
const sharp = require('sharp')
const batchDir = path.join(root, 'output/imagegen/ppctv-batch')
const manifestPath = path.join(batchDir, 'jobs.json')
const overridesPath = path.join(root, 'src/data/catalog-cards/photo-overrides.json')
const catalogPath = path.join(root, 'src/data/catalog-cards/semitrailers.json')

const [, , id, sourcePath] = process.argv
if (!id || !sourcePath) {
  throw new Error('Usage: node scripts/import-ppctv-retouch.mjs <job-id> <generated-png>')
}

const jobs = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const job = jobs.find((item) => item.id === id)
if (!job) throw new Error(`Unknown job: ${id}`)

const source = path.resolve(sourcePath)
if (!fs.existsSync(source)) throw new Error(`Generated file not found: ${source}`)

const fullPng = path.join(batchDir, `${id}.png`)
const previewPng = path.join(batchDir, `${id}-preview.png`)
if (source !== fullPng) fs.copyFileSync(source, fullPng)

await sharp(fullPng)
  .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
  .png()
  .toFile(previewPng)

const outputName = `${id}.webp`
for (const cardId of job.cards) {
  if (!cardId.startsWith('semitrailer-tech-water-')) {
    throw new Error(`Refusing to write outside PPCTV cards: ${cardId}`)
  }
  const cardDir = path.join(root, 'src/assets/catalog-cards', cardId)
  await sharp(fullPng).webp({ lossless: true, effort: 6 }).toFile(path.join(cardDir, outputName))
}
await sharp(fullPng)
  .resize({ width: 1200, withoutEnlargement: true })
  .webp({ quality: 95, effort: 6 })
  .toFile(path.join(root, 'src/assets/models/thumbs', outputName))

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
const cards = new Map(
  catalog.semitrailerCards.categories
    .flatMap((category) => category.cards ?? [])
    .map((card) => [card.id, card]),
)
const overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf8'))

for (const cardId of job.cards) {
  const current = overrides.catalogPhotoOverrides[cardId] ?? cards.get(cardId)?.photos ?? []
  const replaced = current.map((photo) => (job.sourcePhotos.includes(photo) ? outputName : photo))
  overrides.catalogPhotoOverrides[cardId] = [...new Set(replaced)]
}

fs.writeFileSync(overridesPath, `${JSON.stringify(overrides, null, 2)}\n`)
job.status = 'done'
job.generated = path.relative(root, fullPng).replaceAll('\\', '/')
fs.writeFileSync(manifestPath, `${JSON.stringify(jobs, null, 2)}\n`)

console.log(`Imported ${id} into ${job.cards.length} card(s).`)
