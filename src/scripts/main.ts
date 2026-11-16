// Два шрифта на весь сайт: Oswald (заголовки) и Manrope (текст и данные)
import '@fontsource-variable/oswald/wght.css'
import '@fontsource-variable/manrope/wght.css'
import 'lenis/dist/lenis.css'

import { startApp } from './modules/app'
import { initAssistant, warmAssistant } from './modules/assistant'
import { initBlogVideo } from './modules/blog-video'
import { initCertificates } from './modules/certificates'
import { initGallery } from './modules/gallery'
import { initRequisites } from './modules/requisites'
import { introFinished } from './modules/intro'
import { initPhotobank, warmPhotobank } from './modules/photobank'
import { runWhenIdle } from './modules/preload'
import { initSectionFill } from './modules/section-fill'
import { initTooltips } from './modules/tooltip'

// Пока играет интро, файлы тяжёлых блоков (3D-помощник, фотобанк) качаются в простое браузера.
// Сами блоки запускаются, когда интро полностью закончилось (чёрный экран убран) и браузер свободен:
// так их работа не попадает на растворение интро (иначе в конце оно «дёргается»). Без интро это происходит сразу.
void startApp()
initSectionFill()
initCertificates()
initGallery()
initRequisites()

warmAssistant()
warmPhotobank()

void introFinished.then(() => {
  initBlogVideo()
  initTooltips()
  runWhenIdle(() => {
    initAssistant()
    initPhotobank()
  })
})
