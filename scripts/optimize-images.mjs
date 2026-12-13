// Shrinks the large Drupal uploads so the site fits comfortably inside the Azure Static Web Apps
// size limit (Free = 250 MB, Standard = 500 MB). File names/extensions are kept so every URL keeps working.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve('public/sites');
const MAX_W = 1800;
let before = 0, after = 0, count = 0;

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

for (const file of walk(root)) {
  const ext = path.extname(file).toLowerCase();
  if (!['.jpg', '.jpeg', '.png'].includes(ext)) continue;
  const size = fs.statSync(file).size;
  before += size;
  try {
    const img = sharp(fs.readFileSync(file), { failOn: 'none' }).rotate();
    const meta = await img.metadata();
    let pipe = img;
    if ((meta.width || 0) > MAX_W) pipe = pipe.resize({ width: MAX_W });
    const buf = ext === '.png'
      ? await pipe.png({ compressionLevel: 9, palette: !meta.hasAlpha || true, quality: 85 }).toBuffer()
      : await pipe.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    if (buf.length < size) { fs.writeFileSync(file, buf); after += buf.length; count++; }
    else after += size;
  } catch (e) {
    after += size;
    console.warn('skip', file, e.message);
  }
}
console.log(`Optimized ${count} images: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
