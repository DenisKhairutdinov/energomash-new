#!/bin/sh
# Деплой на GitHub Pages (ветка gh-pages, адрес https://deniskhairutdinov.github.io/energomash-new/).
# Собирает сайт с базой /energomash-new/, дописывает базу к корневым ссылкам страниц и заливает dist в ветку gh-pages.
set -e
# Git Bash на Windows превращает аргумент вида /energomash-new/ в путь C:/Program Files/Git/energomash-new/ и ломает ссылки на стили и скрипты
export MSYS_NO_PATHCONV=1
export MSYS2_ARG_CONV_EXCL='*'
BASE=/energomash-new/
npm run typecheck
npm run product:documents
npm run sitemap
npx vite build --base=$BASE
node scripts/optimize-images.mjs dist "$BASE"
npm run prerender
node scripts/prefix-base.mjs $BASE dist
npm run seo:check -- $BASE
npm run links:check -- $BASE
touch dist/.nojekyll
REV=$(git rev-parse --short HEAD)
TMP=$(mktemp -d)
cp -R dist/. "$TMP"
cd "$TMP"
git init -q -b gh-pages
git add -A
git commit -q -m "deploy: GitHub Pages build of $REV"
git remote add origin "$(git -C "$OLDPWD" remote get-url origin)"
git push -f origin gh-pages
cd "$OLDPWD"
rm -rf "$TMP"
