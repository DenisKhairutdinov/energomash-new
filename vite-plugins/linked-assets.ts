import { existsSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import type { Plugin } from 'vite'

/** Vite обрабатывает img src; полноразмерные фото галерей также должны попасть в dist. */
export const linkedAssets = (): Plugin => ({
  name: 'linked-gallery-assets',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const emitted = new Map<string, string>()
    for (const asset of Object.values(bundle)) {
      if (asset.type !== 'asset' || !asset.fileName.endsWith('.html')) continue
      asset.source = String(asset.source).replace(
        /\b(href|src|poster|data-gallery-src)="(\/src\/assets\/[^"?#]+)"/g,
        (_match, attribute: string, url: string) => {
          const path = decodeURIComponent(url.slice(1))
          if (!existsSync(path)) this.error(`Отсутствует ресурс: ${path}`)
          let target = emitted.get(path)
          if (!target) {
            const reference = this.emitFile({
              type: 'asset',
              name: basename(path),
              originalFileName: resolve(path),
              source: readFileSync(path),
            })
            target = this.getFileName(reference)
            emitted.set(path, target)
          }
          return `${attribute}="${this.environment.config.base}${target}"`
        },
      )
    }
  },
})
