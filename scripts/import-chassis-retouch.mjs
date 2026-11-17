import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(new URL('../.tmp-assistant-tools/package.json', import.meta.url))
const sharp = require('sharp')
const batch = path.join(root, 'output/imagegen/chassis-water-oil')
const manifest = path.join(batch, 'jobs.json')
const jobs = JSON.parse(fs.readFileSync(manifest, 'utf8'))
const [, , id, source] = process.argv
const job = jobs.find((entry) => entry.id === id)
if (!job || !source) throw new Error('Usage: import-chassis-retouch.mjs <job-id> <image>')
const full = path.join(batch, `${id}.png`)
if (path.resolve(source) !== full) fs.copyFileSync(source, full)
await sharp(full)
  .webp({ lossless: true, effort: 6 })
  .toFile(path.join(root, 'src/assets/models', `${id}.webp`))
await sharp(full)
  .resize({ width: 1200, withoutEnlargement: true })
  .png()
  .toFile(path.join(batch, `${id}-preview.png`))
for (const card of job.cards) {
  if (!/^chassis-(oil|tech-water|drinking-water)-\d+$/u.test(card))
    throw new Error(`Unexpected card: ${card}`)
  await sharp(full)
    .webp({ lossless: true, effort: 6 })
    .toFile(path.join(root, 'src/assets/catalog-cards', card, `${id}.webp`))
}
await sharp(full)
  .resize({ width: 1200, withoutEnlargement: true })
  .webp({ quality: 95, effort: 6 })
  .toFile(path.join(root, 'src/assets/models/thumbs', `${id}.webp`))
job.status = 'done'
job.generated = path.relative(root, full).replaceAll('\\', '/')
fs.writeFileSync(manifest, `${JSON.stringify(jobs, null, 2)}\n`)
console.log(`Imported ${id}`)
