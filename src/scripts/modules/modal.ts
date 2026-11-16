import { getLenis } from './smooth'

interface ModalKind {
  title: string
  text: string
}

const KINDS: Record<string, ModalKind> = {
  call: {
    title: 'Заказать звонок',
    text: 'Оставьте телефон. Менеджер перезвонит в рабочее время, уточнит задачу и подскажет подходящую модель.',
  },
  calc: {
    title: 'Получить расчёт',
    text: 'Оставьте телефон. Менеджер уточнит модель и условия, пришлёт расчёт платежа с учётом лизинга и субсидии.',
  },
  consult: {
    title: 'Получить консультацию',
    text: 'Оставьте телефон. Ответим на вопросы по срокам, лизингу, гарантии и документам.',
  },
  price: {
    title: 'Узнать стоимость',
    text: 'Оставьте телефон. Рассчитаем стоимость, подберём комплектацию и пришлём коммерческое предложение.',
  },
  quote: {
    title: 'Получить КП',
    text: 'Оставьте телефон. Уточним комплектацию и пришлём коммерческое предложение по выбранной модели.',
  },
}

const PHONE_MIN_DIGITS = 10

const hasPhone = (value: string): boolean => value.replaceAll(/\D/g, '').length >= PHONE_MIN_DIGITS

const setHidden = (element: Element | null, isHidden: boolean): void => {
  if (element instanceof HTMLElement) {
    element.hidden = isHidden
  }
}

/** Проверка и отправка формы заявки. Отправки на сервер пока нет: показываем подтверждение. */
const initForm = (form: HTMLFormElement): void => {
  form.addEventListener('submit', (event) => {
    event.preventDefault()

    const data = new FormData(form)
    const phoneValue = data.get('phone')
    const phone = typeof phoneValue === 'string' ? phoneValue : ''
    const isPhoneValid = hasPhone(phone)
    const isConsentGiven = data.get('consent') === 'on'

    setHidden(form.querySelector('[data-error="phone"]'), isPhoneValid)
    setHidden(form.querySelector('[data-error="consent"]'), isConsentGiven)
    form.querySelector('[name="phone"]')?.setAttribute('aria-invalid', String(!isPhoneValid))

    // Остальные обязательные поля (окно отклика на вакансию): правила задают атрибуты required, min, max у самого поля
    let firstInvalid: HTMLElement | null = null

    for (const message of form.querySelectorAll<HTMLElement>('[data-error]')) {
      const name = message.dataset['error'] ?? ''

      if (name === 'phone' || name === 'consent') {
        continue
      }

      const control = form.elements.namedItem(name)
      const field = control instanceof RadioNodeList ? control[0] : control
      const isValid = field instanceof HTMLInputElement ? field.checkValidity() : true

      message.hidden = isValid

      if (field instanceof HTMLElement) {
        field.setAttribute('aria-invalid', String(!isValid))

        if (!isValid) {
          firstInvalid ??= field
        }
      }
    }

    if (!isPhoneValid || !isConsentGiven || firstInvalid) {
      const target =
        firstInvalid ??
        form.querySelector<HTMLElement>(isPhoneValid ? '[name="consent"]' : '[name="phone"]')

      target?.focus()

      return
    }

    // TODO: подключить отправку заявки, когда появится бэкенд
    setHidden(form.querySelector('[data-form-done]'), false)
    form.reset()
  })
}

/** Окно отклика на вакансию («Вакансии»): кнопки `data-vacancy-open` подставляют специальность и открывают окно. */
const initVacancyModal = (): void => {
  const dialog = document.querySelector<HTMLDialogElement>('[data-vacancy-modal]')

  if (!dialog) {
    return
  }

  const positionField = dialog.querySelector<HTMLInputElement>('[name="position"]')
  const positionName = dialog.querySelector('[data-vacancy-name]')

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return
    }

    const opener = event.target.closest<HTMLElement>('[data-vacancy-open]')

    if (!opener) {
      return
    }

    const position = opener.dataset['vacancyTitle'] ?? ''

    if (positionField) {
      positionField.value = position
    }

    if (positionName) {
      positionName.textContent = position
    }

    setHidden(dialog.querySelector('[data-form-done]'), true)
    getLenis()?.stop()
    dialog.showModal()
  })

  dialog.addEventListener('close', () => {
    getLenis()?.start()
  })

  dialog.addEventListener('click', (event) => {
    const isClose =
      event.target instanceof Element && event.target.closest('[data-modal-close]') !== null

    if (isClose || event.target === dialog) {
      dialog.close()
    }
  })
}

export const initModal = (): void => {
  const dialog = document.querySelector<HTMLDialogElement>('[data-modal]')

  for (const form of document.querySelectorAll<HTMLFormElement>('[data-request-form]')) {
    initForm(form)
  }

  initVacancyModal()

  if (!dialog) {
    return
  }

  const title = dialog.querySelector('[data-modal-title]')
  const text = dialog.querySelector('[data-modal-text]')
  const modelRow = dialog.querySelector('[data-modal-model-row]')
  const modelName = dialog.querySelector('[data-modal-model]')
  const kindField = dialog.querySelector<HTMLInputElement>('[name="kind"]')
  const modelField = dialog.querySelector<HTMLInputElement>('[name="model"]')
  const configurationField = dialog.querySelector<HTMLInputElement>('[name="configuration"]')
  const configurationText = dialog.querySelector<HTMLElement>('[data-modal-configuration]')
  const configurationRow = dialog.querySelector<HTMLElement>('[data-modal-configuration-row]')

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) {
      return
    }

    const opener = event.target.closest<HTMLElement>('[data-modal-open]')

    if (!opener) {
      return
    }

    const kind = opener.dataset['modalOpen'] ?? 'call'
    const model = opener.dataset['modalModel'] ?? ''
    const configuration = opener.dataset['modalConfiguration'] ?? ''
    const content = KINDS[kind] ?? KINDS['call']

    if (title && text && content) {
      title.textContent = content.title
      text.textContent = content.text
    }

    if (kindField) {
      kindField.value = kind
    }

    if (modelField) {
      modelField.value = model
    }

    if (modelName) {
      modelName.textContent = model
    }
    if (configurationField) configurationField.value = configuration
    if (configurationText) {
      configurationText.replaceChildren()
      for (const line of configuration.split('\n').filter((line) => line.trim())) {
        const separator = line.indexOf(':')
        const label = separator >= 0 ? line.slice(0, separator).trim() : 'Параметр'
        const value = separator >= 0 ? line.slice(separator + 1).trim() : line
        const row = document.createElement('div')
        const term = document.createElement('dt')
        const description = document.createElement('dd')
        term.textContent = label
        if (label === 'Опции') {
          row.classList.add('modal__configuration-options')
          const list = document.createElement('ul')
          for (const option of value.split('; ')) {
            const item = document.createElement('li')
            item.textContent = option
            list.append(item)
          }
          description.append(list)
        } else {
          description.textContent = value
        }
        row.append(term, description)
        configurationText.append(row)
      }
    }
    setHidden(configurationRow, configuration === '')
    dialog.classList.toggle('modal--configuration', configuration !== '')

    setHidden(modelRow, model === '' || configuration !== '')
    setHidden(dialog.querySelector('[data-form-done]'), true)
    getLenis()?.stop()
    dialog.showModal()
  })

  dialog.addEventListener('close', () => {
    getLenis()?.start()
  })

  dialog.addEventListener('click', (event) => {
    const isClose =
      event.target instanceof Element && event.target.closest('[data-modal-close]') !== null

    // Клик по подложке: цель события сам dialog, а не его содержимое
    if (isClose || event.target === dialog) {
      dialog.close()
    }
  })
}
