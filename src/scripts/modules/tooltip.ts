/**
 * Подсказки-карточки на всех внутренних страницах (контейнер `.ip`): у ссылок на другие страницы и у нормативных терминов.
 * При наведении, фокусе или тапе на ссылку рядом всплывает карточка: заголовок и краткое описание страницы,
 * на которую она ведёт, и кнопка перехода. Описание берётся из самой целевой страницы (meta description и h1),
 * поэтому тексты нигде не дублируются и не расходятся с сайтом. Если описание не получено, карточка не показывается.
 */
import { GLOSSARY } from './glossary'

// Ссылки внутри текста (абзацы, пункты списков, подписи плиток); плитки-ссылки, навигация и кнопки подсказок не получают
const LINK_SELECTOR = '.ip :is(p, li) a[href]'
const SKIP_SELECTOR =
  '.ip__jump, .prose-nav, [data-modal-open], a.ip__tile, .bl__card, .blx__all-card, .button, .ip__faq summary'
// Сколько описаний страниц подгружать заранее (остальные грузятся при первом наведении)
const WARM_LIMIT = 12
// Термины, которые размечаются автоматически: первое упоминание каждого на странице. Порядок важен: длинные раньше коротких
const TERM_PATTERNS: readonly (readonly [string, RegExp])[] = [
  ['unr89', /Правил[а-яё]*\s+(?:ЕЭК\s+)?ООН\s+№\s?89/u],
  ['adr925', /ДОПОГ\s+п\.\s?9\.2\.5/u],
  ['trts018', /ТР\s?ТС\s?018\/2011/u],
  ['trts032', /ТР\s?ТС\s?032\/2013/u],
  ['grsi', /ГРСИ/u],
  ['adr', /ДОПОГ/u],
  ['ottc', /ОТТС/u],
  ['era', /ЭРА-ГЛОНАСС/u],
]
// Где термины не размечаем: ссылки, заголовки, кнопки, вопросы, навигация, уже размеченные места
const TERM_SKIP =
  'a, h1, h2, h3, h4, button, summary, script, style, .term, .ip__jump, .callout__title, .tip'
const GAP = 10
const EDGE = 8
const HIDE_DELAY = 220

interface Preview {
  title: string
  text: string
}

const cache = new Map<string, Promise<Preview | null>>()
// Уже загруженные описания: из них подсказка показывается сразу, без ожидания промиса
const ready = new Map<string, Preview | null>()

const loadPreview = (url: string): Promise<Preview | null> => {
  const cached = cache.get(url)

  if (cached) {
    return cached
  }

  const request = fetch(url)
    .then((response) => (response.ok ? response.text() : ''))
    .then((html) => {
      if (!html) {
        return null
      }

      const doc = new DOMParser().parseFromString(html, 'text/html')
      const text = doc.querySelector('meta[name="description"]')?.getAttribute('content')?.trim()
      const heading = doc.querySelector('h1')?.textContent.replaceAll(/\s+/g, ' ').trim()
      const title = heading ?? doc.title.trim()

      return text && title ? { title, text } : null
    })
    .catch(() => null)
    .then((preview) => {
      ready.set(url, preview)

      return preview
    })

  cache.set(url, request)

  return request
}

const isPreviewLink = (link: HTMLAnchorElement): boolean => {
  if (link.closest(SKIP_SELECTOR) || link.origin !== location.origin) {
    return false
  }

  return link.pathname.endsWith('.html') && link.pathname !== location.pathname
}

/** Оборачивает первое упоминание каждого термина на странице в `<span class="term" data-term="…">`. */
const markTerms = (scope: Element): void => {
  const used = new Set(
    // Термины в плитках-перечнях (названия документов) размечены вручную и не занимают «первое упоминание» в тексте
    [...scope.querySelectorAll<HTMLElement>('[data-term]')]
      .filter((element) => !element.closest('.ip__tile'))
      .map((element) => element.dataset['term']),
  )
  const nodes: Text[] = []
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text && node.parentElement && !node.parentElement.closest(TERM_SKIP)) {
      nodes.push(node)
    }
  }

  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]

    if (!node) {
      continue
    }

    for (const [id, pattern] of TERM_PATTERNS) {
      if (used.has(id)) {
        continue
      }

      const match = pattern.exec(node.data)

      if (!match) {
        continue
      }

      // ДОПОГ с «п. 9.2.5» уже занят отдельным термином: общий ДОПОГ там не размечаем
      if (id === 'adr' && /^\s+п\.\s?9/u.test(node.data.slice(match.index + match[0].length))) {
        continue
      }

      const term = document.createElement('span')
      const rest = node.splitText(match.index)
      const after = rest.splitText(match[0].length)

      term.className = 'term'
      term.dataset['term'] = id
      rest.replaceWith(term)
      term.append(rest)
      used.add(id)
      nodes.splice(index + 1, 0, after)
      break
    }
  }
}

export function initTooltips(): void {
  const scope = document.querySelector('.ip')

  if (scope) {
    markTerms(scope)
  }

  // Ссылки на другие страницы и пояснения терминов (data-term): на всех внутренних страницах
  const links = scope
    ? [...document.querySelectorAll<HTMLAnchorElement>(LINK_SELECTOR)].filter(isPreviewLink)
    : []
  const terms = [...document.querySelectorAll<HTMLElement>('[data-term]')].filter(
    (element) => GLOSSARY[element.dataset['term'] ?? ''] !== undefined,
  )

  if (links.length === 0 && terms.length === 0) {
    return
  }

  const card = document.createElement('div')
  const title = document.createElement('p')
  const text = document.createElement('p')
  const go = document.createElement('a')
  const picture = document.createElement('img')

  card.className = 'tip'
  card.id = 'tip'
  card.role = 'tooltip'
  title.className = 'tip__title'
  text.className = 'tip__text'
  go.className = 'tip__go'
  go.textContent = 'Перейти'
  picture.className = 'tip__image'
  picture.hidden = true
  picture.decoding = 'async'
  card.append(picture, title, text, go)
  document.body.append(card)

  // Описания страниц подгружаются заранее, в простое браузера: к первому наведению подсказка уже готова
  const warm = (): void => {
    for (const url of [...new Set(links.map((link) => link.origin + link.pathname))].slice(
      0,
      WARM_LIMIT,
    )) {
      void loadPreview(url)
    }
  }

  window.setTimeout(warm, 600)

  let current: HTMLElement | null = null
  // Что открывается прямо сейчас (описание страницы ещё может подгружаться): защита от гонок при быстром движении мыши
  let pending: HTMLElement | null = null
  let hideTimer = 0
  let scrollTimer = 0
  let pointer: { x: number; y: number } | null = null

  const place = (link: HTMLElement): void => {
    const rect = link.getBoundingClientRect()
    const width = card.offsetWidth
    const height = card.offsetHeight
    const left = Math.min(
      Math.max(rect.left + rect.width / 2 - width / 2, EDGE),
      window.innerWidth - width - EDGE,
    )
    const below = rect.bottom + GAP
    const top = below + height > window.innerHeight - EDGE ? rect.top - height - GAP : below

    card.style.left = `${String(Math.round(left))}px`
    card.style.top = `${String(Math.round(Math.max(top, EDGE)))}px`
  }

  const hide = (): void => {
    window.clearTimeout(hideTimer)
    pending = null
    current?.removeAttribute('aria-describedby')
    current = null
    delete card.dataset['open']
  }

  const scheduleHide = (): void => {
    window.clearTimeout(hideTimer)
    hideTimer = window.setTimeout(hide, HIDE_DELAY)
  }

  const open = (
    element: HTMLElement,
    title_: string,
    text_: string,
    href: string,
    hideGo: boolean,
    image = '',
  ): void => {
    current?.removeAttribute('aria-describedby')
    current = element
    element.setAttribute('aria-describedby', card.id)
    // С картинкой карточка показывает только её (название идёт в alt), без заголовка и текста
    picture.hidden = image === ''
    picture.src = image
    picture.alt = image === '' ? '' : title_
    title.hidden = image !== ''
    text.hidden = image !== ''
    title.textContent = title_
    text.textContent = text_
    go.href = href
    go.hidden = hideGo
    place(element)
    card.dataset['open'] = ''
  }

  const show = async (link: HTMLAnchorElement): Promise<void> => {
    window.clearTimeout(hideTimer)

    if (current === link || pending === link) {
      return
    }

    pending = link
    const key = link.origin + link.pathname
    const known = ready.get(key)
    // Описание уже есть: показываем в тот же момент (await не выполняется); иначе ждём загрузку
    const preview = known === undefined && !ready.has(key) ? await loadPreview(key) : known

    if (!preview || pending !== link) {
      return
    }

    pending = null
    open(link, preview.title, preview.text, link.href, false)
  }

  // Пояснение термина: описание берётся из glossary.ts, кнопка «Перейти» ведёт на страницу нашего сайта
  const showTerm = (element: HTMLElement): void => {
    window.clearTimeout(hideTimer)

    const term = GLOSSARY[element.dataset['term'] ?? '']

    if (current === element || !term) {
      return
    }

    pending = null
    // Кнопка ведёт на страницу нашего сайта; если это и есть текущая страница, кнопки нет
    open(
      element,
      term.title,
      term.text,
      term.href,
      term.href === '' || new URL(term.href, location.href).pathname === location.pathname,
      term.image,
    )
  }

  const activate = (element: HTMLElement): void => {
    if (element instanceof HTMLAnchorElement && !element.hasAttribute('data-term')) {
      void show(element)
    } else {
      showTerm(element)
    }
  }

  // Что сейчас под курсором: слово или ссылка с подсказкой, сама карточка или ничего
  const evaluate = (): void => {
    if (!pointer) {
      return
    }

    const under = document.elementFromPoint(pointer.x, pointer.y)

    if (under && card.contains(under)) {
      window.clearTimeout(hideTimer)

      return
    }

    const target = under?.closest<HTMLElement>('[data-tip-target]') ?? null

    if (target) {
      activate(target)
    } else if (current || pending) {
      scheduleHide()
    }
  }

  const canHover = window.matchMedia('(hover: hover)')

  for (const element of [...links, ...terms]) {
    element.dataset['tipTarget'] = ''
  }

  // Одним обработчиком на всю страницу: срабатывает и на мелкое движение мыши, и когда слово «приехало» под курсор при прокрутке
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') {
      pointer = { x: event.clientX, y: event.clientY }
      evaluate()
    }
  })
  document.documentElement.addEventListener('pointerleave', () => {
    pointer = null
    scheduleHide()
  })

  for (const link of links) {
    link.addEventListener('focus', () => {
      void show(link)
    })
    link.addEventListener('blur', scheduleHide)
    // На сенсорном экране первый тап открывает карточку, переход по кнопке в ней или по второму тапу
    link.addEventListener('click', (event) => {
      if (!canHover.matches && current !== link) {
        event.preventDefault()
        void show(link)
      }
    })
  }

  for (const term of terms) {
    term.tabIndex = 0
    term.addEventListener('focus', () => {
      showTerm(term)
    })
    term.addEventListener('blur', scheduleHide)
    // На сенсорном экране тап по термину открывает и закрывает карточку
    term.addEventListener('click', () => {
      if (!canHover.matches) {
        if (current === term) {
          hide()
        } else {
          showTerm(term)
        }
      }
    })
  }

  card.addEventListener('pointerenter', () => {
    window.clearTimeout(hideTimer)
  })
  card.addEventListener('pointerleave', scheduleHide)
  // При прокрутке карточка едет за словом, а не закрывается; после остановки заново проверяем, что под курсором
  window.addEventListener(
    'scroll',
    () => {
      if (current) {
        place(current)
      }

      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(evaluate, 100)
    },
    { passive: true },
  )
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hide()
    }
  })
  document.addEventListener('pointerdown', (event) => {
    if (
      event.target instanceof Node &&
      !card.contains(event.target) &&
      !current?.contains(event.target)
    ) {
      hide()
    }
  })
}
