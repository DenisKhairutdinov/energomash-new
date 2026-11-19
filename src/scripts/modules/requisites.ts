/**
 * Реквизиты («Реквизиты»): копирование строки, блока и всей карточки, пересылка. Скачивание PDF обычной ссылкой в разметке.
 * Текст собирается из разметки страницы (заголовки групп `data-req-title`, строки `.req__row`),
 * а разметку строит страница из src/data/requisites.json: данные нигде не дублируются.
 */
const TITLE = 'Реквизиты ООО «Энергомаш»'
const PDF_URL = '/docs/rekvizity-energomash.pdf'
const PDF_NAME = 'Rekvizity-Energomash.pdf'
const STATUS_TIME = 2200

/** Пересылка: если браузер умеет делиться файлами, уходит PDF-бланк с текстом, иначе только текст. */
const shareWithPdf = async (text: string): Promise<void> => {
  try {
    const response = await fetch(PDF_URL)
    const blob = await response.blob()
    const file = new File([blob], PDF_NAME, { type: 'application/pdf' })

    if (response.ok && navigator.canShare({ files: [file] })) {
      await navigator.share({ title: TITLE, text, files: [file] })

      return
    }
  } catch {
    // Файл недоступен: пересылаем текст
  }

  await navigator.share({ title: TITLE, text })
}

const textOf = (element: Element | null): string =>
  element?.textContent.replaceAll(/\s+/g, ' ').trim() ?? ''

/** Текст одной группы: заголовок и строки «подпись: значение». */
const buildGroup = (group: HTMLElement): string => {
  const lines = [...group.querySelectorAll('.req__row')].map(
    (row) =>
      `${textOf(row.querySelector('.req__label'))}: ${textOf(row.querySelector('.req__value'))}`,
  )

  return [textOf(group.querySelector('[data-req-title]')), ...lines].join('\n')
}

const buildText = (root: HTMLElement): string =>
  [
    TITLE,
    ...[...root.querySelectorAll<HTMLElement>('[data-req-group]')].map((group) =>
      buildGroup(group),
    ),
  ].join('\n\n')

const copyText = async (value: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(value)

    return true
  } catch {
    // Запасной путь: страница без защищённого соединения или запрет доступа к буферу
    const area = document.createElement('textarea')

    area.value = value
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()

    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const done = document.execCommand('copy')

    area.remove()

    return done
  }
}

export const initRequisites = (): void => {
  const root = document.querySelector<HTMLElement>('[data-req]')

  if (!root) {
    return
  }

  const status = root.querySelector<HTMLElement>('[data-req-status]')
  let statusTimer = 0

  const say = (message: string): void => {
    if (!status) {
      return
    }

    status.textContent = message
    window.clearTimeout(statusTimer)
    statusTimer = window.setTimeout(() => {
      status.textContent = ''
    }, STATUS_TIME)
  }

  root.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return
    }

    const control = event.target.closest<HTMLElement>(
      '[data-req-copy], [data-req-copy-group], [data-req-copy-all], [data-req-share]',
    )

    if (!control) {
      return
    }

    if (control.hasAttribute('data-req-copy-group')) {
      const group = control.closest<HTMLElement>('[data-req-group]')
      const title = textOf(group?.querySelector('[data-req-title]') ?? null)

      void copyText(group ? buildGroup(group) : '').then((done) => {
        say(done ? `Скопирован блок: ${title}` : 'Не удалось скопировать, выделите текст вручную')
      })

      return
    }

    if (control.hasAttribute('data-req-copy')) {
      const row = control.closest('.req__row')
      const label = textOf(row?.querySelector('.req__label') ?? null)

      void copyText(textOf(row?.querySelector('.req__value') ?? null)).then((done) => {
        say(done ? `Скопировано: ${label}` : 'Не удалось скопировать, выделите текст вручную')
        control.dataset['done'] = ''
        window.setTimeout(() => {
          delete control.dataset['done']
        }, STATUS_TIME)
      })

      return
    }

    const text = buildText(root)

    if (control.hasAttribute('data-req-copy-all')) {
      void copyText(text).then((done) => {
        say(done ? 'Все реквизиты скопированы' : 'Не удалось скопировать, выделите текст вручную')
      })
    } else if (typeof navigator.share === 'function') {
      // Телефон и часть браузеров: системное окно пересылки, по возможности сразу с PDF-файлом
      void shareWithPdf(text).catch(() => {
        // Пользователь закрыл окно пересылки: ничего не делаем
      })
    } else {
      // На компьютере без системной пересылки открываем письмо с готовым текстом
      location.href = `mailto:?subject=${encodeURIComponent(TITLE)}&body=${encodeURIComponent(text)}`
    }
  })
}
