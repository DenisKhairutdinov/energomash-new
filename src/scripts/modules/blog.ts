const ACTIVE = 'is-active'
const PARAMETER = 'rubric'
const TYPE_PARAMETER = 'type'
const SORT_PARAMETER = 'sort'
const ALL = 'all'

const plural = (n: number, one: string, few: string, many: string): string => {
  const last = n % 10
  const tail = n % 100

  if (last === 1 && tail !== 11) {
    return one
  }

  return last >= 2 && last <= 4 && (tail < 12 || tail > 14) ? few : many
}

/**
 * Панель блога: рубрики (`?rubric=…`) и тип материала (`?type=article|video|photo`) работают вместе.
 * Выбор держится в адресе, поэтому ссылки из меню и со страниц статей открывают нужную рубрику.
 * У каждой кнопки число материалов с учётом второго фильтра; над лентой строка «Показано» и кнопка «Сбросить».
 * Без скрипта виден весь список.
 */
export const initBlog = (): void => {
  const root = document.querySelector<HTMLElement>('[data-blog]')
  const rubricChips = [
    ...(root?.querySelectorAll<HTMLButtonElement>('[data-rubric].bl__chip') ?? []),
  ]
  const typeChips = [...(root?.querySelectorAll<HTMLButtonElement>('[data-type].bl__chip') ?? [])]
  const items = [...(root?.querySelectorAll<HTMLElement>('[data-blog-list] > li') ?? [])]
  const bento = [...(root?.querySelectorAll<HTMLElement>('[data-blog-bento]') ?? [])]
  const status = root?.querySelector<HTMLElement>('[data-blog-count]') ?? null
  const reset = root?.querySelector<HTMLButtonElement>('[data-blog-reset]') ?? null
  const listCaption = root?.querySelector<HTMLElement>('[data-blog-list-cap]') ?? null

  if (!root || rubricChips.length === 0) {
    return
  }

  const sortChips = [...root.querySelectorAll<HTMLButtonElement>('[data-sort]')]
  const sortGroup = root.querySelector<HTMLElement>('[data-sort-group]')
  const list = root.querySelector<HTMLElement>('[data-blog-list]')
  const originalOrder = [...items]
  let rubric = ALL
  let type = ALL
  let sort = 'new'

  // Порядок списка по дате: сначала новые (как в разметке) или сначала старые; одинаковые даты остаются в прежнем порядке
  const applySort = (): void => {
    if (!list) {
      return
    }

    const ordered =
      sort === 'old'
        ? [...originalOrder].toSorted((a, b) =>
            (a.dataset['date'] ?? '').localeCompare(b.dataset['date'] ?? ''),
          )
        : originalOrder

    list.append(...ordered)

    for (const chip of sortChips) {
      chip.classList.toggle(ACTIVE, chip.dataset['sort'] === sort)
    }

    if (sortGroup) {
      sortGroup.dataset['sortValue'] = sort
    }

    const note = listCaption?.querySelector('span')

    if (note) {
      note.textContent = sort === 'old' ? 'По дате, старые сверху' : 'По дате, новые сверху'
    }
  }

  const matches = (item: HTMLElement, wantRubric: string, wantType: string): boolean =>
    (wantRubric === ALL || item.dataset['rubric'] === wantRubric) &&
    (wantType === ALL || item.dataset['type'] === wantType)

  const setCount = (chip: HTMLElement, value: number): void => {
    const counter = chip.querySelector('.bl__chip-n')

    if (counter) {
      counter.textContent = String(value)
    }
  }

  const apply = (): void => {
    // Подборка сверху (статья и видео) показывается без фильтров; тогда те же записи не повторяются в списке ниже
    const filtered = rubric !== ALL || type !== ALL
    let shown = 0

    for (const section of bento) {
      section.hidden = filtered
    }

    for (const item of items) {
      const inBento = item.hasAttribute('data-bento') && bento.length > 0
      const isVisible = matches(item, rubric, type)

      item.hidden = !isVisible || (inBento && !filtered)

      if (isVisible) {
        shown += 1
      }
    }

    for (const chip of rubricChips) {
      const own = chip.dataset['rubric'] ?? ALL

      chip.classList.toggle(ACTIVE, own === rubric)
      setCount(chip, items.filter((item) => matches(item, own, type)).length)
    }

    for (const chip of typeChips) {
      const own = chip.dataset['type'] ?? ALL

      chip.classList.toggle(ACTIVE, own === type)
      setCount(chip, items.filter((item) => matches(item, rubric, own)).length)
    }

    if (status) {
      status.textContent = filtered
        ? `Показано ${String(shown)} из ${String(items.length)}`
        : `${String(items.length)} ${plural(items.length, 'материал', 'материала', 'материалов')}`
    }

    if (reset) {
      reset.hidden = !filtered
    }

    if (listCaption) {
      const title = listCaption.querySelector('strong')

      if (title) {
        title.textContent = filtered ? 'Найдено' : 'Все материалы'
      }
    }
  }

  const remember = (): void => {
    const url = new URL(location.href)

    for (const [name, value] of [
      [PARAMETER, rubric],
      [TYPE_PARAMETER, type],
      [SORT_PARAMETER, sort === 'new' ? ALL : sort],
    ] as const) {
      if (value === ALL) {
        url.searchParams.delete(name)
      } else {
        url.searchParams.set(name, value)
      }
    }

    history.replaceState(null, '', url)
  }

  const knownRubrics = new Set(rubricChips.map((chip) => chip.dataset['rubric'] ?? ''))
  const knownTypes = new Set(typeChips.map((chip) => chip.dataset['type'] ?? ''))
  const params = new URLSearchParams(location.search)
  const fromRubric = params.get(PARAMETER) ?? ALL
  const fromType = params.get(TYPE_PARAMETER) ?? ALL

  rubric = knownRubrics.has(fromRubric) ? fromRubric : ALL
  type = knownTypes.has(fromType) ? fromType : ALL
  sort = params.get(SORT_PARAMETER) === 'old' ? 'old' : 'new'
  applySort()
  apply()

  // Смена списка по клику: он на миг гаснет и появляется уже в новом виде (при «уменьшить движение» сразу)
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let swapTimer = 0

  const swap = (change: () => void): void => {
    if (!list || calm.matches) {
      change()
      remember()

      return
    }

    window.clearTimeout(swapTimer)
    list.classList.add('is-swapping')
    swapTimer = window.setTimeout(() => {
      change()
      remember()
      list.classList.remove('is-swapping')
    }, 150)
  }

  for (const chip of sortChips) {
    chip.addEventListener('click', () => {
      const next = chip.dataset['sort'] === 'old' ? 'old' : 'new'

      if (next === sort) {
        return
      }

      sort = next
      // Подсветка переключателя двигается сразу, список меняется следом
      if (sortGroup) {
        sortGroup.dataset['sortValue'] = sort
      }

      swap(applySort)
    })
  }

  for (const chip of rubricChips) {
    chip.addEventListener('click', () => {
      rubric = chip.dataset['rubric'] ?? ALL
      swap(apply)
    })
  }

  for (const chip of typeChips) {
    chip.addEventListener('click', () => {
      type = chip.dataset['type'] ?? ALL
      swap(apply)
    })
  }

  reset?.addEventListener('click', () => {
    rubric = ALL
    type = ALL
    sort = 'new'
    swap(() => {
      applySort()
      apply()
    })
  })
}
