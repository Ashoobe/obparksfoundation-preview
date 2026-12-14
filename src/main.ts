import './styles.css';
import { api } from './api';
import type { Site } from './types';
import { renderAccessibility, renderDocuments, renderHome, renderNews, renderNotFound, renderPage, renderShell, wireNews, wirePage, wireShell } from './public';
import { appUrl, rewriteHtmlBase, stripBase } from './util';
import { syncActiveTranslation } from './translate';
import { invalidateSearchIndex } from './search';

const app = document.getElementById('app')!;
let site: Site | null = null;
let adminMod: typeof import('./admin') | null = null;

const NON_APP = /^\/(api|sites|themes|uploads|\.auth)(\/|$)|\.[a-z0-9]{2,5}$/i;

async function getSite(force = false): Promise<Site> {
  if (!site || force) site = await api.site();
  document.documentElement.dataset.theme = site.theme || 'parkland';
  return site;
}

let navDoneTimer = 0;
function navBar(state: 'start' | 'done'): void {
  let bar = document.getElementById('nav-progress');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'nav-progress';
    bar.className = 'nav-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
  }
  window.clearTimeout(navDoneTimer);
  if (state === 'start') {
    bar.classList.remove('done', 'loading');
    void bar.offsetWidth;
    bar.classList.add('loading');
  } else {
    bar.classList.remove('loading');
    bar.classList.add('done');
    navDoneTimer = window.setTimeout(() => bar?.classList.remove('done'), 420);
  }
}

async function route(): Promise<void> {
  document.querySelector('.lb')?.remove();
  const path = stripBase(decodeURIComponent(location.pathname)).replace(/\/+$/, '') || '/';
  const isAdmin = path === '/admin' || path.startsWith('/admin/');
  if (!isAdmin) navBar('start');
  try {
    if (isAdmin) {
      document.body.classList.add('admin-mode', 'notranslate');
      adminMod = adminMod || (await import('./admin'));
      const s = await getSite(true);
      await adminMod.mountAdmin(app, s, async () => { site = null; invalidateSearchIndex(); });
      return;
    }
    document.body.classList.remove('admin-mode', 'notranslate');
    const s = await getSite();
    let inner = '';
    let after: (() => void) | undefined;
    if (path === '/') inner = await renderHome(s);
    else if (path === '/news') { inner = await renderNews(s); after = () => wireNews(app); }
    else if (path === '/documents') inner = renderDocuments(s);
    else if (path === '/accessibility') inner = renderAccessibility(s);
    else {
      const slug = path.startsWith('/news/') ? path.slice(6) : path.slice(1);
      if (slug.includes('/')) inner = renderNotFound(s);
      else {
        try {
          const page = await api.page(slug);
          let related: Awaited<ReturnType<typeof api.pages>> = [];
          if (page.type === 'article') {
            const all = await api.pages('article');
            const others = all.filter((x) => x.slug !== page.slug);
            related = [...others.filter((x) => !!x.image), ...others.filter((x) => !x.image)].slice(0, 3);
          }
          inner = renderPage(page, s, related);
          after = () => wirePage(app);
        } catch (e: any) {
          if (e?.status === 404) inner = renderNotFound(s);
          else throw e;
        }
      }
    }
    app.innerHTML = rewriteHtmlBase(renderShell(s, inner, path));
    wireShell(app, s);
    after?.();
    syncActiveTranslation();
    window.scrollTo({ top: 0 });
    document.getElementById('main')?.focus({ preventScroll: true });
    const ann = document.getElementById('route-announcer');
    if (ann) {
      ann.textContent = '';
      requestAnimationFrame(() => { ann.textContent = document.title; });
    }
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div style="padding:3rem;font-family:system-ui;max-width:40rem;margin:auto"><h1>We’re having trouble loading this page</h1><p>Please try again in a moment, or call (630) 645-9521.</p></div>`;
  } finally {
    if (!isAdmin) navBar('done');
  }
}

export function navigate(url: string): void {
  history.pushState({}, '', appUrl(url));
  void route();
}
(window as any).__navigate = navigate;

document.addEventListener('click', (ev) => {
  const e = ev as MouseEvent;
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as HTMLElement).closest('a');
  if (!a || a.target === '_blank' || a.hasAttribute('download') || a.classList.contains('editable-cta-btn')) return;
  if (document.body.classList.contains('admin-mode') && a.closest('.admin-canvas')) { e.preventDefault(); return; }
  const url = new URL(a.href, location.href);
  const logical = stripBase(url.pathname);
  if (url.origin !== location.origin || NON_APP.test(logical)) return;
  if (logical === stripBase(location.pathname) && url.hash) return; // in-page anchor
  e.preventDefault();
  navigate(logical + url.search + url.hash);
});
window.addEventListener('popstate', () => void route());
const savedRedirect = sessionStorage.getItem('obpf_redirect');
if (savedRedirect) {
  sessionStorage.removeItem('obpf_redirect');
  history.replaceState({}, '', savedRedirect);
}
void route();
