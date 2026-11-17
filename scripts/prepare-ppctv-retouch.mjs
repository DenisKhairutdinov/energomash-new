import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = path.join(root, 'src/data/catalog-cards/semitrailers.json');
const outputDir = path.join(root, 'output/imagegen/ppctv-batch');
const manifestPath = path.join(outputDir, 'jobs.json');

if (fs.existsSync(manifestPath)) {
  throw new Error(`Manifest already exists: ${manifestPath}`);
}

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const cards = catalog.semitrailerCards.categories
  .flatMap((category) => category.cards ?? [])
  .filter((card) => card.id.startsWith('semitrailer-tech-water-'));

const byHash = new Map();

for (const card of cards) {
  for (const photo of card.photos ?? []) {
    const source = path.join(root, 'src/assets/catalog-cards', card.id, photo);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
    const entry = byHash.get(hash) ?? {
      id: `ppctv-retouched-${hash.slice(0, 12)}`,
      hash,
      original: path.relative(root, source).replaceAll('\\', '/'),
      sourcePhotos: [],
      cards: [],
      status: 'pending',
    };

    if (!entry.sourcePhotos.includes(photo)) entry.sourcePhotos.push(photo);
    if (!entry.cards.includes(card.id)) entry.cards.push(card.id);
    byHash.set(hash, entry);
  }
}

const jobs = [...byHash.values()];
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(manifestPath, `${JSON.stringify(jobs, null, 2)}\n`);

console.log(`Prepared ${jobs.length} unique PPCTV retouch jobs from ${cards.length} cards.`);
