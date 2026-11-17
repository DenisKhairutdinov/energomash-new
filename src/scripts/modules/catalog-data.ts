// Данные каталога из базы лежат в public/data/catalog.json и грузятся запросом в момент, когда они нужны.
// Один файл на всю страницу: каталог, поиск в шапке и страница модели берут его отсюда

const BASE_URL = import.meta.env.BASE_URL

const requests = new Map<string, Promise<unknown>>()

// Файл запрашивается один раз: повторные вызовы получают тот же запрос
const fetchOnce = <Data>(path: string): Promise<Data> => {
  let request = requests.get(path)

  if (!request) {
    request = (async (): Promise<unknown> => {
      const response = await fetch(`${BASE_URL}${path}`)

      if (!response.ok) {
        throw new Error(`${path}: ${String(response.status)} ${response.statusText}`)
      }

      return response.json()
    })().catch((error: unknown) => {
      // Сбой сети не должен блокировать повторную попытку до перезагрузки страницы.
      requests.delete(path)
      throw error
    })
    requests.set(path, request)
  }

  return request as Promise<Data>
}

/**
 * Адрес страницы модели. В сборке это готовая страница model/<id>.html (её делает scripts/prerender-models.mjs: свой title,
 * характеристики в HTML, разметка Product), в dev-сервере таких файлов нет, там работает оболочка product.html?id=.
 */
export const modelUrl = (id: string): string =>
  import.meta.env.PROD
    ? `${BASE_URL}model/${encodeURIComponent(id)}.html`
    : `${BASE_URL}product.html?id=${encodeURIComponent(id)}`

/** Модели и позиции склада со всеми параметрами фильтра (около 0,8 МБ). */
export const loadCatalog = (): Promise<{ items: unknown[] }> =>
  fetchOnce<{ items: unknown[] }>('data/catalog.json')
