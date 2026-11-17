/** Тяжёлую работу запускаем в простое браузера. */
const whenIdle = (task: () => void): void => {
  // requestIdleCallback есть не во всех браузерах (старый Safari): тогда запускаем с небольшой задержкой
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(
      () => {
        task()
      },
      { timeout: 2500 },
    )
  } else {
    window.setTimeout(task, 300)
  }
}

/** Загружаем блок заранее перед появлением в области просмотра, один раз. */
export function runWhenNear(selector: string, task: () => void): void {
  const root = document.querySelector(selector)
  if (!root) return

  if (typeof IntersectionObserver === 'undefined') {
    whenIdle(task)
    return
  }

  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      task()
    },
    { rootMargin: '600px' },
  )
  observer.observe(root)
}

/** Запустить `task`, когда браузер свободен (используется для прогрева тяжёлых модулей). */
export const runWhenIdle = whenIdle
