import { defineConfig } from 'vite'
import vituum from 'vituum'
import nunjucks from '@vituum/vite-plugin-nunjucks'
import browserslist from 'browserslist'
import { browserslistToTargets } from 'lightningcss'
import { nbspPlugin } from './vite-plugins/nbsp'
import { linkedAssets } from './vite-plugins/linked-assets'
import { cpSync } from 'node:fs'
import { resolve } from 'node:path'
import { editorialPhoto } from './vite-plugins/editorial-photos'
import { devImages } from './vite-plugins/dev-images'

const targets = browserslistToTargets(browserslist())
let outputDirectory = 'dist'

export default defineConfig({
  plugins: [
    devImages(),
    vituum({
      formats: ['njk'],
      // Точки входа заданы явно, чтобы части стилей и модули не собирались отдельными файлами
      input: ['./src/styles/main.scss', './src/scripts/main.ts'],
      // Плагин imports по умолчанию создаёт файлы `+.js` и `+.css` с импортами всей папки; нам они не нужны
      imports: { paths: [] },
    }),
    nunjucks({
      filters: { editorialPhoto },
      root: './src/templates',
      data: ['src/data/**/*.json'],
      options: {
        trimBlocks: true,
        lstripBlocks: true,
      },
    }),
    nbspPlugin(),
    linkedAssets(),
    {
      name: 'current-catalog-public-files',
      configResolved(config) {
        outputDirectory = resolve(config.root, config.build.outDir)
      },
      writeBundle() {
        cpSync('public', outputDirectory, {
          recursive: true,
          filter: (path) => resolve(path) !== resolve('public/data/catalog.json'),
        })
      },
    },
  ],
  css: {
    transformer: 'lightningcss',
    lightningcss: { targets },
  },
  build: {
    copyPublicDir: false,
    rolldownOptions: {
      input: [
        './src/pages/**/*.njk',
        '!./src/pages/catalog.njk',
        '!./src/pages/product.njk',
        './src/styles/main.scss',
        './src/scripts/main.ts',
      ],
    },
    cssMinify: 'lightningcss',
    target: 'baseline-widely-available',
    sourcemap: true,
  },
  server: {
    open: true,
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
})
