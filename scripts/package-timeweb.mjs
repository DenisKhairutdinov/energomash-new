import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'

const source = resolve('server/timeweb')
assert(existsSync('dist/index.html'), 'Сначала выполните npm run build')
assert(
  existsSync(join(source, 'vendor/autoload.php')),
  'Установите зависимости: composer install --working-dir=server/timeweb --no-dev --prefer-dist',
)
const { site } = JSON.parse(readFileSync('src/data/site.json', 'utf8'))
mkdirSync('output', { recursive: true })
const directory = mkdtempSync(resolve('output/timeweb-'))
cpSync('dist', join(directory, 'public_html'), { recursive: true })
cpSync(join(source, 'public'), join(directory, 'public_html'), { recursive: true })
const privateDirectory = join(directory, 'energomash-private')
mkdirSync(privateDirectory)
for (const file of [
  'bootstrap.php',
  'LeadService.php',
  'config.example.php',
  'composer.json',
  'composer.lock',
  'vendor',
]) {
  cpSync(join(source, file), join(privateDirectory, file), { recursive: true })
}
// Deliberately excludes any real config.php, credentials and lead storage.
const instructions = `Upload public_html contents to the site's public_html directory.\nUpload energomash-private alongside public_html, never inside it.\nCopy config.example.php to config.php in energomash-private and set SMTP credentials.\nDefault recipient: ${site.email}. It can be changed in config.php without rebuilding.\nChoose PHP 8.2+ and enable HTTPS in the hosting panel.\nFull instructions: docs/timeweb.md in the repository.\n`
writeFileSync(join(directory, 'INSTALL.txt'), instructions)
cpSync('docs/timeweb.md', join(directory, 'README.ru.md'))
writeFileSync('output/timeweb-latest.json', JSON.stringify({ directory }, null, 2))
console.log(`Timeweb package: ${directory}`)
