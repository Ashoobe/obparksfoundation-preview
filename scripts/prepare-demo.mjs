// Copies content/ into public/demo-data/ so the static preview can run without an API server,
// and generates public/search-index.json for fast site-wide full-text search.
import fs from 'node:fs';
import path from 'node:path';

const content = path.resolve('content');
const pagesDir = path.join(content, 'pages');
const out = path.resolve('public', 'demo-data');
const outPages = path.join(out, 'pages');

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ',
  ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', bull: '•',
};
function stripHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z0-9#]+);/gi, (m, g) => {
      const k = g.toLowerCase();
      if (ENTITIES[k]) return ENTITIES[k];
      if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16) || 32);
      if (k.startsWith('#')) return String.fromCodePoint(parseInt(k.slice(1), 10) || 32);
      return m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(outPages, { recursive: true });
fs.copyFileSync(path.join(content, 'site.json'), path.join(out, 'site.json'));

const searchDocs = [];
const index = fs.readdirSync(pagesDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => {
    const raw = fs.readFileSync(path.join(pagesDir, f), 'utf8');
    fs.writeFileSync(path.join(outPages, f), raw);
    const page = JSON.parse(raw);
    const { html, ...summary } = page;
    if (page.published !== false) {
      searchDocs.push({
        slug: page.slug,
        type: page.type,
        title: page.title,
        category: page.category || '',
        text: stripHtml(html),
        updated: page.updated || '',
      });
    }
    return summary;
  })
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

fs.writeFileSync(path.join(out, 'pages-index.json'), JSON.stringify(index));
fs.writeFileSync(path.join(path.resolve('public'), 'search-index.json'), JSON.stringify(searchDocs));
console.log(`Demo bundle ready: ${index.length} pages -> public/demo-data + public/search-index.json`);
