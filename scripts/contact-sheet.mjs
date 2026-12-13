import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const out = process.argv[2];
const pages = fs.readdirSync('content/pages').map((f) => JSON.parse(fs.readFileSync(path.join('content/pages', f), 'utf8')));
const items = pages.filter((p) => p.image).map((p) => ({ slug: p.slug, image: decodeURI(p.image), type: p.type }));
const W = 440, H = 300, COLS = 4, PER = 12;
const sheets = Math.ceil(items.length / PER);
const meta = [];
for (let s = 0; s < sheets; s++) {
  const chunk = items.slice(s * PER, (s + 1) * PER);
  const comps = [];
  for (let i = 0; i < chunk.length; i++) {
    const it = chunk[i];
    const file = path.join('public', it.image.replace(/^\//, ''));
    const img = sharp(fs.readFileSync(file));
    const m = await img.metadata();
    const buf = await sharp(fs.readFileSync(file)).resize(W - 8, H - 30, { fit: 'inside', background: '#fff' }).png().toBuffer();
    const tm = await sharp(buf).metadata();
    // overlay of the centered 16:9 crop used by cards
    const cropH = Math.min(tm.height, Math.round(tm.width * 9 / 16));
    const top = Math.round((tm.height - cropH) / 2);
    const overlay = Buffer.from(`<svg width="${tm.width}" height="${tm.height}"><rect x="0" y="${top}" width="${tm.width}" height="${cropH}" fill="none" stroke="red" stroke-width="3"/></svg>`);
    const label = Buffer.from(`<svg width="${W}" height="26"><text x="4" y="18" font-size="15" font-family="Arial" fill="#000">#${s * PER + i} ${it.slug.slice(0, 38)} ${m.width}x${m.height}</text></svg>`);
    const cell = await sharp({ create: { width: W, height: H, channels: 3, background: '#e5e7eb' } })
      .composite([{ input: await sharp(buf).composite([{ input: overlay }]).png().toBuffer(), left: 4, top: 28 }, { input: label, left: 0, top: 0 }]).png().toBuffer();
    comps.push({ input: cell, left: (i % COLS) * W, top: Math.floor(i / COLS) * H });
    meta.push({ n: s * PER + i, slug: it.slug, image: it.image, w: m.width, h: m.height });
  }
  await sharp({ create: { width: W * COLS, height: H * Math.ceil(chunk.length / COLS), channels: 3, background: '#fff' } }).composite(comps).jpeg({ quality: 80 }).toFile(path.join(out, `sheet-${s + 1}.jpg`));
}
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(meta, null, 1));
console.log('items', items.length, 'sheets', sheets);
