import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { format, resolveConfig } from 'prettier'

const require = createRequire(new URL('../.tmp-assistant-tools/package.json', import.meta.url))
const sharp = require('sharp')
const [id, generatedPath] = process.argv.slice(2)
const path = 'output/imagegen/ppc-batch/jobs.json'
const manifest = JSON.parse(readFileSync(path, 'utf8'))
const job = manifest.jobs.find((item) => item.id === id)
assert(job, `Unknown photo: ${id}`)
assert(generatedPath, 'Generated image path required')
const output = `output/imagegen/ppc-batch/${id}.png`
copyFileSync(generatedPath, output)
const metadata = await sharp(output).metadata()
const name = `${id}.webp`
for (const card of job.cards) {
  assert(card.startsWith('semitrailer-fuel-'), `Wrong category: ${card}`)
  const folder = `src/assets/catalog-cards/${card}`
  mkdirSync(folder, { recursive: true })
  await sharp(output).webp({ lossless: true, effort: 6 }).toFile(`${folder}/${name}`)
}
await sharp(output)
  .resize({ width: 1200, withoutEnlargement: true })
  .webp({ quality: 95, effort: 6 })
  .toFile(`src/assets/models/thumbs/${name}`)
Object.assign(job, {
  status: 'done',
  output,
  photo: name,
  width: metadata.width,
  height: metadata.height,
})
writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n')
const overridePath = 'src/data/catalog-cards/photo-overrides.json'
const overrides = JSON.parse(readFileSync(overridePath, 'utf8'))
const { semitrailerCards } = JSON.parse(
  readFileSync('src/data/catalog-cards/semitrailers.json', 'utf8'),
)
for (const cardId of job.cards) {
  const card = semitrailerCards.categories
    .flatMap((category) => category.cards)
    .find((item) => item.id === cardId)
  const current = overrides.catalogPhotoOverrides[cardId] ?? card.photos
  overrides.catalogPhotoOverrides[cardId] = current.map((file) =>
    job.sourcePhotos.includes(file) ? name : file,
  )
}
writeFileSync(
  overridePath,
  await format(JSON.stringify(overrides), {
    ...(await resolveConfig(overridePath)),
    parser: 'json',
  }),
)
console.log(
  `${manifest.jobs.filter((item) => item.status === 'done').length}/${manifest.jobs.length}: ${id} (${metadata.width}x${metadata.height})`,
)
