import fs from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../.tmp-assistant-tools/package.json', import.meta.url))
const sharp = require('sharp')
const batch = 'output/imagegen/chassis-fuel-refueler'
const jobs = JSON.parse(fs.readFileSync(`${batch}/jobs.json`, 'utf8'))
const escape = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const done = jobs.filter((job) => job.status === 'done')
const rows = done
  .map(
    (job) =>
      `<article><h2>${escape(job.cards.join(', '))}</h2><p>${escape(job.id)}</p><div class="pair"><figure><figcaption>До</figcaption><a href="../../../${encodeURI(job.original)}"><img loading="lazy" src="../../../${encodeURI(job.original)}" alt="Исходное фото"></a></figure><figure><figcaption>После</figcaption><a href="${job.id}.png"><img loading="lazy" src="${job.id}.png" alt="Обработанное фото"></a></figure></div></article>`,
  )
  .join('\n')
fs.writeFileSync(
  `${batch}/review.html`,
  `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>АЦ и АТЗ: до и после</title><style>body{font:16px system-ui;margin:24px;background:#f3f4f5;color:#17212b}article{background:white;padding:16px;margin-block:24px;border-radius:8px}h2{font-size:18px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}img{display:block;width:100%;height:480px;object-fit:contain;background:#eee}figcaption{padding:8px}@media(max-width:700px){.pair{grid-template-columns:1fr}img{height:auto}}</style><h1>АЦ для светлых нефтепродуктов и АТЗ</h1><p>Обработано ${done.length} из ${jobs.length}. Нажмите на фото для полного размера.</p>${rows}</html>`,
)
const pending = jobs.filter((job) => job.status === 'pending').slice(0, 6)
for (const job of pending) {
  const metadata = await sharp(job.original).metadata()
  job.ratio = `${metadata.width}:${metadata.height}`
  job.preview = `${batch}/${job.id}-source-preview.png`
  await sharp(job.original)
    .resize({ width: 900, withoutEnlargement: true })
    .png()
    .toFile(job.preview)
}
console.log(
  JSON.stringify({
    done: jobs.length - jobs.filter((job) => job.status === 'pending').length,
    total: jobs.length,
    next: pending,
  }),
)
