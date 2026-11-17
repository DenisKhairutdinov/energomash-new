import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { oilGatheringModel } from '../src/scripts/modules/oil-gathering-model.ts'

test('АКН, АКН-ОД и АКНС для всех объёмов и сочетаний днища и подъёма', () => {
  for (const volume of ['10', '11', '12', '15']) {
    for (const openingRear of ['Отсутствует', 'Имеется']) {
      for (const hydraulicLift of ['Отсутствует', 'Имеется']) {
        const model = oilGatheringModel({ prefix: 'АКН', volume, openingRear, hydraulicLift })
        const expected =
          hydraulicLift === 'Имеется'
            ? `АКНС-${volume}`
            : `АКН-${volume}${openingRear === 'Имеется' ? '-ОД' : ''}`
        assert.equal(model, expected)
      }
    }
  }
  assert.equal(
    oilGatheringModel({
      prefix: 'АТЗ',
      volume: '10',
      openingRear: 'Имеется',
      hydraulicLift: 'Имеется',
    }),
    undefined,
  )
})

test('Все карточки сбора нефти содержат полные данные и выгрузку Word', () => {
  const { chassisCards } = JSON.parse(
    readFileSync(new URL('../src/data/catalog-cards/chassis.json', import.meta.url), 'utf8'),
  )
  const cards = chassisCards.categories.find((c) => c.purpose === 'oil-gathering').cards
  assert.equal(cards.length, 4)
  for (const card of cards) {
    assert.equal(card.briefCharacteristics.items.length, 7)
    assert.equal(card.fullCharacteristics.groups.length, 4)
    const rows = card.fullCharacteristics.groups.flatMap((g) => g.items)
    assert.equal(rows.find((r) => r.label === 'Вместимость цистерны').value, `${card.volume} м³`)
    assert.equal(rows.find((r) => r.label === 'Производительность насоса').value, '310 м³/ч')
    assert.equal(rows.find((r) => r.label === 'Количество горловин').configId, 'neckCount')
    assert.ok(
      readFileSync(new URL(`../public${card.fullCharacteristics.documentHref}`, import.meta.url))
        .length > 0,
    )
  }
})

test('МВ повторяют АКН без подъёма цистерны и оборудования под опасные грузы', () => {
  const { chassisCards } = JSON.parse(
    readFileSync(new URL('../src/data/catalog-cards/chassis.json', import.meta.url), 'utf8'),
  )
  const cards = chassisCards.categories.find((c) => c.purpose === 'municipal').cards
  assert.equal(cards.length, 4)
  for (const card of cards) {
    assert.equal(card.briefCharacteristics.items.length, 6)
    assert.ok(!card.briefCharacteristics.items.some((item) => item.id === 'hydraulicLift'))
    assert.equal(card.fullCharacteristics.groups.length, 3)
    const rows = card.fullCharacteristics.groups.flatMap((group) => group.items)
    assert.ok(!card.fullCharacteristics.groups.some((group) => group.id === 'dangerous-goods'))
    assert.ok(!rows.some((row) => row.configId === 'hydraulicLift'))
    assert.equal(
      rows.find((row) => row.configId === 'openingRear').value,
      'Неоткрывающееся / Открывающееся',
    )
    assert.equal(rows.find((row) => row.configId === 'neckCount').value, '1')
    assert.equal(
      rows.find((row) => row.label === 'Вместимость цистерны').value,
      `${card.volume} м³`,
    )
    assert.equal(rows.find((row) => row.label === 'Цвет цистерны').value, 'Оранжевая эмаль')
    for (const openingRear of ['Отсутствует', 'Имеется']) {
      assert.equal(
        oilGatheringModel({
          prefix: 'МВ',
          volume: String(card.volume),
          openingRear,
          hydraulicLift: 'Имеется',
        }),
        `МВ-${card.volume}${openingRear === 'Имеется' ? '-ОД' : ''}`,
      )
    }
    assert.ok(
      readFileSync(new URL(`../public${card.fullCharacteristics.documentHref}`, import.meta.url))
        .length > 0,
    )
  }
})
