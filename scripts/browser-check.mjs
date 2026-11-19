// PLAYWRIGHT_MODULE указывает на установленный playwright-core; браузер не скачивается.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createApp } from '../server/app.mjs'

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
    : 'playwright-core'
)
const storage = await mkdtemp(join(tmpdir(), 'energomash-browser-'))
const app = createApp({ requestsDirectory: storage, maxRequests: 100 })
await new Promise((done) => app.listen(0, '127.0.0.1', done))
const base = `http://127.0.0.1:${app.address().port}`
const browser = await chromium.launch({
  headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
})
const context = await browser.newContext({ reducedMotion: 'reduce' })
await context.addInitScript((theme) => {
  localStorage.setItem('theme', theme)
  window.__qualityMetrics = { lcp: 0, cls: 0, longTasks: 0 }
  for (const type of ['largest-contentful-paint', 'layout-shift', 'longtask']) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (type === 'largest-contentful-paint') window.__qualityMetrics.lcp = entry.startTime
        if (type === 'layout-shift' && !entry.hadRecentInput)
          window.__qualityMetrics.cls += entry.value
        if (type === 'longtask') window.__qualityMetrics.longTasks += entry.duration
      }
    }).observe({ type, buffered: true })
  }
}, process.env.QA_THEME ?? 'light')
const failures = []
const results = []
const accessibility = []
await mkdir('reports/browser', { recursive: true })
await context.route('**/*', async (route) => {
  if (!route.request().url().startsWith(base) && !route.request().url().startsWith('data:'))
    await route.abort()
  else await route.continue()
})
const page = await context.newPage()
page.on('pageerror', (error) => failures.push({ error: error.message, page: page.url() }))
page.on('response', (response) => {
  if (
    response.url().startsWith(base) &&
    response.status() >= 400 &&
    !response.url().endsWith('/api/requests')
  )
    failures.push({ status: response.status(), url: response.url() })
})
const visit = async (path) => {
  await page.goto(base + path, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
}
const pathsToCheck = process.env.QA_PAGES?.split(',') ?? [
  '/',
  '/catalog-new.html',
  '/models/semitrailer-fuel-16-1.html',
  '/models/chassis-drinking-water-10.html',
  '/blog.html',
  '/contacts.html',
  '/job.html',
]
try {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of pathsToCheck) {
      await visit(path)
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        broken: [...document.images]
          .filter(
            (image) =>
              image.currentSrc.startsWith(location.origin) &&
              image.complete &&
              image.naturalWidth === 0 &&
              image.getBoundingClientRect().width > 0 &&
              image.getBoundingClientRect().height > 0,
          )
          .map((image) => image.currentSrc),
        title: document.title,
        metrics: {
          ...window.__qualityMetrics,
          fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
          scriptBytes: performance
            .getEntriesByType('resource')
            .filter((entry) => entry.initiatorType === 'script')
            .reduce((sum, entry) => sum + entry.transferSize, 0),
        },
      }))
      results.push({ width, path, ...layout })
      if (layout.overflow > 2 || layout.broken.length) failures.push({ width, path, ...layout })
      if ([390, 1440].includes(width))
        await page.screenshot({
          path: `reports/browser/${width}-${path.replaceAll('/', '_').replace('.html', '') || 'home'}.png`,
        })
      if (process.env.AXE_SCRIPT && [390, 1440].includes(width)) {
        await page.addScriptTag({ path: process.env.AXE_SCRIPT })
        const audit = await page.evaluate(async () => {
          const { violations, incomplete } = await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
          })
          return {
            violations: violations.map(({ id, impact, nodes }) => ({
              id,
              impact,
              nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
            })),
            incomplete: incomplete.map(({ id }) => id),
          }
        })
        accessibility.push({ width, path, ...audit })
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await visit('/catalog-new.html')
  assert.equal(await page.locator('[data-new-filter] input[type="search"]').count(), 0)
  assert.equal(
    await page.locator('[data-new-filter] input[name="in-stock"][type="checkbox"]').count(),
    0,
  )
  await page.locator('[data-new-sidebar-toggle]').click()
  assert.equal(
    await page.locator('[data-new-sidebar-toggle]').getAttribute('aria-expanded'),
    'true',
  )
  await page.locator('[data-new-filter] input[name="volume-from"]').fill('30')
  assert((await page.locator('[data-new-card]:visible').count()) > 0)
  const volumes = await page
    .locator('[data-new-card]:visible')
    .evaluateAll((cards) => cards.map((card) => Number(card.dataset.volume)))
  assert(volumes.every((volume) => volume >= 30))
  await page.locator('[data-new-filter] [data-new-reset]').click()
  assert.equal(await page.locator('[data-new-filter] input[name="volume-from"]').inputValue(), '')
  assert.equal(await page.locator('[data-new-card]:visible').count(), 60)
  await page.locator('[data-new-filter] input[name="volume-from"]').focus()
  await page.keyboard.press('Escape')
  assert.equal(
    await page.locator('[data-new-sidebar-toggle]').getAttribute('aria-expanded'),
    'false',
  )
  await visit('/catalog-new.html?q=' + encodeURIComponent('АЦПТ'))
  assert(
    (await page.locator('[data-new-card]:visible').count()) > 0,
    'Поиск шасси из шапки не нашёл модели',
  )
  await visit('/catalog-new.html?in-stock=1')
  assert(
    (
      await page
        .locator('[data-new-card]:visible')
        .evaluateAll((cards) => cards.map((card) => card.dataset.inStock))
    ).every((value) => value === '1'),
  )
  await visit('/catalog-new.html?q=not-found-987654')
  assert.equal(await page.locator('[data-new-card]:visible').count(), 0)
  assert(await page.locator('[data-new-empty]').isVisible())
  await page.locator('[data-new-empty] button').click()
  assert((await page.locator('[data-new-card]:visible').count()) > 0)

  await visit('/models/semitrailer-fuel-16-1.html')
  const opener = page.locator('[data-new-product] [data-modal-open="quote"]').first()
  await opener.click()
  const modal = page.locator('[data-modal]')
  const form = modal.locator('form')
  await form.locator('button[type="submit"]').click()
  assert.equal(await form.locator('[name="phone"]').getAttribute('aria-invalid'), 'true')
  await form.locator('[name="phone"]').fill('+7 900 000-00-00')
  await form.locator('[name="consent"]').check({ force: true })
  let failedRequestId
  await page.route('**/api/requests', (route) => {
    failedRequestId = route.request().headers()['x-request-id']
    return route.fulfill({ status: 503, body: '{}' })
  })
  await form.locator('button[type="submit"]').click()
  await form.locator('[role="alert"]').waitFor({ state: 'visible' })
  assert.equal(await form.locator('[name="phone"]').inputValue(), '+7 900 000-00-00')
  assert(!(await form.locator('[data-form-done]').isVisible()))
  await page.unroute('**/api/requests')
  const retriedRequest = page.waitForRequest((request) => request.url().endsWith('/api/requests'))
  await form.locator('button[type="submit"]').click()
  assert(failedRequestId)
  assert.equal(
    (await retriedRequest).headers()['x-request-id'],
    failedRequestId,
    'Повтор формы изменил ID заявки',
  )
  await form.locator('[data-form-done]').waitFor({ state: 'visible' })
  const saved = await readdir(storage)
  assert.equal(saved.length, 1)
  const data = JSON.parse(await readFile(join(storage, saved[0]), 'utf8'))
  assert(data.configuration?.includes('Объём'), 'Комплектация не передана серверу')
  assert(data.model, 'Модель не передана серверу')
  await page.keyboard.press('Escape')
  assert(!(await modal.isVisible()))
  assert(
    await opener.evaluate((element) => document.activeElement === element),
    'Фокус не вернулся к кнопке заявки',
  )
  await visit('/options.html')
  const requestForm = page.locator('.request__form')
  const cargoInputs = requestForm.locator('input[name="cargo[]"]')
  await cargoInputs.nth(0).press('Space')
  await cargoInputs.nth(1).press('Space')
  assert(await cargoInputs.nth(0).isChecked())
  assert(await cargoInputs.nth(1).isChecked())
  await requestForm.locator('[name="phone"]').fill('+7 900 000-00-00')
  await requestForm.locator('[name="consent"]').press('Space')
  const cargoRequest = page.waitForRequest((request) => request.url().endsWith('/api/requests'))
  await requestForm.locator('button[type="submit"]').press('Enter')
  const cargoPayload = (await cargoRequest).postDataJSON()
  assert.deepEqual(cargoPayload.cargo, [
    await cargoInputs.nth(0).inputValue(),
    await cargoInputs.nth(1).inputValue(),
  ])
  assert.equal(cargoPayload['cargo[]'], undefined)
  await requestForm.locator('[data-form-done]').waitFor({ state: 'visible' })
  await visit('/leasing.html')
  const priceRange = page.locator('[data-price-range]')
  const initialPayment = await page.locator('[data-payment]').textContent()
  await priceRange.press('ArrowRight')
  assert.notEqual(await page.locator('[data-payment]').textContent(), initialPayment)
  await page.locator('[data-search-toggle]').click()
  await page.locator('[data-search-input]').fill('ППЦ 16/1')
  await page.locator('.search__item').first().waitFor()
  const links = await page
    .locator('.search__item')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
  assert(links.every((link) => link.includes('/models/')))
  await page.setViewportSize({ width: 390, height: 844 })
  await visit('/catalog-new.html')
  await page.locator('[data-menu-toggle]').click()
  assert.equal(await page.locator('[data-menu-toggle]').getAttribute('aria-expanded'), 'true')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('[data-menu-toggle]').getAttribute('aria-expanded'), 'false')
  await visit('/models/semitrailer-fuel-16-1.html')
  const photo = page.locator('[data-gallery-photo]')
  const previousPhoto = await photo.getAttribute('src')
  await page.locator('[data-gallery-thumb]').nth(1).click()
  await page.waitForFunction(
    (previous) => document.querySelector('[data-gallery-photo]').getAttribute('src') !== previous,
    previousPhoto,
  )
  const galleryButton = page.locator('[data-gallery-thumb]').nth(1)
  assert.equal(await galleryButton.evaluate((element) => element.tagName), 'BUTTON')
  await photo.evaluate((element) => element.decode())
  assert(
    await photo.evaluate((element) => element.complete && element.naturalWidth > 0),
    'Фото галереи не загрузилось после переключения',
  )
  await page.locator('[data-new-product] [data-modal-open="quote"]').first().click()
  assert(await page.locator('[data-modal]').isVisible())
  await page.keyboard.press('Escape')
  const violations = accessibility.flatMap((result) =>
    result.violations.map((violation) => ({
      path: result.path,
      width: result.width,
      ...violation,
    })),
  )
  assert.equal(violations.length, 0, JSON.stringify(violations, null, 2))
  assert.equal(failures.length, 0, JSON.stringify(failures, null, 2))
  console.log(
    `Browser OK: ${results.length} layout checks; filters, header search, request error/success, configuration, focus`,
  )
} finally {
  await writeFile(
    'reports/browser/results.json',
    JSON.stringify(
      { theme: process.env.QA_THEME ?? 'light', results, failures, accessibility },
      null,
      2,
    ),
  )
  await browser.close()
  await new Promise((done) => app.close(done))
  const withinTemp = relative(resolve(tmpdir()), resolve(storage))
  assert(!withinTemp.startsWith('..') && withinTemp.startsWith('energomash-browser-'))
  await rm(storage, { recursive: true, force: true })
}
