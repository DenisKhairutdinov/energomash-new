import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve as absolute } from 'node:path'
import { createApp } from '../server/app.mjs'

const storage = await mkdtemp(join(tmpdir(), 'energomash-requests-'))
const app = createApp({ requestsDirectory: storage, maxRequests: 20 })
await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${app.address().port}`
const send = (data, headers = {}) =>
  fetch(`${base}/api/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data),
  })
try {
  assert.equal((await send({ phone: '123', consent: 'on' })).status, 422)
  assert.equal((await send({ phone: '+7 900 000-00-00' })).status, 422)
  assert.equal(
    (await send({ phone: '+7 900 000-00-00', consent: 'on', configuration: 'x'.repeat(10001) }))
      .status,
    422,
  )
  assert.equal((await send({}, { Origin: 'https://other.example' })).status, 403)
  assert.equal(
    (
      await fetch(`${base}/api/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{broken',
      })
    ).status,
    400,
  )
  assert.equal((await fetch(`${base}/api/requests`)).status, 405)
  assert.equal((await fetch(`${base}/not-a-page.html`)).status, 404)
  const page = await fetch(base, { headers: { 'Accept-Encoding': 'gzip' } })
  assert.equal(page.headers.get('content-encoding'), 'gzip')
  assert((await page.text()).includes('<html'))
  const response = await send({
    name: 'Тестовая заявка',
    phone: '+7 900 000-00-00',
    consent: 'on',
    model: 'ППЦ-16/1',
    configuration: 'Объём: 16 м³',
    cargo: ['Топливо', 'Вода'],
    page: '/models/semitrailer-fuel-16-1.html',
  })
  assert.equal(response.status, 201)
  const { id, accepted } = await response.json()
  assert(accepted)
  const saved = JSON.parse(await readFile(join(storage, `${id}.json`), 'utf8'))
  assert.equal(saved.model, 'ППЦ-16/1')
  assert.equal(saved.configuration, 'Объём: 16 м³')
  assert.equal(saved.consent, true)
  assert.equal((await readdir(storage)).length, 1)
  assert.equal((await fetch(`${base}/output/requests/${id}.json`)).status, 404)
  for (let i = 0; i < 20; i++) await send({})
  assert.equal((await send({})).status, 429)
  console.log(
    'Requests API OK: validation, consent, persistence, configuration, errors, private storage, rate limit, 404',
  )
} finally {
  await new Promise((resolve) => app.close(resolve))
  // Единственный удаляемый каталог создан mkdtemp для этого теста.
  const withinTemp = relative(absolute(tmpdir()), absolute(storage))
  assert(!withinTemp.startsWith('..') && withinTemp.startsWith('energomash-requests-'))
  await rm(storage, { recursive: true, force: true })
}
