// Подготовка будущих карточек автоцистерн и групп фотографий.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'

const root = new URL('../', import.meta.url)
const sourcePath = 'public/data/catalog.json'
const outputDirectory = new URL('src/data/catalog-cards/', root)
const { items } = JSON.parse(readFileSync(new URL(sourcePath, root), 'utf8'))
const { catalog } = JSON.parse(readFileSync(new URL('src/data/catalog.json', root), 'utf8'))
const characteristicsPath = 'src/data/catalog-cards/characteristics.json'
const { chassisCharacteristics } = JSON.parse(
  readFileSync(new URL(characteristicsPath, root), 'utf8'),
)
const fullCharacteristicsPath = 'src/data/catalog-cards/full-characteristics.json'
const { chassisFullCharacteristics } = JSON.parse(
  readFileSync(new URL(fullCharacteristicsPath, root), 'utf8'),
)
const photoExclusionsPath = 'src/data/catalog-cards/chassis-photo-exclusions.json'
const { chassisPhotoExclusions } = JSON.parse(
  readFileSync(new URL(photoExclusionsPath, root), 'utf8'),
)
const excludedPhotos = new Set(chassisPhotoExclusions.map(({ file }) => file))
const chassisItems = items.filter((item) => item.type === 'chassis')
const sourceItems = chassisItems.filter(
  (item) =>
    item.params.chassis?.length &&
    item.params.chassis.every((chassis) => chassis.startsWith('kamaz-')),
)
const sectionPurposes = ['fuel', 'refueler']
const categoryNames = {
  fuel: { modelPrefix: 'АЦ', typeLabel: 'Автоцистерна для светлых нефтепродуктов' },
  refueler: { modelPrefix: 'АТЗ', typeLabel: 'Автотопливозаправщик' },
  oil: { modelPrefix: 'АЦН', typeLabel: 'Автоцистерна для тёмных нефтепродуктов' },
  'tech-water': { modelPrefix: 'АЦВ', typeLabel: 'Автоцистерна для технической воды' },
  'drinking-water': { modelPrefix: 'АЦПТ', typeLabel: 'Автоцистерна для питьевой воды' },
  'oil-gathering': { modelPrefix: 'АКН', typeLabel: 'Автоцистерна для сбора нефти' },
  municipal: { modelPrefix: 'МВ', typeLabel: 'Машина вакуумная' },
}
const groups = new Map()

for (const item of sourceItems) {
  const volume = Number(item.params.volume)
  const withSections = sectionPurposes.includes(item.purpose)
  const sections = withSections ? Number(item.params.sections) : null
  assert(Number.isFinite(volume) && volume > 0, `Некорректный объём: ${item.id}`)
  if (withSections) {
    assert(Number.isInteger(sections) && sections > 0, `Некорректные секции: ${item.id}`)
    const match = /^[^-]+-(\d+(?:[.,]\d+)?)\/(\d+)(?=\D|$)/u.exec(item.model)
    assert(match, `Не удалось разобрать обозначение: ${item.id}, ${item.model}`)
    assert.equal(Number(match[1].replace(',', '.')), volume, item.id)
    assert.equal(Number(match[2]), sections, item.id)
  }
  const designation = `${volume}${withSections ? `/${sections}` : ''}`
  const id = `chassis-${item.purpose}-${volume}${withSections ? `-${sections}` : ''}`
  assert(/^[a-z0-9-]+$/u.test(id), `Некорректный ID папки: ${id}`)
  if (!groups.has(id)) {
    groups.set(id, {
      id,
      purpose: item.purpose,
      designation,
      volume,
      ...(withSections ? { sections } : {}),
      photos: [],
      sourceItems: [],
    })
  }
  const card = groups.get(id)
  for (const photo of [
    ...(item.photos ?? []),
    ...(item.stock?.units ?? []).flatMap((unit) => unit.photos ?? []),
  ]) {
    if (!excludedPhotos.has(photo) && !card.photos.includes(photo)) card.photos.push(photo)
  }
  card.sourceItems.push({ id: item.id, model: item.model, code: item.code, params: item.params })
}

const categories = catalog.purposes.flatMap(({ value, label }) => {
  const cards = [...groups.values()]
    .filter((card) => card.purpose === value)
    .sort((a, b) => a.volume - b.volume || (a.sections ?? 0) - (b.sections ?? 0))
  if (!cards.length) return []
  for (const card of cards) {
    card.sourceItems.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
    card.briefCharacteristics = {
      title: chassisCharacteristics.common.briefCharacteristics.title,
      items: [
        ...chassisCharacteristics.common.briefCharacteristics.items,
        ...(chassisCharacteristics[value]?.briefCharacteristics.items ?? []),
      ],
    }
    if (chassisCharacteristics[value]?.optionalEquipment) {
      card.optionalEquipment = structuredClone(chassisCharacteristics[value].optionalEquipment)
    }
    for (const [property, full, documentSuffix] of [
      [
        'fullCharacteristics',
        chassisFullCharacteristics[card.id] ?? chassisFullCharacteristics[value],
        '',
      ],
      [
        'insulatedFullCharacteristics',
        ['oil', 'tech-water'].includes(value)
          ? chassisFullCharacteristics[`${value}-insulated`]
          : undefined,
        '-insulated',
      ],
    ]) {
      if (!full) continue
      card[property] = {
        title: full.title,
        documentHref: `/downloads/${card.id}${documentSuffix}-specifications.docx`,
        groups: full.groups.map((group) => ({
          id: group.id,
          title: group.title,
          items: group.items.map(
            ({ label, value, field, briefId, prefix = '', suffix = '', valueLabels = {} }) => {
              let values = value ? [value] : []
              if (field) {
                assert(['volume', 'sections'].includes(field), field)
                assert(card[field] != null, `Нет поля: ${card.id}, ${field}`)
                values = [card[field]]
              }
              if (briefId) {
                values =
                  card.briefCharacteristics.items.find((item) => item.id === briefId)?.values ?? []
              }
              assert(values.length, `Нет значения полной характеристики: ${card.id}, ${label}`)
              return {
                label,
                ...(['oil-gathering', 'municipal'].includes(card.purpose) && briefId
                  ? { configId: briefId }
                  : {}),
                value: values
                  .map((item) => `${prefix}${valueLabels[item] ?? item}${suffix}`)
                  .join(' / '),
              }
            },
          ),
        })),
      }
    }
  }
  return [
    {
      purpose: value,
      label,
      ...categoryNames[value],
      grouping: sectionPurposes.includes(value) ? 'volume-sections' : 'volume',
      total: cards.length,
      cards,
    },
  ]
})
const groupedItems = categories.flatMap((category) =>
  category.cards.flatMap((card) => card.sourceItems),
)
assert.equal(groupedItems.length, sourceItems.length, 'Потеряны исходные позиции')
assert.equal(
  new Set(groupedItems.map((item) => item.id)).size,
  sourceItems.length,
  'Дубли исходных позиций',
)
const result = {
  chassisCards: {
    source: {
      catalog: sourcePath,
      characteristics: characteristicsPath,
      fullCharacteristics: fullCharacteristicsPath,
      photoExclusions: photoExclusionsPath,
      sourceItemCount: sourceItems.length,
      chassisRule:
        'Только позиции с явно указанными шасси КАМАЗ. Другие марки, неизвестное шасси и навесное оборудование без шасси исключены.',
      excludedItems: chassisItems
        .filter((item) => !sourceItems.includes(item))
        .map((item) => ({
          id: item.id,
          model: item.model,
          reason: item.params.chassis?.length ? 'other-chassis' : 'unspecified-chassis',
        })),
      groupingRule:
        'Внутри назначения: АЦ и АТЗ — объём и секции; остальные — только объём. Шасси и исполнения объединяются.',
    },
    type: 'chassis',
    units: { volume: 'м³' },
    total: groups.size,
    categories,
  },
}
mkdirSync(outputDirectory, { recursive: true })
const outputPath = new URL('chassis.json', outputDirectory)
const config = await resolveConfig(fileURLToPath(outputPath))
writeFileSync(outputPath, await format(JSON.stringify(result), { ...config, parser: 'json' }))
const lines = [
  '# Автоцистерны — будущие карточки',
  '',
  'Источник: [chassis.json](chassis.json). АЦ и АТЗ объединены по объёму и секциям, остальные — по назначению и объёму. Модели шасси КАМАЗ и прочие исполнения не создают отдельные группы.',
  '',
  `Всего карточек: **${groups.size}**. Исходных модификаций: **${sourceItems.length}**.`,
  '',
  'Оставлены только модификации с явно указанным шасси КАМАЗ. Другие марки, неизвестное шасси и навесное оборудование без шасси исключены; список сохранён в chassis.json.',
]
for (const category of categories) {
  lines.push(
    '',
    `## ${category.label} (${category.total})`,
    '',
    '| Папка | Обозначение | Объём, м³ | Секций | Модификаций | Фото |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
  )
  for (const card of category.cards) {
    lines.push(
      `| ${card.id} | ${card.designation} | ${card.volume} | ${card.sections ?? '—'} | ${card.sourceItems.length} | ${card.photos.length} |`,
    )
  }
}
lines.push(
  '',
  'Фото: `src/assets/catalog-cards/chassis-*`. Карточки без фото получают README в своей папке.',
  '',
)
writeFileSync(
  new URL('chassis-table.md', outputDirectory),
  await format(lines.join('\n'), { ...config, parser: 'markdown' }),
)
console.log(`chassis-cards: ${sourceItems.length} позиций → ${groups.size} карточек`)
for (const category of categories) console.log(`  ${category.label}: ${category.total}`)
