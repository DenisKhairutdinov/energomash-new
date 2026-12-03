import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { semitrailerModel } from '../src/scripts/modules/semitrailer-model.ts'

const base = {
  prefix: 'ППЦТВ',
  volume: '26',
  sections: '1',
  suspension: 'Пневматическая',
  axleCount: '3',
  axle: 'BPW',
  ssuHeight: '1500 мм',
  shape: 'Чемодан',
  insulated: 'Нет',
}

test('Обозначение комплектации по правилам назначения, подвески и сечения', () => {
  const cases = [
    [{}, 'ППЦТВ-26-П3-BPW-1500'],
    [{ prefix: 'ППЦ', sections: '2', shape: 'Круг' }, 'ППЦ-26/2К-П3-BPW-1500'],
    [{ prefix: 'ППЦ', sections: '3' }, 'ППЦ-26/3-П3-BPW-1500'],
    [{ insulated: '100 мм (ППУ)' }, 'ППЦТВ-26Т-П3-BPW-1500'],
    [{ shape: 'Круглое', insulated: '100 мм (ППУ)' }, 'ППЦТВ-26ТК-П3-BPW-1500'],
    [{ prefix: 'ППЦН', shape: 'Круглое' }, 'ППЦН-26К-П3-BPW-1500'],
    [{ prefix: 'ППЦН', insulated: '100 мм (ППУ)', shape: 'Круглое' }, 'ППЦН-26ТК-П3-BPW-1500'],
    [
      { suspension: 'Рессорная', axleCount: '2', axle: 'PLT', ssuHeight: '1400' },
      'ППЦТВ-26-Р2-PLT-1400',
    ],
    [{ suspension: 'Пневмо' }, 'ППЦТВ-26-П3-BPW-1500'],
  ]
  for (const [changes, expected] of cases)
    assert.equal(semitrailerModel({ ...base, ...changes }), expected)
})

test('Автоцистерны и неполные комплектации не получают выдуманный артикул', () => {
  for (const changes of [
    { prefix: 'ППЦВ' },
    { prefix: 'АЦ' },
    { ssuHeight: '' },
    { axleCount: '' },
    { suspension: '' },
    { axle: '' },
  ])
    assert.equal(semitrailerModel({ ...base, ...changes }), undefined)
})

test('Вакуумные карточки переключают обозначение заднего дна без суффиксов ходовой части', () => {
  const { semitrailerCards } = JSON.parse(
    readFileSync(new URL('../src/data/catalog-cards/semitrailers.json', import.meta.url), 'utf8'),
  )
  const cards = semitrailerCards.categories.find((category) => category.purpose === 'vacuum').cards
  assert.ok(cards.length)
  for (const card of cards) {
    const rear = card.briefCharacteristics.items.find((item) => item.id === 'openingRear')
    assert.deepEqual(rear.values, ['Отсутствует', 'Имеется'])
    for (const openingRear of rear.values) {
      assert.equal(
        semitrailerModel({ ...base, prefix: 'ППЦВ', volume: String(card.volume), openingRear }),
        `ППЦВ-${card.volume}${openingRear === 'Имеется' ? '-ОД' : ''}`,
      )
    }
  }
  assert.equal(
    semitrailerModel({ ...base, prefix: 'ППЦВ', volume: '', openingRear: 'Имеется' }),
    undefined,
  )
})

test('Все текущие невакуумные карточки формируют артикул из начальной комплектации', () => {
  const { semitrailerCards } = JSON.parse(
    readFileSync(new URL('../src/data/catalog-cards/semitrailers.json', import.meta.url), 'utf8'),
  )
  for (const category of semitrailerCards.categories) {
    if (category.purpose === 'vacuum') continue
    for (const card of category.cards) {
      const values = Object.fromEntries(
        card.briefCharacteristics.items.map((item) => [item.id, String(item.values[0])]),
      )
      assert.ok(
        semitrailerModel({
          prefix: category.modelPrefix,
          volume: String(card.volume),
          sections: String(card.sections),
          suspension: values.suspension,
          axleCount: values.axleCount,
          axle: values.axles ?? values.axle,
          ssuHeight: String(card.availableSsuMm[0]),
          shape: values.crossSection ?? values.shape,
          insulated: values.insulated ?? '',
        }),
        card.id,
      )
    }
  }
})

test('Тип сечения и конструкция совпадают в конфигураторе и полных характеристиках', () => {
  const { semitrailerCards } = JSON.parse(
    readFileSync(new URL('../src/data/catalog-cards/semitrailers.json', import.meta.url), 'utf8'),
  )
  const roundOil = ['25/1', '32/1', '36/1', '38/1']

  for (const { purpose, cards } of semitrailerCards.categories) {
    if (purpose === 'vacuum') continue
    for (const card of cards) {
      const { id, designation, volume } = card
      const brief = Object.fromEntries(
        card.briefCharacteristics.items.map(({ id, values }) => [id, values]),
      )
      const full = Object.fromEntries(
        card.fullCharacteristics.groups.flatMap(({ items }) =>
          items.map(({ label, value }) => [label, value]),
        ),
      )
      const expectedShape = ['Чемодан']
      if (purpose === 'oil' && roundOil.includes(designation)) expectedShape.splice(0, 1, 'Круглое')
      if (purpose === 'oil' && designation === '30/1') expectedShape.push('Круглое')
      assert.deepEqual(brief.crossSection ?? brief.shape, expectedShape, id)
      assert.equal(
        full['Сечение цистерны'],
        expectedShape
          .map((shape) =>
            purpose !== 'fuel' && shape === 'Чемодан' ? 'Переменное чемоданной формы' : shape,
          )
          .join(' / '),
        id,
      )
      assert.equal(
        brief.construction.some((value) => value.startsWith('Безрамн')),
        (purpose === 'fuel' && volume >= 28) || (purpose === 'oil' && volume >= 32),
        id,
      )
      assert.equal(full['Особенность конструкции'], brief.construction.join(' / '), id)
      assert.equal(full['Секции'], String(card.sections), id)
      assert.ok(brief.axleCount.length && (brief.axles ?? brief.axle).length, id)
    }
  }
})
