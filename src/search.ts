import { api } from './api';
import type { Site } from './types';
import { appUrl, esc } from './util';

export type SearchKind = 'page' | 'article' | 'document';
export type SearchFilter = 'all' | SearchKind;

export interface SearchEntry {
  kind: SearchKind;
  title: string;
  href: string;
  text: string;
  download?: boolean;
}

interface RawSearchDoc {
  slug: string;
  type: 'page' | 'article';
  title: string;
  text: string;
  updated?: string;
}

interface RankedResult {
  entry: SearchEntry;
  score: number;
  snippetHtml: string;
}

const QUICK_TOPICS = ['Commemorative', 'Playground', 'Honey', 'Donate', 'Board', 'Contact', 'Winter Lights', 'Athlete'];

let cachedKey = '';
let cachedPromise: Promise<SearchEntry[]> | null = null;
let latestSite: Site | null = null;
let shortcutBound = false;

export function invalidateSearchIndex(): void {
  cachedKey = '';
  cachedPromise = null;
}

function htmlToPlainText(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ');
  return (div.textContent || '').replace(/\s+/g, ' ').trim();
}

async function fetchStaticSearchDocs(): Promise<Map<string, RawSearchDoc>> {
  const map = new Map<string, RawSearchDoc>();
  try {
    const res = await fetch(appUrl('/search-index.json'));
    if (res.ok) {
      const list = (await res.json()) as RawSearchDoc[];
      list.forEach((d) => map.set(d.slug, d));
    }
  } catch { /* fallback cleanly to live pages */ }
  return map;
}

async function buildEntries(site: Site): Promise<SearchEntry[]> {
  const [staticMap, livePages] = await Promise.all([
    fetchStaticSearchDocs(),
    api.pages(undefined, false).catch(() => []),
  ]);

  const missingOrUpdated = livePages.filter((p) => {
    const st = staticMap.get(p.slug);
    return !st || (p.updated && st.updated !== p.updated);
  });

  if (missingOrUpdated.length) {
    await Promise.all(
      missingOrUpdated.slice(0, 25).map(async (p) => {
        try {
          const full = await api.page(p.slug);
          staticMap.set(p.slug, {
            slug: full.slug,
            type: full.type,
            title: full.title,
            text: htmlToPlainText(full.html),
            updated: full.updated,
          });
        } catch { /* ignore individual fetch failure */ }
      }),
    );
  }

  const entries: SearchEntry[] = livePages.map((p) => {
    const doc = staticMap.get(p.slug);
    return {
      kind: p.type,
      title: p.title,
      href: p.type === 'article' ? `/news/${p.slug}` : `/${p.slug}`,
      text: doc?.text || p.summary || '',
    };
  });

  for (const f of site.files) {
    entries.push({
      kind: 'document',
      title: f.name,
      href: f.url,
      download: true,
      text: `${f.type} ${f.size} downloadable document PDF form`,
    });
  }

  entries.push(
    {
      kind: 'page',
      title: 'Board of Directors & Leadership',
      href: '/about',
      text: `${site.board.join(', ')} board of directors leadership`,
    },
    {
      kind: 'page',
      title: site.honey.title,
      href: '/dean-nature-sanctuary',
      text: `${site.honey.title} ${site.honey.text} $20 raw honey`,
    },
    {
      kind: 'page',
      title: 'Contact & Office Hours',
      href: '/contact',
      text: `${site.footer.address} ${site.footer.phone} ${site.footer.hours} ${site.footer.email} EIN ${site.footer.ein}`,
    },
    {
      kind: 'page',
      title: 'Documents & Downloads',
      href: '/documents',
      text: 'Official Foundation forms flyers awardee lists downloadable publications',
    },
    {
      kind: 'page',
      title: 'Accessibility Statement',
      href: '/accessibility',
      text: 'Accessibility statement, ADA compliance, keyboard navigation, screen readers, readable contrast, and alternative document formats.',
    },
  );

  return entries;
}

function getSearchEntries(site: Site): Promise<SearchEntry[]> {
  const key = `${site.theme}|${site.files.length}|${site.board.join(',')}|${site.footer.phone}`;
  if (!cachedPromise || cachedKey !== key) {
    cachedKey = key;
    cachedPromise = buildEntries(site);
  }
  return cachedPromise;
}

function highlightExcerpt(text: string, tokens: string[]): string {
  if (!text) return '';
  const low = text.toLowerCase();
  let first = -1;
  for (const t of tokens) {
    const pos = low.indexOf(t);
    if (pos >= 0 && (first < 0 || pos < first)) first = pos;
  }
  const start = first > 55 ? Math.max(0, text.indexOf(' ', first - 50) + 1 || first - 45) : 0;
  let slice = text.slice(start, start + 150).trim();
  if (start > 0) slice = '…' + slice;
  if (start + 150 < text.length) slice += '…';

  let safe = esc(slice);
  const uniq = Array.from(new Set(tokens.filter(Boolean))).sort((a, b) => b.length - a.length);
  for (const tok of uniq) {
    const escapedTok = esc(tok).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    safe = safe.replace(new RegExp(`(${escapedTok})`, 'gi'), '<mark>$1</mark>');
  }
  return safe;
}

export function runSearch(entries: SearchEntry[], query: string, filter: SearchFilter): RankedResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const out: RankedResult[] = [];

  for (const entry of entries) {
    if (filter !== 'all' && entry.kind !== filter) continue;
    const tLow = entry.title.toLowerCase();
    const bLow = entry.text.toLowerCase();
    const kindWord = entry.kind === 'article' ? 'news story' : entry.kind;
    const hay = `${tLow} ${bLow} ${kindWord}`;
    if (!tokens.every((tok) => hay.includes(tok))) continue;

    let score = 0;
    if (tLow === q) score += 100;
    else if (tLow.includes(q)) score += 60;
    for (const tok of tokens) {
      if (tLow.includes(tok)) score += 40;
      if (bLow.includes(tok)) score += 10;
    }
    if (bLow.includes(q)) score += 25;

    out.push({
      entry,
      score,
      snippetHtml: highlightExcerpt(entry.text, tokens),
    });
  }

  return out.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
}

function kindLabel(k: SearchKind): string {
  if (k === 'article') return 'News';
  if (k === 'document') return 'Document';
  return 'Page';
}

export function openSiteSearch(site: Site, trigger?: HTMLElement | null): void {
  const existing = document.querySelector<HTMLInputElement>('#site-search-input');
  if (existing) { existing.focus(); return; }

  const prevFocus = trigger || (document.activeElement as HTMLElement | null);
  let filter: SearchFilter = 'all';
  let activeIdx = 0;
  let entries: SearchEntry[] | null = null;

  const bg = document.createElement('div');
  bg.className = 'search-bg';
  bg.innerHTML = `
    <div class="search-modal" role="dialog" aria-modal="true" aria-label="Search website">
      <div class="search-top">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="site-search-input" type="search" placeholder="Search pages, news, projects, documents, events…" aria-label="Search the website" autocomplete="off">
        <button type="button" class="search-close" id="site-search-close" aria-label="Close search">✕</button>
      </div>
      <div class="search-tabs" role="group" aria-label="Filter search results">
        <button type="button" class="search-tab on" data-sfilter="all" aria-pressed="true">All</button>
        <button type="button" class="search-tab" data-sfilter="page" aria-pressed="false">Pages</button>
        <button type="button" class="search-tab" data-sfilter="article" aria-pressed="false">News</button>
        <button type="button" class="search-tab" data-sfilter="document" aria-pressed="false">Documents</button>
        <span class="search-status" id="site-search-status" role="status" aria-live="polite">Type to search everything on the site</span>
      </div>
      <div class="search-res" id="site-search-results"></div>
    </div>`;
  document.body.appendChild(bg);

  const input = bg.querySelector<HTMLInputElement>('#site-search-input')!;
  const closeBtn = bg.querySelector<HTMLButtonElement>('#site-search-close')!;
  const status = bg.querySelector<HTMLElement>('#site-search-status')!;
  const list = bg.querySelector<HTMLElement>('#site-search-results')!;
  const tabs = Array.from(bg.querySelectorAll<HTMLButtonElement>('[data-sfilter]'));

  const close = () => {
    document.removeEventListener('keydown', onKey);
    bg.remove();
    prevFocus?.focus();
  };

  const visitHref = (href: string, download?: boolean) => {
    close();
    if (download) {
      const a = document.createElement('a');
      a.href = appUrl(href);
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    const nav = (window as any).__navigate;
    if (typeof nav === 'function') nav(href);
    else location.href = appUrl(href);
  };

  const syncActiveRow = () => {
    const rows = Array.from(list.querySelectorAll<HTMLAnchorElement>('.search-item'));
    if (!rows.length) { activeIdx = 0; return; }
    activeIdx = ((activeIdx % rows.length) + rows.length) % rows.length;
    rows.forEach((r, idx) => r.classList.toggle('active', idx === activeIdx));
  };

  const renderResults = () => {
    const q = input.value.trim();
    if (!q) {
      status.textContent = entries ? `Search ${entries.length} pages, stories, and documents` : 'Preparing search…';
      list.innerHTML = `<div class="search-empty">
        <p>Popular topics:</p>
        <div class="search-chips">${QUICK_TOPICS.map((t) => `<button type="button" class="search-chip" data-sq="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      </div>`;
      return;
    }
    if (!entries) {
      status.textContent = 'Searching…';
      list.innerHTML = '<div class="search-empty"><p>Searching…</p></div>';
      return;
    }
    const matches = runSearch(entries, q, filter).slice(0, 30);
    status.textContent = matches.length ? `${matches.length} result${matches.length === 1 ? '' : 's'}` : 'No results found';
    if (!matches.length) {
      list.innerHTML = `<div class="search-empty"><p>No pages, news, or documents matched "<b>${esc(q)}</b>". Try another word or switch tabs above.</p></div>`;
      return;
    }
    activeIdx = 0;
    list.innerHTML = matches.map((m, idx) => `
      <a class="search-item${idx === 0 ? ' active' : ''}" href="${esc(appUrl(m.entry.href))}"${m.entry.download ? ' download' : ''} data-sidx="${idx}">
        <div class="search-item-head">
          <span class="search-badge ${m.entry.kind}">${kindLabel(m.entry.kind)}</span>
          <b>${esc(m.entry.title)}</b>
          <span class="search-arrow" aria-hidden="true">${m.entry.download ? '↓' : '→'}</span>
        </div>
        ${m.snippetHtml ? `<p class="search-snip">${m.snippetHtml}</p>` : ''}
      </a>`).join('');
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    const rows = Array.from(list.querySelectorAll<HTMLAnchorElement>('.search-item'));
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); activeIdx += 1; syncActiveRow(); rows[activeIdx]?.scrollIntoView({ block: 'nearest' }); return; }
    if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); activeIdx -= 1; syncActiveRow(); rows[activeIdx]?.scrollIntoView({ block: 'nearest' }); return; }
    if (e.key === 'Enter' && document.activeElement === input && rows.length) {
      e.preventDefault();
      const row = rows[activeIdx] || rows[0];
      const href = row.getAttribute('href') || '/';
      const stripped = href.startsWith(appUrl('/')) ? '/' + href.slice(appUrl('/').length) : href;
      visitHref(row.hasAttribute('download') ? href : stripped, row.hasAttribute('download'));
      return;
    }
    if (e.key === 'Tab') {
      const focusables = Array.from(bg.querySelectorAll<HTMLElement>('input, button, a[href]')).filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null);
      if (!focusables.length) return;
      const cur = focusables.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      focusables[(cur + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
    }
  };

  document.addEventListener('keydown', onKey);
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  closeBtn.addEventListener('click', close);
  input.addEventListener('input', renderResults);
  tabs.forEach((t) => t.addEventListener('click', () => {
    filter = (t.dataset.sfilter as SearchFilter) || 'all';
    tabs.forEach((x) => { const on = x === t; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    renderResults();
    input.focus();
  }));
  list.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-sq]');
    if (chip) { input.value = chip.dataset.sq || ''; renderResults(); input.focus(); return; }
    const item = (e.target as HTMLElement).closest<HTMLAnchorElement>('.search-item');
    if (item && !item.hasAttribute('download')) {
      e.preventDefault();
      const idx = Number(item.dataset.sidx);
      const match = runSearch(entries || [], input.value.trim(), filter)[idx];
      if (match) visitHref(match.entry.href);
    } else if (item && item.hasAttribute('download')) {
      window.setTimeout(close, 50);
    }
  });

  renderResults();
  input.focus();
  void getSearchEntries(site).then((loaded) => {
    entries = loaded;
    renderResults();
  });
}

export function wireSiteSearch(root: HTMLElement, site: Site): void {
  latestSite = site;
  const btn = root.querySelector<HTMLButtonElement>('#open-search');
  btn?.addEventListener('click', () => openSiteSearch(site, btn));
  root.querySelectorAll<HTMLElement>('[data-open-search]').forEach((el) => {
    el.addEventListener('click', () => openSiteSearch(site, el));
  });
  if (!shortcutBound) {
    shortcutBound = true;
    document.addEventListener('keydown', (e) => {
      if (document.body.classList.contains('admin-mode')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (latestSite) openSiteSearch(latestSite, document.activeElement as HTMLElement | null);
      }
    });
  }
}
