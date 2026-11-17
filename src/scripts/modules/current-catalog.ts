export interface CurrentModel {
  id: string
  model: string
  code: string | null
  aliases: string
  typeLabel: string
  type: string
  purpose: string
  volume: number
  sections: number | null
  inStock: boolean
}

let request: Promise<{ items: CurrentModel[] }> | undefined
export const loadCurrentCatalog = (): Promise<{ items: CurrentModel[] }> => {
  request ??= fetch(`${import.meta.env.BASE_URL}data/catalog-new.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error('Каталог временно недоступен')
      return response.json() as Promise<{ items: CurrentModel[] }>
    })
    .catch((error: unknown) => {
      request = undefined
      throw error
    })
  return request
}

export const currentModelUrl = (id: string): string =>
  import.meta.env.PROD
    ? `${import.meta.env.BASE_URL}models/${encodeURIComponent(id)}.html`
    : `${import.meta.env.BASE_URL}product-new.html?id=${encodeURIComponent(id)}`
