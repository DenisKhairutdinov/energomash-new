# SEO сайта

Основной домен задан в `src/data/site.json`: `https://bik55.ru`. Canonical, Open Graph, JSON-LD и sitemap используют этот адрес.

## Генерация

- `npm run sitemap` обновляет `public/sitemap.xml` и `public/robots.txt`, копирует логотип организации в `public/og/logo.svg`.
- Sitemap включает главную, индексируемые страницы и 121 модель нового каталога (`/models/`): всего 196 URL. Старые `catalog.html`, `product.html`, `/model/` и `data/catalog.json` в итоговую сборку не входят; исходники сохранены. Страницы с `pageRobots = "noindex, ..."` исключаются. Параметры фильтров и поиска в sitemap не добавляются.
- `lastmod` статей берётся из данных блога. Дата сборки не подставляется вместо даты изменения контента.
- Robots разрешает обход страниц и ресурсов, содержит абсолютный адрес sitemap. Ошибки и оболочки карточек исключаются из индекса через meta robots, доступные поисковому роботу.

## Карточки нового каталога

Пререндер создаёт отдельный HTML каждой модели с одним H1, уникальными title и description, собственными canonical и og:url. Для og:image используется фотография из готовой сборки; если фотографии нет — общая обложка сайта. Добавлены Product и BreadcrumbList.

Цены, предложения и отзывы в разметку не добавлены: достоверных данных для них нет. Разметка Product описывает товар; наличие расширенного товарного сниппета не гарантируется.

## Проверка

`npm run build` выполняет проверку TypeScript, генерацию документов и поискового индекса, sitemap/robots, сборку, пререндер, `npm run seo:check` и `npm run links:check`.

SEO-проверка проверяет наличие всех адресов sitemap в сборке, соответствие canonical и og:url, отсутствие noindex, наличие title/description и одного H1. Также проверяются уникальность метаданных новых моделей, их изображения и разметка Product/BreadcrumbList, синтаксис JSON-LD всех страниц, включение индексируемых страниц в sitemap и noindex служебных оболочек.

## После размещения на основном домене

Проверить HTTP-ответы: реальные страницы, robots и sitemap должны отдавать 200, неизвестные адреса — 404. Настроить перенаправления с HTTP и альтернативного имени хоста на основной HTTPS-домен на сервере.

Добавить sitemap в Яндекс Вебмастер и Google Search Console. Проверить несколько карточек через инструменты проверки URL. Эти действия и измерение Core Web Vitals на опубликованном сайте локальная сборка не выполняет.

Предпросмотр на GitHub Pages сохраняет canonical основного домена. Это не публикация SEO-изменений на bik55.ru.

Источники правил: [canonical](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), [robots и noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing), [Product](https://developers.google.com/search/docs/appearance/structured-data/product-snippet).
