export const initNewCatalogReveal = (): void => {
  const root = document.querySelector<HTMLElement>('[data-new-catalog]')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  if (!root || motion.matches) return

  const cards = [...root.querySelectorAll<HTMLElement>('[data-new-card]')]
  const clear = (card: HTMLElement): void => {
    delete card.dataset['catalogReveal']
    card.style.removeProperty('--catalog-reveal-delay')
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

        const delay = Math.min(index++ * 40, 120)
        observer.unobserve(card)
        card.style.setProperty('--catalog-reveal-delay', `${String(delay)}ms`)
        card.dataset['catalogReveal'] = 'entering'
      }
    },
    { threshold: 0.12 },
  )

  for (const card of cards) {
    // Уже показанные карточки не должны исчезать при запуске отложенного JS.
    if (!card.hidden && card.getBoundingClientRect().top < window.innerHeight) continue
    card.dataset['catalogReveal'] = 'pending'
    observer.observe(card)
  }

  const finish = (event: AnimationEvent): void => {
    if (event.animationName === 'catalog-card-enter' && event.target instanceof HTMLElement)
      clear(event.target)
  }
  root.addEventListener('animationend', finish)
  root.addEventListener('animationcancel', finish)
  root.addEventListener('focusin', (event) => {
    if (!(event.target instanceof HTMLElement)) return
    const card = event.target.closest<HTMLElement>('[data-new-card][data-catalog-reveal]')
    if (!card) return
    observer.unobserve(card)
    clear(card)
  })

  motion.addEventListener('change', () => {
    if (!motion.matches) return
    observer.disconnect()
    for (const card of cards) clear(card)
  })
}
