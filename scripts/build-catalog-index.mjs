import { readFileSync, writeFileSync } from 'node:fs'
import { initialName } from './catalog-model-name.mjs'

const source = JSON.parse(readFileSync('public/data/catalog.json', 'utf8')).items
const byId = new Map(source.map((item) => [item.id, item]))
const items = ['semitrailers', 'chassis'].flatMap((file) => {
  const collection = Object.values(
    JSON.parse(readFileSync(`src/data/catalog-cards/${file}.json`, 'utf8')),
  )[0]
  return collection.categories.flatMap((category) =>
    category.cards.map((card) => {
      const variants = card.sourceItems.map((item) => byId.get(item.id)).filter(Boolean)
      return {
        id: card.id,
        model: initialName(card, category),
        code: null,
        aliases: variants.flatMap((item) => [item.model, item.code ?? '']).join(' '),
        typeLabel: category.typeLabel,
        type: collection.type,
        purpose: category.purpose,
        volume: card.volume,
        sections: card.sections ?? null,
        inStock: variants.some((item) => item.stock.status === 'in'),
        legacyIds: variants.map((item) => item.id),
      }
    }),
  )
})
writeFileSync('public/data/catalog-new.json', JSON.stringify({ items }))
const legacyMap = Object.fromEntries(
  items.flatMap((item) => item.legacyIds.map((id) => [id, item.id])),
)
writeFileSync(
  'src/data/catalog-index.json',
  JSON.stringify(
    {
      catalogIndex: {
        items,
        byId: Object.fromEntries(items.map((item) => [item.id, item])),
        legacyMap,
      },
    },
    null,
    2,
  ) + '\n',
)
console.log(`catalog-index: ${items.length} моделей нового каталога`)
