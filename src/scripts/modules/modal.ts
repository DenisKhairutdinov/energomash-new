import { getLenis } from './smooth'
import { submitRequest } from './request-api'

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

const hasPhone = (value: string): boolean => {
  const digits = value.replaceAll(/\D/g, '').length
  return digits >= PHONE_MIN_DIGITS && digits <= 15
}

const setHidden = (element: Element | null, isHidden: boolean): void => {
  if (element instanceof HTMLElement) {
    element.hidden = isHidden
  }
}

/** Подтверждение показываем только после сохранения заявки сервером. */
const initForm = (form: HTMLFormElement): void => {
  for (const [index, message] of [
    ...form.querySelectorAll<HTMLElement>('[data-error]'),
  ].entries()) {
    message.id ||= `form-${String([...document.forms].indexOf(form))}-error-${String(index)}`
    for (const field of form.querySelectorAll<HTMLInputElement>('input')) {
      if (field.name !== message.dataset['error']) continue
      const descriptions = new Set(
        (field.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean),
      )
      descriptions.add(message.id)
      field.setAttribute('aria-describedby', [...descriptions].join(' '))
    }
  }
  let sending = false
  const status = document.createElement('p')
  status.className = 'field__error'
  status.setAttribute('role', 'alert')
  status.hidden = true
  form.append(status)
  const handleSubmit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault()
    if (sending) return
    status.hidden = true
    setHidden(form.querySelector('[data-form-done]'), true)

    const data = new FormData(form)
    const phoneValue = data.get('phone')
    const phone = typeof phoneValue === 'string' ? phoneValue : ''
    const isPhoneValid = hasPhone(phone)
    const isConsentGiven = data.get('consent') === 'on'

    setHidden(form.querySelector('[data-error="phone"]'), isPhoneValid)
    setHidden(form.querySelector('[data-error="consent"]'), isConsentGiven)
    form.querySelector('[name="phone"]')?.setAttribute('aria-invalid', String(!isPhoneValid))
    form.querySelector('[name="consent"]')?.setAttribute('aria-invalid', String(!isConsentGiven))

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

    sending = true
    form.setAttribute('aria-busy', 'true')
    const buttons = [...form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')]
    for (const button of buttons) button.disabled = true
    try {
      data.set('page', location.pathname)
      const id = await submitRequest(data)
      const done = form.querySelector<HTMLElement>('[data-form-done]')
      if (done) {
        done.textContent = `Заявка принята. Номер: ${id}.`
        done.hidden = false
      }
      // Скрытые поля модели и комплектации нужны и при повторной заявке.
      const context = [...form.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map(
        (input) => [input, input.value] as const,
      )
      form.reset()
      for (const [input, value] of context) input.value = value
      for (const field of form.querySelectorAll('[aria-invalid]'))
        field.removeAttribute('aria-invalid')
    } catch (error) {
      status.textContent =
        error instanceof Error && !['TimeoutError', 'TypeError'].includes(error.name)
          ? error.message
          : 'Не удалось связаться с сервером. Данные сохранены в форме. Повторите отправку или позвоните нам.'
      status.hidden = false
    } finally {
      sending = false
      form.removeAttribute('aria-busy')
      for (const button of buttons) button.disabled = false
    }
  }
  form.addEventListener('submit', (event) => {
    void handleSubmit(event)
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
