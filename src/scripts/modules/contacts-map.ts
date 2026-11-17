import type { Circle, CircleMarker, Map as LeafletMap } from 'leaflet'

/** OSM: https://operations.osmfoundation.org/policies/tiles/
 * Прямые HTTPS-запросы с Referer и обычным кешем браузера; без предзагрузки и офлайн-режима.
 * При росте нагрузки сменить провайдера тайлов: публичные серверы OSM работают без SLA.
 */
export const initContactsMap = (): void => {
  const root = document.querySelector<HTMLElement>('[data-contacts-map]')
  const canvas = root?.querySelector<HTMLElement>('[data-map-canvas]')
  const tileUrl = root?.dataset['mapTiles']
  if (!root || !canvas || !tileUrl) return

  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-map-query]')]
  const route = root.querySelector<HTMLAnchorElement>('[data-map-route]')
  const status = root.querySelector<HTMLElement>('[data-map-status]')
  let selected = buttons[0]
  let showPlace: (() => void) | undefined
  let started = false

  const updateRoute = (): void => {
    if (!selected || !route) return
    const approximate = selected.hasAttribute('data-map-approximate')
    route.href = approximate
      ? `https://yandex.ru/maps/?text=${encodeURIComponent(selected.dataset['mapQuery'] ?? '')}`
      : `https://yandex.ru/maps/?rtext=~${selected.dataset['mapLat'] ?? ''},${selected.dataset['mapLng'] ?? ''}&rtt=auto`
    route.textContent = approximate
      ? 'Открыть район Мисяша в Яндекс Картах'
      : 'Построить маршрут в Яндекс Картах'
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      selected = button
      for (const other of buttons) {
        const active = other === selected
        other.classList.toggle('is-active', active)
        other.setAttribute('aria-pressed', String(active))
      }
      updateRoute()
      showPlace?.()
    })
  }

  const loadMap = async (): Promise<void> => {
    if (started || !selected) return
    started = true
    if (status) status.hidden = false
    let map: LeafletMap | undefined
    try {
      const [L] = await Promise.all([import('leaflet'), import('../../styles/contacts-map.css')])
      map = L.map(canvas, { scrollWheelZoom: false, zoomControl: false })
      L.control.zoom({ zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить' }).addTo(map)
      map.attributionControl.setPrefix(false)
      // Внизу справа на сайте расположен помощник: подпись источника держим сверху.
      map.attributionControl.setPosition('topright')
      const tiles = L.tileLayer(tileUrl, {
        maxZoom: 19,
        // Только видимая область, без запросов во время движения и анимации масштаба.
        keepBuffer: 0,
        updateWhenIdle: true,
        updateWhenZooming: false,
        referrerPolicy: 'strict-origin-when-cross-origin',
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      })
      tiles.on('tileerror', () => {
        if (status) {
          status.hidden = false
          status.textContent =
            'Не удалось загрузить карту. Воспользуйтесь ссылкой на маршрут рядом.'
        }
      })
      tiles.on('load', () => {
        if (status?.textContent === 'Загрузка карты…') status.hidden = true
      })
      tiles.addTo(map)

      let marker: CircleMarker | Circle | undefined
      showPlace = () => {
        if (!selected || !map) return
        const position: [number, number] = [
          Number(selected.dataset['mapLat']),
          Number(selected.dataset['mapLng']),
        ]
        const approximate = selected.hasAttribute('data-map-approximate')
        marker?.remove()
        map.setView(position, Number(selected.dataset['mapZoom']), { animate: false })
        const label = document.createElement('div')
        label.textContent = approximate
          ? 'Район Мисяша. Точный въезд на производство уточните у менеджера.'
          : `${selected.querySelector('.ct__place-title')?.textContent ?? ''}: ${selected.querySelector('.ct__place-text')?.textContent ?? ''}`
        const style = { color: '#172d47', fillColor: '#172d47', fillOpacity: 0.85, weight: 3 }
        marker = approximate
          ? L.circle(position, { ...style, radius: 2500, fillOpacity: 0.08 })
          : L.circleMarker(position, { ...style, radius: 9 })
        marker.addTo(map).bindPopup(label).openPopup()
      }
      showPlace()
      const resize = new ResizeObserver(() => map?.invalidateSize({ pan: false }))
      resize.observe(canvas)
    } catch {
      map?.remove()
      if (status) {
        status.hidden = false
        status.textContent = 'Карта недоступна. Воспользуйтесь ссылкой на маршрут рядом.'
      }
    }
  }

  // Не запрашиваем тайлы, пока карта не появилась на экране.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      void loadMap()
    })
    observer.observe(canvas)
  } else {
    void loadMap()
  }
}
