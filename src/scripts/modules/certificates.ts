import { getLenis } from './smooth'

/**
 * Окно просмотра сканов сертификатов («Сертификаты и документы»): карточки `data-cert-open` открывают скан крупно,
 * в окне видны название, номер и срок действия, а если есть PDF, то и кнопка скачивания.
 * Данные карточки лежат в её data-атрибутах (их выводит страница из src/data/certificates.json).
 */
export const initCertificates = (): void => {
  const dialog = document.querySelector<HTMLDialogElement>('[data-cert-dialog]')

  if (!dialog) {
    return
  }

  const image = dialog.querySelector<HTMLImageElement>('[data-cert-img]')
  const caption = dialog.querySelector<HTMLElement>('[data-cert-caption]')
  const meta = dialog.querySelector<HTMLElement>('[data-cert-meta]')
  const download = dialog.querySelector<HTMLAnchorElement>('[data-cert-download]')

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return
    }

    const opener = event.target.closest<HTMLElement>('[data-cert-open]')

    if (!opener || !image) {
      return
    }

    const title = opener.dataset['certTitle'] ?? ''
    const file = opener.dataset['certFile'] ?? ''

    image.src = opener.dataset['certScan'] ?? ''
    image.alt = `Скан: ${title}`

    if (caption) {
      caption.textContent = title
    }

    if (meta) {
      meta.textContent = opener.dataset['certMeta'] ?? ''
      meta.hidden = meta.textContent === ''
    }

    if (download) {
      download.href = file
      download.hidden = file === ''
    }

    getLenis()?.stop()
    dialog.showModal()
  })

  dialog.addEventListener('close', () => {
    getLenis()?.start()
  })

  dialog.addEventListener('click', (event) => {
    const isClose =
      event.target instanceof Element && event.target.closest('[data-cert-close]') !== null

    // Клик по подложке: цель события сам dialog
    if (isClose || event.target === dialog) {
      dialog.close()
    }
  })
}
