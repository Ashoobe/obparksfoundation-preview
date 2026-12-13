'use strict';
const { app } = require('@azure/functions');
const path = require('node:path');
const store = require('./store');

/* ---------- auth ----------
 * Azure Static Web Apps signs users in (Microsoft Entra ID) and passes the identity in x-ms-client-principal.
 * Write access additionally requires the signed-in email to be listed in the ADMIN_EMAILS app setting
 * (comma separated). If ADMIN_EMAILS is empty nobody can edit - a safe default.
 */
function principal(req) {
  const h = req.headers.get('x-ms-client-principal');
  if (!h) return null;
  try { return JSON.parse(Buffer.from(h, 'base64').toString('utf8')); } catch { return null; }
}
function adminList() {
  return (process.env.ADMIN_EMAILS || '').split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
}
function who(req) {
  const p = principal(req);
  if (!p || !(p.userRoles || []).includes('authenticated')) return { user: null, authorized: false };
  const user = String(p.userDetails || '').toLowerCase();
  return { user: p.userDetails, authorized: adminList().includes(user) };
}
const json = (status, body, headers = {}) => ({ status, jsonBody: body, headers: { 'Cache-Control': 'no-store', ...headers } });
const forbidden = () => json(403, { error: 'You are not authorized to make changes.' });
const slugOk = (s) => /^[a-z0-9][a-z0-9-]{0,90}$/.test(s || '');

/* Light defence-in-depth for HTML written by staff (the site CSP also blocks inline script). */
function sanitize(html) {
  return String(html || '')
    .replace(/<\s*script[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}

app.http('me', { route: 'me', methods: ['GET'], authLevel: 'anonymous', handler: async (req) => json(200, { ...who(req), signedIn: !!principal(req) }) });

app.http('site', {
  route: 'site', methods: ['GET', 'PUT'], authLevel: 'anonymous',
  handler: async (req) => {
    if (req.method === 'PUT') {
      if (!who(req).authorized) return forbidden();
      const body = await req.json();
      if (!body || !Array.isArray(body.menu)) return json(400, { error: 'invalid site' });
      await store.putSite(body);
      return json(200, { ok: true });
    }
    const s = await store.getSite();
    return s ? json(200, s, { 'Cache-Control': 'no-cache' }) : json(404, { error: 'site not configured' });
  },
});

app.http('pages', {
  route: 'pages/{slug?}', methods: ['GET', 'PUT', 'DELETE'], authLevel: 'anonymous',
  handler: async (req) => {
    const slug = req.params.slug;
    const admin = who(req).authorized;
    if (!slug) {
      const type = req.query.get('type');
      const all = req.query.get('all') === '1' && admin;
      const list = (await store.listPages())
        .filter((p) => (!type || p.type === type) && (all || p.published !== false))
        .map(({ html, ...rest }) => rest)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return json(200, list, { 'Cache-Control': 'no-cache' });
    }
    if (!slugOk(slug)) return json(400, { error: 'bad slug' });
    if (req.method === 'GET') {
      const p = await store.getPage(slug);
      if (!p || (p.published === false && !admin)) return json(404, { error: 'not found' });
      return json(200, p, { 'Cache-Control': 'no-cache' });
    }
    if (!admin) return forbidden();
    if (req.method === 'DELETE') { await store.deletePage(slug); return json(200, { ok: true }); }
    const body = await req.json();
    if (!body || typeof body.title !== 'string') return json(400, { error: 'invalid page' });
    body.slug = slug;
    body.html = sanitize(body.html);
    body.updated = new Date().toISOString();
    await store.putPage(slug, body);
    return json(200, { ok: true });
  },
});

const ALLOWED = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.pdf': 'application/pdf', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain', '.csv': 'text/csv',
};
app.http('upload', {
  route: 'upload', methods: ['POST'], authLevel: 'anonymous',
  handler: async (req) => {
    if (!who(req).authorized) return forbidden();
    const { name, data } = await req.json();
    const ext = path.extname(String(name || '')).toLowerCase();
    if (!ALLOWED[ext]) return json(400, { error: 'This file type is not allowed. Use images, PDF, Word, Excel or PowerPoint.' });
    const buf = Buffer.from(String(data || ''), 'base64');
    if (!buf.length || buf.length > 25 * 1024 * 1024) return json(400, { error: 'File is empty or larger than 25 MB.' });
    const base = path.basename(String(name), ext).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'file';
    const final = `${Date.now().toString(36)}-${base}${ext}`;
    await store.putMedia(final, buf, ALLOWED[ext]);
    return json(200, { url: `/api/media/${final}`, name: final });
  },
});

app.http('media', {
  route: 'media/{name}', methods: ['GET'], authLevel: 'anonymous',
  handler: async (req) => {
    const name = path.basename(req.params.name || '');
    const m = await store.getMedia(name);
    if (!m) return json(404, { error: 'not found' });
    return { status: 200, body: m.buffer, headers: { 'Content-Type': m.contentType, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } };
  },
});

app.http('contact', {
  route: 'contact', methods: ['POST'], authLevel: 'anonymous',
  handler: async (req) => {
    const b = await req.json();
    if (b.website) return json(200, { ok: true }); // honeypot
    const clip = (v, n) => String(v || '').slice(0, n);
    const msg = { name: clip(b.name, 120), email: clip(b.email, 160), phone: clip(b.phone, 40), address: clip(b.address, 200), city: clip(b.city, 80), state: clip(b.state, 40), zip: clip(b.zip, 20), comments: clip(b.comments, 4000), received: new Date().toISOString() };
    if (!msg.name || !/\S+@\S+\.\S+/.test(msg.email) || !msg.comments) return json(400, { error: 'Please fill in name, email and comments.' });
    await store.addMessage(msg);
    return json(200, { ok: true });
  },
});

app.http('messages', {
  route: 'messages', methods: ['GET'], authLevel: 'anonymous',
  handler: async (req) => (who(req).authorized ? json(200, await store.listMessages()) : forbidden()),
});
