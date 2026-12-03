import { ScrollTrigger } from 'gsap/ScrollTrigger'

import { initCinema } from './cinema'
import { initGridOverlay } from './grid-overlay'
import { initHeader } from './header'
import { initHero } from './hero'
import { initIntro } from './intro'
import { initModal } from './modal'
import { initPerformance } from './perf'
import { initPicker } from './picker'
import { initJump } from './jump'
import { initRequestTone } from './request-tone'
import { initReveal } from './reveal'
import { initSearch } from './search'
import { initSlider } from './slider'
import { initSmoothScroll } from './smooth'
import { initText } from './text'
import { initTheme } from './theme'
import { initWow } from './wow'

/** Общий запуск всех модулей страницы. Возвращает промис, который разрешается, когда интро открыло страницу (без интро сразу). */
export const startApp = (): Promise<void> => {
  initPerformance()
  initSmoothScroll()
  initGridOverlay()
  initHeader()
  initTheme()
  initModal()
  initPicker()
  // Каталог и конфигураторы нужны только на соответствующих страницах.
  if (document.querySelector('[data-new-catalog], [data-new-product]')) {
    void import('./catalog-new').then(({ initNewCatalog, initNewProduct }) => {
      initNewCatalog()
      initNewProduct()
    })
  }
  if (document.querySelector('[data-new-catalog]')) {
    void import('./catalog-new-reveal').then(({ initNewCatalogReveal }) => {
      initNewCatalogReveal()
    })
  }
  if (document.querySelector('[data-blog]')) {
    void import('./blog').then(({ initBlog }) => {
      initBlog()
    })
  }
  initSearch()
  initSlider()
  if (document.querySelector('[data-leasing]')) {
    void import('./leasing').then(({ initLeasing }) => {
      initLeasing()
    })
  }
  if (document.querySelector('[data-geography]')) {
    void import('./geography').then(({ initGeography }) => {
      initGeography()
    })
  }

  initJump()
  initRequestTone()
  if (document.querySelector('[data-contacts-map]')) {
    void import('./contacts-map').then(({ initContactsMap }) => {
      initContactsMap()
    })
  }
  if (document.querySelector('[data-vsec]')) {
    void import('./variants').then(({ initVariants }) => {
      initVariants()
    })
  }
  initText()
  initReveal()
  initWow()

  const introDone = initIntro()

  initHero(introDone)
  initCinema()

  // Фото меняют высоту секций после загрузки: пересчитываем позиции триггеров
  window.addEventListener('load', () => {
    ScrollTrigger.refresh()
  })

  return introDone
}
