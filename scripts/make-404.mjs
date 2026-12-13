// Writes dist/404.html and dist/.nojekyll so direct SPA routes work cleanly on GitHub Pages.
import fs from 'node:fs';
import path from 'node:path';

let base = (process.env.VITE_BASE || '/').replace(/\/+/g, '/');
if (!base.startsWith('/')) base = `/${base}`;
if (!base.endsWith('/')) base = `${base}/`;

const dist = path.resolve('dist');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Redirecting…</title><script>
sessionStorage.setItem('obpf_redirect', location.pathname + location.search + location.hash);
location.replace(${JSON.stringify(base)});
</script></head><body></body></html>
`;

fs.writeFileSync(path.join(dist, '404.html'), html);
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log(`GitHub Pages 404 redirect ready (base=${base})`);
