// Таблица адресов фотографий нужна только каталогу и карточкам, но не поиску в шапке.
const PHOTO_DIR = '/src/assets/models/thumbs/'
const photoUrls = import.meta.glob<string>('/src/assets/models/thumbs/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** Адрес превью по имени файла из данных; undefined, если файла нет в сборке. */
export const photoUrl = (name: string): string | undefined => photoUrls[`${PHOTO_DIR}${name}`]
