import { api } from './api';
import type { MenuItem, Page, PageSummary, Site } from './types';
import { esc, isExternal, isTrustedEmbedScript, menuHref, normalizeEmbedUrl, setTitle, toast } from './util';
import { renderLangPicker, wireLangPicker } from './translate';
import { wireSiteSearch } from './search';

const LEAF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 22V12m0 0C12 7 7 4 4 4c0 5 3 8 8 8Zm0 0c0-5 5-8 8-8 0 5-3 8-8 8Z"/></svg>';
const EXT_SR = '<span class="sr-only"> (opens in new tab)</span>';

function isPathActive(href: string | null, currentPath: string): boolean {
  if (!href || isExternal(href)) return false;
  const clean = href.replace(/\/+$/, '') || '/';
  if (clean === '/') return currentPath === '/';
  return currentPath === clean || currentPath.startsWith(clean + '/');
}

function navItem(item: MenuItem, currentPath: string): string {
  const href = menuHref(item);
  const kids = (item.children || []).filter((c) => !(c.slug && c.slug === item.slug && c.title === item.title));
  const link = (m: MenuItem, cls = '', extra = '') => {
    const h = menuHref(m);
    const active = isPathActive(h, currentPath);
    const fullCls = [cls, active ? 'active' : '', extra].filter(Boolean).join(' ');
    if (!h) return `<span class="${fullCls}">${esc(m.title)}</span>`;
    const ext = isExternal(h);
    return `<a class="${fullCls}" href="${esc(h)}"${active ? ' aria-current="page"' : ''}${ext ? ' target="_blank" rel="noopener"' : ''}>${esc(m.title)}${ext ? ` <span aria-hidden="true">↗</span>${EXT_SR}` : ''}</a>`;
  };
  if (!kids.length) return `<li>${link(item, 'nav-link')}</li>`;
  const childActive = kids.some((c) => isPathActive(menuHref(c), currentPath));
  const parentExtra = childActive ? 'active-parent' : '';
  return `<li class="has-sub${childActive ? ' has-active' : ''}">
    <div class="nav-parent">${href ? link(item, 'nav-link', parentExtra) : `<button class="nav-link${childActive ? ' active-parent' : ''}" type="button" aria-haspopup="true">${esc(item.title)}</button>`}
      <button class="sub-toggle" type="button" aria-label="Toggle ${esc(item.title)} submenu" aria-expanded="false">▾</button></div>
    <ul class="sub">${kids.map((c) => `<li>${link(c)}</li>`).join('')}</ul></li>`;
}

export function renderShell(site: Site, inner: string, currentPath = '/'): string {
  const f = site.footer;
  return `
  <header class="site-header">
    <div class="wrap nav-row">
      <a class="brand" href="/" aria-label="${esc(site.name)} home">
        <img class="brand-logo" src="/themes/contrib/custom/logo.svg" alt="${esc(site.name)}" width="184" height="55">
      </a>
      <button class="menu-btn" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="main-nav">☰ Menu</button>
      <nav id="main-nav" class="main-nav" aria-label="Main"><ul>${site.menu.map((m) => navItem(m, currentPath)).join('')}<li class="mob-lang">${renderLangPicker('lang-mob')}</li><li class="mob-donate"><a class="btn btn-accent btn-sm" href="${esc(site.donateUrl)}" target="_blank" rel="noopener">Donate Now <span aria-hidden="true">↗</span>${EXT_SR}</a></li></ul></nav>
      <button type="button" class="search-btn" id="open-search" aria-label="Search website" title="Search website (Ctrl+K)" aria-haspopup="dialog"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="search-btn-lbl">Search</span></button>
      ${renderLangPicker('lang-desk')}
      <a class="btn btn-accent btn-sm donate-btn" href="${esc(site.donateUrl)}" target="_blank" rel="noopener">Donate Now <span aria-hidden="true">↗</span>${EXT_SR}</a>
    </div>
    <div class="read-bar" id="read-bar" aria-hidden="true"></div>
  </header>
  <main id="main" class="page-enter" tabindex="-1">${inner}</main>
  <footer class="site-footer">
    <div class="footer-glow" aria-hidden="true"></div>
    <div class="wrap footer-inner">
      <div class="footer-grid">
        <div class="footer-col-brand">
          <a href="/" aria-label="${esc(site.name)} home">
            <img class="footer-logo" src="/themes/contrib/custom/logo.svg" alt="${esc(site.name)}" width="220" height="66">
          </a>
          <p class="footer-tagline">Securing philanthropic support to enhance the use, growth, and preservation of Oak Brook’s parks, open lands, facilities, and programs.</p>
          <div class="footer-pills">
            ${f.facebook ? `<a class="footer-pill" href="${esc(f.facebook)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.4V21h3.1z"/></svg>Facebook${EXT_SR}</a>` : ''}
            <a class="footer-pill" href="${esc(f.parentUrl)}" target="_blank" rel="noopener">${esc(f.parentName)} <span aria-hidden="true">↗</span>${EXT_SR}</a>
          </div>
        </div>

        <div>
          <h2 class="footer-h">Explore</h2>
          <ul class="footer-links">
            <li><a href="/about">About the Foundation</a></li>
            <li><a href="/news">News &amp; Stories</a></li>
            <li><a href="/proposed-projects-foundation-funding">Projects</a></li>
            <li><a href="/commemorative-program">Commemorative Program</a></li>
            <li><a href="/ways-give-back">Ways to Give Back</a></li>
            <li><a href="/documents">Documents &amp; Downloads</a></li>
            <li><a href="/faq">FAQs</a></li>
          </ul>
        </div>

        <div>
          <h2 class="footer-h">Contact</h2>
          <ul class="footer-contact">
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg><span>${esc(f.address)}</span></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg><a class="notranslate" href="tel:${esc(f.phone.replace(/[^0-9+]/g, ''))}">${esc(f.phone)}</a></li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span>${esc(f.hours)}</span></li>
            ${f.email ? `<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><a href="mailto:${esc(f.email)}">${esc(f.email)}</a></li>` : ''}
          </ul>
        </div>

        <div class="footer-cta">
          <span class="footer-cta-eyebrow">Support Our Parks</span>
          <h2>Make a Difference</h2>
          <p>Your tax-deductible gift helps build inclusive spaces and preserve open lands in Oak Brook.</p>
          <a class="btn btn-accent btn-sm" href="${esc(site.donateUrl)}" target="_blank" rel="noopener">Donate Now <span aria-hidden="true">↗</span>${EXT_SR}</a>
        </div>
      </div>

      <div class="footer-bar">
        <span>© ${new Date().getFullYear()} ${esc(site.name)} · 501(c)(3) Nonprofit · EIN: <span class="notranslate">${esc(f.ein)}</span></span>
        <div class="footer-bar-links">
          <button type="button" class="footer-search-link" data-open-search>Search</button>
          <a href="/accessibility">Accessibility</a>
          <a href="/contact">Contact Us</a>
          <a class="staff-link" href="/admin">Staff Sign In</a>
        </div>
      </div>
    </div>
  </footer>
  <button class="to-top" id="to-top" type="button" aria-label="Back to top">↑</button>`;
}

let scrollCleanup: (() => void) | null = null;
let pageCleanup: (() => void) | null = null;

export function wireShell(root: HTMLElement, site?: Site): void {
  wireLangPicker(root);
  if (site) wireSiteSearch(root, site);
  const btn = root.querySelector<HTMLButtonElement>('.menu-btn');
  const nav = root.querySelector<HTMLElement>('.main-nav');
  btn?.addEventListener('click', () => {
    const open = nav!.classList.toggle('open');
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  root.querySelectorAll<HTMLButtonElement>('.sub-toggle').forEach((b) =>
    b.addEventListener('click', () => {
      const li = b.closest('.has-sub')!;
      const open = li.classList.toggle('open');
      b.setAttribute('aria-expanded', String(open));
    }),
  );

  scrollCleanup?.();
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    const openSub = root.querySelector<HTMLElement>('.has-sub.open');
    if (openSub) {
      openSub.classList.remove('open');
      const tog = openSub.querySelector<HTMLButtonElement>('.sub-toggle');
      tog?.setAttribute('aria-expanded', 'false');
      tog?.focus();
      return;
    }
    if (nav?.classList.contains('open')) {
      nav.classList.remove('open');
      btn?.setAttribute('aria-expanded', 'false');
      btn?.setAttribute('aria-label', 'Open menu');
      btn?.focus();
    }
  };
  document.addEventListener('keydown', onEscape);
  const header = root.querySelector<HTMLElement>('.site-header');
  const readBar = root.querySelector<HTMLElement>('#read-bar');
  const toTop = root.querySelector<HTMLButtonElement>('#to-top');
  const onScroll = () => {
    header?.classList.toggle('scrolled', window.scrollY > 12);
    toTop?.classList.toggle('show', window.scrollY > 420);
    if (readBar) {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const pct = max > 40 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      readBar.style.transform = `scaleX(${pct})`;
    }
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
  toTop?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rafIds: number[] = [];
  if (!reduced) {
    root.querySelectorAll<HTMLElement>('.hero .stat b').forEach((el) => {
      const m = (el.textContent || '').trim().match(/^(\d+)(.*)$/);
      if (!m) return;
      const end = Number(m[1]);
      const suffix = m[2] || '';
      const t0 = performance.now();
      const dur = 750;
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = `${Math.round(end * eased)}${suffix}`;
        if (p < 1) rafIds.push(requestAnimationFrame(step));
      };
      rafIds.push(requestAnimationFrame(step));
    });
  }

  let io: IntersectionObserver | null = null;
  const revealTimers: number[] = [];
  if ('IntersectionObserver' in window && !reduced) {
    const targets = Array.from(root.querySelectorAll<HTMLElement>(
      '.section-head, .card, .price-card, .panel, .ab-card, .ab-member, .proj-card, .wg-card, .wg-feature, .wg-link, .cp-card, .cp-gift, .donor-tier, .faq-item, .doc-row, .article-cta, .news-spot',
    ));
    io = new IntersectionObserver((entries) => {
      let idx = 0;
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target as HTMLElement;
        const delay = Math.min(idx * 65, 260);
        idx += 1;
        el.style.setProperty('--stagger', `${delay}ms`);
        el.classList.add('in');
        io?.unobserve(el);
        revealTimers.push(window.setTimeout(() => {
          el.classList.remove('reveal-init', 'in');
          el.style.removeProperty('--stagger');
        }, 600 + delay));
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    const cutoff = window.innerHeight * 0.96;
    targets.forEach((el) => {
      if (el.getBoundingClientRect().top > cutoff) {
        el.classList.add('reveal-init');
        io!.observe(el);
      }
    });
  }
  scrollCleanup = () => {
    pageCleanup?.();
    pageCleanup = null;
    document.removeEventListener('keydown', onEscape);
    window.removeEventListener('scroll', onScroll);
    io?.disconnect();
    rafIds.forEach((id) => cancelAnimationFrame(id));
    revealTimers.forEach((id) => clearTimeout(id));
  };
}

const imgOrGrad = (img: string | null, alt: string, cls = '', fit?: string, focus?: string) =>
  img ? `${fit === 'contain' ? `<img class="backdrop" src="${esc(img)}" alt="" aria-hidden="true" loading="lazy">` : ''}<img class="${cls}${fit === 'contain' ? ' contain' : ''}" style="object-position:${esc(focus || '50% 30%')}" src="${esc(img)}" alt="${esc(alt)}" loading="lazy">` : `<div class="${cls} ph" aria-hidden="true"></div>`;

function articleCategory(a: { title: string; summary?: string }): string {
  const txt = `${a.title} ${a.summary || ''}`.toLowerCase();
  if (/athlete|oak leaf legacy|legacy|student|school|youth|philanthropist|award|scholar|kids|child/.test(txt)) return 'Youth & Awards';
  if (/fundrais|raffle|donate|memorial|rao|5k|pink 5k|brews|giving|sponsor|shop/.test(txt)) return 'Fundraisers';
  if (/winter lights|concert|garage sale|event|celebrat|night|series|ribbon|opening|festival|parade/.test(txt)) return 'Events';
  if (/playground|park|sanctuary|court|pickleball|trail|tree|honey|bee|bench|brick|pool|swim/.test(txt)) return 'Parks & Projects';
  return 'Community';
}

function readMinutes(html: string): number {
  const words = html.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

function newsCard(a: PageSummary, spotSlug?: string): string {
  const cat = articleCategory(a);
  const q = `${a.title} ${a.summary || ''} ${cat}`.toLowerCase();
  const isSpot = !!spotSlug && a.slug === spotSlug;
  const img = a.image
    ? `<a class="card-img" href="/news/${esc(a.slug)}" tabindex="-1" aria-hidden="true">${imgOrGrad(a.image, '', 'cover', a.fit, a.focus)}</a>`
    : '';
  return `<article class="card news-card${a.image ? '' : ' no-photo'}" data-cat="${esc(cat)}" data-q="${esc(q)}"${isSpot ? ' data-spot="1" hidden' : ''}>
    ${img}
    <div class="card-body"><span class="card-kicker">${esc(cat)}</span><h3><a href="/news/${esc(a.slug)}">${esc(a.title)}</a></h3>
      ${a.summary ? `<p>${esc(a.summary)}${a.summary.length >= 215 ? '…' : ''}</p>` : ''}
      <a class="more" href="/news/${esc(a.slug)}">${a.image ? 'Read more →' : 'Read story →'}</a></div></article>`;
}

export async function renderHome(site: Site): Promise<string> {
  setTitle(site.name);
  const [articles, pages] = await Promise.all([api.pages('article'), api.pages('page')]);
  const bySlug = new Map(pages.map((p) => [p.slug, p]));
  const h = site.home;
  const cta = (u: string) => (isExternal(u) ? ' target="_blank" rel="noopener"' : '');
  return `
  <section class="hero" ${h.image ? `style="--hero-img:url('${esc(h.image)}')"` : ''}>
    <div class="orb orb-a"></div><div class="orb orb-b"></div>
    <div class="wrap hero-grid">
      <div class="hero-copy">
        <h1>${esc(h.title)}</h1>
        <p>${esc(h.text)}</p>
        <div class="btn-row">
          <a class="btn btn-accent btn-lg" href="${esc(h.ctaUrl)}"${cta(h.ctaUrl)}>${esc(h.ctaText)}${isExternal(h.ctaUrl) ? EXT_SR : ''}</a>
          <a class="btn btn-glass btn-lg" href="#impact">Explore Community Impact</a>
        </div>
      </div>
      <aside class="glass" aria-label="Highlights">
        <div class="glass-top"><span>Community Highlights</span><span class="chip">Active</span></div>
        <div class="stat-row">
          <a class="stat stat-link" href="/news"><b>${articles.length}</b><span>Community stories →</span></a>
          <a class="stat stat-link" href="/proposed-projects-foundation-funding"><b>100%</b><span>Local park impact →</span></a>
        </div>
        <a class="honey-mini honey-link" href="/dean-nature-sanctuary">${site.honey.image ? `<img class="honey-pic" src="${esc(site.honey.image)}" alt="${esc(site.honey.title)}">` : ''}<div><b>${esc(site.honey.title)}</b><span>100% raw honey • Dean Nature Sanctuary</span></div><span class="price">$20</span></a>
      </aside>
    </div>
  </section>

  <section id="impact" class="section"><div class="wrap">
    <div class="section-head"><div><p class="eyebrow">Community Impact</p><h2>Featured Projects &amp; Stories</h2></div><a class="btn btn-ghost btn-sm" href="/news">View all news →</a></div>
    <div class="grid-3">
      ${h.featured.map((f, i) => {
        const p = bySlug.get(f.slug);
        return `<article class="card feature g${i % 3}"><a class="card-img" href="/${esc(f.slug)}" tabindex="-1" aria-hidden="true">${imgOrGrad(p?.image || null, '', 'cover', p?.fit, p?.focus)}</a>
          <div class="card-body"><span class="card-kicker">${esc(f.label)}</span><h3><a href="/${esc(f.slug)}">${esc(p?.title || f.slug)}</a></h3><p>${esc(f.blurb)}</p><a class="more" href="/${esc(f.slug)}">Learn more →</a></div></article>`;
      }).join('')}
    </div></div></section>

  <section class="section alt"><div class="wrap">
    <div class="section-head"><div><p class="eyebrow">Ways to Give Back</p><h2>Commemorative Program &amp; Donations</h2></div><a class="btn btn-accent btn-sm" href="${esc(site.donateUrl)}" target="_blank" rel="noopener">Make a Difference <span aria-hidden="true">↗</span>${EXT_SR}</a></div>
    <div class="grid-4">
      <a class="price-card" href="/commemorative-program"><div class="price-head"><span class="price-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16c-4 0-6.5-2.6-6.5-6.2 0-3.3 2.7-6.3 6.5-6.8 3.8.5 6.5 3.5 6.5 6.8 0 3.6-2.5 6.2-6.5 6.2Z" fill="currentColor" fill-opacity=".16"/><path d="M12 16c-4 0-6.5-2.6-6.5-6.2 0-3.3 2.7-6.3 6.5-6.8 3.8.5 6.5 3.5 6.5 6.8 0 3.6-2.5 6.2-6.5 6.2Zm0 0v5.5M9.5 11.5l2.5 2 2.5-2M8.5 21.5h7"/></svg></span><b>$700</b></div><h3>Commemorative Tree</h3><p>A healthy park tree with a customized plaque.</p><span class="price-more">Explore →</span></a>
      <a class="price-card" href="/commemorative-program"><div class="price-head"><span class="price-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.2" fill="currentColor" fill-opacity=".12"/><rect x="3" y="5" width="18" height="14" rx="2.2"/><path d="M3 10h18M3 14.5h18M9 5v5m6-5v5m-3 0v4.5m-3 0V19m6-4.5V19"/></svg></span><b>$1,000</b></div><h3>Commemorative Brick</h3><p>Engraved brick at Totem Plaza in Central Park North.</p><span class="price-more">Explore →</span></a>
      <a class="price-card" href="/commemorative-program"><div class="price-head"><span class="price-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14l1 4H4l1-4Z" fill="currentColor" fill-opacity=".16"/><path d="M5 7h14l1 4H4l1-4Zm-1 4h16v3.2H4V11Zm2 3.2V19m12-4.8V19M8.5 7v4m7-4v4"/></svg></span><b>$3,000</b></div><h3>Commemorative Bench</h3><p>Established bench with a customized plaque and 10-year naming rights.</p><span class="price-more">Explore →</span></a>
      <a class="price-card" href="/ways-give-back"><div class="price-head"><span class="price-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.7-9-9.4A5.1 5.1 0 0 1 12 6.6a5.1 5.1 0 0 1 9 4.5c-1.5 4.7-9 9.4-9 9.4Z" fill="currentColor" fill-opacity=".16"/><path d="M12 20.5s-7.5-4.7-9-9.4A5.1 5.1 0 0 1 12 6.6a5.1 5.1 0 0 1 9 4.5c-1.5 4.7-9 9.4-9 9.4Z"/></svg></span><b>More</b></div><h3>Other Ways to Give</h3><p>Start a fundraiser, volunteer, join a committee or the board.</p><span class="price-more">See all options →</span></a>
    </div></div></section>

  <section class="section"><div class="wrap">
    <div class="section-head"><div><p class="eyebrow">Latest News</p><h2>From the Foundation</h2></div><a class="btn btn-ghost btn-sm" href="/news">All news →</a></div>
    <div class="grid-3">${articles.slice(0, 3).map((a) => newsCard(a)).join('')}</div>
  </div></section>

  <section class="section alt"><h2 class="sr-only">Leadership, Local Honey, and Contact</h2><div class="wrap grid-3 info-grid">
    <div class="panel">
      <p class="eyebrow">Leadership</p>
      <h3>Board of Directors</h3>
      <ul class="plain">${site.board.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      <a class="more" href="/ways-give-back">Join a committee or the board →</a>
    </div>
    <div class="panel honey">
      <p class="eyebrow">Local Apiary · $20</p>
      <h3>${esc(site.honey.title)}</h3>
      ${site.honey.image ? `<div class="honey-stage"><img src="${esc(site.honey.image)}" alt="${esc(site.honey.title)}" loading="lazy"></div>` : ''}
      <p>${esc(site.honey.text)}</p>
      <a class="more" href="/dean-nature-sanctuary">Explore Dean Nature Sanctuary →</a>
    </div>
    <div class="panel">
      <p class="eyebrow">Get in Touch</p>
      <h3>Contact</h3>
      <ul class="home-contact">
        <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg><div><b>Visit Us</b><span>${esc(site.footer.address)}</span></div></li>
        <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg><div><b>Phone</b><a href="tel:${esc(site.footer.phone.replace(/[^0-9+]/g, ''))}">${esc(site.footer.phone)}</a></div></li>
        <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><div><b>Office Hours</b><span>${esc(site.footer.hours)}</span></div></li>
        ${site.footer.email ? `<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg><div><b>Email</b><a href="mailto:${esc(site.footer.email)}">${esc(site.footer.email)}</a></div></li>` : ''}
      </ul>
      <a class="btn btn-primary btn-sm panel-btn" href="/contact">Send us a message</a>
    </div>
  </div></section>`;
}

export function renderPage(page: Page, site: Site, related: PageSummary[] = []): string {
  setTitle(page.title, site);
  if (page.special === 'raw') return `<div class="cp">${page.html}</div>`; // hand-designed full-width page
  if (page.special === 'contact') return contactPage(page, site);
  // Text-only pages made of several sections use the full width as two columns instead of one long narrow strip.
  const parts = page.html.split(/(?=<h2[\s>])/).filter((x) => x.trim());
  const useCols = page.type === 'page' && parts.length >= 4 && !/<iframe|class="[^"]*(?:gallery|cms-box|embed-frame|cms-html-block)/.test(page.html) && !page.special;
  const body = useCols
    ? `<div class="prose cols">${parts.map((x) => `<div class="blk">${x}</div>`).join('')}</div>`
    : `<div class="prose">${page.html}</div>`;
  const back = page.type === 'article'
    ? `<div class="article-meta"><a class="back-link" href="/news">← Back to News</a><span class="article-sep" aria-hidden="true">·</span><span class="card-kicker">${esc(articleCategory(page))}</span><span class="article-sep" aria-hidden="true">·</span><span class="read-time">${readMinutes(page.html)} min read</span><button type="button" class="share-btn" data-share aria-label="Copy link to this story"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4m0-11-6.8 4"/></svg>Share</button></div>`
    : '';
  const articleFooter = page.type === 'article'
    ? `<section class="section article-cta-sec"><div class="wrap"><div class="article-cta"><div><p class="eyebrow">Make a Local Impact</p><h2>Support Oak Brook’s Parks &amp; Community</h2><p>Every gift helps the Oak Brook Park District Foundation preserve open lands, enrich recreation programs, and build inclusive community spaces.</p></div><div class="btn-row"><a class="btn btn-accent" href="${esc(site.donateUrl)}" target="_blank" rel="noopener">Donate Now <span aria-hidden="true">↗</span>${EXT_SR}</a><a class="btn btn-ghost" href="/ways-give-back">Ways to Give Back</a></div></div></div></section>${related.length ? `<section class="section alt related-sec"><div class="wrap"><div class="section-head"><div><p class="eyebrow">Keep Reading</p><h2>More Stories from the Foundation</h2></div><a class="btn btn-ghost btn-sm" href="/news">All news →</a></div><div class="grid-3">${related.slice(0, 3).map((r) => newsCard(r)).join('')}</div></div></section>` : ''}`
    : '';
  const leadAlt = page.type === 'article' ? page.title : '';
  const L = page.image ? page.layout : 'none';
  if (L === 'header') {
    const wide = (page.imgAspect || 3) >= 2.1;
    if (!wide) {
      return `<section class="section"><div class="wrap"><div class="card-surface article-split"><figure><img src="${esc(page.image)}" alt="${esc(leadAlt)}"></figure><div class="article-main">${back}<h1 class="page-h1-card">${esc(page.title)}</h1>${body}${page.special === 'contact' ? contactForm() : ''}</div></div></div></section>${articleFooter}`;
    }
    return `<div class="banner wide"><div class="wrap"><img src="${esc(page.image)}" alt="${esc(leadAlt)}"></div></div>
      <section class="section"><div class="wrap narrow card-surface">${back}<h1 class="page-h1-card${page.type === 'article' ? '' : ' sr-only'}">${esc(page.title)}</h1>${body}${page.special === 'contact' ? contactForm() : ''}</div></section>${articleFooter}`;
  }
  if (L === 'background') {
    return `<section class="bg-section" style="--bg-img:url('${esc(page.image)}')"><div class="wrap narrow card-surface glassy"><h1 class="page-h1">${esc(page.title)}</h1>${back}${body}</div></section>${articleFooter}`;
  }
  if (L === 'left' || L === 'right') {
    return `<section class="page-hero compact"><div class="wrap"><h1>${esc(page.title)}</h1></div></section>
      <section class="section"><div class="wrap split ${L}"><figure><img src="${esc(page.image)}" alt="${esc(leadAlt)}"></figure><div class="card-surface">${back}${body}</div></div></section>${articleFooter}`;
  }
  return `<section class="page-hero compact"><div class="wrap"><h1>${esc(page.title)}</h1></div></section>
    <section class="section"><div class="wrap narrow card-surface">${back}${body}${page.special === 'contact' ? contactForm() : ''}</div></section>${articleFooter}`;
}

function contactPage(page: Page, site: Site): string {
  const f = site.footer;
  const tel = f.phone.replace(/[^0-9+]/g, '');
  const row = (icon: string, label: string, val: string) => `<div class="ct-row"><span class="wg-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg></span><div><small>${label}</small>${val}</div></div>`;
  return `<div class="cp"><section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">Get in touch</p><h1>${esc(page.title)}</h1><div class="cp-lead">${page.html}</div></div></section>
  <section class="cp-sec" style="border-top:0"><div class="wrap ct-grid">
    <aside class="ct-info"><h2>Oak Brook Park District Foundation</h2>
      ${row('<path d="M12 21s7-6.1 7-11a7 7 0 0 0-14 0c0 4.9 7 11 7 11Z" fill="currentColor" fill-opacity=".16"/><path d="M12 21s7-6.1 7-11a7 7 0 0 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4" fill="#fff"/>', 'Visit us', `<p>${esc(f.address)}</p>`)}
      ${row('<path d="M5 4.5h3.8l1.8 4.6-2.3 1.5a11 11 0 0 0 5.1 5.1l1.5-2.3 4.6 1.8V19a2 2 0 0 1-2 2A15.5 15.5 0 0 1 3 6.5a2 2 0 0 1 2-2Z" fill="currentColor" fill-opacity=".16"/><path d="M5 4.5h3.8l1.8 4.6-2.3 1.5a11 11 0 0 0 5.1 5.1l1.5-2.3 4.6 1.8V19a2 2 0 0 1-2 2A15.5 15.5 0 0 1 3 6.5a2 2 0 0 1 2-2Z"/>', 'Call', `<p><a href="tel:${esc(tel)}">${esc(f.phone)}</a></p>`)}
      ${row('<circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity=".15"/><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>', 'Hours', `<p>${esc(f.hours)}</p>`)}
      ${f.email ? row('<rect x="3" y="5.5" width="18" height="13" rx="2" fill="currentColor" fill-opacity=".15"/><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 5.8L20.5 7"/>', 'Email', `<p><a href="mailto:${esc(f.email)}">${esc(f.email)}</a></p>`) : ''}
      <div class="ct-note"><b>Want to give?</b> <a href="${esc(site.donateUrl)}" target="_blank" rel="noopener">Donate now <span aria-hidden="true">↗</span>${EXT_SR}</a> or see all <a href="/ways-give-back">ways to give back</a>.</div>
    </aside>
    <div class="ct-form"><h2>Send us a message</h2>${contactForm()}</div>
  </div></section></div>`;
}

function contactForm(): string {
  return `<form id="contact-form" class="form" novalidate>
    <div class="form-grid">
      <label>Name <span aria-hidden="true">*</span><input name="name" required aria-required="true" autocomplete="name"></label>
      <label>Email <span aria-hidden="true">*</span><input name="email" type="email" required aria-required="true" autocomplete="email"></label>
      <label>Phone<input name="phone" type="tel" autocomplete="tel"></label>
      <label>Address<input name="address" autocomplete="street-address"></label>
      <label>City/Town<input name="city" autocomplete="address-level2"></label>
      <label>State<input name="state" autocomplete="address-level1"></label>
      <label>ZIP/Postal Code<input name="zip" autocomplete="postal-code"></label>
    </div>
    <label>Comments <span aria-hidden="true">*</span><textarea name="comments" rows="5" required aria-required="true"></textarea></label>
    <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
    <button class="btn btn-primary" type="submit">Send message</button>
    <p class="form-status" role="status" aria-live="polite"></p>
  </form>`;
}

function wireLightbox(root: HTMLElement): void {
  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('.article-split figure img, .split figure img, .prose img, .prose .gallery img')).filter((im) => !im.classList.contains('honey-pic') && !im.closest('a') && !!im.getAttribute('src'));
  if (!imgs.length) return;
  let idx = 0;
  let box: HTMLElement | null = null;
  let prevFocus: HTMLElement | null = null;
  const close = () => {
    box?.remove();
    box = null;
    document.removeEventListener('keydown', onKey);
    prevFocus?.focus();
    prevFocus = null;
  };
  const show = () => {
    if (!box) return;
    const im = imgs[idx];
    const pic = box.querySelector<HTMLImageElement>('.lb-img')!;
    const cap = box.querySelector<HTMLElement>('.lb-cap')!;
    const cnt = box.querySelector<HTMLElement>('.lb-count')!;
    pic.src = im.src;
    pic.alt = im.alt || '';
    cap.textContent = im.alt || '';
    cap.hidden = !im.alt;
    cnt.textContent = `${idx + 1} / ${imgs.length}`;
  };
  const step = (d: number) => { idx = (idx + d + imgs.length) % imgs.length; show(); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    else if (imgs.length > 1 && e.key === 'ArrowRight') step(1);
    else if (imgs.length > 1 && e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Tab' && box) {
      const btns = Array.from(box.querySelectorAll<HTMLButtonElement>('button'));
      if (!btns.length) return;
      const i = btns.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus();
    }
  };
  const open = (start: number) => {
    document.querySelector('.lb')?.remove();
    prevFocus = document.activeElement as HTMLElement | null;
    idx = start;
    box = document.createElement('div');
    box.className = 'lb';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Enlarged photo viewer');
    box.innerHTML = `<button class="lb-close" type="button" aria-label="Close photo">✕</button>
      ${imgs.length > 1 ? '<button class="lb-nav lb-prev" type="button" aria-label="Previous photo">‹</button><button class="lb-nav lb-next" type="button" aria-label="Next photo">›</button>' : ''}
      <figure class="lb-fig"><img class="lb-img" alt=""><figcaption class="lb-cap"></figcaption></figure>
      <div class="lb-count" aria-live="polite"></div>`;
    box.addEventListener('click', (e) => { if (e.target === box) close(); });
    box.querySelector('.lb-close')?.addEventListener('click', close);
    box.querySelector('.lb-prev')?.addEventListener('click', () => step(-1));
    box.querySelector('.lb-next')?.addEventListener('click', () => step(1));
    document.body.appendChild(box);
    show();
    document.addEventListener('keydown', onKey);
    box.querySelector<HTMLButtonElement>('.lb-close')?.focus();
  };
  imgs.forEach((im, i) => {
    im.classList.add('zoomable');
    im.tabIndex = 0;
    im.setAttribute('role', 'button');
    im.setAttribute('aria-label', `Enlarge photo: ${im.alt || document.title}`);
    im.title = 'Click to enlarge';
    im.addEventListener('click', () => open(i));
    im.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); } });
  });
}

function fitFreeBoxes(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.prose').forEach((prose) => {
    const freeBoxes = Array.from(prose.querySelectorAll<HTMLElement>('.cms-box[data-pos="free"]'));
    if (!freeBoxes.length || window.innerWidth <= 768) {
      prose.style.minHeight = '';
      return;
    }
    prose.style.minHeight = '';
    const maxBottom = Math.max(
      prose.scrollHeight,
      ...freeBoxes.map((b) => b.offsetTop + b.offsetHeight + 28),
    );
    prose.style.minHeight = `${maxBottom}px`;
  });
}

function activateEmbedScripts(root: HTMLElement): void {
  root.querySelectorAll<HTMLScriptElement>('.prose script[src], .cp script[src]').forEach((old) => {
    const src = normalizeEmbedUrl(old.getAttribute('src') || '');
    if (!isTrustedEmbedScript(src)) { old.remove(); return; }
    const live = document.createElement('script');
    live.src = src;
    live.async = true;
    if (old.defer) live.defer = true;
    if (old.type) live.type = old.type;
    old.replaceWith(live);
  });
  try {
    if (root.querySelector('.issuuembed')) (window as any).issuuEmbed?.init?.();
  } catch { /* ignore external widget errors */ }
}

export function wirePage(root: HTMLElement): void {
  pageCleanup?.();
  pageCleanup = null;
  activateEmbedScripts(root);
  fitFreeBoxes(root);
  if (root.querySelector('.cms-box[data-pos="free"]')) {
    const onResize = () => fitFreeBoxes(root);
    window.addEventListener('resize', onResize, { passive: true });
    pageCleanup = () => window.removeEventListener('resize', onResize);
  }
  wireLightbox(root);
  root.querySelector<HTMLButtonElement>('[data-share]')?.addEventListener('click', async () => {
    const url = location.href;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else throw new Error('no clipboard');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast('Story link copied!');
  });
  const form = root.querySelector<HTMLFormElement>('#contact-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const status = form.querySelector<HTMLElement>('.form-status')!;
    const data = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    const nameIn = form.querySelector<HTMLInputElement>('[name="name"]')!;
    const emailIn = form.querySelector<HTMLInputElement>('[name="email"]')!;
    const commentsIn = form.querySelector<HTMLTextAreaElement>('[name="comments"]')!;
    [nameIn, emailIn, commentsIn].forEach((f) => f.removeAttribute('aria-invalid'));
    const badName = !data.name?.trim();
    const badEmail = !/\S+@\S+\.\S+/.test(data.email || '');
    const badComments = !data.comments?.trim();
    if (badName || badEmail || badComments) {
      if (badName) nameIn.setAttribute('aria-invalid', 'true');
      if (badEmail) emailIn.setAttribute('aria-invalid', 'true');
      if (badComments) commentsIn.setAttribute('aria-invalid', 'true');
      (badName ? nameIn : badEmail ? emailIn : commentsIn).focus();
      status.textContent = 'Please enter your name, a valid email, and a comment.';
      status.className = 'form-status err';
      return;
    }
    try {
      await api.contact(data);
      form.reset();
      status.textContent = 'Thank you! Your message was sent.';
      status.className = 'form-status ok';
    } catch {
      status.textContent = 'Sorry, something went wrong. Please call us at the number below.';
      status.className = 'form-status err';
    }
  });
}

const NEWS_FILTERS = ['All', 'Events', 'Fundraisers', 'Youth & Awards', 'Parks & Projects', 'Community'];

export async function renderNews(site: Site): Promise<string> {
  setTitle('News', site);
  const articles = await api.pages('article');
  const spot = articles.find((a) => !!a.image) || articles[0];
  const spotHtml = spot ? `<article class="news-spot" id="news-spot">
    <a class="news-spot-img" href="/news/${esc(spot.slug)}" tabindex="-1" aria-hidden="true">${imgOrGrad(spot.image, '', 'cover', spot.fit, spot.focus)}</a>
    <div class="news-spot-body">
      <div class="news-spot-meta"><span class="card-kicker">Featured Story</span><span class="news-spot-cat">${esc(articleCategory(spot))}</span></div>
      <h2><a href="/news/${esc(spot.slug)}">${esc(spot.title)}</a></h2>
      ${spot.summary ? `<p>${esc(spot.summary)}${spot.summary.length >= 215 ? '…' : ''}</p>` : ''}
      <a class="btn btn-primary btn-sm" href="/news/${esc(spot.slug)}">Read full story →</a>
    </div>
  </article>` : '';

  return `<div class="cp news-page"><section class="cp-hero news-hero"><div class="orb orb-a" aria-hidden="true"></div><div class="orb orb-b" aria-hidden="true"></div><div class="wrap"><p class="cp-eyebrow">Oak Brook Park District Foundation</p><h1>News &amp; Stories</h1><p class="cp-lead">Updates, fundraisers, community milestones, and ways our neighbors are strengthening Oak Brook’s parks.</p></div></section></div>
    <section class="section news-hub"><div class="wrap">
      ${spotHtml}
      <div class="news-toolbar">
        <div class="news-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input id="news-q" type="search" placeholder="Search ${articles.length} stories…" aria-label="Search news stories">
        </div>
        <div class="news-pills" role="group" aria-label="Filter stories by category">
          ${NEWS_FILTERS.map((c, i) => `<button type="button" class="news-pill${i === 0 ? ' on' : ''}" aria-pressed="${i === 0 ? 'true' : 'false'}" data-filter="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        <p class="news-count" id="news-count" role="status" aria-live="polite">Showing ${articles.length} stories</p>
      </div>
      <div class="news-list" id="news-grid">${articles.map((a) => newsCard(a, spot?.slug)).join('')}</div>
      <div id="news-empty" class="news-empty" hidden><p>No stories matched your search.</p><button class="btn btn-ghost btn-sm" id="news-reset" type="button">Show all stories</button></div>
    </div></section>`;
}

export function wireNews(root: HTMLElement): void {
  const input = root.querySelector<HTMLInputElement>('#news-q');
  const pills = Array.from(root.querySelectorAll<HTMLButtonElement>('.news-pill'));
  const spot = root.querySelector<HTMLElement>('#news-spot');
  const grid = root.querySelector<HTMLElement>('#news-grid');
  const count = root.querySelector<HTMLElement>('#news-count');
  const empty = root.querySelector<HTMLElement>('#news-empty');
  const reset = root.querySelector<HTMLButtonElement>('#news-reset');
  if (!grid || !count) return;
  const cards = Array.from(grid.querySelectorAll<HTMLElement>('.news-card'));
  let active = 'All';

  const apply = () => {
    const q = (input?.value || '').trim().toLowerCase();
    const isDefault = active === 'All' && !q;
    if (spot) spot.hidden = !isDefault;
    let shown = 0;
    cards.forEach((c) => {
      const cat = c.dataset.cat || '';
      const text = c.dataset.q || '';
      const match = (active === 'All' || cat === active) && (!q || text.includes(q));
      const hideAsSpot = isDefault && c.dataset.spot === '1';
      c.hidden = !match || hideAsSpot;
      if (match) shown += 1;
    });
    count.textContent = isDefault ? `Showing ${cards.length} stories` : `Showing ${shown} of ${cards.length} stories`;
    if (empty) empty.hidden = shown > 0;
  };

  input?.addEventListener('input', apply);
  pills.forEach((p) => p.addEventListener('click', () => {
    active = p.dataset.filter || 'All';
    pills.forEach((x) => { const on = x === p; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    apply();
  }));
  reset?.addEventListener('click', () => {
    if (input) input.value = '';
    active = 'All';
    pills.forEach((x) => { const on = x.dataset.filter === 'All'; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    apply();
  });
}

export function renderAccessibility(site: Site): string {
  setTitle('Accessibility Statement', site);
  const f = site.footer;
  const tel = f.phone.replace(/[^0-9+]/g, '');
  return `<div class="cp"><section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">ADA Title II &amp; WCAG 2.1 Level AA</p><h1>Accessibility Statement</h1><p class="cp-lead">The ${esc(site.name)} is committed to making our parks, programs, and digital experiences accessible to everyone in our community.</p></div></section>
    <section class="cp-sec" style="border-top:0"><div class="wrap proj-grid">
      <article class="cp-card proj-card"><span class="proj-badge active">Standard</span><h2>WCAG 2.1 Level AA</h2><p>Our website is designed and tested to conform with the World Wide Web Consortium (W3C) Web Content Accessibility Guidelines 2.1 Level AA and ADA Title II digital accessibility requirements.</p></article>
      <article class="cp-card proj-card"><span class="proj-badge active">Keyboard &amp; Navigation</span><h2>Built-in Support</h2><p>Every menu, dropdown, news filter, form control, and photo viewer is operable by keyboard alone (Tab, Enter/Space, Esc), includes skip-to-content links, clear visible focus rings, and polite screen-reader route announcements.</p></article>
      <article class="cp-card proj-card"><span class="proj-badge active">Visual Comfort</span><h2>Contrast &amp; Motion</h2><p>Colors meet or exceed 4.5:1 AA text contrast, pages reflow cleanly down to 320px mobile screens and 200% zoom, and users with reduced-motion preferences enabled receive zero forced animations.</p></article>
    </div></section>
    <section class="cp-sec alt"><div class="wrap cp-two">
      <div><h2>Third-Party Forms &amp; Documents</h2><p class="cp-sub">Some external donation forms (Little Green Light, ActiveNet, and SquadLocker) and archived PDF flyers are hosted on partner platforms or uploaded as historical publications.</p><p>If you ever need a form, flyer, or document in an alternative accessible format—such as large print, plain text, or phone assistance—our staff will gladly provide it right away.</p></div>
      <div class="cp-quote"><h3>Need Assistance or Have Feedback?</h3><p>Contact us anytime during office hours (${esc(f.hours)}):</p><ul class="check-list"><li>Phone: <a href="tel:${esc(tel)}">${esc(f.phone)}</a></li>${f.email ? `<li>Email: <a href="mailto:${esc(f.email)}">${esc(f.email)}</a></li>` : ''}<li>Online: <a href="/contact">Send us a message</a></li></ul></div>
    </div></section></div>`;
}

export function renderDocuments(site: Site): string {
  setTitle('Documents & Downloads', site);
  return `<div class="cp"><section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">Public Resources</p><h1>Documents &amp; Downloads</h1><p class="cp-lead">Official Foundation forms, flyers, awardee lists, and downloadable publications.</p></div></section>
    <section class="cp-sec" style="border-top:0"><div class="wrap narrow">
      ${site.files.length ? `<ul class="file-list doc-list">${site.files.map((f) => `<li class="doc-row"><span class="ftype">${esc(f.type)}</span><span class="fname">${esc(f.name)}<small>${esc(f.size)}</small></span><a class="btn btn-primary btn-sm" href="${esc(f.url)}" download>Download ↓</a></li>`).join('')}</ul>` : '<p class="cp-note">No documents are available right now.</p>'}
    </div></section></div>`;
}

export function renderNotFound(site: Site): string {
  setTitle('Page not found', site);
  return `<section class="page-hero compact"><div class="wrap"><h1>Page not found</h1></div></section>
    <section class="section"><div class="wrap narrow card-surface"><p>Sorry, we couldn’t find that page.</p><p><a class="btn btn-primary" href="/">Back to the home page</a></p></div></section>`;
}
