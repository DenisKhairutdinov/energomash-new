import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve, join, relative } from 'node:path'

const php = process.env.PHP_BIN ?? 'php'
await mkdir('output', { recursive: true })
const directory = await mkdtemp(resolve('output/timeweb-test-'))
const publicDirectory = join(directory, 'public_html')
const privateDirectory = join(directory, 'energomash-private')
await cp('server/timeweb/public', publicDirectory, { recursive: true })
await mkdir(privateDirectory)
for (const name of ['LeadService.php', 'bootstrap.php', 'vendor']) {
  await cp(join('server/timeweb', name), join(privateDirectory, name), { recursive: true })
}
let acceptMail = true
const delivered = []
const smtp = createServer((socket) => {
  socket.setEncoding('utf8')
  socket.write('220 local-test ESMTP\r\n')
  let buffer = '',
    mode = '',
    lines = [],
    recipients = []
  socket.on('data', (chunk) => {
    buffer += chunk
    while (buffer.includes('\r\n')) {
      const position = buffer.indexOf('\r\n')
      const line = buffer.slice(0, position)
      buffer = buffer.slice(position + 2)
      if (mode === 'data') {
        if (line !== '.') {
          lines.push(line)
          continue
        }
        mode = ''
        if (acceptMail) delivered.push({ content: lines.join('\r\n'), recipients: [...recipients] })
        socket.write(acceptMail ? '250 queued for local test\r\n' : '451 temporary failure\r\n')
      } else if (mode === 'user') {
        mode = 'password'
        socket.write('334 UGFzc3dvcmQ6\r\n')
      } else if (mode === 'password') {
        mode = ''
        socket.write('235 authenticated\r\n')
      } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250-local-test\r\n250 AUTH LOGIN\r\n')
      else if (/^AUTH LOGIN/i.test(line)) {
        mode = 'user'
        socket.write('334 VXNlcm5hbWU6\r\n')
      } else if (/^MAIL FROM/i.test(line)) {
        recipients = []
        socket.write('250 sender OK\r\n')
      } else if (/^RCPT TO/i.test(line)) {
        recipients.push(line)
        socket.write('250 recipient OK\r\n')
      } else if (/^DATA/i.test(line)) {
        mode = 'data'
        lines = []
        socket.write('354 end with dot\r\n')
      } else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n')
      else socket.write('250 OK\r\n')
    }
  })
})
await new Promise((done) => smtp.listen(0, '127.0.0.1', done))
const config = {
  allowed_origins: ['https://bik55.ru'],
  storage_dir: join(privateDirectory, 'storage'),
  recipient: 'receiver@example.test',
  rate_limit: 100,
  smtp: {
    host: '127.0.0.1',
    port: smtp.address().port,
    security: 'none',
    username: 'sender@example.test',
    password: 'local-test-only',
    timeout: 2,
  },
}
const saveConfig = () =>
  writeFile(
    join(privateDirectory, 'config.php'),
    `<?php return json_decode(base64_decode('${Buffer.from(JSON.stringify(config)).toString('base64')}'), true);`,
  )
await saveConfig()
const reservation = createServer()
await new Promise((done) => reservation.listen(0, '127.0.0.1', done))
const port = reservation.address().port
await new Promise((done) => reservation.close(done))
const base = `http://127.0.0.1:${port}`
const router = join(directory, 'router.php')
await writeFile(
  router,
  `<?php if (parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) === '/api/requests') { require __DIR__ . '/public_html/api/requests.php'; return true; } return false;`,
)
const child = spawn(php, ['-S', `127.0.0.1:${port}`, '-t', publicDirectory, router], {
  windowsHide: true,
  stdio: ['ignore', 'ignore', 'pipe'],
})
let diagnostic = ''
child.stderr.on('data', (chunk) => {
  diagnostic += chunk.toString()
})
let startupError
child.on('error', (error) => {
  startupError = error
})
const send = (data, id = randomUUID(), headers = {}) =>
  fetch(`${base}/api/requests`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Request-ID': id,
      Origin: 'https://bik55.ru',
      ...headers,
    },
    body: JSON.stringify(data),
  })
try {
  let ready = false
  for (let attempt = 0; attempt < 60; attempt++) {
    if (startupError) throw startupError
    try {
      await fetch(`${base}/api/requests`)
      ready = true
      break
    } catch {
      await new Promise((done) => setTimeout(done, 50))
    }
  }
  assert(ready, diagnostic)
  assert.equal((await fetch(`${base}/api/requests`)).status, 405)
  assert.equal((await send({ phone: '123', consent: 'on' })).status, 422)
  assert.equal((await send({ phone: '+7 900 000-00-00' })).status, 422)
  assert.equal((await send({}, undefined, { Origin: 'https://other.example' })).status, 403)
  assert.equal((await send({}, undefined, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await send({ comment: 'x'.repeat(66000) })).status, 413)
  const payload = {
    phone: '+7 900 000-00-00',
    consent: 'on',
    name: 'Тестовая заявка',
    kind: 'quote',
    model: 'ППЦ-16/1',
    configuration: 'Объём: 16 м³\nСекций: 1',
    page: '/models/semitrailer-fuel-16-1.html',
  }
  assert.equal((await send(payload, '../invalid')).status, 422)
  assert.equal((await send({ ...payload, kind: 'vacancy' })).status, 422)
  const id = randomUUID()
  const first = await send(payload, id)
  assert.equal(first.status, 201, await first.clone().text())
  assert.equal((await first.json()).id, id)
  assert.equal(delivered.length, 1)
  const text = Buffer.from(
    delivered[0].content.split('\r\n\r\n')[1].replaceAll('\r\n', ''),
    'base64',
  ).toString('utf8')
  assert(text.includes('ППЦ-16/1') && text.includes('Объём: 16 м³') && text.includes(id))
  assert(delivered[0].recipients[0].includes('receiver@example.test'))
  assert.equal((await send(payload, id)).status, 201)
  assert.equal(delivered.length, 1, 'Повтор подтверждённой заявки отправил второе письмо')
  assert.equal((await send({ ...payload, model: 'other model' }, id)).status, 409)
  acceptMail = false
  const retryId = randomUUID()
  assert.equal((await send(payload, retryId)).status, 502)
  const failed = JSON.parse(
    await readFile(join(config.storage_dir, `lead-${retryId}.json`), 'utf8'),
  )
  assert.equal(failed.delivery.email.status, 'failed')
  acceptMail = true
  assert.equal((await send(payload, retryId)).status, 201)
  const saved = JSON.parse(await readFile(join(config.storage_dir, `lead-${retryId}.json`), 'utf8'))
  assert.equal(saved.delivery.email.status, 'sent')
  assert.equal(saved.delivery.email.attempts, 2)
  config.recipient = 'changed@example.test'
  await saveConfig()
  assert.equal((await send(payload)).status, 201)
  assert(
    delivered.at(-1).recipients[0].includes('changed@example.test'),
    'Адрес не изменился без пересборки',
  )
  config.smtp.password = ''
  await saveConfig()
  assert.equal((await send(payload)).status, 503)
  assert.equal((await fetch(`${base}/energomash-private/config.php`)).status, 404)
  config.rate_limit = 1
  await saveConfig()
  assert.equal((await send(payload)).status, 429)
  console.log(
    'Timeweb PHP/SMTP OK: validation, model/configuration, SMTP failure and retry, duplicate prevention, configurable recipient, private storage, rate limit',
  )
} finally {
  child.kill()
  if (child.exitCode === null && !startupError)
    await new Promise((done) => child.once('exit', done))
  await new Promise((done) => smtp.close(done))
  const local = relative(resolve('output'), resolve(directory))
  assert(!local.startsWith('..') && local.startsWith('timeweb-test-'))
  await rm(directory, { recursive: true, force: true })
}
