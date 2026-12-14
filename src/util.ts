import type { MenuItem, Site } from './types';

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T | null =>
  root.querySelector<T>(sel);

export function menuHref(item: MenuItem): string | null {
  if (item.href) return item.href;
  if (item.slug) return `/${item.slug}`;
  return null;
}
export const isExternal = (u: string) => /^https?:\/\//i.test(u);

const TRUSTED_EMBED_HOSTS = [
  'flippingbook.com', 'issuu.com', 'fliphtml5.com', 'anyflip.com', 'flipsnack.com',
  'heyzine.com', 'publuu.com', 'simplebooklet.com', 'calameo.com', 'paperturn-view.com',
  'paperturn.com', 'yumpu.com', 'joomag.com', 'publitas.com', 'flowpaper.com',
  '3dissue.net', 'designrr.page', 'flipbuilder.com', 'dearflip.com', 'obparks.org',
  'obparksfoundation.org', 'lglforms.com', 'activecommunities.com', 'jotfor.ms',
  'jotform.io', 'jotform.com', 'typeform.com', 'canva.com', 'padlet.com', 'padlet.org',
  'vimeo.com', 'youtube.com',
];

export function normalizeEmbedUrl(raw: string): string {
  const s = raw.trim();
  return s.startsWith('//') ? `https:${s}` : s;
}

export function isTrustedEmbedScript(src: string): boolean {
  try {
    const u = new URL(normalizeEmbedUrl(src));
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return TRUSTED_EMBED_HOSTS.some((d) => h === d || h.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'page';
}

export function findMenuItem(menu: MenuItem[], pred: (m: MenuItem) => boolean): { item: MenuItem; parent: MenuItem | null } | null {
  for (const m of menu) {
    if (pred(m)) return { item: m, parent: null };
    for (const c of m.children || []) if (pred(c)) return { item: c, parent: m };
  }
  return null;
}

export function removeMenuItem(site: Site, id: string): void {
  site.menu = site.menu.filter((m) => m.id !== id);
  for (const m of site.menu) if (m.children) m.children = m.children.filter((c) => c.id !== id);
}

export function uid(prefix = 'm'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function toast(msg: string, kind: 'ok' | 'err' = 'ok'): void {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  window.clearTimeout((t as any)._h);
  (t as any)._h = window.setTimeout(() => t!.classList.remove('show'), 2800);
}

export function setTitle(title: string, site?: Site): void {
  document.title = site && title !== site.name ? `${title} | ${site.name}` : title;
}

export const BASE = String(((import.meta as any).env?.BASE_URL as string) || '/').replace(/\/+$/, '');

export function appUrl(p: string): string {
  if (!BASE || !p.startsWith('/') || p.startsWith('//')) return p;
  if (p === BASE || p.startsWith(BASE + '/')) return p;
  return BASE + p;
}

export function stripBase(pathname: string): string {
  if (!BASE) return pathname || '/';
  if (pathname === BASE) return '/';
  if (pathname.startsWith(BASE + '/')) return pathname.slice(BASE.length) || '/';
  return pathname || '/';
}

export function rewriteHtmlBase(html: string): string {
  if (!BASE) return html;
  const prefix = (u: string) => (u === BASE || u.startsWith(BASE + '/') ? u : BASE + u);
  return html
    .replace(/\b(href|src)="(\/(?!\/)[^"]*)"/gi, (_, attr, u) => `${attr}="${prefix(u)}"`)
    .replace(/url\('(\/(?!\/)[^']*)'\)/gi, (_, u) => `url('${prefix(u)}')`);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}
