/**
 * Просмотр фото в блоге: кнопки `data-gallery-open` открывают снимок во весь экран, внутри группы
 * (`data-gallery-group`) листаются стрелками на экране и клавишами «влево» и «вправо». Escape и клик мимо закрывают.
 */
interface Slide {
  src: string
  caption: string
}

export const initGallery = (): void => {
  const dialog = document.querySelector<HTMLDialogElement>('[data-gallery-dialog]')

  if (!dialog) {
    return
  }

  const image = dialog.querySelector<HTMLImageElement>('[data-gallery-img]')
  const caption = dialog.querySelector<HTMLElement>('[data-gallery-caption]')
  const counter = dialog.querySelector<HTMLElement>('[data-gallery-counter]')
  const prev = dialog.querySelector<HTMLButtonElement>('[data-gallery-prev]')
  const next = dialog.querySelector<HTMLButtonElement>('[data-gallery-next]')

  let slides: Slide[] = []
  let index = 0
  let opener: HTMLElement | null = null

  const show = (position: number): void => {
    const slide = slides[position]

    if (!slide || !image) {
      return
    }

    index = position
    image.src = slide.src
    image.alt = slide.caption

    if (caption) {
      caption.textContent = slide.caption
    }

    if (counter) {
      counter.textContent =
        slides.length > 1 ? `${String(position + 1)} / ${String(slides.length)}` : ''
    }

    for (const arrow of [prev, next]) {
      if (arrow) {
        arrow.hidden = slides.length < 2
      }
    }
  }

  const step = (delta: number): void => {
    show((index + delta + slides.length) % slides.length)
  }

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return
    }

    const button = event.target.closest<HTMLElement>('[data-gallery-open]')

    if (!button) {
      return
    }

    const group = button.dataset['galleryGroup'] ?? ''
    const members = [...document.querySelectorAll<HTMLElement>('[data-gallery-open]')].filter(
      (member) => (member.dataset['galleryGroup'] ?? '') === group,
    )

    slides = members.map((member) => ({
      src: member.dataset['gallerySrc'] ?? '',
      caption: member.dataset['galleryCaption'] ?? '',
    }))
    opener = button
    show(Math.max(0, members.indexOf(button)))
    dialog.showModal()
  })

  prev?.addEventListener('click', () => {
    step(-1)
  })
  next?.addEventListener('click', () => {
    step(1)
  })

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') {
      step(-1)
    } else if (event.key === 'ArrowRight') {
      step(1)
    }
  })

  dialog.addEventListener('click', (event) => {
    const isClose =
      event.target instanceof Element && event.target.closest('[data-gallery-close]') !== null

    if (isClose || event.target === dialog) {
      dialog.close()
    }
  })

  dialog.addEventListener('close', () => {
    opener?.focus({ preventScroll: true })
  })
}
