import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cardsPath = path.join(root, 'src/data/catalog-cards/semitrailers.json')
const overridesPath = path.join(root, 'src/data/catalog-cards/photo-overrides.json')
const catalogPath = path.join(root, 'public/data/catalog.json')
const thumbsDirectory = path.join(root, 'src/assets/models/thumbs')
const jobsPath = path.join(root, 'output/imagegen/ppctv-batch/jobs.json')

const cardsDocument = JSON.parse(fs.readFileSync(cardsPath, 'utf8'))
const { catalogPhotoOverrides } = JSON.parse(fs.readFileSync(overridesPath, 'utf8'))
let catalogSource = fs.readFileSync(catalogPath, 'utf8')
const catalog = JSON.parse(catalogSource)
const catalogItems = new Map(catalog.items.map((item) => [item.id, item]))
const jobs = JSON.parse(fs.readFileSync(jobsPath, 'utf8'))
const replacements = new Map(
  jobs.flatMap((job) => job.sourcePhotos.map((photo) => [photo, `${job.id}.webp`])),
)

let cardCount = 0
let itemCount = 0
let photoCount = 0

for (const category of cardsDocument.semitrailerCards.categories) {
  for (const card of category.cards ?? []) {
    if (!card.id.startsWith('semitrailer-tech-water-')) continue

    const photos = catalogPhotoOverrides[card.id]
    if (!photos) continue

    for (const photo of photos) {
      const thumbnailPath = path.join(thumbsDirectory, photo)
      if (!fs.existsSync(thumbnailPath)) {
        throw new Error(`Missing thumbnail for ${card.id}: ${photo}`)
      }
    }

    cardCount += 1

    for (const sourceItem of card.sourceItems ?? []) {
      const item = catalogItems.get(sourceItem.id)
      if (!item) throw new Error(`Unknown catalog item in ${card.id}: ${sourceItem.id}`)

      const marker = `      "id": ${JSON.stringify(sourceItem.id)},`
      const itemStart = catalogSource.indexOf(marker)
      if (itemStart === -1) throw new Error(`Cannot locate catalog item: ${sourceItem.id}`)

      const nextItem = catalogSource.indexOf('\n    },\n    {', itemStart)
      const itemEnd = nextItem === -1 ? catalogSource.lastIndexOf('\n    }\n  ]') : nextItem + 7
      let itemSource = catalogSource.slice(itemStart, itemEnd)

      for (const [oldPhoto, newPhoto] of replacements) {
        const oldLiteral = JSON.stringify(oldPhoto)
        const newLiteral = JSON.stringify(newPhoto)
        const occurrences = itemSource.split(oldLiteral).length - 1
        if (occurrences === 0) continue

        itemSource = itemSource.replaceAll(oldLiteral, newLiteral)
        photoCount += occurrences
      }

      catalogSource = `${catalogSource.slice(0, itemStart)}${itemSource}${catalogSource.slice(itemEnd)}`
      itemCount += 1
    }
  }
}

fs.writeFileSync(catalogPath, catalogSource)
console.log(
  `Checked ${itemCount} catalog items from ${cardCount} PPCTV cards; replaced ${photoCount} photo paths.`,
)
