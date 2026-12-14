import { esc, toast } from './util';

export const LANGUAGES: [string, string][] = [
  ['en', 'English'],
  ['es', 'Español'],
  ['hi', 'हिन्दी'],
  ['zh-CN', '中文'],
  ['ko', '한국어'],
  ['pl', 'Polski'],
  ['ar', 'العربية'],
  ['te', 'తెలుగు'],
  ['gu', 'ગુજરાતી'],
  ['ur', 'اردو'],
  ['tl', 'Tagalog'],
  ['fr', 'Français'],
  ['vi', 'Tiếng Việt'],
  ['uk', 'Українська'],
  ['ru', 'Русский'],
];

const K_LANG = 'obpf_lang';
const VALID_LANGS = new Set(LANGUAGES.map(([c]) => c));
let loaderPromise: Promise<HTMLSelectElement | null> | null = null;

export function getSavedLang(): string {
  try {
    const v = localStorage.getItem(K_LANG) || 'en';
    return VALID_LANGS.has(v) ? v : 'en';
  } catch {
    return 'en';
  }
}

export function renderLangPicker(extraClass = ''): string {
  const cur = getSavedLang();
  const cls = ['lang-wrap', 'notranslate', extraClass].filter(Boolean).join(' ');
  return `<div class="${cls}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
    <select class="lang-select notranslate" aria-label="Translate website" data-lang-select>
      ${LANGUAGES.map(([code, label]) => `<option value="${esc(code)}"${code === cur ? ' selected' : ''}>${esc(label)}</option>`).join('')}
    </select>
  </div>`;
}

function setGoogTransCookie(lang: string): void {
  const host = location.hostname;
  const isLocal = !host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host);
  if (lang === 'en') {
    const exp = 'Thu, 01 Jan 1970 00:00:00 GMT';
    document.cookie = `googtrans=; expires=${exp}; path=/; SameSite=Lax`;
    if (!isLocal) {
      document.cookie = `googtrans=; expires=${exp}; path=/; domain=${host}; SameSite=Lax`;
      document.cookie = `googtrans=; expires=${exp}; path=/; domain=.${host}; SameSite=Lax`;
    }
    return;
  }
  const val = `/en/${lang}`;
  document.cookie = `googtrans=${val}; path=/; SameSite=Lax`;
  if (!isLocal) {
    document.cookie = `googtrans=${val}; path=/; domain=${host}; SameSite=Lax`;
  }
}

function waitForCombo(timeoutMs = 6000): Promise<HTMLSelectElement | null> {
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
    if (existing) { resolve(existing); return; }
    const start = Date.now();
    const timer = window.setInterval(() => {
      const sel = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
      if (sel) {
        window.clearInterval(timer);
        resolve(sel);
      } else if (Date.now() - start >= timeoutMs) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, 100);
  });
}

function loadGoogleTranslate(): Promise<HTMLSelectElement | null> {
  const existing = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
  if (existing) return Promise.resolve(existing);
  if (!document.getElementById('google_translate_element')) {
    const host = document.createElement('div');
    host.id = 'google_translate_element';
    host.setAttribute('aria-hidden', 'true');
    document.body.appendChild(host);
  }
  if (!loaderPromise) {
    loaderPromise = new Promise((resolve) => {
      const w = window as any;
      w.googleTranslateElementInit = () => {
        try {
          new w.google.translate.TranslateElement({
            pageLanguage: 'en',
            includedLanguages: LANGUAGES.map(([c]) => c).filter((c) => c !== 'en').join(','),
            autoDisplay: false,
          }, 'google_translate_element');
        } catch { /* ignore external init failure */ }
      };
      if (!document.getElementById('gt-widget-script')) {
        const sc = document.createElement('script');
        sc.id = 'gt-widget-script';
        sc.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
        sc.async = true;
        sc.onerror = () => resolve(null);
        document.head.appendChild(sc);
      }
      void waitForCombo(6000).then(resolve);
    });
  }
  return loaderPromise;
}

export async function applyLanguage(rawLang: string, silent = false): Promise<void> {
  const lang = VALID_LANGS.has(rawLang) ? rawLang : 'en';
  try {
    if (lang === 'en') localStorage.removeItem(K_LANG);
    else localStorage.setItem(K_LANG, lang);
  } catch { /* storage blocked */ }

  setGoogTransCookie(lang);
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLSelectElement>('[data-lang-select]').forEach((s) => { s.value = lang; });

  if (lang === 'en') {
    const combo = document.querySelector<HTMLSelectElement>('select.goog-te-combo');
    const wasTranslated = document.documentElement.classList.contains('translated-ltr')
      || document.documentElement.classList.contains('translated-rtl')
      || !!combo;
    if (wasTranslated) {
      if (combo) {
        combo.value = 'en';
        combo.dispatchEvent(new Event('change', { bubbles: true }));
      }
      location.reload();
    }
    return;
  }

  const combo = await loadGoogleTranslate();
  if (combo) {
    combo.value = lang;
    combo.dispatchEvent(new Event('change', { bubbles: true }));
    if (!silent) toast('Translating page…');
  } else if (!silent) {
    toast('Translation service is unavailable on this network — you can also use your browser’s Translate button.', 'err');
  }
}

export function wireLangPicker(root: HTMLElement): void {
  const cur = getSavedLang();
  root.querySelectorAll<HTMLSelectElement>('[data-lang-select]').forEach((sel) => {
    sel.value = cur;
    sel.addEventListener('change', () => { void applyLanguage(sel.value); });
  });
}

export function syncActiveTranslation(): void {
  const cur = getSavedLang();
  if (cur !== 'en' && !document.body.classList.contains('admin-mode')) {
    void applyLanguage(cur, true);
  }
}
