import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const batch = path.join(root, 'output/imagegen/chassis-fuel-refueler')
const manifest = path.join(batch, 'jobs.json')
const catalogPath = path.join(root, 'public/data/catalog.json')
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const save = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
const target = (card) => /^chassis-(fuel|refueler)-\d+-\d+$/u.test(card.id)
const cards = read(path.join(root, 'src/data/catalog-cards/chassis.json'))
  .chassisCards.categories.flatMap((category) => category.cards)
  .filter(target)
const [mode, id, source] = process.argv.slice(2)

if (mode === 'prepare') {
  assert(!fs.existsSync(manifest), 'Batch already exists')
  const unique = new Map()
  for (const card of cards)
    for (const photo of card.photos) {
      const original = `src/assets/catalog-cards/${card.id}/${photo}`
      const hash = crypto
        .createHash('sha256')
        .update(fs.readFileSync(path.join(root, original)))
        .digest('hex')
      const job = unique.get(hash) ?? {
        id: `fuel-atz-retouched-${hash.slice(0, 12)}`,
        original,
        sourcePhotos: [],
        cards: [],
        status: 'pending',
      }
      if (!job.sourcePhotos.includes(photo)) job.sourcePhotos.push(photo)
      if (!job.cards.includes(card.id)) job.cards.push(card.id)
      unique.set(hash, job)
    }
  fs.mkdirSync(batch, { recursive: true })
  fs.copyFileSync(catalogPath, path.join(batch, 'catalog-before.json'))
  save(manifest, [...unique.values()])
  console.log(`Prepared ${unique.size} unique photos for ${cards.length} cards`)
} else if (mode === 'import') {
  const jobs = read(manifest)
  const job = jobs.find((entry) => entry.id === id)
  assert(job && source, 'Expected import <job-id> <image>')
  const require = createRequire(new URL('../.tmp-assistant-tools/package.json', import.meta.url))
  const sharp = require('sharp')
  const full = path.join(batch, `${id}.png`)
  if (path.resolve(source) !== full) fs.copyFileSync(source, full)
  const original = await sharp(path.join(root, job.original)).metadata()
  const output = await sharp(full).metadata()
  assert(
    Math.abs(output.width / output.height / (original.width / original.height) - 1) < 0.02,
    'Changed aspect ratio',
  )
  await sharp(full)
    .webp({ lossless: true, effort: 6 })
    .toFile(path.join(root, 'src/assets/models', `${id}.webp`))
  await sharp(full)
    .resize({ width: 1200, withoutEnlargement: true })
    .webp({ quality: 95, effort: 6 })
    .toFile(path.join(root, 'src/assets/models/thumbs', `${id}.webp`))
  for (const card of job.cards) {
    assert(target({ id: card }))
    fs.copyFileSync(
      path.join(root, 'src/assets/models', `${id}.webp`),
      path.join(root, 'src/assets/catalog-cards', card, `${id}.webp`),
    )
  }
  job.status = 'done'
  job.generated = path.relative(root, full).replaceAll('\\', '/')
  save(manifest, jobs)
  console.log(`Imported ${id}`)
} else if (mode === 'verify') {
  const jobs = read(manifest)
  assert(
    jobs.every((job) => job.status === 'done'),
    'Unfinished retouch jobs',
  )
  const require = createRequire(new URL('../.tmp-assistant-tools/package.json', import.meta.url))
  const sharp = require('sharp')
  for (const job of jobs) {
    const hash = crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join(root, job.original)))
      .digest('hex')
    assert.equal(
      job.id,
      `fuel-atz-retouched-${hash.slice(0, 12)}`,
      `Original changed: ${job.original}`,
    )
    const original = await sharp(path.join(root, job.original)).metadata()
    const fullPath = path.join(root, 'src/assets/models', `${job.id}.webp`)
    const full = await sharp(fullPath).metadata()
    assert(
      Math.abs(full.width / full.height / (original.width / original.height) - 1) < 0.02,
      `Changed aspect ratio: ${job.id}`,
    )
    const thumbnail = await sharp(
      path.join(root, 'src/assets/models/thumbs', `${job.id}.webp`),
    ).metadata()
    assert(thumbnail.width <= 1200)
    for (const card of job.cards)
      assert(
        fs
          .readFileSync(path.join(root, 'src/assets/catalog-cards', card, `${job.id}.webp`))
          .equals(fs.readFileSync(fullPath)),
        `Card photo mismatch: ${card}`,
      )
  }
  console.log(
    `Verified ${jobs.length} originals, output photos, aspect ratios, thumbnails and card copies`,
  )
} else if (mode === 'sync') {
  const jobs = read(manifest)
  assert(
    jobs.every((job) => job.status === 'done'),
    'Finish all photos before syncing',
  )
  const replacements = new Map(
    jobs.flatMap((job) => job.sourcePhotos.map((photo) => [photo, `${job.id}.webp`])),
  )
  const allowed = new Set(cards.flatMap((card) => card.sourceItems.map((item) => item.id)))
  let text = fs.readFileSync(catalogPath, 'utf8')
  const before = read(catalogPath)
  let changed = 0
  for (const item of before.items.filter((item) => allowed.has(item.id))) {
    const start = text.indexOf(`      "id": ${JSON.stringify(item.id)},`)
    assert(start !== -1)
    const next = text.indexOf('\n    },\n    {', start)
    const end = next === -1 ? text.lastIndexOf('\n    }\n  ]') : next + 7
    const original = text.slice(start, end)
    let updated = original
    for (const [oldPhoto, newPhoto] of replacements)
      updated = updated.replaceAll(JSON.stringify(oldPhoto), JSON.stringify(newPhoto))
    if (updated !== original) changed++
    text = text.slice(0, start) + updated + text.slice(end)
  }
  const after = JSON.parse(text)
  const strip = (item) => {
    const copy = structuredClone(item)
    delete copy.photos
    for (const unit of copy.stock?.units ?? []) delete unit.photos
    return copy
  }
  before.items.forEach((item, index) =>
    assert.deepEqual(
      allowed.has(item.id) ? strip(after.items[index]) : after.items[index],
      allowed.has(item.id) ? strip(item) : item,
    ),
  )
  fs.writeFileSync(catalogPath, text)
  console.log(
    `Updated photos in ${changed} catalog items; specifications and other categories preserved`,
  )
} else throw new Error('Expected prepare, import, verify or sync')
