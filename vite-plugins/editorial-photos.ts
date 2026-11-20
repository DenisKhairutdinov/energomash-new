import { readFileSync } from 'node:fs'

interface PhotoPaths {
  full: string
  thumb: string
}

const data = JSON.parse(readFileSync('src/data/editorial-photos.json', 'utf8')) as {
  editorialPhotos: Record<string, PhotoPaths>
}
const photos = new Map(
  Object.entries(data.editorialPhotos).map(([name, paths]) => [name.toLowerCase(), paths]),
)

/** Resolve editorial photos independently of catalog and model templates. */
export function editorialPhoto(file: string, thumbnail = false): string {
  const name = file.split('/').pop() ?? file
  const replacement = photos.get(name.toLowerCase())
  if (replacement) return thumbnail ? replacement.thumb : replacement.full
  return file.startsWith('/') ? file : `/src/assets/models/${thumbnail ? 'thumbs/' : ''}${file}`
}
