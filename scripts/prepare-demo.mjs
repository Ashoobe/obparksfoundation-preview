// Copies content/ into public/demo-data/ so the static preview can run without an API server.
import fs from 'node:fs';
import path from 'node:path';

const content = path.resolve('content');
const pagesDir = path.join(content, 'pages');
const out = path.resolve('public', 'demo-data');
const outPages = path.join(out, 'pages');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(outPages, { recursive: true });
fs.copyFileSync(path.join(content, 'site.json'), path.join(out, 'site.json'));

const index = fs.readdirSync(pagesDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => {
    const raw = fs.readFileSync(path.join(pagesDir, f), 'utf8');
    fs.writeFileSync(path.join(outPages, f), raw);
    const { html, ...summary } = JSON.parse(raw);
    return summary;
  })
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

fs.writeFileSync(path.join(out, 'pages-index.json'), JSON.stringify(index));
console.log(`Demo bundle ready: ${index.length} pages -> public/demo-data`);
