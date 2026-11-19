/**
 * PDF-бланк реквизитов: строится из src/data/requisites.json (тот же источник, что у страницы «Реквизиты»)
 * и печатается в PDF через headless Chrome. Результат: public/docs/rekvizity-energomash.pdf.
 *
 * Запуск: npm run requisites:pdf
 * Путь к Chrome берётся из переменной CHROME_PATH, иначе ищется в стандартных местах Windows, macOS и Linux.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { requisites } = JSON.parse(readFileSync(join(root, 'src/data/requisites.json'), 'utf8'))
const output = join(root, 'public/docs/rekvizity-energomash.pdf')

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)

const chrome = CANDIDATES.find((path) => existsSync(path))

if (!chrome) {
  console.error('Chrome не найден: укажите путь в переменной CHROME_PATH')
  process.exit(1)
}

const fileUrl = (relative) => pathToFileURL(join(root, relative)).href
const escapeHtml = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const groups = requisites.groups
  .map(
    (group) => `
    <section class="group">
      <h2>${escapeHtml(group.title)}</h2>
      <dl>
        ${group.rows
          .map(
            (row) =>
              `<div class="row"><dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd></div>`,
          )
          .join('')}
      </dl>
    </section>`,
  )
  .join('')

const html = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(requisites.title)}</title>
<style>
  @font-face { font-family: 'Oswald'; font-weight: 200 700; src: url('${fileUrl('node_modules/@fontsource-variable/oswald/files/oswald-cyrillic-wght-normal.woff2')}') format('woff2'); unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116; }
  @font-face { font-family: 'Oswald'; font-weight: 200 700; src: url('${fileUrl('node_modules/@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2')}') format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Manrope'; font-weight: 200 800; src: url('${fileUrl('node_modules/@fontsource-variable/manrope/files/manrope-cyrillic-wght-normal.woff2')}') format('woff2'); unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116; }
  @font-face { font-family: 'Manrope'; font-weight: 200 800; src: url('${fileUrl('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')}') format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }

  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { width: 210mm; height: 296mm; overflow: hidden; padding: 13mm 16mm 10mm; font-family: 'Manrope', sans-serif; font-size: 10pt; line-height: 1.4; color: #0d0e13; background: #fff; }

  .top { display: flex; align-items: center; justify-content: space-between; padding-bottom: 7mm; border-bottom: 0.6mm solid #b85533; }
  .top img { height: 9mm; }
  .top .doc { font-size: 8pt; letter-spacing: 0.12em; text-transform: uppercase; color: #6b6d75; }

  h1 { margin: 7mm 0 1mm; font-family: 'Oswald', sans-serif; font-size: 30pt; font-weight: 300; line-height: 1; text-transform: uppercase; }
  .lead { margin-bottom: 6mm; color: #4a4c54; }

  .group { margin-bottom: 4mm; padding: 4.5mm 6mm 2.5mm; background: #f1f1f3; border-radius: 3mm; break-inside: avoid; }
  h2 { margin-bottom: 2mm; font-family: 'Oswald', sans-serif; font-size: 14pt; font-weight: 400; letter-spacing: 0.02em; text-transform: uppercase; color: #b85533; }
  .row { display: grid; grid-template-columns: 52mm 1fr; gap: 4mm; padding: 1.8mm 0; border-top: 0.2mm solid #d3d3d8; }
  dt { font-size: 7.5pt; letter-spacing: 0.08em; text-transform: uppercase; color: #6b6d75; padding-top: 0.6mm; }
  dd { font-size: 10pt; font-weight: 500; }

  .foot { margin-top: 4mm; padding-top: 4mm; border-top: 0.2mm solid #d3d3d8; font-size: 8.5pt; color: #6b6d75; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="top">
    <img src="${fileUrl('src/assets/images/logo.svg')}" alt="Энергомаш" />
    <span class="doc">Карточка предприятия</span>
  </div>
  <h1>Реквизиты</h1>
  <p class="lead">Данные организации для договоров, счетов и платёжных поручений.</p>
  ${groups}
  <div class="foot"><span>${escapeHtml(requisites.title)}</span><span>bik55.ru</span></div>
</body>
</html>`

const work = mkdtempSync(join(tmpdir(), 'rekvizity-'))
const page = join(work, 'rekvizity.html')

writeFileSync(page, html, 'utf8')

// Для проверки вёрстки: REQ_HTML_OUT=путь сохраняет рядом и саму HTML-страницу бланка
if (process.env.REQ_HTML_OUT) {
  writeFileSync(process.env.REQ_HTML_OUT, html, 'utf8')
}

mkdirSync(dirname(output), { recursive: true })

const result = spawnSync(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-pdf-header-footer',
    '--allow-file-access-from-files',
    `--user-data-dir=${join(work, 'profile')}`,
    `--print-to-pdf=${output}`,
    pathToFileURL(page).href,
  ],
  { stdio: 'ignore', timeout: 60_000 },
)

rmSync(work, { recursive: true, force: true })

if (result.status !== 0 || !existsSync(output)) {
  console.error('Не удалось собрать PDF')
  process.exit(1)
}

console.log(`PDF готов: ${output}`)
