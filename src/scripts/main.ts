import { startApp } from './modules/app'
import { initBlogVideo } from './modules/blog-video'
import { initCertificates } from './modules/certificates'
import { initGallery } from './modules/gallery'
import { initRequisites } from './modules/requisites'
import { introFinished } from './modules/intro'
import { runWhenIdle, runWhenNear } from './modules/preload'
import { initSectionFill } from './modules/section-fill'
import { initTooltips } from './modules/tooltip'

void startApp()
initSectionFill()
initCertificates()
initGallery()
initRequisites()

void introFinished.then(() => {
  initBlogVideo()
  initTooltips()
  runWhenNear('[data-photobank]', () => {
    void import('./modules/photobank').then(({ initPhotobank }) => {
      initPhotobank()
    })
  })

  // 3D-помощник не конкурирует с ресурсами первого экрана.
  const loadAssistant = (): void => {
    runWhenIdle(() => {
      void import('./modules/assistant').then(({ initAssistant }) => {
        initAssistant()
      })
    })
  }
  if (document.readyState === 'complete') loadAssistant()
  else window.addEventListener('load', loadAssistant, { once: true })
})
