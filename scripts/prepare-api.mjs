// Copies the migrated content (/content) into api/seed so the API can serve it until staff make their first edit.
import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve('content');
const dst = path.resolve('api', 'seed');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log(`Seed copied: ${fs.readdirSync(path.join(dst, 'pages')).length} pages -> api/seed`);
