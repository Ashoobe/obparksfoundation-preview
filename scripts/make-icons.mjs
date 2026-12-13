// Builds the favicon / app icons from the Foundation's own logo (the sprouting-seed mark).
import fs from 'node:fs';
import sharp from 'sharp';

const svg = fs.readFileSync('public/themes/contrib/custom/logo.svg', 'utf8');
const mark = svg
  .replace(/viewBox="[^"]+"/, 'viewBox="2 0 42.4 83"')
  .replace(/style="enable-background:[^"]+"/, '')
  .replace('<svg ', '<svg width="42.4" height="83" ');
fs.writeFileSync('public/favicon.svg', mark);

for (const [name, size, transparent] of [['favicon-32.png', 32, true], ['apple-touch-icon.png', 180, false], ['icon-192.png', 192, false], ['icon-512.png', 512, false]]) {
  const pad = Math.round(size * 0.14);
  const m = await sharp(Buffer.from(mark), { density: 600 }).resize({ height: size - 2 * pad, fit: 'inside' }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: transparent ? { r: 0, g: 0, b: 0, alpha: 0 } : { r: 255, g: 255, b: 255, alpha: 1 } } })
    .composite([{ input: m, gravity: 'center' }]).png().toFile(`public/${name}`);
}
console.log('icons written');


