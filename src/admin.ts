import { api } from './api';
import type { Layout, MenuItem, Page, PageSummary, Site } from './types';
import { appUrl, BASE, esc, findMenuItem, formatBytes, isExternal, isTrustedEmbedScript, menuHref, normalizeEmbedUrl, removeMenuItem, rewriteHtmlBase, slugify, toast, uid } from './util';

const RESERVED = new Set(['news', 'admin', 'documents', 'api', 'sites', 'themes', 'uploads', 'auth']);
const FONTS: [string, string][] = [
  ['Segoe UI', 'Segoe UI, system-ui, sans-serif'], ['Arial', 'Arial, Helvetica, sans-serif'], ['Georgia', 'Georgia, serif'],
  ['Trebuchet MS', 'Trebuchet MS, sans-serif'], ['Verdana', 'Verdana, sans-serif'], ['Times New Roman', 'Times New Roman, serif'], ['Courier New', 'Courier New, monospace'],
];
const COLORS = ['#0f172a', '#14532d', '#0f2942', '#b45309', '#c2410c', '#b91c1c', '#6d28d9'];
const THEMES: [Site['theme'], string, string][] = [
  ['parkland', 'Parkland Emerald & Gold', 'linear-gradient(135deg,#14532d,#d97706)'],
  ['heritage', 'Heritage Navy & Sage', 'linear-gradient(135deg,#0f2942,#2e7d5b)'],
  ['meadow', 'Modern Meadow Teal', 'linear-gradient(135deg,#115e59,#ea580c)'],
];
const BOX_PRESETS: { name: string; fill: string; bg1: string; bg2: string; tc: string; bc: string; bw: string }[] = [
  { name: 'White', fill: 'solid', bg1: '#ffffff', bg2: '#f8fafc', tc: '#0f172a', bc: '#cbd5e1', bw: '1' },
  { name: 'Soft Sage', fill: 'gradient', bg1: '#f0fdf4', bg2: '#dcfce7', tc: '#0f172a', bc: '#86efac', bw: '1' },
  { name: 'Deep Parkland', fill: 'gradient', bg1: '#14532d', bg2: '#166534', tc: '#ffffff', bc: '#14532d', bw: '0' },
  { name: 'Warm Amber', fill: 'gradient', bg1: '#fffbeb', bg2: '#fef3c7', tc: '#0f172a', bc: '#f59e0b', bw: '2' },
  { name: 'Soft Slate', fill: 'solid', bg1: '#f1f5f9', bg2: '#e2e8f0', tc: '#0f172a', bc: '#94a3b8', bw: '1' },
  { name: 'Outline', fill: 'transparent', bg1: '#ffffff', bg2: '#f8fafc', tc: '#0f172a', bc: '#14532d', bw: '2' },
];

const PAGE_CATEGORIES: readonly string[] = [
  'News',
  'Donation & Giving',
  'Sponsors & Partners',
  'Events',
  'Parks & Projects',
  'Youth & Awards',
  'General & About',
];

function pageCategory(p: Pick<PageSummary, 'slug' | 'title' | 'summary' | 'type' | 'category'>): string {
  if (p.category && PAGE_CATEGORIES.includes(p.category)) return p.category;
  const txt = `${p.slug} ${p.title} ${p.summary || ''}`.toLowerCase();
  if (/sponsor|partner|donor|supporter|corporate/.test(txt)) return 'Sponsors & Partners';
  if (/donat|give-back|commemorative|memorial|fundrais|raffle|rao|giving|shop/.test(txt)) return 'Donation & Giving';
  if (/athlete|oak-leaf|legacy|youth|student|award|scholar/.test(txt)) return 'Youth & Awards';
  if (/winter-lights|concert|5k|pink-5k|brews|garage-sale|event|festival|ribbon|celebrat|night|series/.test(txt)) return 'Events';
  if (/playground|project|sanctuary|park|court|pickleball|honey|bee|trail|bench|brick|tree/.test(txt)) return 'Parks & Projects';
  if (p.type === 'article') return 'News';
  return 'General & About';
}

type Tab = 'pages' | 'picture' | 'files' | 'site';
interface State {
  site: Site; pages: PageSummary[]; page: Page | null; tab: Tab; dirty: boolean; root: HTMLElement;
  invalidate: () => Promise<void>; sel: Range | null; btn: HTMLAnchorElement | null; img: HTMLImageElement | null;
  box: HTMLElement | null; chip: HTMLAnchorElement | null; embed: HTMLElement | null;
  htmlMode: boolean; mobilePreview: boolean; hist: string[]; histIdx: number;
  pageQuery: string; pageCat: string; pageView: 'menu' | 'category'; pageSort: 'default' | 'az' | 'za'; user: string;
}
let S: State;
let globalsBound = false;
let tbar: HTMLElement, pop: HTMLElement;
let suppressEnterUntil = 0;
let histTimer = 0;
let dragItem: HTMLElement | null = null;
let dragAction: {
  mode: 'move' | 'resize';
  box: HTMLElement;
  moved: boolean;
  startX: number;
  startY: number;
  startLeftPx: number;
  startTopPx: number;
  startWidthPx: number;
  startHeightPx: number;
  edWidth: number;
  readout: HTMLElement;
} | null = null;

const editorEl = () => document.getElementById('a-editor') as HTMLElement | null;
const htmlEl = () => document.getElementById('a-html') as HTMLTextAreaElement | null;

/* ---------- contrast & sanitization helpers ---------- */
function parseHex(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function relLuminance([r, g, b]: [number, number, number]): number {
  const c = [r, g, b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrastRatio(hex1: string, hex2: string): number {
  const a = parseHex(hex1), b = parseHex(hex2);
  if (!a || !b) return 7;
  const l1 = relLuminance(a), l2 = relLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function autoTextColor(bgHex: string): string {
  return contrastRatio('#ffffff', bgHex) >= contrastRatio('#0f172a', bgHex) ? '#ffffff' : '#0f172a';
}
function wcagBadgeHtml(fg: string, bg: string): string {
  const ratio = contrastRatio(fg, bg);
  const pass = ratio >= 4.5;
  return `<span class="wcag-badge ${pass ? 'ok' : 'warn'}" title="WCAG 2.1 Level AA requires at least 4.5:1 contrast">${pass ? '✓ AA' : '⚠ Low'} ${ratio.toFixed(1)}:1</span>`;
}
function sanitizeHtml(raw: string, fallbackIframeTitle = 'Embedded content', defaultHeight = '650px'): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = raw;
  tpl.content.querySelectorAll('object, embed, link').forEach((n) => n.remove());
  tpl.content.querySelectorAll<HTMLScriptElement>('script').forEach((sc) => {
    const srcAttr = sc.getAttribute('src');
    if (srcAttr && isTrustedEmbedScript(srcAttr)) {
      sc.setAttribute('src', normalizeEmbedUrl(srcAttr));
      sc.textContent = '';
      for (const attr of Array.from(sc.attributes)) {
        if (attr.name.toLowerCase().startsWith('on')) sc.removeAttribute(attr.name);
      }
    } else {
      sc.remove();
    }
  });
  tpl.content.querySelectorAll<HTMLElement>('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'src') && /^javascript:/i.test(val)) el.removeAttribute(attr.name);
    }
    if (el.tagName === 'IFRAME') {
      const src = el.getAttribute('src');
      if (src?.trim().startsWith('//')) el.setAttribute('src', normalizeEmbedUrl(src));
      if (!el.getAttribute('title')?.trim()) el.setAttribute('title', fallbackIframeTitle);
      if (!el.getAttribute('loading')) el.setAttribute('loading', 'lazy');
      el.style.maxWidth = '100%';
      const par = el.parentElement;
      const inRatioBox = !!(par && (par.style.paddingTop || par.style.paddingBottom || par.style.aspectRatio || (par.style.height && par.style.height !== 'auto' && par.style.height !== '0px' && par.style.height !== '0')));
      if (!inRatioBox) {
        if (!el.getAttribute('width') && !el.style.width) el.style.width = '100%';
        const hAttr = (el.getAttribute('height') || '').trim();
        const hStyle = (el.style.height || '').trim();
        const needsHeight = (!hAttr || hAttr === '100%') && (!hStyle || hStyle === '100%') && !el.style.aspectRatio;
        if (needsHeight) {
          if (defaultHeight === '16/9') el.style.aspectRatio = '16 / 9';
          else el.style.height = defaultHeight;
        }
      }
    }
  });
  return tpl.innerHTML;
}

/* ---------- generic modal ---------- */
interface Field { key: string; label: string; type: 'text' | 'select' | 'textarea'; value?: string; options?: [string, string][]; placeholder?: string }
function modal(o: { title: string; fields: Field[]; ok?: string; okDanger?: boolean; warn?: string; note?: string; extra?: { key: string; label: string; danger?: boolean }[] }): Promise<{ action: string; values: Record<string, string> } | null> {
  return new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<form class="modal" role="dialog" aria-modal="true" aria-label="${esc(o.title)}"><h3>${esc(o.title)}</h3>
      ${o.warn ? `<div class="modal-warn">${o.warn}</div>` : ''}
      ${o.note ? `<p class="muted" style="margin:0;font-size:.85rem">${o.note}</p>` : ''}
      ${o.fields.map((f) => `<label>${esc(f.label)}${f.type === 'select'
        ? `<select name="${f.key}">${(f.options || []).map(([v, l]) => `<option value="${esc(v)}"${v === f.value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
        : f.type === 'textarea' ? `<textarea name="${f.key}" rows="3" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`
          : `<input type="text" name="${f.key}" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}" autocomplete="off">`}</label>`).join('')}
      <div class="foot">${(o.extra || []).map((e) => `<button type="button" class="adm-btn ${e.danger ? 'danger' : ''}" data-x="${e.key}" style="margin-right:auto">${esc(e.label)}</button>`).join('')}
        <button type="button" class="adm-btn" data-x="cancel">Cancel</button><button type="submit" class="adm-btn ${o.okDanger ? 'danger-fill' : 'primary'}">${esc(o.ok || 'OK')}</button></div></form>`;
    document.body.appendChild(bg);
    const form = bg.querySelector('form')!;
    const done = (action: string | null) => {
      const values: Record<string, string> = {};
      new FormData(form).forEach((v, k) => (values[k] = String(v)));
      bg.remove();
      resolve(action ? { action, values } : null);
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); done('ok'); });
    bg.addEventListener('click', (e) => { if (e.target === bg) done(null); });
    form.querySelectorAll<HTMLButtonElement>('[data-x]').forEach((b) => b.addEventListener('click', () => done(b.dataset.x === 'cancel' ? null : b.dataset.x!)));
    bg.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(null); });
    (form.querySelector('input,select,textarea') as HTMLElement | null)?.focus();
  });
}

/* ---------- mount ---------- */
export async function mountAdmin(app: HTMLElement, site: Site, invalidate: () => Promise<void>): Promise<void> {
  document.title = 'Staff Admin | ' + site.name;
  let me;
  try { me = await api.me(); } catch { me = { authorized: false, user: null, signedIn: false } as any; }
  if (!me.authorized) {
    const signedIn = !!me.user;
    app.innerHTML = `<div class="login-card"><h1 style="margin-top:0">Staff Admin</h1>
      ${signedIn ? `<p>Signed in as <b>${esc(me.user)}</b>, but this account is not on the Foundation staff list. Please ask the website administrator to add you.</p><p><a class="adm-btn" href="/.auth/logout?post_logout_redirect_uri=/">Sign out</a></p>`
        : `<p>Please sign in with your Oak Brook Park District Microsoft account.</p><p><a class="adm-btn primary" href="/.auth/login/aad?post_login_redirect_uri=/admin">Sign in with Microsoft</a></p>`}
      <p><a href="${appUrl('/')}">← Back to the website</a></p></div>`;
    return;
  }
  document.documentElement.dataset.theme = site.theme;
  const pages = await api.pages(undefined, true);
  S = { site, pages, page: null, tab: 'pages', dirty: false, root: app, invalidate, sel: null, btn: null, img: null, box: null, chip: null, embed: null, htmlMode: false, mobilePreview: false, hist: [], histIdx: -1, pageQuery: '', pageCat: 'All', pageView: 'menu', pageSort: 'default', user: me.user || 'staff' };
  tbar?.remove(); pop?.remove();
  tbar = document.createElement('div'); tbar.className = 'float-bar tbar'; tbar.hidden = true; tbar.id = 'tbar';
  pop = document.createElement('div'); pop.className = 'float-bar pop'; pop.hidden = true; pop.id = 'pop';
  document.body.append(tbar, pop);
  buildToolbar();
  renderFrame();
  bindGlobals();
  const first = new URLSearchParams(location.search).get('page');
  if (first) await openPage(first);
}

function renderFrame(): void {
  S.root.innerHTML = `
  <div class="adm">
    <aside class="adm-side" aria-label="Pages and settings">
      <div class="adm-side-head"><div><b>Foundation Studio</b><small>● ${esc(S.user)}</small></div>
        <button class="adm-btn primary small" data-act="new">+ New Page</button></div>
      <div class="adm-tabs" role="tablist">
        ${(['pages', 'picture', 'files', 'site'] as Tab[]).map((t) => `<button role="tab" class="adm-tab" data-act="tab" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
      </div>
      <div class="adm-panel" id="a-panel"></div>
    </aside>
    <div class="adm-main">
      <div class="adm-top">
        <div class="adm-crumb" id="a-crumb"></div>
        <div class="adm-actions">
          <button type="button" class="adm-btn" data-act="undo" id="a-undo" title="Undo (Ctrl+Z)" aria-label="Undo">↩ Undo</button>
          <button type="button" class="adm-btn" data-act="redo" id="a-redo" title="Redo (Ctrl+Y)" aria-label="Redo">↪ Redo</button>
          <button type="button" class="adm-btn" data-act="settings" id="a-settings">Page settings</button>
          <button type="button" class="adm-btn danger" data-act="delete-page" id="a-delete">Delete</button>
          <a class="adm-btn" id="a-preview" href="${appUrl('/')}" target="_blank" rel="noopener">Preview ↗</a>
          <a class="adm-btn" href="${appUrl('/')}">Exit</a>
          <button type="button" class="adm-btn primary" data-act="save" id="a-save">Publish</button>
        </div>
      </div>
      <div class="adm-body" id="a-body"></div>
    </div>
  </div>
  <input type="file" id="a-photo-file" accept="image/*" hidden>
  <input type="file" id="a-img-file" accept="image/*" hidden>
  <input type="file" id="a-doc-file" hidden>`;
  renderPanel(); renderTop(); renderSheet();
}

/* ---------- sidebar ---------- */
function renderPanel(): void {
  const panel = document.getElementById('a-panel')!;
  document.querySelectorAll<HTMLElement>('.adm-tab').forEach((b) => {
    const on = b.dataset.tab === S.tab;
    b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
  });
  if (S.tab === 'pages') panel.innerHTML = pagesPanel();
  else if (S.tab === 'picture') panel.innerHTML = picturePanel();
  else if (S.tab === 'files') panel.innerHTML = filesPanel();
  else { panel.innerHTML = sitePanel(); }
}

function treeBtn(m: MenuItem): string {
  const on = !!S.page && !!m.slug && m.slug === S.page.slug;
  if (m.slug) return `<button class="tree-btn ${on ? 'on' : ''}" data-act="open" data-slug="${esc(m.slug)}"><span class="tree-title">${esc(m.title)}</span></button>`;
  if (m.href) return `<button class="tree-btn" data-act="edit-link" data-id="${esc(m.id)}" title="${esc(m.href)}"><span class="tree-title">${esc(m.title)}</span> <span class="tree-ext">${isExternal(m.href) ? '↗ link' : 'built-in'}</span></button>`;
  return `<span class="tree-btn" style="cursor:default"><span class="tree-title">${esc(m.title)}</span></span>`;
}
function sortPages(list: PageSummary[]): PageSummary[] {
  if (S.pageSort === 'az') return [...list].sort((a, b) => a.title.localeCompare(b.title));
  if (S.pageSort === 'za') return [...list].sort((a, b) => b.title.localeCompare(a.title));
  return list;
}
function pageRow(p: PageSummary, badge?: string): string {
  const on = S.page?.slug === p.slug;
  return `<div class="tree-item"><button class="tree-btn ${on ? 'on' : ''}" data-act="open" data-slug="${esc(p.slug)}" title="${esc(p.title)}"><span class="tree-title">${p.published ? '' : '🚫 '}${esc(p.title)}</span>${badge ? `<span class="tree-cat">${esc(badge)}</span>` : ''}</button></div>`;
}
function pagesListHtml(): string {
  const q = S.pageQuery.trim().toLowerCase();
  const isFiltered = !!q || S.pageCat !== 'All' || S.pageView === 'category' || S.pageSort !== 'default';
  if (!isFiltered) {
    const inMenu = new Set<string>();
    const walk = (ms: MenuItem[]) => ms.forEach((m) => { if (m.slug) inMenu.add(m.slug); if (m.children) walk(m.children); });
    walk(S.site.menu);
    const others = S.pages.filter((p) => p.type === 'page' && !inMenu.has(p.slug));
    const articles = S.pages.filter((p) => p.type === 'article');
    return `<div class="adm-group" style="margin-top:0">Website menu</div>
      ${S.site.menu.map((m) => `<div class="tree-item">${treeBtn(m)}</div>${(m.children || []).length ? `<div class="tree-kids">${m.children!.map((c) => `<div class="tree-item">${treeBtn(c)}</div>`).join('')}</div>` : ''}`).join('')}
      ${others.length ? `<div class="adm-group">Pages not in the menu</div>${others.map((p) => pageRow(p)).join('')}` : ''}
      <div class="adm-group" style="display:flex;justify-content:space-between;align-items:center">News articles (${articles.length}) <button class="adm-btn small" data-act="new-article">+ New</button></div>
      ${articles.map((p) => pageRow(p)).join('')}`;
  }
  const matches = S.pages.filter((p) => {
    const cat = pageCategory(p);
    if (S.pageCat !== 'All' && cat !== S.pageCat) return false;
    if (!q) return true;
    return `${p.title} ${p.slug} ${p.summary || ''} ${cat}`.toLowerCase().includes(q);
  });
  const header = `<div class="adm-filter-meta"><span role="status" aria-live="polite">Showing ${matches.length} of ${S.pages.length}</span><button type="button" class="adm-btn small" data-act="preset-filters">Reset</button></div>`;
  if (!matches.length) return `${header}<p class="hint">No pages matched. Try a different word or click Reset.</p>`;
  if (S.pageView === 'category' && S.pageCat === 'All') {
    const groups = PAGE_CATEGORIES.map((cat) => {
      const list = sortPages(matches.filter((p) => pageCategory(p) === cat));
      if (!list.length) return '';
      return `<div class="adm-group">${esc(cat)} (${list.length})</div>${list.map((p) => pageRow(p, p.type === 'article' ? 'News' : 'Page')).join('')}`;
    }).filter(Boolean).join('');
    return `${header}${groups}`;
  }
  return `${header}${sortPages(matches).map((p) => pageRow(p, S.pageCat === 'All' ? pageCategory(p) : (p.type === 'article' ? 'News' : 'Page'))).join('')}`;
}
function updatePagesListOnly(): void {
  const el = document.getElementById('adm-pages-list');
  if (el) el.innerHTML = pagesListHtml();
}
function pagesPanel(): string {
  const counts = new Map<string, number>();
  PAGE_CATEGORIES.forEach((c) => counts.set(c, 0));
  S.pages.forEach((p) => { const c = pageCategory(p); counts.set(c, (counts.get(c) || 0) + 1); });
  return `<div class="adm-search-box">
      <div class="adm-search-in">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="adm-page-search" type="search" value="${esc(S.pageQuery)}" placeholder="Search ${S.pages.length} pages…" aria-label="Search pages and news">
      </div>
      <div class="adm-filter-row">
        <div class="adm-mini-toggle" role="group" aria-label="Organize pages">
          <button type="button" class="adm-btn ${S.pageView === 'menu' ? 'on' : ''}" data-act="pview" data-v="menu">Menu</button>
          <button type="button" class="adm-btn ${S.pageView === 'category' ? 'on' : ''}" data-act="pview" data-v="category">By Category</button>
        </div>
        <select id="adm-page-sort" aria-label="Sort pages">
          <option value="default" ${S.pageSort === 'default' ? 'selected' : ''}>Sort: Default</option>
          <option value="az" ${S.pageSort === 'az' ? 'selected' : ''}>Name A → Z</option>
          <option value="za" ${S.pageSort === 'za' ? 'selected' : ''}>Name Z → A</option>
        </select>
      </div>
      <div class="adm-cat-bar" role="group" aria-label="Filter pages by category">
        <button type="button" class="adm-cat-pill ${S.pageCat === 'All' ? 'on' : ''}" data-act="pcat" data-cat="All" aria-pressed="${S.pageCat === 'All' ? 'true' : 'false'}">All (${S.pages.length})</button>
        ${PAGE_CATEGORIES.map((c) => `<button type="button" class="adm-cat-pill ${S.pageCat === c ? 'on' : ''}" data-act="pcat" data-cat="${esc(c)}" aria-pressed="${S.pageCat === c ? 'true' : 'false'}">${esc(c)} (${counts.get(c) || 0})</button>`).join('')}
      </div>
    </div>
    <div id="adm-pages-list">${pagesListHtml()}</div>`;
}
function picturePanel(): string {
  const p = S.page;
  if (!p) return '<p class="hint">Open a page first to choose its picture.</p>';
  const opt = (l: Layout, label: string, sub: string) => `<button class="layout-opt ${p.layout === l ? 'on' : ''}" data-act="layout" data-layout="${l}"><span>${label}</span><small>${sub}</small></button>`;
  return `<h4>Page picture</h4><p class="hint">Where should this page’s main photo go?</p>
    ${opt('header', '🖼️ Top banner', 'Classic')}${opt('background', '🌄 Full background', 'Modern')}${opt('left', '◧ Picture on left', 'Split')}${opt('right', '◨ Picture on right', 'Split')}${opt('none', '📄 No picture', 'Text only')}
    <div style="margin-top:1rem;display:grid;gap:.5rem">
      ${p.image ? `<img src="${esc(appUrl(p.image))}" alt="" style="width:100%;border-radius:12px;border:1px solid var(--line)">` : ''}
      <button class="adm-btn" data-act="pick-photo">${p.image ? 'Change photo' : '+ Upload photo'}</button>
      ${p.image ? '<button class="adm-btn danger" data-act="remove-photo">Remove photo</button>' : ''}
    </div>
    <p class="hint" style="margin-top:1rem">To place pictures <b>inside the text</b>, use <b>+ Picture</b> under the page.</p>${framingControls(p)}`;
}
const FOCI: [string, string][] = [['50% 10%', 'Top (keeps faces in view)'], ['50% 30%', 'Upper part'], ['50% 50%', 'Center'], ['50% 85%', 'Lower part']];
function framingControls(p: Page): string {
  if (!p.image) return '';
  return `<div class="adm-group">Small preview cards</div><p class="hint">On the home page and News list this picture appears in a smaller frame.</p>
    <label class="field">Show the picture<select data-fr="fit"><option value="cover" ${p.fit !== 'contain' ? 'selected' : ''}>Fill the frame (may trim edges)</option><option value="contain" ${p.fit === 'contain' ? 'selected' : ''}>Show the whole picture</option></select></label>
    <label class="field">Keep this part visible<select data-fr="focus">${FOCI.map(([v, l]) => `<option value="${v}" ${(p.focus || '50% 30%') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
}
function filesPanel(): string {
  return `<h4>Public files &amp; downloads</h4><p class="hint">Anything uploaded here appears on the public <a href="${appUrl('/documents')}" target="_blank">Documents</a> page and can be linked from any page.</p>
    <button class="adm-btn primary" data-act="upload-doc" style="width:100%;margin-bottom:.8rem">+ Upload a file (PDF, Word, Excel…)</button>
    ${S.site.files.map((f, i) => `<div class="file-row"><span title="${esc(f.name)}">📄 ${esc(f.name)}</span><span style="display:flex;gap:.3rem;flex:none">
      <button class="adm-btn small" data-act="insert-file" data-i="${i}">Insert</button><button class="adm-btn small danger" data-act="del-file" data-i="${i}">Remove</button></span></div>`).join('') || '<p class="hint">No files yet.</p>'}`;
}
function sitePanel(): string {
  const s = S.site, h = s.home, f = s.footer;
  const inp = (id: string, label: string, v: string, ta = false) => `<label class="field">${label}${ta ? `<textarea id="${id}" rows="4">${esc(v)}</textarea>` : `<input type="text" id="${id}" value="${esc(v)}">`}</label>`;
  return `<h4>Colors &amp; look</h4>
    ${THEMES.map(([k, n, g]) => `<button class="theme-opt ${s.theme === k ? 'on' : ''}" data-act="theme" data-theme="${k}"><span class="theme-dot" style="background:${g}"></span>${n}</button>`).join('')}
    <div class="adm-group">Home page banner</div>
    ${inp('s-title', 'Headline', h.title)}${inp('s-text', 'Text', h.text, true)}${inp('s-cta', 'Button text', h.ctaText)}${inp('s-ctaurl', 'Button link', h.ctaUrl)}
    <div class="adm-group">Donate button &amp; contact info</div>
    ${inp('s-donate', 'Donate button link (header)', s.donateUrl)}${inp('s-phone', 'Phone', f.phone)}${inp('s-addr', 'Address', f.address)}${inp('s-hours', 'Hours', f.hours)}${inp('s-email', 'Email', f.email)}
    <button class="adm-btn primary" data-act="save-site" style="width:100%">Save site settings</button>
    <div class="adm-group">Contact form messages</div>
    <button class="adm-btn" data-act="messages" style="width:100%">Show messages</button><div id="a-msgs" style="margin-top:.6rem"></div>`;
}

/* ---------- top bar & sheet ---------- */
function pagePath(): string {
  const p = S.page;
  if (!p) return 'Nothing open';
  if (p.type === 'article') return `News / ${p.title}`;
  const f = findMenuItem(S.site.menu, (m) => m.slug === p.slug);
  return f?.parent ? `${f.parent.title} / ${p.title}` : p.title;
}
function syncHistoryButtons(): void {
  const u = document.getElementById('a-undo') as HTMLButtonElement | null;
  const r = document.getElementById('a-redo') as HTMLButtonElement | null;
  if (u) u.disabled = !S.page || S.histIdx <= 0;
  if (r) r.disabled = !S.page || S.histIdx >= S.hist.length - 1;
}
function resetHistory(): void {
  window.clearTimeout(histTimer);
  const snap = S.page ? (S.htmlMode ? (htmlEl()?.value || S.page.html) : cleanEditorHtml()) : '';
  S.hist = S.page ? [snap] : [];
  S.histIdx = S.page ? 0 : -1;
  syncHistoryButtons();
}
function pushHistory(immediate = false): void {
  if (!S.page) return;
  const run = () => {
    const snap = S.htmlMode ? (htmlEl()?.value || '') : cleanEditorHtml();
    if (S.hist[S.histIdx] === snap) return;
    S.hist = S.hist.slice(0, S.histIdx + 1);
    S.hist.push(snap);
    if (S.hist.length > 40) S.hist.shift();
    S.histIdx = S.hist.length - 1;
    syncHistoryButtons();
  };
  window.clearTimeout(histTimer);
  if (immediate) run();
  else histTimer = window.setTimeout(run, 380);
}
function applyHistory(dir: -1 | 1): void {
  if (!S.page) return;
  window.clearTimeout(histTimer);
  const next = S.histIdx + dir;
  if (next < 0 || next >= S.hist.length) return;
  S.histIdx = next;
  const snap = S.hist[next];
  closePop();
  tbar.hidden = true;
  if (S.htmlMode) {
    const ta = htmlEl();
    if (ta) ta.value = snap;
  } else {
    const ed = editorEl();
    if (ed) {
      ed.innerHTML = rewriteHtmlBase(snap);
      lockInlineBlocks();
      enhanceBoxes();
      fitEditorHeight();
    }
  }
  S.dirty = true;
  renderTop();
  syncHistoryButtons();
}

function renderTop(): void {
  const p = S.page;
  document.getElementById('a-crumb')!.innerHTML = p ? `Editing: <b>${esc(pagePath())}</b>${S.dirty ? ' <span style="color:#b45309">• unsaved changes</span>' : ''}` : 'Choose a page on the left to start editing';
  (document.getElementById('a-settings') as HTMLButtonElement).disabled = !p;
  (document.getElementById('a-delete') as HTMLButtonElement).disabled = !p;
  (document.getElementById('a-save') as HTMLButtonElement).disabled = !p;
  const prev = document.getElementById('a-preview') as HTMLAnchorElement;
  prev.href = appUrl(p ? (p.type === 'article' ? `/news/${p.slug}` : `/${p.slug}`) : '/');
  syncHistoryButtons();
}

function renderDashboard(): string {
  const pages = S.pages.filter((x) => x.type === 'page');
  const articles = S.pages.filter((x) => x.type === 'article');
  const themeName = THEMES.find(([k]) => k === S.site.theme)?.[1] || S.site.theme;
  return `<div class="adm-dash">
    <section class="adm-dash-hero">
      <div>
        <p class="eyebrow" style="color:#fde68a">Foundation Studio</p>
        <h2>Welcome back</h2>
        <p class="adm-dash-sub">Manage Oak Brook Park District Foundation pages, news stories, photos, and public downloads. Active theme: <b>${esc(themeName)}</b>.</p>
      </div>
      <div class="adm-dash-stats">
        <div class="adm-stat"><b>${pages.length}</b><span>Website pages</span></div>
        <div class="adm-stat"><b>${articles.length}</b><span>News stories</span></div>
        <div class="adm-stat"><b>${S.site.files.length}</b><span>Public files</span></div>
      </div>
    </section>

    <div class="adm-quick-grid">
      <button type="button" class="adm-qcard" data-act="new"><b>+ Create a New Page</b><span>Add a page and place it in the menu or submenu.</span></button>
      <button type="button" class="adm-qcard" data-act="new-article"><b>+ Post a News Story</b><span>Share an event announcement, recap, or highlight.</span></button>
      <button type="button" class="adm-qcard" data-act="tab" data-tab="files"><b>Upload Public Files</b><span>Add PDFs, flyers, or forms to Documents.</span></button>
      <button type="button" class="adm-qcard" data-act="tab" data-tab="site"><b>Homepage &amp; Theme</b><span>Edit hero banner, colors, Donate link, or contact info.</span></button>
    </div>

    <div class="adm-dash-cols">
      <div class="adm-dash-panel">
        <div class="adm-dash-head"><h3>Key Website Pages</h3></div>
        <div class="adm-dash-list">${pages.slice(0, 6).map((x) => `<button type="button" class="adm-dash-row" data-act="open" data-slug="${esc(x.slug)}"><span>${esc(x.title)}</span><small>Edit →</small></button>`).join('')}</div>
      </div>
      <div class="adm-dash-panel">
        <div class="adm-dash-head"><h3>Latest News Stories</h3><button type="button" class="adm-btn small" data-act="new-article">+ New Story</button></div>
        <div class="adm-dash-list">${articles.slice(0, 6).map((x) => `<button type="button" class="adm-dash-row" data-act="open" data-slug="${esc(x.slug)}"><span>${esc(x.title)}</span><small>Edit →</small></button>`).join('')}</div>
      </div>
    </div>
  </div>`;
}

function renderSheet(): void {
  const body = document.getElementById('a-body')!;
  const p = S.page;
  hideFloating();
  if (!p) { body.innerHTML = renderDashboard(); return; }
  const L = p.image || p.layout === 'none' ? p.layout : p.layout;
  const photo = L === 'header' || L === 'left' || L === 'right'
    ? `<div class="sheet-photo" data-act="pick-photo" title="Click to change the picture">${p.image ? `<img src="${esc(appUrl(p.image))}" alt="">` : '<div class="photo-ph">+ Click to add a photo</div>'}</div>` : '';
  const bgStyle = L === 'background' && p.image ? `style="background:linear-gradient(135deg,rgba(5,46,22,.7),rgba(21,128,61,.5)),url('${esc(appUrl(p.image))}') center/cover"` : '';
  body.innerHTML = `<div class="sheet-bar">
      <span class="adm-hint-pill">✨ Highlight text to format, click any box/button to style, or drag <b>⋮⋮ Move</b> and the bottom-right corner to place &amp; resize.</span>
      <div class="sheet-controls">
        <div class="mode-toggle" role="group" aria-label="Preview screen width">
          <button type="button" class="adm-btn pill ${!S.mobilePreview ? 'on' : ''}" data-act="vp-desktop">Desktop</button>
          <button type="button" class="adm-btn pill ${S.mobilePreview ? 'on' : ''}" data-act="vp-mobile">Phone</button>
        </div>
        <div class="mode-toggle" role="group" aria-label="Editor view mode">
          <button type="button" class="adm-btn pill ${!S.htmlMode ? 'on' : ''}" data-act="mode-visual">Visual</button>
          <button type="button" class="adm-btn pill ${S.htmlMode ? 'on' : ''}" data-act="mode-html">HTML</button>
        </div>
      </div>
    </div>
    <div class="sheet layout-${L}${S.mobilePreview ? ' mobile-preview' : ''}" ${bgStyle}>${photo}
      <div class="sheet-inner">
        <input class="title-input" id="a-title" value="${esc(p.title)}" aria-label="Page title" placeholder="Page title">
        <div class="doc-editor admin-canvas" id="a-editor" contenteditable="true" spellcheck="true" aria-label="Page content"${S.htmlMode ? ' hidden' : ''}>${rewriteHtmlBase(p.html)}</div>
        <textarea class="html-editor" id="a-html" aria-label="Page HTML source" spellcheck="false"${S.htmlMode ? '' : ' hidden'}>${S.htmlMode ? esc(p.html) : ''}</textarea>
        ${p.special === 'contact' ? '<p class="muted" style="font-size:.85rem">ℹ️ The contact form is added automatically below this text.</p>' : ''}
        <div class="add-bar"><span>+ Add to page:</span>
          <button class="adm-btn small pill primary" data-act="add-box">Box / Card</button>
          <button class="adm-btn small pill" data-act="add-button">Button</button>
          <button class="adm-btn small pill" data-act="add-picture">Picture</button>
          <button class="adm-btn small pill" data-act="add-file">Downloadable file</button>
          <button class="adm-btn small pill" data-act="add-callout">Info box</button>
          <button class="adm-btn small pill" data-act="add-video">HTML / Embed</button>
          <button class="adm-btn small pill" data-act="add-line">Divider</button></div>
      </div></div>`;
  lockInlineBlocks();
  enhanceBoxes();
  fitEditorHeight();
}
function lockInlineBlocks(): void {
  editorEl()?.querySelectorAll('a.cms-btn, .file-chip, .embed-frame, .cms-html-block').forEach((n) => {
    n.setAttribute('contenteditable', 'false');
    if (n.matches('a.cms-btn, .file-chip')) n.setAttribute('draggable', 'true');
  });
}

function cleanEditorHtml(): string {
  const ed = editorEl();
  if (!ed) return '';
  const clone = ed.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.cms-box-bar, .cms-box-resizer, .drag-readout, .cms-script-note').forEach((n) => n.remove());
  clone.querySelectorAll('[contenteditable]').forEach((n) => n.removeAttribute('contenteditable'));
  clone.querySelectorAll('[draggable]').forEach((n) => n.removeAttribute('draggable'));
  clone.querySelectorAll('.sel, .dragging, .resizing, .drop-over').forEach((n) => {
    n.classList.remove('sel', 'dragging', 'resizing', 'drop-over');
    if (!n.getAttribute('class')?.trim()) n.removeAttribute('class');
  });
  return BASE ? clone.innerHTML.replace(new RegExp(`(href|src)="${BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/[^"]*)"`, 'gi'), '$1="$2"') : clone.innerHTML;
}

function captureEditor(): void {
  const ed = editorEl();
  if (!S.page) return;
  if (S.htmlMode) {
    const ta = htmlEl();
    if (ta) {
      const clean = sanitizeHtml(ta.value);
      S.page.html = BASE ? clean.replace(new RegExp(`(href|src)="${BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/[^"]*)"`, 'gi'), '$1="$2"') : clean;
    }
  } else if (ed) {
    S.page.html = cleanEditorHtml();
  }
  const t = document.getElementById('a-title') as HTMLInputElement | null;
  if (t) S.page.title = t.value;
}

function switchEditorMode(toHtml: boolean): void {
  if (!S.page || S.htmlMode === toHtml) return;
  closePop();
  tbar.hidden = true;
  if (toHtml) {
    S.page.html = cleanEditorHtml();
    S.htmlMode = true;
    const ed = editorEl(), ta = htmlEl();
    if (ed && ta) { ed.hidden = true; ta.hidden = false; ta.value = S.page.html; ta.focus(); }
  } else {
    const ta = htmlEl(), ed = editorEl();
    if (ta && ed) {
      S.page.html = sanitizeHtml(ta.value);
      S.htmlMode = false;
      ta.hidden = true; ed.hidden = false;
      ed.innerHTML = rewriteHtmlBase(S.page.html);
      lockInlineBlocks();
      enhanceBoxes();
      fitEditorHeight();
    }
  }
  document.querySelector('[data-act="mode-visual"]')?.classList.toggle('on', !S.htmlMode);
  document.querySelector('[data-act="mode-html"]')?.classList.toggle('on', S.htmlMode);
  pushHistory(true);
}

/* ---------- page actions ---------- */
async function confirmLeave(): Promise<boolean> {
  if (!S.dirty) return true;
  return window.confirm('You have unsaved changes on this page. Leave without publishing?');
}
async function openPage(slug: string): Promise<void> {
  if (!(await confirmLeave())) return;
  try {
    S.page = await api.page(slug);
    S.dirty = false;
    S.sel = null;
    S.htmlMode = false;
    S.mobilePreview = false;
    renderPanel(); renderTop(); renderSheet();
    resetHistory();
  } catch { toast('Could not open that page.', 'err'); }
}
async function savePage(): Promise<void> {
  if (!S.page) return;
  captureEditor();
  if (!S.page.title.trim()) { toast('Please give the page a title.', 'err'); return; }
  const btn = document.getElementById('a-save') as HTMLButtonElement;
  btn.disabled = true; btn.textContent = 'Publishing…';
  try {
    await api.savePage(S.page);
    await api.saveSite(S.site);
    const { html, ...sum } = S.page;
    const i = S.pages.findIndex((x) => x.slug === sum.slug);
    if (i >= 0) S.pages[i] = sum; else S.pages.push(sum);
    S.dirty = false;
    await S.invalidate();
    toast('Published! The public website is updated.');
  } catch (e: any) { toast(`Could not publish: ${e.message}`, 'err'); }
  btn.disabled = false; btn.textContent = 'Publish';
  renderTop(); renderPanel();
}

function locationOptions(): [string, string][] {
  return [['none', 'Not in the menu'], ['top', 'Top-level menu bar'], ...S.site.menu.map((m) => [`sub:${m.id}`, `Submenu under → ${m.title}`] as [string, string])];
}
function applyLocation(slug: string, title: string, loc: string): void {
  const found = findMenuItem(S.site.menu, (m) => m.slug === slug);
  const keep: MenuItem = found?.item || { id: uid(), title, slug };
  if (found) removeMenuItem(S.site, found.item.id);
  if (loc === 'none') return;
  if (loc === 'top') { S.site.menu.push(keep); return; }
  const parent = S.site.menu.find((m) => `sub:${m.id}` === loc);
  if (parent) { parent.children = parent.children || []; parent.children.push({ id: keep.id, title: keep.title, slug }); }
}

function pageTemplateHtml(tpl: string): string {
  const donate = esc(S.site.donateUrl);
  if (tpl === 'event') {
    return `<p>Share event overview, date, location, and registration details here.</p>
<div class="cms-box" data-pos="flow" data-align="full" data-fill="gradient" data-bg1="#f0fdf4" data-bg2="#dcfce7" data-angle="135" data-tc="#0f172a" data-bw="1" data-bc="#86efac" data-bs="solid" data-rad="16" data-pad="22" data-sh="soft" data-w="100" data-z="2"><div class="cms-box-body"><h2>Join &amp; Support</h2><p>Date, time, and park location details. Click below to participate or donate.</p><p><a class="cms-btn" href="${donate}" target="_blank" rel="noopener" data-style="solid" data-bg1="#14532d" data-bg2="#15803d" data-text="light" data-size="md" data-radius="999px" style="padding:11px 24px;font-size:15px;border-radius:999px;background:#14532d;color:#ffffff;border:0;box-shadow:0 6px 14px rgba(15,23,42,.18)">Donate Now ↗</a></p></div></div><p><br></p>`;
  }
  if (tpl === 'two-col') {
    return `<div class="cms-box" data-pos="flow" data-align="side" data-fill="gradient" data-bg1="#f0fdf4" data-bg2="#dcfce7" data-angle="135" data-tc="#0f172a" data-bw="1" data-bc="#86efac" data-bs="solid" data-rad="16" data-pad="22" data-sh="soft" data-w="48" data-z="2"><div class="cms-box-body"><h2>Program Highlights</h2><p>Describe key highlights, dates, or community impact in this left card.</p></div></div><div class="cms-box" data-pos="flow" data-align="side" data-fill="gradient" data-bg1="#fffbeb" data-bg2="#fef3c7" data-angle="135" data-tc="#0f172a" data-bw="2" data-bc="#f59e0b" data-bs="solid" data-rad="16" data-pad="22" data-sh="soft" data-w="48" data-z="2"><div class="cms-box-body"><h2>Get Involved</h2><p>Share ways to volunteer, attend, or contribute in this right card.</p></div></div><p><br></p>`;
  }
  if (tpl === 'banner') {
    return `<div class="cms-box" data-pos="flow" data-align="full" data-fill="gradient" data-bg1="#14532d" data-bg2="#166534" data-angle="135" data-tc="#ffffff" data-bw="0" data-bc="#14532d" data-bs="solid" data-rad="16" data-pad="32" data-sh="lg" data-w="100" data-z="2"><div class="cms-box-body"><h2>Featured Initiative</h2><p>Write a short inspiring introduction for this page.</p></div></div><h2>Details</h2><p>Add complete event or program details below.</p>`;
  }
  return '<p>Start typing here…</p>';
}

async function confirmAndDeletePage(): Promise<void> {
  const p = S.page;
  if (!p) return;
  const r = await modal({
    title: 'Delete page permanently?',
    warn: `Are you sure you want to delete <b>"${esc(p.title)}"</b>? This will remove it from your website and navigation menu. <b>This page will be deleted permanently and cannot be undone.</b>`,
    fields: [],
    ok: 'Delete permanently',
    okDanger: true,
  });
  if (!r) return;
  const found = findMenuItem(S.site.menu, (m) => m.slug === p.slug);
  try {
    await api.deletePage(p.slug);
    removeMenuItem(S.site, found?.item.id || '');
    if (p.type === 'page') await api.saveSite(S.site);
    S.pages = S.pages.filter((x) => x.slug !== p.slug);
    S.page = null; S.dirty = false; S.mobilePreview = false; S.htmlMode = false;
    resetHistory();
    await S.invalidate();
    renderPanel(); renderTop(); renderSheet();
    toast('Page deleted permanently.');
  } catch (e: any) { toast(e.message, 'err'); }
}

async function newPage(kind: 'page' | 'article'): Promise<void> {
  if (!(await confirmLeave())) return;
  const r = await modal({
    title: kind === 'page' ? 'Create a new page' : 'Create a news article',
    fields: [
      { key: 'title', label: 'Title', type: 'text', placeholder: kind === 'page' ? 'e.g., Fall Harvest Festival 2027' : 'e.g., Summer Concert Series Recap' },
      { key: 'cat', label: 'Category', type: 'select' as const, value: kind === 'article' ? 'News' : 'General & About', options: PAGE_CATEGORIES.map((c) => [c, c] as [string, string]) },
      ...(kind === 'page' ? [
        { key: 'loc', label: 'Where should it appear in the menu?', type: 'select' as const, value: 'top', options: locationOptions() },
        { key: 'tpl', label: 'Starter layout template', type: 'select' as const, value: 'blank', options: [['blank', 'Blank page'], ['event', 'Event + Donate card'], ['two-col', 'Two side-by-side boxes'], ['banner', 'Highlight banner + details']] as [string, string][] },
      ] : []),
    ],
    ok: 'Create',
  });
  if (!r) return;
  const title = r.values.title.trim();
  if (!title) { toast('Please enter a title.', 'err'); return; }
  let slug = slugify(title);
  const taken = (s: string) => RESERVED.has(s) || S.pages.some((p) => p.slug === s);
  let n = 2; const base = slug;
  while (taken(slug)) slug = `${base}-${n++}`;
  const html = kind === 'page' ? pageTemplateHtml(r.values.tpl || 'blank') : '<p>Start typing here…</p>';
  const page: Page = { slug, type: kind, title, category: r.values.cat || pageCategory({ slug, title, type: kind }), html, layout: 'none', image: null, published: true, order: kind === 'article' ? -1 : undefined, summary: '' };
  try {
    await api.savePage(page);
    if (kind === 'page') { applyLocation(slug, title, r.values.loc); await api.saveSite(S.site); }
    const { html: _h, ...sum } = page;
    S.pages.push(sum);
    S.page = page; S.dirty = false; S.htmlMode = false; S.mobilePreview = false;
    await S.invalidate();
    S.tab = 'pages';
    renderPanel(); renderTop(); renderSheet();
    resetHistory();
    toast('Page created — start typing!');
    (editorEl() as HTMLElement | null)?.focus();
  } catch (e: any) { toast(`Could not create page: ${e.message}`, 'err'); }
}

async function pageSettings(): Promise<void> {
  const p = S.page; if (!p) return;
  captureEditor();
  const found = findMenuItem(S.site.menu, (m) => m.slug === p.slug);
  const loc = !found ? 'none' : found.parent ? `sub:${found.parent.id}` : 'top';
  const fields: Field[] = [
    { key: 'vis', label: 'Visibility', type: 'select', value: p.published ? 'yes' : 'no', options: [['yes', 'Visible to the public'], ['no', 'Hidden (draft)']] },
    { key: 'cat', label: 'Category', type: 'select', value: pageCategory(p), options: PAGE_CATEGORIES.map((c) => [c, c] as [string, string]) },
    ...(p.type === 'page' ? [{ key: 'loc', label: 'Menu location', type: 'select' as const, value: loc, options: locationOptions() },
      { key: 'mt', label: 'Menu text', type: 'text' as const, value: found?.item.title || p.title }] : [{ key: 'sum', label: 'Short summary (shown on the News list)', type: 'textarea' as const, value: p.summary || '' }]),
  ];
  const r = await modal({ title: 'Page settings', fields, ok: 'Apply', extra: [
    ...(p.type === 'page' && found ? [{ key: 'up', label: '↑ Move up' }, { key: 'down', label: '↓ Move down' }] : []),
    { key: 'delete', label: 'Delete page', danger: true }] });
  if (!r) return;
  if (r.action === 'delete') { await confirmAndDeletePage(); return; }
  if (r.action === 'up' || r.action === 'down') {
    const list = found!.parent ? found!.parent.children! : S.site.menu;
    const i = list.findIndex((m) => m.id === found!.item.id);
    const j = r.action === 'up' ? i - 1 : i + 1;
    if (j >= 0 && j < list.length) { [list[i], list[j]] = [list[j], list[i]]; }
    S.dirty = true; renderPanel(); renderTop(); toast('Order changed — click Publish to save.');
    return;
  }
  p.published = r.values.vis === 'yes';
  p.category = r.values.cat || pageCategory(p);
  const sumEntry = S.pages.find((x) => x.slug === p.slug);
  if (sumEntry) { sumEntry.published = p.published; sumEntry.category = p.category; }
  if (p.type === 'page') {
    if (r.values.loc !== loc) applyLocation(p.slug, r.values.mt || p.title, r.values.loc);
    const again = findMenuItem(S.site.menu, (m) => m.slug === p.slug);
    if (again && r.values.mt) again.item.title = r.values.mt;
  } else p.summary = r.values.sum || '';
  S.dirty = true; renderPanel(); renderTop();
  toast('Settings applied — click Publish to save.');
}

/* ---------- uploads ---------- */
function pickFile(id: string, onFile: (f: File) => Promise<void>): void {
  const input = document.getElementById(id) as HTMLInputElement;
  input.value = '';
  input.onchange = async () => { const f = input.files?.[0]; if (f) { try { await onFile(f); } catch (e: any) { toast(`Upload failed: ${e.message}`, 'err'); } } };
  input.click();
}
async function uploadPhoto(f: File): Promise<void> {
  toast('Uploading photo…');
  const dims = await new Promise<{ w: number; h: number }>((res) => {
    const i = new Image();
    i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
    i.onerror = () => res({ w: 4, h: 3 });
    i.src = URL.createObjectURL(f);
  });
  const aspect = Math.round((dims.w / dims.h) * 1000) / 1000;
  const { url } = await api.upload(f);
  captureEditor();
  S.page!.image = url;
  S.page!.imgAspect = aspect;
  S.page!.fit = aspect >= 2.0 || aspect <= 1.05 ? 'contain' : 'cover'; // wide banners, flyers and portraits are shown whole
  S.page!.focus = '50% 30%';
  if (S.page!.layout === 'none') S.page!.layout = 'header';
  S.dirty = true;
  renderPanel(); renderTop(); renderSheet();
  toast('Photo added.');
}

/* ---------- inserting content ---------- */
function editableHostForSelection(ed: HTMLElement): HTMLElement {
  if (!S.sel || !ed.contains(S.sel.commonAncestorContainer)) return ed;
  const node = S.sel.commonAncestorContainer instanceof Element ? S.sel.commonAncestorContainer : S.sel.commonAncestorContainer.parentElement;
  return node?.closest<HTMLElement>('[contenteditable="true"]') || ed;
}
function insertHtml(html: string): HTMLElement | null {
  const ed = editorEl(); if (!ed) return null;
  const host = editableHostForSelection(ed);
  host.focus();
  const sel = window.getSelection()!;
  if (S.sel && ed.contains(S.sel.commonAncestorContainer)) { sel.removeAllRanges(); sel.addRange(S.sel); }
  else { const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
  const id = `ins-${Date.now()}`;
  document.execCommand('insertHTML', false, html.replace('<!--ID-->', `id="${id}"`));
  S.dirty = true; renderTop();
  const el = document.getElementById(id) as HTMLElement | null;
  lockInlineBlocks();
  pushHistory(true);
  return el;
}
const btnStyle = (b: { style: string; bg1: string; bg2: string; text: string; size: string; radius: string }) => {
  const pad: Record<string, string> = { sm: '7px 16px', md: '11px 24px', lg: '14px 32px' };
  const fs: Record<string, string> = { sm: '13px', md: '15px', lg: '17px' };
  const light = b.text === 'light';
  const base = `padding:${pad[b.size]};font-size:${fs[b.size]};border-radius:${b.radius};`;
  if (b.style === 'gradient') return `${base}background:linear-gradient(135deg,${b.bg1},${b.bg2});color:${light ? '#ffffff' : '#0f172a'};border:0;box-shadow:0 10px 20px -6px ${b.bg1}99`;
  if (b.style === 'solid') return `${base}background:${b.bg1};color:${light ? '#ffffff' : '#0f172a'};border:0;box-shadow:0 6px 14px rgba(15,23,42,.18)`;
  return `${base}background:transparent;color:${b.bg1};border:2px solid ${b.bg1};box-shadow:none`;
};
function addButton(): void {
  const cs = getComputedStyle(document.documentElement);
  const a = cs.getPropertyValue('--accent').trim() || '#d97706';
  const a2 = cs.getPropertyValue('--accent-2').trim() || '#f59e0b';
  const d = { style: 'gradient', bg1: a, bg2: a2, text: 'light', size: 'md', radius: '999px' };
  const el = insertHtml(`<p><a <!--ID--> class="cms-btn" href="${S.site.donateUrl}" target="_blank" rel="noopener" data-style="gradient" data-bg1="${d.bg1}" data-bg2="${d.bg2}" data-text="light" data-size="md" data-radius="999px" style="${btnStyle(d)}">Donate Now ↗</a></p><p><br></p>`);
  if (el) openButtonPop(el as HTMLAnchorElement);
}

async function addFileLink(i?: number): Promise<void> {
  let idx = i;
  if (idx === undefined) {
    if (!S.site.files.length) { toast('Upload a file first (Files tab).', 'err'); S.tab = 'files'; renderPanel(); return; }
    const r = await modal({ title: 'Insert a downloadable file', fields: [{ key: 'f', label: 'Which file?', type: 'select', options: S.site.files.map((f, k) => [String(k), f.name]) }], ok: 'Insert' });
    if (!r) return; idx = Number(r.values.f);
  }
  const f = S.site.files[idx];
  insertHtml(`<p><a <!--ID--> class="file-chip" href="${esc(f.url)}" download>📄 ${esc(f.name)} · Download ↓</a></p><p><br></p>`);
}
function insertBlockElement(el: HTMLElement): HTMLElement | null {
  const ed = editorEl();
  if (!ed) return null;
  let container: HTMLElement = ed;
  if (S.sel && ed.contains(S.sel.commonAncestorContainer)) {
    const startEl = S.sel.commonAncestorContainer instanceof Element ? S.sel.commonAncestorContainer : S.sel.commonAncestorContainer.parentElement;
    const inBox = startEl?.closest<HTMLElement>('.cms-box-body');
    if (inBox && ed.contains(inBox)) container = inBox;
  }
  let anchor: Element | null = null;
  if (S.sel && container.contains(S.sel.commonAncestorContainer)) {
    let n: Node | null = S.sel.commonAncestorContainer;
    while (n && n.parentNode !== container) n = n.parentNode;
    if (n instanceof Element && n.parentNode === container) anchor = n;
  }
  const spacer = document.createElement('p');
  spacer.innerHTML = '<br>';
  if (anchor && anchor.nextSibling) {
    container.insertBefore(el, anchor.nextSibling);
    container.insertBefore(spacer, el.nextSibling);
  } else {
    container.append(el, spacer);
  }
  lockInlineBlocks();
  enhanceBoxes();
  fitEditorHeight();
  S.dirty = true;
  renderTop();
  pushHistory(true);
  return el;
}

async function addVideo(): Promise<void> {
  const r = await modal({
    title: 'Embed HTML, flipbook, video, or external form',
    note: 'Paste a YouTube/form URL (https://...) OR paste full HTML, flipbook embed code, or an &lt;iframe&gt; snippet.',
    fields: [
      { key: 'u', label: 'Link URL or HTML / iframe / flipbook code', type: 'textarea', placeholder: 'https://... OR <iframe ...></iframe> OR flipbook embed script' },
      { key: 'title', label: 'Accessible title (for screen readers)', type: 'text', value: 'Embedded content' },
      { key: 'h', label: 'Default height (when not preset)', type: 'select', value: '650px', options: [['16/9', 'Video 16:9'], ['450px', 'Compact (450px)'], ['650px', 'Standard (650px)'], ['850px', 'Tall (850px)']] },
    ],
    ok: 'Insert',
  });
  if (!r || !r.values.u.trim()) return;
  const raw = r.values.u.trim();
  const title = r.values.title.trim() || 'Embedded content';
  const defH = r.values.h || '650px';
  if (raw.includes('<')) {
    const probe = document.createElement('template');
    probe.innerHTML = raw;
    const blockedHosts: string[] = [];
    probe.content.querySelectorAll<HTMLScriptElement>('script[src]').forEach((sc) => {
      const s = sc.getAttribute('src') || '';
      if (!isTrustedEmbedScript(s)) blockedHosts.push(s);
    });
    const hasHttpIframe = Array.from(probe.content.querySelectorAll<HTMLIFrameElement>('iframe[src]')).some((f) => /^http:\/\//i.test(f.getAttribute('src') || ''));

    const clean = sanitizeHtml(raw, title, defH);
    if (!clean.trim()) { toast('Nothing valid to insert (check your HTML snippet).', 'err'); return; }
    const tmp = document.createElement('template');
    tmp.innerHTML = clean;
    const hasSingleIframe = tmp.content.children.length === 1 && tmp.content.firstElementChild?.tagName === 'IFRAME';
    const wrap = document.createElement('div');
    wrap.className = hasSingleIframe ? 'embed-frame' : 'cms-html-block';
    wrap.innerHTML = clean;
    insertBlockElement(wrap);
    if (blockedHosts.length) toast(`Untrusted external script removed (${blockedHosts[0]}) — paste an iframe embed if available.`, 'err');
    else if (hasHttpIframe) toast('Warning: http:// embeds may be blocked on HTTPS pages; use https:// if available.', 'err');
    openEmbedPop(wrap);
    return;
  }
  let url = normalizeEmbedUrl(raw);
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|shorts\/))([\w-]{11})/);
  if (yt) url = `https://www.youtube.com/embed/${yt[1]}`;
  if (!isExternal(url)) { toast('Please paste a full https:// link or HTML embed code.', 'err'); return; }
  const hVal = defH === '16/9' || yt ? 'aspect-ratio:16/9' : `height:${defH}`;
  const wrap = document.createElement('div');
  wrap.className = 'embed-frame';
  wrap.innerHTML = `<iframe src="${esc(url)}" title="${esc(title)}" loading="lazy" allowfullscreen style="width:100%;${hVal};border:0;border-radius:16px"></iframe>`;
  insertBlockElement(wrap);
  openEmbedPop(wrap);
}

/* ---------- flexible boxes ---------- */
function applyBoxStyle(box: HTMLElement): void {
  const d = box.dataset;
  const fill = d.fill || 'solid';
  const bg1 = d.bg1 || '#f0fdf4';
  const bg2 = d.bg2 || '#dcfce7';
  const angle = d.angle || '135';
  const bg = fill === 'gradient' ? `linear-gradient(${angle}deg, ${bg1}, ${bg2})` : fill === 'transparent' ? 'transparent' : bg1;
  box.style.setProperty('--box-bg', bg);
  box.style.setProperty('--box-tc', d.tc || '#0f172a');
  box.style.setProperty('--box-bw', `${d.bw ?? '1'}px`);
  box.style.setProperty('--box-bs', d.bs || 'solid');
  box.style.setProperty('--box-bc', d.bc || '#bbf7d0');
  box.style.setProperty('--box-rad', `${d.rad ?? '16'}px`);
  box.style.setProperty('--box-pad', `${d.pad ?? '22'}px`);
  box.style.setProperty('--box-w', `${d.w || '65'}%`);
  box.style.setProperty('--box-h', d.h ? `${d.h}px` : 'auto');
  box.style.setProperty('--box-z', d.z || '2');
  if (d.pos === 'free') {
    box.style.setProperty('--box-x', `${d.x ?? '0'}%`);
    box.style.setProperty('--box-y', `${d.y ?? '0'}px`);
  } else {
    box.style.removeProperty('--box-x');
    box.style.removeProperty('--box-y');
  }
}

function fitEditorHeight(): void {
  const ed = editorEl();
  if (!ed) return;
  const free = Array.from(ed.querySelectorAll<HTMLElement>('.cms-box[data-pos="free"]'));
  if (!free.length) { ed.style.minHeight = ''; return; }
  ed.style.minHeight = '';
  const maxBottom = Math.max(300, ed.scrollHeight, ...free.map((b) => b.offsetTop + b.offsetHeight + 36));
  ed.style.minHeight = `${maxBottom}px`;
}

function enhanceBoxes(): void {
  const ed = editorEl();
  if (!ed) return;
  ed.querySelectorAll<HTMLElement>('.cms-box').forEach((box) => {
    box.setAttribute('contenteditable', 'false');
    if (!box.querySelector(':scope > .cms-box-body')) {
      const body = document.createElement('div');
      body.className = 'cms-box-body';
      while (box.firstChild) body.appendChild(box.firstChild);
      if (!body.innerHTML.trim()) body.innerHTML = '<p>Type here…</p>';
      box.appendChild(body);
    }
    const bodyEl = box.querySelector<HTMLElement>(':scope > .cms-box-body')!;
    bodyEl.setAttribute('contenteditable', 'true');
    if (!box.querySelector(':scope > .cms-box-bar')) {
      const bar = document.createElement('div');
      bar.className = 'cms-box-bar';
      bar.setAttribute('contenteditable', 'false');
      bar.innerHTML = `<button type="button" class="box-ctl box-drag" data-bact="drag" title="Drag anywhere">⋮⋮ Move</button>
        <button type="button" class="box-ctl" data-bact="style" title="Box colors, border, z-index & size">⚙ Style</button>
        <button type="button" class="box-ctl" data-bact="up" title="Move up">↑</button>
        <button type="button" class="box-ctl" data-bact="down" title="Move down">↓</button>
        <button type="button" class="box-ctl" data-bact="dup" title="Duplicate box">⧉</button>
        <button type="button" class="box-ctl danger" data-bact="del" title="Delete box">✕</button>`;
      box.prepend(bar);
    }
    if (!box.querySelector(':scope > .cms-box-resizer')) {
      const resizer = document.createElement('div');
      resizer.className = 'cms-box-resizer';
      resizer.setAttribute('contenteditable', 'false');
      resizer.title = 'Drag corner to resize';
      box.appendChild(resizer);
    }
    applyBoxStyle(box);
  });
  ed.querySelectorAll<HTMLElement>('.cms-html-block').forEach((blk) => {
    blk.setAttribute('contenteditable', 'false');
    if (blk.querySelector('script[src]') && !blk.querySelector(':scope > .cms-script-note')) {
      const note = document.createElement('div');
      note.className = 'cms-script-note';
      note.setAttribute('contenteditable', 'false');
      note.textContent = '📖 Interactive embed script ready — click Preview ↗ or Publish to view live';
      blk.prepend(note);
    }
  });
}

function addBox(): void {
  if (S.htmlMode) { toast('Switch to Visual view to add a box.', 'err'); return; }
  const ed = editorEl();
  if (!ed) return;
  const box = document.createElement('div');
  box.className = 'cms-box';
  Object.assign(box.dataset, {
    pos: 'flow', align: 'full', fill: 'solid', bg1: '#f0fdf4', bg2: '#dcfce7', angle: '135',
    tc: '#0f172a', bw: '1', bc: '#86efac', bs: 'solid', rad: '16', pad: '22', sh: 'soft', w: '65', z: '2',
  });
  box.innerHTML = '<div class="cms-box-body"><h3>Card Title</h3><p>Type your content here, or insert buttons, pictures, and links inside this box.</p></div>';

  // Insert as a clean direct child of #a-editor after the current block (or at end)
  let anchor: Element | null = null;
  if (S.sel && ed.contains(S.sel.commonAncestorContainer)) {
    let n: Node | null = S.sel.commonAncestorContainer;
    while (n && n.parentNode !== ed) n = n.parentNode;
    if (n instanceof Element && n.parentNode === ed) anchor = n;
  }
  const spacer = document.createElement('p');
  spacer.innerHTML = '<br>';
  if (anchor && anchor.nextSibling) {
    ed.insertBefore(box, anchor.nextSibling);
    ed.insertBefore(spacer, box.nextSibling);
  } else {
    ed.append(box, spacer);
  }
  enhanceBoxes();
  fitEditorHeight();
  S.dirty = true;
  renderTop();
  pushHistory(true);
  openBoxPop(box);
}

/* ---------- floating toolbars ---------- */
function buildToolbar(): void {
  tbar.innerHTML = `
    <select data-tb="block" aria-label="Text style"><option value="P">Paragraph</option><option value="H2">Heading</option><option value="H3">Subheading</option></select>
    <select data-tb="font" aria-label="Font style">${FONTS.map(([n, v]) => `<option value="${v}">${n}</option>`).join('')}</select>
    <span class="px" title="Exact size in pixels"><button type="button" class="tb" data-tb="pxdown" aria-label="Smaller">−</button><input id="px" type="number" min="8" max="96" value="16" aria-label="Font size in pixels"><small>px</small><button type="button" class="tb" data-tb="pxup" aria-label="Larger">+</button></span>
    <span class="tb-sep"></span>
    <button type="button" class="tb" data-cmd="bold" title="Bold"><b>B</b></button>
    <button type="button" class="tb" data-cmd="italic" title="Italic"><i>I</i></button>
    <button type="button" class="tb" data-cmd="underline" title="Underline"><u>U</u></button>
    <span class="tb-sep"></span>
    ${COLORS.map((c) => `<button type="button" class="sw" data-color="${c}" style="background:${c}" title="Text color ${c}" aria-label="Text color ${c}"></button>`).join('')}
    <input type="color" data-tb="color" value="#14532d" title="Any color" aria-label="Pick any text color">
    <span class="tb-sep"></span>
    <button type="button" class="tb" data-cmd="justifyLeft" title="Align left">⯇</button>
    <button type="button" class="tb" data-cmd="justifyCenter" title="Center">☰</button>
    <button type="button" class="tb" data-cmd="justifyRight" title="Align right">⯈</button>
    <button type="button" class="tb" data-cmd="insertUnorderedList" title="Bulleted list">• List</button>
    <button type="button" class="tb" data-cmd="insertOrderedList" title="Numbered list">1. List</button>
    <button type="button" class="tb" data-tb="link" title="Add link">🔗</button>
    <button type="button" class="tb" data-cmd="removeFormat" title="Clear formatting">Tx</button>`;
  tbar.addEventListener('mousedown', (e) => {
    const t = e.target as HTMLElement;
    if (!/^(SELECT|INPUT|OPTION)$/.test(t.tagName)) e.preventDefault(); // keep the text selected
  });
  tbar.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button,.sw');
    if (!t) return;
    if (t.dataset.cmd) return exec(t.dataset.cmd);
    if (t.dataset.color) return exec('foreColor', t.dataset.color);
    if (t.dataset.tb === 'pxup') return stepPx(2);
    if (t.dataset.tb === 'pxdown') return stepPx(-2);
    if (t.dataset.tb === 'link') return void addLink();
  });
  tbar.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    if (t.dataset.tb === 'font') exec('fontName', t.value);
    else if (t.dataset.tb === 'block') exec('formatBlock', t.value);
    else if (t.dataset.tb === 'color') exec('foreColor', t.value);
    else if (t.id === 'px') window.setTimeout(() => applyPx(Number(t.value)), 0);
  });
  tbar.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).id === 'px' && e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      const v = Number((e.target as HTMLInputElement).value);
      window.setTimeout(() => applyPx(v), 0);
    }
  });
}
function restore(): void {
  const ed = editorEl();
  if (!S.sel || !ed) return;
  editableHostForSelection(ed).focus();
  const sel = window.getSelection()!;
  sel.removeAllRanges(); sel.addRange(S.sel);
}
function exec(cmd: string, val?: string): void {
  restore();
  document.execCommand('styleWithCSS', false, 'true');
  document.execCommand(cmd, false, val);
  S.dirty = true; renderTop(); pushHistory(true);
  const sel = window.getSelection(); if (sel?.rangeCount) { S.sel = sel.getRangeAt(0).cloneRange(); placeToolbar(S.sel); }
}
function applyPx(px: number): void {
  suppressEnterUntil = Date.now() + 600; // the Enter key that confirmed the size must not also split the paragraph
  const size = Math.max(8, Math.min(96, Math.round(px) || 16));
  (document.getElementById('px') as HTMLInputElement).value = String(size);
  restore();
  document.execCommand('styleWithCSS', false, 'false');
  document.execCommand('fontSize', false, '7');
  const ed = editorEl()!;
  ed.querySelectorAll<HTMLElement>('font[size="7"]').forEach((f) => {
    const span = document.createElement('span');
    span.style.fontSize = `${size}px`;
    while (f.firstChild) span.appendChild(f.firstChild);
    f.replaceWith(span);
  });
  S.dirty = true; renderTop(); pushHistory(true);
}
function stepPx(d: number): void { applyPx((Number((document.getElementById('px') as HTMLInputElement).value) || 16) + d); }
async function addLink(): Promise<void> {
  const saved = S.sel;
  const r = await modal({ title: 'Add a link', fields: [
    { key: 'preset', label: 'Quick pick (donation forms & shops)', type: 'select', options: [['', 'Type my own link below…'], ...S.site.linkPresets.map((p) => [p.url, p.label] as [string, string])] },
    { key: 'url', label: 'Link address', type: 'text', placeholder: 'https://… or /contact' }], ok: 'Add link' });
  if (!r) return;
  const url = (r.values.url.trim() || r.values.preset).trim();
  if (!url) return;
  S.sel = saved;
  exec('createLink', url);
  editorEl()?.querySelectorAll<HTMLAnchorElement>(`a[href="${CSS.escape(url)}"]`).forEach((a) => { if (isExternal(url)) { a.target = '_blank'; a.rel = 'noopener'; } });
}
function placeToolbar(r: Range): void {
  const rect = r.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  tbar.hidden = false;
  const b = tbar.getBoundingClientRect();
  let top = rect.top - b.height - 10;
  if (top < 8) top = rect.bottom + 10;
  const left = Math.max(8, Math.min(window.innerWidth - b.width - 8, rect.left + rect.width / 2 - b.width / 2));
  tbar.style.top = `${top}px`; tbar.style.left = `${left}px`;
}
function hideFloating(): void { if (tbar) tbar.hidden = true; closePop(); }
function closePop(): void {
  if (pop) pop.hidden = true;
  S?.btn?.classList.remove('sel');
  S?.img?.classList.remove('sel');
  S?.box?.classList.remove('sel');
  S?.chip?.classList.remove('sel');
  S?.embed?.classList.remove('sel');
  if (S) { S.btn = null; S.img = null; S.box = null; S.chip = null; S.embed = null; }
}
function placePop(anchor: HTMLElement): void {
  pop.hidden = false;
  const r = anchor.getBoundingClientRect(), b = pop.getBoundingClientRect();
  let top = r.bottom + 10;
  if (top + b.height > window.innerHeight - 8) top = Math.max(8, r.top - b.height - 10);
  pop.style.top = `${top}px`;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - b.width - 8, r.left))}px`;
}

function blockWrapper(el: HTMLElement): HTMLElement {
  const p = el.parentElement;
  if (p && p.tagName === 'P' && (p.parentElement?.id === 'a-editor' || p.parentElement?.classList.contains('cms-box-body'))) {
    const hasOther = Array.from(p.childNodes).some((n) => n !== el && (n.nodeType !== 3 || n.textContent?.trim()));
    if (!hasOther) return p;
  }
  return el;
}

function moveBlock(el: HTMLElement, dir: -1 | 1): void {
  const ed = editorEl();
  const target = el.classList.contains('cms-box') ? el : blockWrapper(el);
  const parent = target.parentElement;
  if (!ed || !parent || (parent !== ed && !parent.classList.contains('cms-box-body'))) return;
  if (dir < 0 && target.previousElementSibling) {
    parent.insertBefore(target, target.previousElementSibling);
  } else if (dir > 0 && target.nextElementSibling) {
    parent.insertBefore(target.nextElementSibling, target);
  } else return;
  fitEditorHeight();
  S.dirty = true;
  renderTop();
  pushHistory(true);
}

function alignBlock(el: HTMLElement, align: 'left' | 'center' | 'right'): void {
  if (el.classList.contains('embed-frame') || el.classList.contains('cms-html-block')) {
    el.style.marginLeft = align === 'center' || align === 'right' ? 'auto' : '0';
    el.style.marginRight = align === 'center' || align === 'left' ? 'auto' : '0';
  } else {
    const p = blockWrapper(el);
    if (p.tagName === 'P') {
      p.style.textAlign = align;
    } else {
      const wrap = document.createElement('p');
      wrap.style.textAlign = align;
      el.replaceWith(wrap);
      wrap.appendChild(el);
    }
  }
  S.dirty = true;
  renderTop();
  pushHistory(true);
}

/* ---------- box popover ---------- */
function openBoxPop(box: HTMLElement): void {
  closePop(); tbar.hidden = true;
  S.box = box; box.classList.add('sel');
  const d = box.dataset;
  const fill = d.fill || 'solid', bg1 = d.bg1 || '#f0fdf4', bg2 = d.bg2 || '#dcfce7', tc = d.tc || '#0f172a';
  const posVal = d.pos === 'free' ? 'free' : `flow:${d.align || 'full'}`;
  pop.innerHTML = `<div class="pop-head">Style &amp; place box <button class="tb" data-p="close" aria-label="Close">✕</button></div>
    <div class="pop-presets">${BOX_PRESETS.map((p, idx) => `<button type="button" class="pop-preset" data-bpreset="${idx}" style="background:${p.fill === 'gradient' ? `linear-gradient(135deg,${p.bg1},${p.bg2})` : p.fill === 'transparent' ? '#fff' : p.bg1};color:${p.tc};border-color:${p.bw === '0' ? p.bg1 : p.bc}">${esc(p.name)}</button>`).join('')}</div>
    <div class="row">
      <label>Fill<select data-bx="fill"><option value="solid">Solid</option><option value="gradient">Gradient</option><option value="transparent">Clear</option></select></label>
      <label>Colors<span class="row"><input type="color" data-bx="bg1" value="${esc(bg1)}"><input type="color" data-bx="bg2" value="${esc(bg2)}"></span></label>
      <label>Angle<select data-bx="angle"><option value="135">↘ 135°</option><option value="90">→ 90°</option><option value="180">↓ 180°</option><option value="45">↗ 45°</option></select></label>
    </div>
    <div class="row">
      <label>Border px<input type="number" data-bx="bw" min="0" max="12" value="${esc(d.bw ?? '1')}"></label>
      <label>Color<input type="color" data-bx="bc" value="${esc(d.bc || '#86efac')}"></label>
      <label>Style<select data-bx="bs"><option value="solid">Solid</option><option value="dashed">Dashed</option></select></label>
    </div>
    <div class="row">
      <label>Text color<span class="row"><input type="color" data-bx="tc" value="${esc(tc)}"><button type="button" class="adm-btn small" data-p="box-auto-tc" style="flex:0 0 auto">Auto</button></span></label>
      <label>Contrast<span id="box-wcag">${wcagBadgeHtml(tc, bg1)}</span></label>
    </div>
    <div class="row">
      <label>Corners<select data-bx="rad"><option value="0">Square</option><option value="8">Soft</option><option value="16">Rounded</option><option value="24">Pill</option></select></label>
      <label>Shadow<select data-bx="sh"><option value="none">Flat</option><option value="soft">Soft</option><option value="lg">Elevated</option></select></label>
      <label>Padding<select data-bx="pad"><option value="14">Tight</option><option value="22">Normal</option><option value="32">Spacious</option></select></label>
    </div>
    <div class="row">
      <label>Width: <b id="box-w-lbl">${esc(d.w || '65')}%</b><input type="range" data-bx="w" min="20" max="100" value="${esc(d.w || '65')}"></label>
      <label>Height<button type="button" class="adm-btn small" data-p="box-auto-h">Auto height</button></label>
    </div>
    <div class="row">
      <label>Placement<select data-bx="place"><option value="flow:full">Full width line</option><option value="flow:center">Centered</option><option value="flow:left">Float left (text wraps)</option><option value="flow:right">Float right (text wraps)</option><option value="flow:side">Side by side</option><option value="free">Free (drag anywhere)</option></select></label>
    </div>
    <div class="row">
      <label>Layer (z-index)<div class="move-row"><button type="button" class="adm-btn small" data-p="zdown">− Back</button><input type="number" data-bx="z" min="0" max="50" value="${esc(d.z || '2')}" style="width:54px;flex:0 0 54px;text-align:center"><button type="button" class="adm-btn small" data-p="zup">+ Front</button></div></label>
    </div>
    <div class="move-row">
      <button type="button" class="adm-btn small" data-p="move-up">↑ Move up</button>
      <button type="button" class="adm-btn small" data-p="move-down">↓ Move down</button>
      <button type="button" class="adm-btn small" data-p="dupbox">⧉ Duplicate</button>
    </div>
    <div class="row" style="justify-content:space-between"><button class="adm-btn danger" data-p="delbox">Delete box</button><button class="adm-btn primary" data-p="close">Done</button></div>`;
  const set = (k: string, v: string) => { const el = pop.querySelector<HTMLSelectElement>(`[data-bx="${k}"]`); if (el) el.value = v; };
  set('fill', fill); set('angle', d.angle || '135'); set('bs', d.bs || 'solid');
  set('rad', d.rad ?? '16'); set('sh', d.sh || 'soft'); set('pad', d.pad ?? '22'); set('place', posVal);
  placePop(box);
}

function updateBox(): void {
  const box = S.box; if (!box) return;
  const g = (k: string) => (pop.querySelector(`[data-bx="${k}"]`) as HTMLInputElement | HTMLSelectElement).value;
  const place = g('place');
  const ed = editorEl();
  if (place === 'free' && box.dataset.pos !== 'free' && ed) {
    const er = ed.getBoundingClientRect(), br = box.getBoundingClientRect();
    box.dataset.pos = 'free';
    box.dataset.x = String(Math.max(0, Math.round((((br.left - er.left) / Math.max(1, er.width)) * 100) * 2) / 2));
    box.dataset.y = String(Math.max(0, Math.round(br.top - er.top)));
  } else if (place !== 'free') {
    box.dataset.pos = 'flow';
    box.dataset.align = place.split(':')[1] || 'full';
  }
  Object.assign(box.dataset, {
    fill: g('fill'), bg1: g('bg1'), bg2: g('bg2'), angle: g('angle'),
    bw: g('bw'), bc: g('bc'), bs: g('bs'), tc: g('tc'),
    rad: g('rad'), sh: g('sh'), pad: g('pad'), w: g('w'), z: g('z') || '1',
  });
  const wLbl = document.getElementById('box-w-lbl');
  if (wLbl) wLbl.textContent = `${box.dataset.w}%`;
  const wcag = document.getElementById('box-wcag');
  if (wcag) wcag.innerHTML = box.dataset.fill === 'transparent' ? '<span class="wcag-badge ok">Inherited</span>' : wcagBadgeHtml(box.dataset.tc || '#0f172a', box.dataset.bg1 || '#ffffff');
  applyBoxStyle(box);
  fitEditorHeight();
  S.dirty = true;
  renderTop();
  pushHistory(false);
}

/* ---------- button popover ---------- */
function openButtonPop(btn: HTMLAnchorElement): void {
  closePop(); tbar.hidden = true;
  S.btn = btn; btn.classList.add('sel');
  const d = btn.dataset;
  const btnBg = d.bg1 || '#d97706';
  const btnFg = (d.text || 'light') === 'light' ? '#ffffff' : '#0f172a';
  pop.innerHTML = `<div class="pop-head">Edit button <button class="tb" data-p="close" aria-label="Close">✕</button></div>
    <label>Button text<input type="text" data-f="text" value="${esc(btn.textContent?.replace(/\s*↗$/, '') || '')}"></label>
    <label>Quick pick link<select data-f="preset"><option value="">Choose a donation form / shop…</option>${S.site.linkPresets.map((p) => `<option value="${esc(p.url)}">${esc(p.label)}</option>`).join('')}</select></label>
    <label>Link address<input type="text" data-f="url" value="${esc(btn.getAttribute('href') || '')}"></label>
    <div class="row"><label>Style<select data-f="style"><option value="gradient">Gradient</option><option value="solid">Solid</option><option value="outline">Outline</option></select></label>
      <label>Size<select data-f="size"><option value="sm">Small</option><option value="md">Medium</option><option value="lg">Large</option></select></label>
      <label>Shape<select data-f="radius"><option value="999px">Pill</option><option value="10px">Rounded</option><option value="2px">Square</option></select></label></div>
    <div class="row"><label>Colors<span class="row"><input type="color" data-f="bg1" value="${esc(btnBg)}"><input type="color" data-f="bg2" value="${esc(d.bg2 || '#f59e0b')}"></span></label>
      <label>Text<select data-f="text-c"><option value="light">White text</option><option value="dark">Dark text</option></select></label>
      <label>Contrast<span id="btn-wcag">${wcagBadgeHtml(d.style === 'outline' ? btnBg : btnFg, d.style === 'outline' ? '#ffffff' : btnBg)}</span></label></div>
    <div class="move-row">
      <button type="button" class="adm-btn small" data-p="align-left">Left</button>
      <button type="button" class="adm-btn small" data-p="align-center">Center</button>
      <button type="button" class="adm-btn small" data-p="align-right">Right</button>
      <button type="button" class="adm-btn small" data-p="move-up">↑ Up</button>
      <button type="button" class="adm-btn small" data-p="move-down">↓ Down</button>
    </div>
    <div class="row" style="justify-content:space-between"><button class="adm-btn danger" data-p="delete">Delete button</button><button class="adm-btn primary" data-p="close">Done</button></div>`;
  const set = (f: string, v: string) => ((pop.querySelector(`[data-f="${f}"]`) as HTMLSelectElement).value = v);
  set('style', d.style || 'gradient'); set('size', d.size || 'md'); set('radius', d.radius || '999px'); set('text-c', d.text || 'light');
  placePop(btn);
}
function updateButton(): void {
  const b = S.btn; if (!b) return;
  const g = (f: string) => (pop.querySelector(`[data-f="${f}"]`) as HTMLInputElement).value;
  const cfg = { style: g('style'), bg1: g('bg1'), bg2: g('bg2'), text: g('text-c'), size: g('size'), radius: g('radius') };
  const ext = isExternal(g('url'));
  b.textContent = (g('text') || 'Button') + (ext ? ' ↗' : '');
  b.setAttribute('href', g('url') || '#');
  if (ext) { b.target = '_blank'; b.rel = 'noopener'; } else { b.removeAttribute('target'); b.removeAttribute('rel'); }
  Object.assign(b.dataset, { style: cfg.style, bg1: cfg.bg1, bg2: cfg.bg2, text: cfg.text, size: cfg.size, radius: cfg.radius });
  b.setAttribute('style', btnStyle(cfg));
  const bw = document.getElementById('btn-wcag');
  if (bw) {
    const fg = cfg.style === 'outline' ? cfg.bg1 : (cfg.text === 'light' ? '#ffffff' : '#0f172a');
    const bg = cfg.style === 'outline' ? '#ffffff' : cfg.bg1;
    bw.innerHTML = wcagBadgeHtml(fg, bg);
  }
  S.dirty = true; renderTop();
  pushHistory(false);
}

/* ---------- file / link box popover ---------- */
function openFilePop(chip: HTMLAnchorElement): void {
  closePop(); tbar.hidden = true;
  S.chip = chip; chip.classList.add('sel');
  const d = chip.dataset;
  const bg = d.bg || '#f8fafc', bc = d.bc || '#cbd5e1', tc = d.tc || '#14532d';
  pop.innerHTML = `<div class="pop-head">Edit file / link box <button class="tb" data-p="close" aria-label="Close">✕</button></div>
    <label>Label text<input type="text" data-fc="text" value="${esc(chip.textContent?.trim() || '')}"></label>
    <label>File or link URL<input type="text" data-fc="url" value="${esc(chip.getAttribute('href') || '')}"></label>
    <div class="row">
      <label>Background<input type="color" data-fc="bg" value="${esc(bg)}"></label>
      <label>Border<input type="color" data-fc="bc" value="${esc(bc)}"></label>
      <label>Text<input type="color" data-fc="tc" value="${esc(tc)}"></label>
      <label>Contrast<span id="fc-wcag">${wcagBadgeHtml(tc, bg)}</span></label>
    </div>
    <div class="move-row">
      <button type="button" class="adm-btn small" data-p="align-left">Left</button>
      <button type="button" class="adm-btn small" data-p="align-center">Center</button>
      <button type="button" class="adm-btn small" data-p="align-right">Right</button>
      <button type="button" class="adm-btn small" data-p="move-up">↑ Up</button>
      <button type="button" class="adm-btn small" data-p="move-down">↓ Down</button>
    </div>
    <div class="row" style="justify-content:space-between"><button class="adm-btn danger" data-p="delfile">Remove</button><button class="adm-btn primary" data-p="close">Done</button></div>`;
  placePop(chip);
}
function updateFileChip(): void {
  const c = S.chip; if (!c) return;
  const g = (k: string) => (pop.querySelector(`[data-fc="${k}"]`) as HTMLInputElement).value;
  c.textContent = g('text') || 'Download ↓';
  const url = g('url').trim() || '#';
  c.setAttribute('href', url);
  if (isExternal(url)) { c.target = '_blank'; c.rel = 'noopener'; c.removeAttribute('download'); }
  else { c.removeAttribute('target'); c.removeAttribute('rel'); c.setAttribute('download', ''); }
  const bg = g('bg'), bc = g('bc'), tc = g('tc');
  Object.assign(c.dataset, { bg, bc, tc });
  c.style.background = bg;
  c.style.borderColor = bc;
  c.style.color = tc;
  const w = document.getElementById('fc-wcag');
  if (w) w.innerHTML = wcagBadgeHtml(tc, bg);
  S.dirty = true; renderTop();
  pushHistory(false);
}

/* ---------- embed popover ---------- */
function openEmbedPop(em: HTMLElement): void {
  closePop(); tbar.hidden = true;
  S.embed = em; em.classList.add('sel');
  const ifr = em.querySelector<HTMLIFrameElement>('iframe');
  const par = ifr?.parentElement;
  const isRatioWrap = !!(par && par !== em && (par.style.paddingTop || par.style.paddingBottom || par.style.aspectRatio));
  const curW = em.style.width || '100%';
  const curH = isRatioWrap ? 'auto' : ifr?.style.aspectRatio ? '16/9' : (ifr?.style.height || '650px');
  pop.innerHTML = `<div class="pop-head">Edit embed box <button class="tb" data-p="close" aria-label="Close">✕</button></div>
    <div class="row">
      <label>Width<select data-em="w"><option value="50%">50%</option><option value="75%">75%</option><option value="100%">100%</option></select></label>
      <label>Height<select data-em="h">${isRatioWrap ? '<option value="auto">Auto (responsive)</option>' : ''}<option value="16/9">Video 16:9</option><option value="450px">450px</option><option value="650px">650px</option><option value="850px">850px</option></select></label>
    </div>
    ${ifr ? `<label>Embed title (screen readers)<input type="text" data-em="title" value="${esc(ifr.getAttribute('title') || 'Embedded content')}"></label>` : ''}
    <div class="move-row">
      <button type="button" class="adm-btn small" data-p="align-left">Left</button>
      <button type="button" class="adm-btn small" data-p="align-center">Center</button>
      <button type="button" class="adm-btn small" data-p="align-right">Right</button>
      <button type="button" class="adm-btn small" data-p="move-up">↑ Up</button>
      <button type="button" class="adm-btn small" data-p="move-down">↓ Down</button>
    </div>
    <div class="row" style="justify-content:space-between"><button class="adm-btn danger" data-p="delembed">Delete</button><button class="adm-btn primary" data-p="close">Done</button></div>`;
  const wSel = pop.querySelector<HTMLSelectElement>('[data-em="w"]');
  const hSel = pop.querySelector<HTMLSelectElement>('[data-em="h"]');
  if (wSel) wSel.value = ['50%', '75%', '100%'].includes(curW) ? curW : '100%';
  if (hSel) hSel.value = ['auto', '16/9', '450px', '650px', '850px'].includes(curH) ? curH : '650px';
  placePop(em);
}
function updateEmbed(): void {
  const em = S.embed; if (!em) return;
  const g = (k: string) => (pop.querySelector(`[data-em="${k}"]`) as HTMLInputElement | HTMLSelectElement | null)?.value;
  em.style.width = g('w') || '100%';
  const ifr = em.querySelector<HTMLIFrameElement>('iframe');
  if (ifr) {
    const h = g('h') || '650px';
    if (h !== 'auto') {
      const par = ifr.parentElement;
      if (par && par !== em && (par.style.paddingTop || par.style.paddingBottom || par.style.height === '0px')) {
        par.style.paddingTop = '';
        par.style.paddingBottom = '';
        par.style.height = 'auto';
        ifr.style.position = 'static';
      }
      if (h === '16/9') { ifr.style.height = ''; ifr.style.aspectRatio = '16 / 9'; }
      else { ifr.style.aspectRatio = ''; ifr.style.height = h; }
    }
    const t = g('title');
    if (t !== undefined) ifr.setAttribute('title', t.trim() || 'Embedded content');
  }
  S.dirty = true; renderTop();
  pushHistory(false);
}

/* ---------- picture popover ---------- */
function openImagePop(img: HTMLImageElement): void {
  closePop(); tbar.hidden = true;
  S.img = img; img.classList.add('sel');
  const w = img.style.width || '100%';
  const al = img.style.float === 'left' ? 'left' : img.style.float === 'right' ? 'right' : img.style.margin?.includes('auto') ? 'center' : 'none';
  pop.innerHTML = `<div class="pop-head">Edit picture <button class="tb" data-p="close" aria-label="Close">✕</button></div>
    <label>Size<select data-i="w">${['25%', '33%', '50%', '75%', '100%'].map((x) => `<option ${x === w ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label>Position<select data-i="al"><option value="none">Normal (own line)</option><option value="center">Centered</option><option value="left">Left, text wraps</option><option value="right">Right, text wraps</option></select></label>
    <label>Describe the picture (for screen readers)<input type="text" data-i="alt" value="${esc(img.alt)}"></label>
    <div class="move-row">
      <button type="button" class="adm-btn small" data-p="move-up">↑ Move up</button>
      <button type="button" class="adm-btn small" data-p="move-down">↓ Move down</button>
    </div>
    <div class="row" style="justify-content:space-between"><button class="adm-btn danger" data-p="delimg">Delete picture</button><button class="adm-btn primary" data-p="close">Done</button></div>`;
  (pop.querySelector('[data-i="al"]') as HTMLSelectElement).value = al;
  placePop(img);
}
function updateImage(): void {
  const i = S.img; if (!i) return;
  const g = (k: string) => (pop.querySelector(`[data-i="${k}"]`) as HTMLInputElement).value;
  i.style.width = g('w'); i.alt = g('alt');
  i.style.float = ''; i.style.margin = '';
  const al = g('al');
  if (al === 'center') { i.style.display = 'block'; i.style.margin = '1rem auto'; }
  else if (al === 'left' || al === 'right') { i.style.float = al; i.style.margin = al === 'left' ? '.3rem 1.2rem .8rem 0' : '.3rem 0 .8rem 1.2rem'; i.style.display = ''; }
  else i.style.display = '';
  S.dirty = true; renderTop();
  pushHistory(false);
}

/* ---------- global wiring ---------- */
function bindGlobals(): void {
  if (globalsBound) return;
  globalsBound = true;
  const root = () => S.root;

  document.addEventListener('beforeinput', (e) => {
    if (Date.now() < suppressEnterUntil && (e as InputEvent).inputType === 'insertParagraph') e.preventDefault();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement)?.id === 'px') suppressEnterUntil = Date.now() + 600;
    else if (e.key === 'Enter' && Date.now() < suppressEnterUntil && editorEl()?.contains(e.target as Node)) e.preventDefault();
  }, true);
  document.addEventListener('selectionchange', () => {
    const ed = editorEl();
    if (!ed || !document.body.classList.contains('admin-mode')) return;
    if (tbar.contains(document.activeElement) || pop.contains(document.activeElement)) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    if (!ed.contains(r.commonAncestorContainer)) return;
    S.sel = r.cloneRange();
    if (r.collapsed) { if (!pop.hidden) return; tbar.hidden = true; return; }
    if (!pop.hidden) closePop();
    placeToolbar(r);
  });
  document.addEventListener('mousedown', (e) => {
    const t = e.target as HTMLElement;
    if (tbar && !tbar.hidden && !tbar.contains(t) && !editorEl()?.contains(t)) tbar.hidden = true;
    if (pop && !pop.hidden && !pop.contains(t) && !t.closest('a.cms-btn, .file-chip, .embed-frame, .cms-html-block, .cms-box-bar') && !(t instanceof HTMLImageElement)) closePop();
  });

  // Live drag & corner resize for .cms-box
  document.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('admin-mode') || S.htmlMode) return;
    const t = e.target as HTMLElement;
    const dragBtn = t.closest<HTMLElement>('.box-drag');
    const resizeHandle = t.closest<HTMLElement>('.cms-box-resizer');
    const box = (dragBtn || resizeHandle)?.closest<HTMLElement>('.cms-box');
    const ed = editorEl();
    if (!box || !ed) return;
    e.preventDefault();
    closePop();
    tbar.hidden = true;
    const er = ed.getBoundingClientRect(), br = box.getBoundingClientRect();
    const readout = document.createElement('div');
    readout.className = 'drag-readout';
    readout.style.left = `${e.clientX + 12}px`;
    readout.style.top = `${e.clientY + 12}px`;
    document.body.appendChild(readout);
    if (dragBtn) {
      box.classList.add('dragging');
      dragAction = {
        mode: 'move', box, moved: false, startX: e.clientX, startY: e.clientY,
        startLeftPx: br.left - er.left, startTopPx: br.top - er.top,
        startWidthPx: br.width, startHeightPx: br.height, edWidth: Math.max(1, er.width), readout,
      };
    } else {
      box.classList.add('resizing');
      dragAction = {
        mode: 'resize', box, moved: true, startX: e.clientX, startY: e.clientY,
        startLeftPx: br.left - er.left, startTopPx: br.top - er.top,
        startWidthPx: br.width, startHeightPx: br.height, edWidth: Math.max(1, er.width), readout,
      };
    }
  });
  document.addEventListener('pointermove', (e) => {
    const a = dragAction;
    if (!a) return;
    const dx = e.clientX - a.startX, dy = e.clientY - a.startY;
    a.readout.style.left = `${e.clientX + 12}px`;
    a.readout.style.top = `${e.clientY + 12}px`;
    if (a.mode === 'move') {
      if (!a.moved && Math.hypot(dx, dy) < 4) return;
      a.moved = true;
      if (a.box.dataset.pos !== 'free') {
        a.box.dataset.pos = 'free';
      }
      const wPct = Math.min(100, Math.max(20, Number(a.box.dataset.w) || 65));
      const maxX = Math.max(0, 100 - wPct);
      const rawX = ((a.startLeftPx + dx) / a.edWidth) * 100;
      const xPct = Math.round(Math.max(0, Math.min(maxX, rawX)) * 2) / 2;
      const yPx = Math.max(0, Math.round((a.startTopPx + dy) / 4) * 4);
      a.box.dataset.x = String(xPct);
      a.box.dataset.y = String(yPx);
      applyBoxStyle(a.box);
      a.readout.textContent = `X: ${xPct}% · Y: ${yPx}px`;
      fitEditorHeight();
    } else {
      const wPct = Math.round(Math.max(20, Math.min(100, ((a.startWidthPx + dx) / a.edWidth) * 100)));
      const hPx = Math.round(Math.max(80, Math.min(1200, a.startHeightPx + dy)));
      a.box.dataset.w = String(wPct);
      a.box.dataset.h = String(hPx);
      applyBoxStyle(a.box);
      a.readout.textContent = `${wPct}% × ${hPx}px`;
      fitEditorHeight();
    }
    if (!S.dirty) { S.dirty = true; renderTop(); }
  });
  const endPointerDrag = () => {
    if (!dragAction) return;
    const { box, readout, moved, mode } = dragAction;
    dragAction = null;
    box.classList.remove('dragging', 'resizing');
    readout.remove();
    if (mode === 'move' && !moved) openBoxPop(box);
    else { fitEditorHeight(); S.dirty = true; renderTop(); pushHistory(true); }
  };
  document.addEventListener('pointerup', endPointerDrag);
  document.addEventListener('pointercancel', endPointerDrag);

  // Drag-and-drop reordering for buttons and file/link chips
  document.addEventListener('dragstart', (e) => {
    const ed = editorEl();
    if (!ed || !document.body.classList.contains('admin-mode')) return;
    const item = (e.target as HTMLElement).closest<HTMLElement>('a.cms-btn, .file-chip');
    if (!item || !ed.contains(item)) return;
    dragItem = item;
    closePop();
    e.dataTransfer?.setData('text/plain', 'move-block');
  });
  document.addEventListener('dragover', (e) => {
    if (!dragItem) return;
    const ed = editorEl();
    const target = (e.target as HTMLElement).closest<HTMLElement>('.cms-box-body, #a-editor');
    if (!ed || !target || !ed.contains(target)) return;
    e.preventDefault();
    ed.querySelectorAll('.drop-over').forEach((n) => { if (n !== target) n.classList.remove('drop-over'); });
    target.classList.add('drop-over');
  });
  document.addEventListener('dragleave', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('.drop-over');
    if (target && !target.contains(e.relatedTarget as Node | null)) target.classList.remove('drop-over');
  });
  document.addEventListener('drop', (e) => {
    if (!dragItem) return;
    const ed = editorEl();
    if (!ed) return;
    e.preventDefault();
    ed.querySelectorAll('.drop-over').forEach((n) => n.classList.remove('drop-over'));
    const dropTarget = e.target as HTMLElement;
    const body = dropTarget.closest<HTMLElement>('.cms-box-body');
    const wrap = blockWrapper(dragItem);
    const directBlock = (root: HTMLElement) => {
      let n: Node | null = dropTarget;
      while (n && n.parentNode !== root) n = n.parentNode;
      return n instanceof HTMLElement && n !== wrap ? n : null;
    };
    if (body && ed.contains(body)) {
      const ref = directBlock(body);
      if (ref) body.insertBefore(wrap, ref); else body.appendChild(wrap);
    } else if (ed.contains(dropTarget)) {
      const ref = directBlock(ed);
      if (ref) ed.insertBefore(wrap, ref); else ed.appendChild(wrap);
    }
    dragItem = null;
    fitEditorHeight();
    S.dirty = true; renderTop();
    pushHistory(true);
  });
  document.addEventListener('dragend', () => {
    dragItem = null;
    editorEl()?.querySelectorAll('.drop-over').forEach((n) => n.classList.remove('drop-over'));
  });
  window.addEventListener('scroll', () => { if (S?.sel && tbar && !tbar.hidden) placeToolbar(S.sel); }, true);
  window.addEventListener('beforeunload', (e) => { if (S?.dirty && document.body.classList.contains('admin-mode')) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('admin-mode')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void savePage(); return; }
    if (S.page && (e.ctrlKey || e.metaKey)) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.modal') || target?.id === 'a-title') return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey && S.histIdx > 0) { e.preventDefault(); applyHistory(-1); }
      else if ((k === 'y' || (k === 'z' && e.shiftKey)) && S.histIdx < S.hist.length - 1) { e.preventDefault(); applyHistory(1); }
    }
  });
  document.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    if (!document.body.classList.contains('admin-mode')) return;
    if (t.id === 'adm-page-search') {
      S.pageQuery = (t as HTMLInputElement).value;
      updatePagesListOnly();
      return;
    }
    if (t.id === 'a-editor' || t.id === 'a-title' || t.id === 'a-html' || editorEl()?.contains(t)) {
      if (!S.dirty) { S.dirty = true; renderTop(); }
      if (t.closest('.cms-box')) fitEditorHeight();
      if (t.id !== 'a-title') pushHistory(false);
    }
    if (pop.contains(t)) {
      const f = (t as HTMLElement).dataset.f;
      if (f === 'preset') { if ((t as HTMLSelectElement).value) { (pop.querySelector('[data-f="url"]') as HTMLInputElement).value = (t as HTMLSelectElement).value; } }
      if (S.btn) updateButton();
      else if (S.img) updateImage();
      else if (S.box) updateBox();
      else if (S.chip) updateFileChip();
      else if (S.embed) updateEmbed();
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t?.id === 'adm-page-sort') {
      S.pageSort = t.value as State['pageSort'];
      updatePagesListOnly();
      return;
    }
    if (t?.dataset?.fr && S.page) {
      if (t.dataset.fr === 'fit') S.page.fit = t.value as 'cover' | 'contain'; else S.page.focus = t.value;
      S.dirty = true; renderTop(); toast('Picture framing changed — click Publish to save.');
      return;
    }
    if (pop?.contains(e.target as Node)) {
      if (S.btn) updateButton();
      else if (S.img) updateImage();
      else if (S.box) updateBox();
      else if (S.chip) updateFileChip();
      else if (S.embed) updateEmbed();
    }
  });
  pop?.addEventListener('click', () => {});
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('admin-mode')) return;
    const t = e.target as HTMLElement;
    const presetBtn = t.closest<HTMLElement>('[data-bpreset]');
    if (presetBtn && pop.contains(presetBtn) && S.box) {
      const p = BOX_PRESETS[Number(presetBtn.dataset.bpreset)];
      if (p) {
        const s = (k: string, v: string) => { const inp = pop.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-bx="${k}"]`); if (inp) inp.value = v; };
        s('fill', p.fill); s('bg1', p.bg1); s('bg2', p.bg2); s('tc', p.tc); s('bc', p.bc); s('bw', p.bw);
        updateBox();
      }
      return;
    }
    const p = t.closest<HTMLElement>('[data-p]');
    if (p && pop.contains(p)) {
      const actP = p.dataset.p;
      if (actP === 'close') closePop();
      else if (actP === 'delete' && S.btn) { blockWrapper(S.btn).remove(); S.dirty = true; closePop(); renderTop(); pushHistory(true); }
      else if (actP === 'delimg' && S.img) { S.img.remove(); S.dirty = true; closePop(); renderTop(); pushHistory(true); }
      else if (actP === 'delfile' && S.chip) { blockWrapper(S.chip).remove(); S.dirty = true; closePop(); renderTop(); pushHistory(true); }
      else if (actP === 'delembed' && S.embed) { S.embed.remove(); S.dirty = true; closePop(); renderTop(); pushHistory(true); }
      else if (actP === 'delbox' && S.box) { S.box.remove(); fitEditorHeight(); S.dirty = true; closePop(); renderTop(); pushHistory(true); }
      else if (actP === 'dupbox' && S.box) {
        const copy = S.box.cloneNode(true) as HTMLElement;
        copy.classList.remove('sel');
        if (copy.dataset.pos === 'free') copy.dataset.y = String((Number(copy.dataset.y) || 0) + 28);
        S.box.after(copy);
        enhanceBoxes();
        fitEditorHeight();
        S.dirty = true; renderTop();
        pushHistory(true);
        openBoxPop(copy);
      } else if (actP === 'zup' && S.box) {
        const zi = pop.querySelector<HTMLInputElement>('[data-bx="z"]')!;
        zi.value = String(Math.min(50, (Number(zi.value) || 1) + 1));
        updateBox();
      } else if (actP === 'zdown' && S.box) {
        const zi = pop.querySelector<HTMLInputElement>('[data-bx="z"]')!;
        zi.value = String(Math.max(0, (Number(zi.value) || 1) - 1));
        updateBox();
      } else if (actP === 'box-auto-h' && S.box) {
        delete S.box.dataset.h;
        updateBox();
      } else if (actP === 'box-auto-tc' && S.box) {
        const bg1 = (pop.querySelector('[data-bx="bg1"]') as HTMLInputElement).value;
        (pop.querySelector('[data-bx="tc"]') as HTMLInputElement).value = autoTextColor(bg1);
        updateBox();
      } else if (actP === 'move-up' || actP === 'move-down') {
        const target = S.box || S.btn || S.chip || S.img || S.embed;
        if (target) { moveBlock(target, actP === 'move-up' ? -1 : 1); placePop(target); }
      } else if (actP === 'align-left' || actP === 'align-center' || actP === 'align-right') {
        const target = S.btn || S.chip || S.embed;
        if (target) { alignBlock(target, actP.slice(6) as 'left' | 'center' | 'right'); placePop(target); }
      }
      return;
    }
    const ed = editorEl();
    if (ed && ed.contains(t)) {
      const bact = t.closest<HTMLElement>('[data-bact]');
      if (bact) {
        e.preventDefault();
        const box = bact.closest<HTMLElement>('.cms-box');
        if (!box) return;
        const ba = bact.dataset.bact;
        if (ba === 'style') openBoxPop(box);
        else if (ba === 'up') moveBlock(box, -1);
        else if (ba === 'down') moveBlock(box, 1);
        else if (ba === 'dup') {
          const copy = box.cloneNode(true) as HTMLElement;
          copy.classList.remove('sel');
          if (copy.dataset.pos === 'free') copy.dataset.y = String((Number(copy.dataset.y) || 0) + 28);
          box.after(copy);
          enhanceBoxes(); fitEditorHeight(); S.dirty = true; renderTop(); pushHistory(true);
        } else if (ba === 'del') {
          if (S.box === box) closePop();
          box.remove(); fitEditorHeight(); S.dirty = true; renderTop(); pushHistory(true);
        }
        return;
      }
      const b = t.closest<HTMLAnchorElement>('a.cms-btn');
      if (b) { e.preventDefault(); openButtonPop(b); return; }
      if (t instanceof HTMLImageElement) { e.preventDefault(); openImagePop(t); return; }
      const fc = t.closest<HTMLAnchorElement>('.file-chip');
      if (fc) { e.preventDefault(); openFilePop(fc); return; }
      const em = t.closest<HTMLElement>('.embed-frame, .cms-html-block');
      if (em) { e.preventDefault(); openEmbedPop(em); return; }
    }
    const el = t.closest<HTMLElement>('[data-act]');
    if (!el || !root().contains(el)) return;
    void act(el);
  });
}

async function act(el: HTMLElement): Promise<void> {
  const a = el.dataset.act!;
  switch (a) {
    case 'tab': S.tab = el.dataset.tab as Tab; renderPanel(); break;
    case 'pview': S.pageView = (el.dataset.v as 'menu' | 'category') || 'menu'; renderPanel(); break;
    case 'pcat': S.pageCat = el.dataset.cat || 'All'; renderPanel(); break;
    case 'preset-filters': S.pageQuery = ''; S.pageCat = 'All'; S.pageView = 'menu'; S.pageSort = 'default'; renderPanel(); break;
    case 'open': await openPage(el.dataset.slug!); break;
    case 'new': await newPage('page'); break;
    case 'new-article': await newPage('article'); break;
    case 'save': await savePage(); break;
    case 'undo': applyHistory(-1); break;
    case 'redo': applyHistory(1); break;
    case 'settings': await pageSettings(); break;
    case 'delete-page': await confirmAndDeletePage(); break;
    case 'layout': if (S.page) { captureEditor(); S.page.layout = el.dataset.layout as Layout; S.dirty = true; renderPanel(); renderTop(); renderSheet(); if (S.page.layout !== 'none' && !S.page.image) toast('Now upload a photo for this layout.'); } break;
    case 'pick-photo': pickFile('a-photo-file', uploadPhoto); break;
    case 'remove-photo': if (S.page) { captureEditor(); S.page.image = null; S.dirty = true; renderPanel(); renderTop(); renderSheet(); } break;
    case 'vp-desktop':
    case 'vp-mobile':
      S.mobilePreview = a === 'vp-mobile';
      document.querySelector('.sheet')?.classList.toggle('mobile-preview', S.mobilePreview);
      document.querySelector('[data-act="vp-desktop"]')?.classList.toggle('on', !S.mobilePreview);
      document.querySelector('[data-act="vp-mobile"]')?.classList.toggle('on', S.mobilePreview);
      closePop();
      fitEditorHeight();
      break;
    case 'mode-visual': switchEditorMode(false); break;
    case 'mode-html': switchEditorMode(true); break;
    case 'add-box': addBox(); break;
    case 'add-button': addButton(); break;
    case 'add-picture': pickFile('a-img-file', async (f) => { toast('Uploading picture…'); const { url } = await api.upload(f); insertHtml(`<p><img <!--ID--> src="${appUrl(url)}" alt="" style="width:50%;border-radius:14px"></p>`); toast('Picture added — click it to resize or move it.'); }); break;
    case 'add-file': await addFileLink(); break;
    case 'insert-file': await addFileLink(Number(el.dataset.i)); break;
    case 'add-callout': insertHtml('<div class="callout"><b>Highlight:</b> type important dates or details here.</div><p><br></p>'); break;
    case 'add-video': await addVideo(); break;
    case 'add-line': insertHtml('<hr><p><br></p>'); break;
    case 'upload-doc': pickFile('a-doc-file', async (f) => {
      toast('Uploading file…');
      const { url } = await api.upload(f);
      const ext = (f.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 4);
      S.site.files.unshift({ name: f.name, url, size: formatBytes(f.size), type: ext });
      await api.saveSite(S.site); await S.invalidate();
      renderPanel(); toast('File uploaded — it is now public.');
    }); break;
    case 'del-file': {
      const f = S.site.files[Number(el.dataset.i)];
      if (f && window.confirm(`Remove "${f.name}" from the website? Pages that link to it will stop working.`)) { S.site.files.splice(Number(el.dataset.i), 1); await api.saveSite(S.site); await S.invalidate(); renderPanel(); }
      break;
    }
    case 'theme': S.site.theme = el.dataset.theme as Site['theme']; document.documentElement.dataset.theme = S.site.theme; await api.saveSite(S.site); await S.invalidate(); renderPanel(); toast('Colors updated on the public site.'); break;
    case 'save-site': {
      const v = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
      Object.assign(S.site.home, { title: v('s-title'), text: v('s-text'), ctaText: v('s-cta'), ctaUrl: v('s-ctaurl') });
      S.site.donateUrl = v('s-donate');
      Object.assign(S.site.footer, { phone: v('s-phone'), address: v('s-addr'), hours: v('s-hours'), email: v('s-email') });
      await api.saveSite(S.site); await S.invalidate(); toast('Site settings saved.'); break;
    }
    case 'messages': {
      const box = document.getElementById('a-msgs')!;
      try {
        const m = await api.messages();
        box.innerHTML = m.length ? m.map((x) => `<div class="msg-item"><b>${esc(x.name)}</b> · <a href="mailto:${esc(x.email)}">${esc(x.email)}</a>${x.phone ? ` · ${esc(x.phone)}` : ''}<small>${esc(x.received || '')}</small>${esc(x.comments)}</div>`).join('') : '<p class="hint">No messages yet.</p>';
      } catch { box.textContent = 'Could not load messages.'; }
      break;
    }
    case 'edit-link': {
      const f = findMenuItem(S.site.menu, (m) => m.id === el.dataset.id)?.item;
      if (!f) break;
      const r = await modal({ title: 'Menu link', fields: [{ key: 't', label: 'Menu text', type: 'text', value: f.title }, { key: 'u', label: 'Link address', type: 'text', value: f.href }], ok: 'Save', extra: [{ key: 'rm', label: 'Remove from menu', danger: true }] });
      if (!r) break;
      if (r.action === 'rm') removeMenuItem(S.site, f.id); else { f.title = r.values.t || f.title; f.href = r.values.u || f.href; }
      await api.saveSite(S.site); await S.invalidate(); renderPanel(); toast('Menu updated.');
      break;
    }
  }
}
