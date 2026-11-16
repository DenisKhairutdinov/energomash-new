/**
 * Чередование заливки плиток по блокам на внутренних страницах: блоки «Вопросы» всегда залиты серым (`data-fill="filled"`),
 * соседние блоки идут через один без заливки и с заливкой (`data-fill="plain"`): чётность считается по расстоянию до ближайшего
 * блока «Вопросы». Если «Вопросов» на странице нет, отсчёт идёт от последнего блока. Сами цвета задаёт `_pages.scss` через `--tile`.
 */
export const initSectionFill = (): void => {
  for (const page of document.querySelectorAll<HTMLElement>('.ip')) {
    // Блок «География поставок» (страница «О компании») стоит в той же череде, хотя заливки плиток у него нет
    const sections = [...page.querySelectorAll<HTMLElement>('.ip__sec, .geography')]

    if (sections.length === 0) {
      continue
    }

    // На время расстановки отключаем переходы цвета, чтобы плитки не «переливались» из прежнего цвета в новый при загрузке
    page.classList.add('is-filling')

    const anchors = sections.flatMap((section, index) =>
      section.querySelector('.ip__faq') === null ? [] : [index],
    )

    if (anchors.length === 0) {
      anchors.push(sections.length - 1)
    }

    for (const [index, section] of sections.entries()) {
      const distance = Math.min(...anchors.map((anchor) => Math.abs(anchor - index)))

      // data-fill-invert на странице меняет чередование на обратное (заливка у тех блоков, где её не было)
      const filled = (distance % 2 === 0) !== page.hasAttribute('data-fill-invert')

      section.dataset['fill'] = filled ? 'filled' : 'plain'
    }

    window.setTimeout(() => {
      page.classList.remove('is-filling')
    }, 120)
  }
}
