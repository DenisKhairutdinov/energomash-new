// Те же классы и интервалы появления, что у карточек старого каталога.
export const initNewCatalogReveal = (): void => {
  const cards = [...document.querySelectorAll<HTMLElement>('[data-new-catalog] [data-new-card]')]
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  if (!cards.length || motion.matches) return

  const timers = new Set<ReturnType<typeof setTimeout>>()
  const clear = (card: HTMLElement): void => {
    card.classList.remove('is-pending', 'is-revealed')
    card.style.removeProperty('--reveal-delay')
  }
  const observer = new IntersectionObserver(
    (entries) => {
      let index = 0
      for (const entry of entries) {
        const card = entry.target as HTMLElement
        if (card.hidden) continue
        if (!entry.isIntersecting) {
          // Восстановление прокрутки: пройденные карточки сразу видимы.
          if (entry.boundingClientRect.bottom <= 0) {
            observer.unobserve(card)
            clear(card)
          }
          continue
        }

        const delay = Math.min(index++ * 60, 360)
        observer.unobserve(card)
        card.style.setProperty('--reveal-delay', `${String(delay)}ms`)
        card.classList.remove('is-pending')
        card.classList.add('is-revealed')
        const timer = setTimeout(() => {
          clear(card)
          timers.delete(timer)
        }, 1200 + delay)
        timers.add(timer)
      }
    },
    { threshold: 0.12 },
  )

  for (const card of cards) {
    // Уже показанные карточки не должны исчезать при запуске отложенного JS.
    if (!card.hidden && card.getBoundingClientRect().top < window.innerHeight) continue
    card.classList.add('is-pending')
    observer.observe(card)
  }

  motion.addEventListener('change', () => {
    if (!motion.matches) return
    observer.disconnect()
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
    for (const card of cards) clear(card)
  })
}
