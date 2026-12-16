// Local development API (mirrors the Azure Functions API in /api) that stores content on disk.
// Used only by `npm run dev` so the site and the staff admin can be tried without any Azure resources.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONTENT = path.join(ROOT, 'content');
const PAGES = path.join(CONTENT, 'pages');
const UPLOADS = path.join(ROOT, '.dev-data', 'uploads');
const MESSAGES = path.join(ROOT, '.dev-data', 'messages.json');

const json = (res, code, body) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
};
const readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(e); } });
  req.on('error', reject);
});
const safeSlug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
const MIME = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

export function devApi() {
  return {
    name: 'obpf-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        if (!url.pathname.startsWith('/api/')) return next();
        const parts = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
        try {
          // Dev mode: the "signed in" user is always allowed. In Azure, /api writes require Entra ID sign-in.
          if (parts[0] === 'me') return json(res, 200, { authorized: true, user: 'Foundation Staff', dev: true });

          if (parts[0] === 'site') {
            const file = path.join(CONTENT, 'site.json');
            if (req.method === 'GET') return json(res, 200, JSON.parse(fs.readFileSync(file, 'utf8')));
            if (req.method === 'PUT') { fs.writeFileSync(file, JSON.stringify(await readBody(req), null, 2)); return json(res, 200, { ok: true }); }
          }

          if (parts[0] === 'pages') {
            const slug = safeSlug(parts[1]);
            if (!slug) {
              const type = url.searchParams.get('type');
              const all = url.searchParams.get('all') === '1';
              const list = fs.readdirSync(PAGES).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(PAGES, f), 'utf8')))
                .filter((p) => (!type || p.type === type) && (all || p.published !== false))
                .map(({ html, ...rest }) => rest)
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
              return json(res, 200, list);
            }
            const file = path.join(PAGES, `${slug}.json`);
            if (req.method === 'GET') {
              if (!fs.existsSync(file)) return json(res, 404, { error: 'not found' });
              return json(res, 200, JSON.parse(fs.readFileSync(file, 'utf8')));
            }
            if (req.method === 'PUT') {
              const body = await readBody(req);
              body.slug = slug;
              body.updated = new Date().toISOString();
              fs.writeFileSync(file, JSON.stringify(body, null, 2));
              return json(res, 200, { ok: true });
            }
            if (req.method === 'DELETE') { if (fs.existsSync(file)) fs.unlinkSync(file); return json(res, 200, { ok: true }); }
          }

          if (parts[0] === 'upload' && req.method === 'POST') {
            const { name, data } = await readBody(req);
            const ext = path.extname(name || '').toLowerCase();
            const base = safeSlug(path.basename(name || 'file', ext)) || 'file';
            const final = `${Date.now().toString(36)}-${base}${ext}`;
            fs.mkdirSync(UPLOADS, { recursive: true });
            fs.writeFileSync(path.join(UPLOADS, final), Buffer.from(data, 'base64'));
            return json(res, 200, { url: `/api/media/${final}`, name: final });
          }

          if (parts[0] === 'media' && parts[1]) {
            const file = path.join(UPLOADS, path.basename(parts[1]));
            if (!fs.existsSync(file)) return json(res, 404, { error: 'not found' });
            res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
            return res.end(fs.readFileSync(file));
          }

          if (parts[0] === 'contact' && req.method === 'POST') {
            const body = await readBody(req);
            if (body.website) return json(res, 200, { ok: true }); // honeypot
            const all = fs.existsSync(MESSAGES) ? JSON.parse(fs.readFileSync(MESSAGES, 'utf8')) : [];
            all.unshift({ ...body, received: new Date().toISOString() });
            fs.mkdirSync(path.dirname(MESSAGES), { recursive: true });
            fs.writeFileSync(MESSAGES, JSON.stringify(all, null, 2));
            return json(res, 200, { ok: true });
          }

          if (parts[0] === 'messages') {
            return json(res, 200, fs.existsSync(MESSAGES) ? JSON.parse(fs.readFileSync(MESSAGES, 'utf8')) : []);
          }
          return json(res, 404, { error: 'unknown route' });
        } catch (e) {
          return json(res, 500, { error: String(e && e.message ? e.message : e) });
        }
      });
    },
  };
}
