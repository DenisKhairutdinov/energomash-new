import { semitrailerModel } from './semitrailer-model'

import { refuelerModel } from './refueler-model'
import { isSearchMatch, parseQuery } from './search-match'
import { oilGatheringModel } from './oil-gathering-model'

export const initNewCatalog = (): void => {
  const root = document.querySelector<HTMLElement>('[data-new-catalog]')
  const form = root?.querySelector<HTMLElement>('[data-new-filter]')
  if (!root || !form) return
  const cards = [...root.querySelectorAll<HTMLElement>('[data-new-card]')]
  const searchItems = new Map(
    cards.map((card) => [card, { model: card.dataset['searchText'] ?? '', code: null }]),
  )
  // Размер скрываемых деталей меняется только при загрузке и изменении ширины.
  // При наведении двигаем готовый слой, не анимируем раскладку карточки.
  const detailsObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const card = entry.target.closest<HTMLElement>('[data-new-card]')
      const height = entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height
      const value = `${String(height)}px`
      if (card && height > 0 && card.style.getPropertyValue('--new-card-details-height') !== value)
        card.style.setProperty('--new-card-details-height', value)
    }
  })
  for (const card of cards) {
    const details = card.querySelector<HTMLElement>('.new-catalog__card-reveal')
    if (details) detailsObserver.observe(details)
  }
  const sidebar = root.querySelector<HTMLElement>('[data-new-sidebar]')
  const sidebarToggle = root.querySelector<HTMLButtonElement>('[data-new-sidebar-toggle]')
  let hintTimer: number | undefined
  let hintDismissed = false
  const dismissFilterHint = (): void => {
    hintDismissed = true
    window.clearTimeout(hintTimer)
    sidebar?.classList.remove('has-filter-hint')
  }
  const hintKey = 'energomash-catalog-filter-hint-v1'
  let hintSeen = false
  try {
    hintSeen = sessionStorage.getItem(hintKey) === 'seen'
  } catch {
    // Подсказка работает и без доступа к хранилищу.
  }
  if (!hintSeen) {
    hintTimer = window.setTimeout(() => {
      if (hintDismissed || !sidebar || !sidebarToggle) return
      sidebar.classList.add('has-filter-hint')
      try {
        sessionStorage.setItem(hintKey, 'seen')
      } catch {
        // Не мешаем работе фильтра, если хранилище недоступно.
      }
      hintTimer = window.setTimeout(dismissFilterHint, 6000)
    }, 600)
  }
  window.addEventListener('pagehide', dismissFilterHint, { once: true })
  const inputs = [...form.querySelectorAll<HTMLInputElement>('input')]
  const count = root.querySelector<HTMLElement>('[data-new-count]')
  const reset = root.querySelector<HTMLButtonElement>('[data-new-reset]')
  const empty = root.querySelector<HTMLElement>('[data-new-empty]')
  const title = root.querySelector<HTMLElement>('[data-new-empty-title]')
  const text = root.querySelector<HTMLElement>('[data-new-empty-text]')
  const field = (name: string): HTMLInputElement | undefined =>
    inputs.find((input) => input.name === name)
  const values = (name: string): string[] =>
    inputs.filter((input) => input.name === name && input.checked).map((input) => input.value)
  const type = (): string => values('type')[0] ?? 'semitrailer'
  let lastScrollY = window.scrollY
  const head = root.querySelector<HTMLElement>('.new-catalog__head')
  const updateSidebarPosition = (): void => {
    if (!sidebar || !head) return
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    // Measure the header's normal height even while it slides out on scroll.
    const header = document.querySelector<HTMLElement>('.header')
    const headerBottom = header ? header.offsetTop + header.offsetHeight : 5 * rem
    const top = Math.max(
      headerBottom + rem,
      head.getBoundingClientRect().bottom + window.scrollY + rem,
    )
    sidebar.style.setProperty('--new-filter-top', `${String(top)}px`)
  }
  const setSidebarOpen = (open: boolean): void => {
    if (!sidebar || !sidebarToggle) return
    if (open) dismissFilterHint()
    if (!open) {
      if (form.contains(document.activeElement)) sidebarToggle.focus({ preventScroll: true })
    }
    sidebar.classList.toggle('is-open', open)
    sidebarToggle.setAttribute('aria-expanded', String(open))
    form.inert = !open
  }
  sidebarToggle?.addEventListener('click', () => {
    setSidebarOpen(sidebarToggle.getAttribute('aria-expanded') !== 'true')
  })
  sidebar?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      dismissFilterHint()
      setSidebarOpen(false)
      sidebarToggle?.focus({ preventScroll: true })
    }
  })
  window.addEventListener(
    'scroll',
    () => {
      if (Math.abs(window.scrollY - lastScrollY) >= 2) {
        lastScrollY = window.scrollY
        dismissFilterHint()
        if (sidebar?.classList.contains('is-open')) setSidebarOpen(false)
      }
    },
    { passive: true },
  )
  window.addEventListener('resize', updateSidebarPosition)
  new ResizeObserver(updateSidebarPosition).observe(head ?? root)
  updateSidebarPosition()
  const typeCards = (): HTMLElement[] => cards.filter((card) => card.dataset['type'] === type())
  const allowedPurposes = (): string[] => [
    ...new Set(typeCards().map((card) => card.dataset['purpose'] ?? '')),
  ]
  const volumeLimits = (): [number, number] => {
    const volumes = typeCards().map((card) => Number(card.dataset['volume']))
    return [Math.min(...volumes), Math.max(...volumes)]
  }
  const matches = (card: HTMLElement, ignoreSections = false): boolean => {
    const purposes = values('purpose'),
      sections = values('sections')
    const from = field('volume-from')?.value ?? '',
      to = field('volume-to')?.value ?? ''
    const volume = Number(card.dataset['volume'])
    const tokens = parseQuery(field('q')?.value ?? '')
    const searching = tokens.length > 0
    const searchItem = searchItems.get(card)
    return (
      (searching || card.dataset['type'] === type()) &&
      (!tokens.length || (searchItem !== undefined && isSearchMatch(searchItem, tokens))) &&
      (field('in-stock')?.value !== '1' || card.dataset['inStock'] === '1') &&
      (!purposes.length || purposes.includes(card.dataset['purpose'] ?? '')) &&
      (ignoreSections || !sections.length || sections.includes(card.dataset['sections'] ?? '')) &&
      (!from || volume >= Number(from)) &&
      (!to || volume <= Number(to))
    )
  }
  const render = (saveUrl = true): void => {
    syncFilterTabs(form)
    for (const label of form.querySelectorAll<HTMLElement>('[data-new-purpose]')) {
      label.hidden = !allowedPurposes().includes(label.dataset['newPurpose'] ?? '')
      const input = label.querySelector<HTMLInputElement>('input')
      if (label.hidden && input) input.checked = false
    }
    const [minVolume, maxVolume] = volumeLimits()
    const from = field('volume-from'),
      to = field('volume-to')
    if (from) from.placeholder = String(minVolume)
    if (to) to.placeholder = String(maxVolume)
    const selectedPurposes = values('purpose')
    const sectionCards = typeCards().filter(
      (card) =>
        !selectedPurposes.length || selectedPurposes.includes(card.dataset['purpose'] ?? ''),
    )
    const sectionsBlock = form.querySelector<HTMLElement>('.new-catalog__sections')
    if (sectionsBlock) sectionsBlock.hidden = !sectionCards.some((card) => card.dataset['sections'])
    for (const input of inputs.filter((input) => input.name === 'sections')) {
      if (!sectionCards.some((card) => card.dataset['sections'] === input.value))
        input.checked = false
    }
    let found = 0
    for (const card of cards) {
      card.hidden = !matches(card)
      if (!card.hidden) found++
    }
    for (const input of inputs.filter((input) => input.name === 'sections')) {
      input.disabled =
        !input.checked &&
        !cards.some((card) => matches(card, true) && card.dataset['sections'] === input.value)
    }
    const word =
      found % 10 === 1 && found % 100 !== 11
        ? 'модель'
        : found % 10 >= 2 && found % 10 <= 4 && (found % 100 < 12 || found % 100 > 14)
          ? 'модели'
          : 'моделей'
    if (count) count.textContent = `${String(found)} ${word}`
    if (empty) empty.hidden = found > 0
    const pending = !cards.some((card) => card.dataset['type'] === type())
    if (title)
      title.textContent = pending
        ? 'Модели этого раздела скоро появятся'
        : 'Моделей с такими параметрами нет'
    if (text) text.textContent = 'Измените условия или сбросьте фильтры.'
    if (reset)
      reset.disabled =
        type() === 'semitrailer' &&
        !inputs.some((input) =>
          input.name === 'purpose' || input.type === 'checkbox'
            ? input.checked
            : ['text', 'search', 'hidden'].includes(input.type) && !!input.value,
        )
    if (saveUrl) {
      const url = new URL(location.href)
      for (const name of [
        'type',
        'purpose',
        'sections',
        'volume-from',
        'volume-to',
        'volume',
        'q',
        'in-stock',
      ])
        url.searchParams.delete(name)
      if (type() !== 'semitrailer') url.searchParams.set('type', type())
      const query = field('q')?.value.trim()
      if (query) url.searchParams.set('q', query)
      if (field('in-stock')?.value === '1') url.searchParams.set('in-stock', '1')
      for (const name of ['purpose', 'sections'])
        if (values(name).length) url.searchParams.set(name, values(name).join(','))
      for (const name of ['volume-from', 'volume-to']) {
        const value = field(name)?.value
        if (value) url.searchParams.set(name, value)
      }
      history.replaceState(null, '', url)
    }
  }
  form.addEventListener('input', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === 'text') {
      event.target.value = event.target.value.replace(/\D/g, '').slice(0, 3)
    }
    render()
  })
  form.addEventListener('change', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'type') {
      const query = field('q')
      if (query) query.value = ''
    }
    const [minVolume, maxVolume] = volumeLimits()
    for (const input of inputs.filter((input) => input.type === 'text'))
      if (input.value)
        input.value = String(Math.min(maxVolume, Math.max(minVolume, Number(input.value))))
    const from = field('volume-from'),
      to = field('volume-to')
    if (from?.value && to?.value && Number(from.value) > Number(to.value))
      [from.value, to.value] = [to.value, from.value]
    render()
  })
  const resetFilters = (): void => {
    for (const input of inputs) {
      input.checked = input.defaultChecked
      if (['text', 'search', 'hidden'].includes(input.type)) input.value = ''
      input.disabled = false
    }
    render()
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-new-reset]')) {
    button.addEventListener('click', resetFilters)
  }
  const readUrl = (): void => {
    const params = new URLSearchParams(location.search)
    for (const input of inputs) {
      if (input.name === 'type')
        input.checked =
          input.value === (params.get('type') === 'chassis' ? 'chassis' : 'semitrailer')
      else if (input.name === 'purpose')
        input.checked = input.value === params.get('purpose')?.split(',')[0]
      else if (input.name === 'q') input.value = params.get('q') ?? ''
      else if (input.name === 'in-stock') input.value = params.get('in-stock') === '1' ? '1' : ''
      else if (input.type === 'checkbox')
        input.checked = (params.get(input.name)?.split(',') ?? []).includes(input.value)
      else
        input.value = (params.get(input.name) ?? params.get('volume') ?? '')
          .replace(/\D/g, '')
          .slice(0, 3)
    }
    render(false)
  }
  window.addEventListener('popstate', readUrl)
  setSidebarOpen(false)
  readUrl()
}

const syncFilterTabs = (root: HTMLElement): void => {
  for (const tabs of root.querySelectorAll<HTMLElement>('.new-product__config-options--switch')) {
    const radios = [...tabs.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    if (radios.length)
      tabs.style.setProperty(
        '--switch-index',
        String(
          Math.max(
            0,
            radios.findIndex((input) => input.checked),
          ),
        ),
      )
  }
}

const initProductGallery = (product: HTMLElement): void => {
  const gallery = product.querySelector<HTMLElement>('[data-product-gallery]')
  const main = gallery?.querySelector<HTMLImageElement>('[data-gallery-photo]')
  if (!gallery || !main) return
  const thumbs = [...gallery.querySelectorAll<HTMLButtonElement>('[data-gallery-thumb]')]
  if (thumbs.length < 2) return
  const prevButton = gallery.querySelector<HTMLButtonElement>('[data-product-gallery-prev]')
  const nextButton = gallery.querySelector<HTMLButtonElement>('[data-product-gallery-next]')
  const status = gallery.querySelector<HTMLElement>('[data-product-gallery-status]')
  const label = main.alt
  let activeIndex = 0
  const select = (requestedIndex: number): void => {
    const index = (requestedIndex + thumbs.length) % thumbs.length
    const button = thumbs[index]
    const photo = button?.querySelector<HTMLImageElement>('img')
    if (!button || !photo) return
    // Replace responsive candidates as well as src when selecting another photo.
    main.srcset = button.dataset['gallerySrcset'] ?? ''
    main.sizes = button.dataset['gallerySizes'] ?? ''
    main.src = button.dataset['gallerySrc'] ?? photo.src
    main.alt = `${label} — фото ${String(index + 1)}`
    activeIndex = index
    if (status) status.textContent = `Фото ${String(index + 1)} из ${String(thumbs.length)}`
    for (const thumb of thumbs) {
      const active = thumb === button
      thumb.classList.toggle('is-active', active)
      thumb.setAttribute('aria-pressed', String(active))
    }
  }
  if (prevButton && nextButton) {
    prevButton.addEventListener('click', () => {
      select(activeIndex - 1)
    })
    nextButton.addEventListener('click', () => {
      select(activeIndex + 1)
    })
    prevButton.hidden = false
    nextButton.hidden = false
  }
  for (const [index, button] of thumbs.entries()) {
    button.addEventListener('click', (event) => {
      event.preventDefault()
      select(index)
    })
    button.addEventListener('keydown', (event) => {
      let next: number
      switch (event.key) {
        case ' ':
          next = index
          break
        case 'ArrowRight':
          next = (index + 1) % thumbs.length
          break
        case 'ArrowLeft':
          next = (index + thumbs.length - 1) % thumbs.length
          break
        case 'Home':
          next = 0
          break
        case 'End':
          next = thumbs.length - 1
          break
        default:
          return
      }
      event.preventDefault()
      select(next)
      thumbs[next]?.focus()
    })
  }
}

export const initNewProduct = (): void => {
  const products = [...document.querySelectorAll<HTMLElement>('[data-new-product]')]
  if (!products.length) return
  const id =
    document.querySelector<HTMLElement>('[data-new-product-id]')?.dataset['newProductId'] ??
    new URLSearchParams(location.search).get('id')
  const active = products.find((product) => product.dataset['newProduct'] === id)
  for (const product of products) product.hidden = product !== active
  const missing = document.querySelector<HTMLElement>('[data-new-product-missing]')
  if (missing) missing.hidden = !!active
  if (!active) return
  document.title = `${active.querySelector('h1')?.textContent ?? 'Модель'} — Энергомаш`
  const product = active
  initProductGallery(product)
  const config = product.querySelector<HTMLFormElement>('[data-product-config]')
  if (!config) return
  const updateConfiguration = (event?: Event): void => {
    if (config.dataset['modelPrefix'] === 'АКН') {
      const lift =
        config.querySelector<HTMLInputElement>('input[name="hydraulicLift"]:checked')?.value ===
        'Имеется'
      for (const input of config.querySelectorAll<HTMLInputElement>('input[name="openingRear"]')) {
        if (lift) input.checked = input.value === 'Имеется'
        input.disabled = lift && input.value === 'Отсутствует'
      }
    }
    if (['АЦН', 'АЦВ'].includes(config.dataset['modelPrefix'] ?? '')) {
      const changed = event?.target
      if (changed instanceof HTMLInputElement && changed.name === 'drive') {
        const insulation =
          changed.value === 'Гидравлический' ? 'Пенополиуретан 100 мм' : 'Отсутствует'
        for (const input of config.querySelectorAll<HTMLInputElement>('input[name="insulated"]')) {
          input.checked = input.value === insulation
        }
      }
      const insulated =
        config.querySelector<HTMLInputElement>('input[name="insulated"]:checked')?.value ===
        'Пенополиуретан 100 мм'
      const drive = insulated ? 'Гидравлический' : 'Карданный'
      for (const input of config.querySelectorAll<HTMLInputElement>('input[name="drive"]')) {
        input.checked = input.value === drive
      }
    }
    syncFilterTabs(config)
    const selected = new Map<string, string>()
    const lines = [...config.querySelectorAll<HTMLInputElement>('[data-config-fixed]')].map(
      (input) => `${input.dataset['configLabel'] ?? 'Параметр'}: ${input.value}`,
    )
    for (const group of config.querySelectorAll<HTMLElement>('[data-config-group]')) {
      const value =
        group.dataset['configValue'] ??
        group.querySelector<HTMLInputElement>('input:checked')?.value ??
        'Уточнить с менеджером'
      selected.set(group.dataset['configId'] ?? '', value)
      lines.push(`${group.dataset['configLabel'] ?? 'Параметр'}: ${value}`)
    }
    const specificationVariant =
      selected.get('insulated') === 'Пенополиуретан 100 мм' ? 'insulated' : 'standard'
    if (config.dataset['modelPrefix'] === 'АКН') {
      for (const cell of product.querySelectorAll<HTMLElement>('[data-config-spec-id]')) {
        const id = cell.dataset['configSpecId'] ?? ''
        const value = selected.get(id)
        if (value)
          cell.textContent =
            id === 'openingRear'
              ? value === 'Имеется'
                ? 'Открывающееся'
                : 'Неоткрывающееся'
              : value
      }
    }
    for (const table of product.querySelectorAll<HTMLElement>('[data-specification-variant]')) {
      table.hidden = table.dataset['specificationVariant'] !== specificationVariant
    }
    const model =
      oilGatheringModel({
        prefix: config.dataset['modelPrefix'] ?? '',
        volume: config.dataset['modelVolume'] ?? '',
        openingRear: selected.get('openingRear') ?? '',
        hydraulicLift: selected.get('hydraulicLift') ?? '',
      }) ??
      (['АЦН', 'АЦВ'].includes(config.dataset['modelPrefix'] ?? '')
        ? `${config.dataset['modelPrefix'] ?? ''}-${config.dataset['modelVolume'] ?? ''}${selected.get('insulated') === 'Пенополиуретан 100 мм' ? 'Т' : ''}`
        : undefined) ??
      refuelerModel({
        prefix: config.dataset['modelPrefix'] ?? '',
        volume: config.dataset['modelVolume'] ?? '',
        sections: config.dataset['modelSections'] ?? '',
        uvtLocation: selected.get('uvtLocation') ?? '',
      }) ??
      semitrailerModel({
        prefix: config.dataset['modelPrefix'] ?? '',
        volume: config.dataset['modelVolume'] ?? '',
        sections: config.dataset['modelSections'] ?? '',
        suspension: selected.get('suspension') ?? '',
        axleCount: selected.get('axleCount') ?? '',
        axle: selected.get('axles') ?? selected.get('axle') ?? '',
        ssuHeight: selected.get('ssuHeight') ?? '',
        shape: selected.get('crossSection') ?? selected.get('shape') ?? '',
        insulated: selected.get('insulated') ?? '',
        openingRear: selected.get('openingRear') ?? '',
      })
    if (model) {
      if (['АКН', 'ППЦВ'].includes(config.dataset['modelPrefix'] ?? '')) {
        for (const label of product.querySelectorAll<HTMLElement>('.product-specifications__model'))
          label.textContent = model
      }
      const heading = product.querySelector<HTMLElement>('.pdp__title')
      if (heading) {
        heading.textContent = model
        heading.classList.add('pdp__title--configured')
      }
      if (!product.hidden) document.title = `${model} — Энергомаш`
      for (const button of product.querySelectorAll<HTMLElement>('[data-modal-open="quote"]')) {
        const label = button.dataset['modalModel']?.split(' — ')[1]
        button.dataset['modalModel'] = label ? `${model} — ${label}` : model
      }
    }
    const options = [
      ...product.querySelectorAll<HTMLInputElement>('[data-config-option]:checked'),
    ].map((input) => input.value)
    if (options.length) lines.push(`Опции: ${options.join('; ')}`)
    for (const button of product.querySelectorAll<HTMLElement>('[data-modal-open="quote"]'))
      button.dataset['modalConfiguration'] = lines.join('\n')
  }
  config.addEventListener('submit', (event) => {
    event.preventDefault()
  })
  config.addEventListener('change', updateConfiguration)
  // Поля сбрасываются после события reset.
  config.addEventListener('reset', () => {
    queueMicrotask(updateConfiguration)
  })
  updateConfiguration()
}
