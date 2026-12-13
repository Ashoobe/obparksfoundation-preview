import type { Page, PageSummary, Site } from './types';
import { appUrl } from './util';

const K_SITE = 'obpf_demo_site_v2';
const K_PAGES = 'obpf_demo_pages';
const K_DEL = 'obpf_demo_deleted';
const K_MSGS = 'obpf_demo_msgs';

let modePromise: Promise<'live' | 'demo'> | null = null;
let cachedFirstSite: Site | null = null;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* quota */ }
}

async function detectMode(): Promise<'live' | 'demo'> {
  if (!modePromise) {
    modePromise = (async () => {
      try {
        const res = await fetch('/api/site');
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          cachedFirstSite = (await res.json()) as Site;
          return 'live';
        }
      } catch { /* static hosting with no API */ }
      return 'demo';
    })();
  }
  return modePromise;
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error || msg; } catch { /* ignore */ }
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return res.json() as Promise<T>;
}

async function demoFetch<T>(url: string): Promise<T> {
  const res = await fetch(appUrl(url));
  if (!res.ok) throw Object.assign(new Error(res.statusText), { status: res.status });
  return res.json() as Promise<T>;
}

export const api = {
  async site(): Promise<Site> {
    if ((await detectMode()) === 'live') {
      if (cachedFirstSite) { const s = cachedFirstSite; cachedFirstSite = null; return s; }
      return req<Site>('/api/site');
    }
    const stored = readJson<Site | null>(K_SITE, null);
    return stored || demoFetch<Site>('/demo-data/site.json');
  },
  async saveSite(s: Site): Promise<unknown> {
    if ((await detectMode()) === 'live') return req('/api/site', { method: 'PUT', body: JSON.stringify(s) });
    writeJson(K_SITE, s);
    return { ok: true };
  },
  async pages(type?: 'page' | 'article', all = false): Promise<PageSummary[]> {
    if ((await detectMode()) === 'live') {
      return req<PageSummary[]>(`/api/pages?${type ? `type=${type}&` : ''}${all ? 'all=1' : ''}`);
    }
    const base = await demoFetch<PageSummary[]>('/demo-data/pages-index.json');
    const overrides = readJson<Record<string, Page>>(K_PAGES, {});
    const deleted = new Set(readJson<string[]>(K_DEL, []));
    const map = new Map<string, PageSummary>();
    for (const p of base) if (!deleted.has(p.slug)) map.set(p.slug, p);
    for (const [slug, full] of Object.entries(overrides)) {
      if (deleted.has(slug)) continue;
      const { html: _html, ...sum } = full;
      map.set(slug, sum);
    }
    return Array.from(map.values())
      .filter((p) => (!type || p.type === type) && (all || p.published !== false))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  },
  async page(slug: string): Promise<Page> {
    if ((await detectMode()) === 'live') return req<Page>(`/api/pages/${encodeURIComponent(slug)}`);
    const deleted = new Set(readJson<string[]>(K_DEL, []));
    if (deleted.has(slug)) throw Object.assign(new Error('Not found'), { status: 404 });
    const overrides = readJson<Record<string, Page>>(K_PAGES, {});
    if (overrides[slug]) return overrides[slug];
    return demoFetch<Page>(`/demo-data/pages/${encodeURIComponent(slug)}.json`);
  },
  async savePage(p: Page): Promise<unknown> {
    if ((await detectMode()) === 'live') return req(`/api/pages/${encodeURIComponent(p.slug)}`, { method: 'PUT', body: JSON.stringify(p) });
    const overrides = readJson<Record<string, Page>>(K_PAGES, {});
    overrides[p.slug] = { ...p, updated: new Date().toISOString() };
    writeJson(K_PAGES, overrides);
    const deleted = readJson<string[]>(K_DEL, []).filter((s) => s !== p.slug);
    writeJson(K_DEL, deleted);
    return { ok: true };
  },
  async deletePage(slug: string): Promise<unknown> {
    if ((await detectMode()) === 'live') return req(`/api/pages/${encodeURIComponent(slug)}`, { method: 'DELETE' });
    const overrides = readJson<Record<string, Page>>(K_PAGES, {});
    delete overrides[slug];
    writeJson(K_PAGES, overrides);
    const deleted = new Set(readJson<string[]>(K_DEL, []));
    deleted.add(slug);
    writeJson(K_DEL, Array.from(deleted));
    return { ok: true };
  },
  async me(): Promise<{ authorized: boolean; user: string | null; dev?: boolean; signedIn?: boolean }> {
    if ((await detectMode()) === 'live') return req('/api/me');
    return { authorized: true, user: 'team-preview (browser only)', dev: true };
  },
  async contact(data: Record<string, string>): Promise<unknown> {
    if ((await detectMode()) === 'live') return req('/api/contact', { method: 'POST', body: JSON.stringify(data) });
    const msgs = readJson<Record<string, string>[]>(K_MSGS, []);
    msgs.unshift({ ...data, received: new Date().toISOString() });
    writeJson(K_MSGS, msgs);
    return { ok: true };
  },
  async messages(): Promise<Record<string, string>[]> {
    if ((await detectMode()) === 'live') return req('/api/messages');
    return readJson<Record<string, string>[]>(K_MSGS, []);
  },
  async upload(file: File): Promise<{ url: string; name: string }> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
    if ((await detectMode()) === 'live') {
      const data = dataUrl.split(',')[1] || '';
      return req('/api/upload', { method: 'POST', body: JSON.stringify({ name: file.name, data }) });
    }
    return { url: dataUrl, name: file.name };
  },
};
