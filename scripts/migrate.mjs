// Converts the backed-up Drupal content (../obparksfoundation-backup) into the JSON content model used by this site.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BACKUP = path.resolve('..', 'obparksfoundation-backup', 'content');
const OUT = path.resolve('content');
const PUBLIC = path.resolve('public');
fs.rmSync(path.join(OUT, 'pages'), { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'pages'), { recursive: true });

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const LGL = {
  general: 'https://secure.lglforms.com/form_engine/s/JI-Aie6JpK1rISYo6gh0Xw',
  rao: 'https://secure.lglforms.com/form_engine/s/kCiRx72Zc5MBjL27RTb3kQ',
  tribute: 'https://secure.lglforms.com/form_engine/s/yhVH5quWHUzsOQe7jSClKQ',
  dedicate: 'https://secure.lglforms.com/form_engine/s/HqFR084u0qrXjoAyRxMpPg',
  winter: 'https://secure.lglforms.com/form_engine/s/2cfqsDbwtYts-KMIThSVqA',
  swim: 'https://secure.lglforms.com/form_engine/s/cs7uPgOwbZ2BnlxAVJxHsQ?t=1750356485',
  nominate: 'https://secure.lglforms.com/form_engine/s/VY0DXEAzZBgUlPs5X-QUFg',
};
const ACTIVENET = 'https://anc.apm.activecommunities.com/obparks/home?onlineSiteId=0&from_original_cui=true';
const SHOP = 'https://teamlocker.squadlocker.com/#/lockers/oak-brook-park-district-foundation-store-front-2029319';
const PDF_ATHLETE = '/sites/default/files/2026-08/Website%20List_Athlete%20of%20the%20Year.pdf';

const button = (label, href, kind = 'gradient') => {
  const ext = /^https?:/.test(href);
  const [c1, c2] = kind === 'green' ? ['#14532D', '#15803D'] : ['#D97706', '#F59E0B'];
  return `<p><a class="cms-btn" href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''} data-style="gradient" data-bg1="${c1}" data-bg2="${c2}" data-size="md" data-radius="999px" style="background:linear-gradient(135deg,${c1},${c2});color:#ffffff;border-radius:999px;padding:11px 24px;font-size:15px;box-shadow:0 10px 20px -6px ${c1}99">${esc(label)}${ext ? ' ↗' : ''}</a></p>`;
};

// Inline buttons: a line that starts with one of these labels becomes a button at that position.
const INLINE = {
  'ways-give-back': [['Donate!', LGL.general, 'Donate Now'], ['Contact Us', '/contact', 'Contact Us']],
  'oak-leaf-legacy-philanthopy-rocks': [['Sign up today!', ACTIVENET, 'Sign Up Today']],
  'how-we-light-way': [['Visit link to donate', LGL.winter, 'Donate to Winter Lights']],
  'athlete-year': [
    ['Click here to Submit a Nomination', LGL.nominate, 'Submit a Nomination'],
    ['Email: Corporate and Community Relations', 'mailto:rjones@obparks.org', 'Email Corporate & Community Relations'],
    ['Athlete of the Year to Current Awardees', PDF_ATHLETE, 'Download: Current Awardees (PDF)'],
  ],
  'universal-playground': [['Donate', LGL.general, 'Donate Now']],
  'commemorative-program': [
    ['Make a Tribute Gift', LGL.tribute, 'Make a Tribute Gift'], ['Make an Honorary Gift', LGL.tribute, 'Make an Honorary Gift'],
    ['Dedicate a Tree', LGL.dedicate, 'Dedicate a Tree'], ['Dedicate a Brick', LGL.dedicate, 'Dedicate a Brick'],
    ['Dedicate a Bench', LGL.dedicate, 'Dedicate a Bench'], ['Donation Form', LGL.tribute, 'Donation Form'],
  ],
};
// Lines that were bullet points in Drupal but came out of the export as plain lines.
const BULLETS = {
  'oak-leaf-legacy-philanthopy-rocks': /^(People.s Resource Center|PAWS Chicago|Just Giants Rescue|And many more)/,
  'athlete-year': /^(Must |The Athletic Director, coach|All graduating)/,
  'how-we-light-way': /^(New light features|Accessibility upgrades|Collaborations with local)/,
  'dean-nature-sanctuary': /^(Bees support one-third|Native bees and honeybees|Foundation-harvested honey|Beautify the sanctuary|Offer nectar|Will one day be harvested)/,
};
const IFRAME = {
  'apparao-rao-memorial-fund': { after: 'Donate Below', src: LGL.rao, title: 'Apparao Rao Devata Memorial Fund Donation Form', height: 900 },
};
const YOUTUBE = { 'universal-playground': 'https://www.youtube.com/embed/2v9Akwnabp0?wmode=opaque' };

const NOISE = /^(download|view|edit|delete|revisions|open\s+configuration options|sharefacebooktwitteremail|share|facebook|twitter|email)$/i;
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
// Drupal admin chrome sometimes gets glued onto a heading: "Open <heading> configuration options"
const stripChrome = (l) => (/^Open\s+.*configuration options$/i.test(l) ? '' : l);

function cleanLines(text, title) {
  let lines = text.replace(/\r/g, '').split('\n').map((l) => stripChrome(decode(l.replace(/\u00a0/g, ' ')).trim()).trim().replace(/Philanthopy/g, 'Philanthropy'));
  // cut the global "Make A Difference" sidebar that Drupal appends
  const idx = lines.findIndex((l, i) => /^Make A Difference$/i.test(l) && /Donate to the Oak Brook/i.test(lines[i + 1] || ''));
  if (idx >= 0) lines = lines.slice(0, idx);
  lines = lines.filter((l) => !NOISE.test(l));
  while (lines.length && (!lines[0] || [(title || '').toLowerCase(), 'oak brook park district foundation'].includes(lines[0].toLowerCase()))) lines.shift();
  return lines;
}

function toHtml(slug, rawText, title) {
  const lines = cleanLines(rawText, title);
  const inline = INLINE[slug] || [];
  const out = [];
  let i = 0;
  const isShort = (l) => l && l.length <= 70 && !/[.;:!,]$/.test(l);
  const blocks = []; // {kind, text}
  for (const l of lines) {
    if (!l) { blocks.push({ kind: 'gap' }); continue; }
    blocks.push({ kind: 'line', text: l });
  }
  // group consecutive non-empty lines
  const groups = [];
  let cur = [];
  for (const b of blocks) {
    if (b.kind === 'gap') { if (cur.length) groups.push(cur), (cur = []); }
    else cur.push(b.text);
  }
  if (cur.length) groups.push(cur);

  const flat = [];
  for (const g of groups) for (const l of g) flat.push(l);
  // flat is the sequence of text lines; classify each
  const classified = flat.map((l) => {
    const hit = inline.find(([label]) => l.toLowerCase().startsWith(label.toLowerCase()));
    if (hit) return { t: 'btn', label: hit[2], href: hit[1] };
    return { t: /^[•·▪]\s*/.test(l) || (BULLETS[slug] && BULLETS[slug].test(l)) ? 'bullet' : isShort(l) ? 'short' : 'long', text: l };
  });
  for (let k = 0; k < classified.length; k++) {
    const c = classified[k];
    if (c.t === 'btn') {
      out.push(button(c.label, c.href));
      if (IFRAME[slug] && false) { /* handled below */ }
      continue;
    }
    if (c.t === 'bullet') {
      const items = [];
      while (classified[k] && classified[k].t === 'bullet') { items.push(classified[k].text.replace(/^[•·▪]\s*/, '')); k++; }
      k--;
      out.push(`<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
      continue;
    }
    if (c.t === 'long') { out.push(`<p>${esc(c.text)}</p>`); continue; }
    // short line: heading if followed by a long line, list if followed by another short line
    const next = classified[k + 1];
    const prev = classified[k - 1];
    if (next && next.t === 'long' && (!prev || prev.t !== 'short')) { out.push(`<h2>${esc(c.text)}</h2>`); continue; }
    if ((next && next.t === 'short') || (prev && prev.t === 'short')) {
      const items = [];
      while (classified[k] && classified[k].t === 'short') { items.push(classified[k].text); k++; }
      k--;
      out.push(`<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`);
      continue;
    }
    out.push(`<h2>${esc(c.text)}</h2>`);
  }
  let html = out.join('\n');
  const fr = IFRAME[slug];
  if (fr) {
    const marker = `<h2>${esc(fr.after)}</h2>`;
    const frame = `<div class="embed-frame"><iframe src="${fr.src}" title="${esc(fr.title)}" style="width:100%;height:${fr.height}px;border:0;border-radius:16px" loading="lazy"></iframe></div>`;
    html = html.includes(marker) ? html.replace(marker, marker + frame) : html + frame;
  }
  if (YOUTUBE[slug]) {
    const vid = `<div class="embed-frame video"><iframe src="${YOUTUBE[slug]}" title="Universal Playground video" allowfullscreen loading="lazy" style="width:100%;aspect-ratio:16/9;border:0;border-radius:16px"></iframe></div>`;
    const first = html.indexOf('</p>');
    html = first >= 0 ? html.slice(0, first + 4) + vid + html.slice(first + 4) : vid + html;
  }
  return html;
}

// Map Drupal styled image URLs back to the original uploaded file
function original(src) {
  if (!src) return null;
  let s = src.split('?')[0];
  s = decodeURI(s);
  s = s.replace(/\/styles\/[^/]+\/public\//, '/');
  s = s.replace(/^https?:\/\/obparksfoundation\.org/, '');
  const disk = path.join(PUBLIC, s.replace(/^\//, '').replace(/\//g, path.sep));
  if (!fs.existsSync(disk)) return null;
  return s.split('/').map((p, i) => (i === 0 ? p : encodeURIComponent(p))).join('/');
}

const headerImg = (imgs = []) => {
  const h = imgs.find((i) => /max_1300x1300|\/styles\/(large|wide)\//.test(i.src));
  return h ? original(h.src) : null;
};
const extraImgs = (imgs = [], used) =>
  imgs.map((i) => ({ src: original(i.src), alt: i.alt || '' })).filter((i) => i.src && i.src !== used && !/logo|facebook|honey/i.test(i.src));

const nowIso = new Date().toISOString();

// Photo gallery as justified rows: every picture is shown whole (no cropping) and rows share one height.
async function galleryHtml(list) {
  if (!list.length) return '';
  const items = [];
  for (const e of list) {
    const m = await sharp(fs.readFileSync(path.join(PUBLIC, decodeURI(e.src).replace(/^\//, '')))).metadata();
    const a = m.width / m.height;
    items.push(`<img src="${e.src}" alt="${esc(e.alt)}" width="${m.width}" height="${m.height}" loading="lazy" style="flex:${Math.round(a * 100)} 1 ${Math.round(a * 300)}px;max-width:${Math.round(a * 620)}px">`);
  }
  return `<div class="gallery">${items.join('')}</div>`;
}
const clean = (t = '') => t.replace(/\s*\|\s*Oak Brook Park District Foundation\s*$/i, '').trim();

// Picture framing: measure each picture so people's faces are never cropped away.
//  - very wide designed banners and tall/square flyers are shown WHOLE (fit=contain)
//  - photos fill preview cards but keep the upper part (where faces are) in view
const FOCUS = { '15th-annual-pink-5k': '50% 10%', 'community-unites': '50% 12%', 'winter-lights-central-park-continues': '30% 50%', 'gift-nature': '50% 45%' };
const WHOLE = ['community-garage-sale', 'new-kids-program', 'oak-brook-kiwanis', 'young-philanthropist'];
async function framing(slug, img) {
  if (!img) return {};
  const file = path.join(PUBLIC, decodeURI(img).replace(/^\//, ''));
  const m = await sharp(fs.readFileSync(file)).metadata();
  const aspect = Math.round((m.width / m.height) * 1000) / 1000;
  const whole = aspect >= 2.0 || aspect <= 1.05 || WHOLE.some((w) => slug.includes(w));
  const key = Object.keys(FOCUS).find((k) => slug.includes(k));
  return { imgAspect: aspect, fit: whole ? 'contain' : 'cover', focus: key ? FOCUS[key] : '50% 30%' };
}

const written = [];
function writePage(page) {
  page.updated = nowIso;
  page.published = page.published !== false;
  fs.writeFileSync(path.join(OUT, 'pages', `${page.slug}.json`), JSON.stringify(page, null, 2));
  written.push(page.slug);
}

// ---- Main pages
const pagesDir = path.join(BACKUP, 'pages');
const byRequested = {};
for (const f of fs.readdirSync(pagesDir).filter((f) => f.endsWith('.json'))) {
  const j = readJson(path.join(pagesDir, f));
  const key = (j.requested || '').replace(/^\//, '');
  if (!key) continue;
  const finalSlug = (j.finalUrl || '').replace(/^https?:\/\/[^/]+\//, '');
  byRequested[finalSlug || key] = j;
  byRequested[key] = byRequested[key] || j;
}
const pick = (slug) => byRequested[slug];

const PAGE_DEFS = [
  { slug: 'about', title: 'About', layout: 'header' },
  { slug: 'ways-give-back', title: 'Ways to Give Back', layout: 'header' },
  { slug: 'oak-leaf-legacy-philanthopy-rocks', title: 'The Oak Leaf Legacy—Philanthropy Rocks!', layout: 'header' },
  { slug: 'how-we-light-way', title: 'How We Light the Way', layout: 'header' },
  { slug: 'athlete-year', title: 'Athlete of the Year', layout: 'header' },
  { slug: 'dean-nature-sanctuary', title: 'Dean Nature Sanctuary', layout: 'header' },
  { slug: 'universal-playground', title: 'Universal Playground', layout: 'header' },
  { slug: 'apparao-rao-memorial-fund', title: 'Apparao (Rao) Memorial Fund', layout: 'header' },
  { slug: 'commemorative-program', title: 'Commemorative Program', layout: 'none' },
  { slug: 'proposed-projects-foundation-funding', title: 'Proposed Projects for Foundation Funding', layout: 'header' },
  { slug: 'memorials', title: 'Memorials', layout: 'none', hidden: true },
];
for (const d of PAGE_DEFS) {
  const j = pick(d.slug);
  if (!j) { console.warn('missing page', d.slug); continue; }
  const img = headerImg(j.imgs);
  const html = toHtml(d.slug, j.text || '', d.title);
  const extras = extraImgs(j.imgs, img);
  // inline photos are appended as a gallery (positions were not preserved by the export)
  const gallery = await galleryHtml(extras);
  writePage({ slug: d.slug, type: 'page', title: d.title, layout: img ? d.layout : 'none', image: img, ...(await framing(d.slug, img)), html: html + gallery, published: true });
}

// ---- Commemorative Program: hand-built modern layout (matches the design of the original page)
{
  const btn = (label, href) => `<a class="cms-btn cp-btn" href="${href}" target="_blank" rel="noopener">${label} ↗</a>`;
  const gift = (id, name, price, intro, bullets, label) => `<div class="cp-gift" id="${id}"><div class="cp-price"><span>Tribute option</span><b>${price}</b></div><div class="cp-body"><h3>${name}</h3><p>${intro}</p><ul>${bullets.map((b) => `<li>${b}</li>`).join('')}</ul><p>${btn(label, LGL.dedicate)}</p></div></div>`;
  const card = (name, price, text, id, link) => `<div class="cp-card"><h3>${name}</h3><b>${price}</b><p>${text}</p><a href="#${id}">${link}</a></div>`;
  const cpHtml = `<section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">Oak Brook Park District Foundation</p><h1>Commemorative Program</h1>
<p class="cp-lead">Honor someone special, celebrate a meaningful milestone, or remember a loved one while supporting the parks, open spaces, facilities, programs, and community experiences that make Oak Brook a special place to live, work, and play.</p>
<p>${btn('Make a Tribute Gift', LGL.tribute)}</p></div></section>
<section class="cp-sec"><div class="wrap cp-two"><div><p class="cp-eyebrow">A meaningful way to give</p><h2>Honorary Gifts &amp; Gifts in Lieu of Flowers</h2>
<p>A gift to the Oak Brook Park District Foundation can be a meaningful way to honor a loved one, celebrate a special occasion, or remember someone who has made a lasting impact on your life.</p>
<p>When making a tribute gift, donors may indicate the individual they wish to honor or remember. The Foundation can acknowledge the gift to the honoree or their family, while individual gift amounts remain private.</p>
<p>Tribute gifts are tax-deductible to the extent allowed by law. Donors will receive an acknowledgment of their contribution.</p>
<p>${btn('Make an Honorary Gift', LGL.tribute)}</p></div>
<aside class="cp-quote"><strong>Suggested language:</strong><br>“In lieu of flowers or other gifts, honorary donations to the Oak Brook Park District Foundation are appreciated and can be made through the <a href="${LGL.tribute}" target="_blank" rel="noopener">Donation page</a>.”</aside></div></section>
<section class="cp-sec alt"><div class="wrap"><p class="cp-eyebrow">Create a lasting tribute</p><h2>Tribute Dedications</h2>
<p class="cp-sub">A tribute dedication offers a lasting way to honor a loved one, recognize a special milestone, or celebrate a connection to Oak Brook's parks and community.</p>
<div class="cp-cards">${card('Commemorative Trees', '$700', 'Dedicate a healthy tree with a customized plaque.', 'tree', 'Tree details')}${card('Commemorative Bricks', '$1,000', 'Dedicate an engraved brick at Totem Plaza in Central Park North.', 'brick', 'Brick details')}${card('Commemorative Benches', '$3,000', 'Dedicate an established bench with a customized plaque.', 'bench', 'Bench details')}</div>
<p class="cp-note">Tribute opportunities are subject to availability and approval by the Oak Brook Park District. Donors may suggest a preferred location, but final placement is determined by Park District staff based on site conditions, park planning, accessibility, maintenance, and other operational considerations.</p></div></section>
<section class="cp-sec"><div class="wrap"><p class="cp-eyebrow">Program details</p><h2>Choose a Commemorative Gift</h2>
${gift('tree', 'Commemorative Tree', '$700', 'With the support of Park District staff, tribute trees are dedicated for the natural lifespan of the tree, which can vary based on species, age, and environmental conditions. If a tree fails within seven years, the Foundation will work with the donor to select a replacement tree.', ['Only viable and healthy trees are dedicated.', 'New commemorative trees are planted during the spring and fall planting seasons.', 'Donors select a tree in consultation with the tribute gift specialist.', 'Personalized inscriptions may include up to three lines with 30 total characters per line, including letters, spaces, and punctuation.'], 'Dedicate a Tree')}
${gift('brick', 'Commemorative Brick', '$1,000', 'Tribute bricks are available for dedication at Totem Plaza, located at the Central Park North Athletic Fields. Engraved tribute bricks are installed once a year in late spring.', ['Bricks are guaranteed for the lifespan of the walkway and remain the property of the Park District.', 'Placement is determined by Park District staff. Once installed, a brick remains in place for the lifespan of the walkway.', "When ordering, provide the honoree's full name when prompted.", 'In the notes section, provide the three inscription lines for the 4 × 8-inch brick. Each line may contain up to 13 characters, including letters, spaces, and punctuation.'], 'Dedicate a Brick')}
${gift('bench', 'Commemorative Bench', '$3,000', 'With the support of Park District staff, donors may select an established bench on Park District grounds for dedication. Only established bench locations are available and all dedications are subject to availability.', ['Tribute benches feature customized plaques and reserve naming rights for 10 years.', 'The condition of the bench is assessed at the time of dedication.', 'The bench type is determined by its location and by Park District staff.', 'Personalized inscriptions may include up to two lines with 30 total characters per line, including letters, spaces, and punctuation.'], 'Dedicate a Bench')}</div></section>
<section class="cp-cta"><div class="wrap"><h2>Create a Meaningful Tribute</h2><p>Honor a person, milestone, or memory while helping the Foundation strengthen Oak Brook's parks and community experiences.</p><p>${btn('Donation Form', LGL.tribute)}</p></div></section>`;
  writePage({ slug: 'commemorative-program', type: 'page', title: 'Commemorative Program', layout: 'none', image: null, special: 'raw', html: cpHtml, published: true });
}

// ---- Ways to Give Back: modern card layout
{
  const btn = (label, href, ext = false) => `<a class="cms-btn cp-btn" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}${ext ? ' \u2197' : ''}</a>`;
  const ic = (d) => `<span class="wg-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg></span>`;
  const ICONS = {
    flag: '<path d="M5 21V4m0 0h11l-2 4 2 4H5"/>',
    hands: '<path d="M8 11V6a2 2 0 0 1 4 0v5m0-1V4a2 2 0 0 1 4 0v7m0-3a2 2 0 0 1 4 0v6a7 7 0 0 1-7 7h-2a7 7 0 0 1-6-3.5L3.5 14a2 2 0 0 1 3.4-2L8 13"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3.2 3.2 0 0 1 0 6.2M21 20a6 6 0 0 0-4-5.6"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    tree: '<path d="M12 22v-6m0 0c-4 0-7-2.5-7-6 0-2 1-3.5 2.5-4.5C8 3.5 10 2 12 2s4 1.5 4.5 3.5C18 6.500 19 8 19 10c0 3.500-3 6-7 6z"/>',
    heart: '<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.600-9 9-9 9z"/>',
    bag: '<path d="M6 7h12l1 13H5zM9 7a3 3 0 0 1 6 0"/>',
    screen: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  };
  const act = (icon, title, text) => `<div class="cp-card wg-card">${ic(ICONS[icon])}<h3>${title}</h3><p>${text}</p><p>${btn('Contact Us', '/contact')}</p></div>`;
  const more = (icon, title, text, href, ext) => `<a class="wg-link" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${ic(ICONS[icon])}<span><b>${title}${ext ? ' \u2197' : ''}</b><small>${text}</small></span><i aria-hidden="true">\u2192</i></a>`;
  const wgHtml = `<section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">Support the Foundation</p><h1>Ways to Give Back</h1>
<p class="cp-lead">There are many ways to support Oak Brook's parks, open spaces, and programs \u2014 give, fundraise, volunteer, or lead.</p></div></section>
<section class="cp-sec" style="border-top:0"><div class="wrap"><div class="wg-feature"><div>${ic(ICONS.heart)}<h2>Donate</h2><p>Donate to the Oak Brook Park District Foundation.</p></div><p>${btn('Donate Now', LGL.general, true)}</p></div></div></section>
<section class="cp-sec alt"><div class="wrap"><p class="cp-eyebrow">Get involved</p><h2>Roll up your sleeves</h2>
<div class="cp-cards">${act('flag', 'Start a fundraiser', 'Are you interested in starting a fundraiser with the Oak Brook Park District Foundation?')}${act('hands', 'Volunteer at events', 'The Foundation hosts a variety of events throughout the year.')}${act('users', 'Join a committee', 'Are you looking to make a difference in your community? Join one of the Oak Brook Park District Foundation\u2019s committees to begin making an impact today!')}${act('star', 'Become a board member', 'Do you want to hold a leadership role in the Oak Brook community? Apply to become a board member for the Oak Brook Park District Foundation. Board members need to reside or work in the Oak Brook community.')}</div></div></section>
<section class="cp-sec"><div class="wrap"><p class="cp-eyebrow">More ways to give</p><h2>Gifts, funds &amp; shopping that give back</h2>
<div class="wg-links">${more('tree', 'Commemorative Program', 'Dedicate a tree, brick or bench in honor of someone special.', '/commemorative-program')}${more('heart', 'Apparao (Rao) Memorial Fund', 'Help complete Oak Brook\u2019s outdoor pickleball courts.', '/apparao-rao-memorial-fund')}${more('screen', 'Swim Central Video Display', 'Support the new digital video display screen.', LGL.swim, true)}${more('bag', 'Park Shop', 'Shop Foundation gear \u2014 every purchase supports the parks.', SHOP, true)}${more('star', 'Oh! Bee Parks Honey', '100% raw honey from the Dean Nature Sanctuary \u2014 $20.', '/dean-nature-sanctuary')}</div></div></section>
<section class="cp-cta"><div class="wrap"><h2>Not sure where to start?</h2><p>Tell us what you're passionate about and we'll help you find the right way to make a difference.</p><p>${btn('Contact Us', '/contact')}</p></div></section>`;
  writePage({ slug: 'ways-give-back', type: 'page', title: 'Ways to Give Back', layout: 'none', image: null, special: 'raw', html: wgHtml, published: true });
}

// ---- Board members
const board = [];
for (const n of [23, 24, 25, 26, 66, 67]) {
  const j = byRequested[`node/${n}`];
  if (j) board.push(clean(j.h1 || j.title || ''));
}

// ---- About: modern Mission, Vision & Board of Directors layout
{
  const btn = (label, href, ext = false) => `<a class="cms-btn cp-btn" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}${ext ? ' \u2197' : ''}</a>`;
  const ic = (d) => `<span class="wg-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg></span>`;
  const initials = (name) => name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const boardCards = board.map((name) => `<div class="ab-member"><span class="ab-avatar" aria-hidden="true">${esc(initials(name))}</span><div><b>${esc(name)}</b><small>Board Member</small></div></div>`).join('');
  const aboutHtml = `<section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">Oak Brook Park District Foundation</p><h1>About the Foundation</h1>
<p class="cp-lead">An independent 501(c)(3) nonprofit dedicated to enhancing parks, open lands, recreational facilities, and community programs across Oak Brook.</p></div></section>
<section class="cp-sec" style="border-top:0"><div class="wrap"><div class="ab-mv">
  <div class="cp-card ab-card">${ic('<path d="M12 22V12m0 0C12 7 7 4 4 4c0 5 3 8 8 8Zm0 0c0-5 5-8 8-8 0 5-3 8-8 8Z"/>')}<p class="cp-eyebrow">Our Purpose</p><h2>Mission Statement</h2><p>The Oak Brook Park District Foundation is committed to assisting the Oak Brook Park District by securing philanthropic support on its behalf to enhance the use, growth and preservation of parks, open lands, facilities, and programs.</p></div>
  <div class="cp-card ab-card">${ic('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/>')}<p class="cp-eyebrow">Our Future</p><h2>Vision Statement</h2><p>Enhance the overall holistic quality of life of the Oak Brook community by supporting the development, preservation and restoration of recreational facilities, parks, open lands and programs.</p></div>
</div></div></section>
<section class="cp-sec alt"><div class="wrap"><p class="cp-eyebrow">Community Leadership</p><h2>Board of Directors</h2>
<p class="cp-sub">Our volunteer Board of Directors champions philanthropic support and community partnerships for Oak Brook parks.</p>
<div class="ab-board">${boardCards}</div>
<p class="cp-note">Interested in holding a leadership role in the Oak Brook community? Board members reside or work in the Oak Brook community. <a href="/ways-give-back">Learn how to get involved \u2192</a></p></div></section>
<section class="cp-cta"><div class="wrap"><h2>Partner With the Foundation</h2><p>Every contribution helps preserve open spaces and create welcoming recreational experiences for generations to come.</p><div class="ab-cta-row">${btn('Donate Now', LGL.general, true)} ${btn('Ways to Give Back', '/ways-give-back')}</div></div></section>`;
  writePage({ slug: 'about', type: 'page', title: 'About', layout: 'none', image: null, special: 'raw', html: aboutHtml, published: true });
}

// ---- Projects: Current & Proposed Foundation Funding visual cards
{
  const btn = (label, href, ext = false) => `<a class="cms-btn cp-btn" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}${ext ? ' \u2197' : ''}</a>`;
  const ic = (d) => `<span class="wg-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg></span>`;
  const current = [
    { icon: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', title: 'Swim Central Digital Video Display Screen', link: LGL.swim, label: 'Support This Project', ext: true },
    { icon: '<path d="M12 22v-6m0 0c-4 0-7-2.5-7-6 0-2 1-3.5 2.5-4.5C8 3.5 10 2 12 2s4 1.5 4.5 3.5C18 6.5 19 8 19 10c0 3.5-3 6-7 6z"/>', title: 'Commemorative Trees, Park Benches, & Bricks', link: '/commemorative-program', label: 'Explore Program', ext: false },
    { icon: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>', title: 'Scholarship Funding for Programs', link: LGL.general, label: 'Support Scholarships', ext: true },
    { icon: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>', title: 'Outdoor Pickleball Courts', link: '/apparao-rao-memorial-fund', label: 'Raise It for Rao', ext: false },
  ];
  const proposed = [
    { icon: '<circle cx="12" cy="12" r="9"/><path d="M6.5 6.5c2 2.5 2 8.5 0 11M17.5 6.5c-2 2.5-2 8.5 0 11"/>', title: 'Ball Field Re-location' },
    { icon: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-6h6v6"/>', title: 'Nature Play Area With Tree House' },
    { icon: '<circle cx="12" cy="12" r="9"/><path d="M4.5 9.5a9 9 0 0 1 15 0M4.5 14.5a9 9 0 0 0 15 0"/>', title: 'Tennis Center Remodel' },
    { icon: '<path d="M12 22V12m0 0C12 7 7 4 4 4c0 5 3 8 8 8Zm0 0c0-5 5-8 8-8 0 5-3 8-8 8Z"/>', title: 'Meditation Garden' },
    { icon: '<path d="M3 19h18M4 15l5-6 4 4 4-5 3 7"/>', title: 'Open Space' },
  ];
  const curCards = current.map((p) => `<div class="cp-card proj-card"><div class="proj-top">${ic(p.icon)}<span class="proj-badge active">Current Project</span></div><h3>${esc(p.title)}</h3><p><a class="proj-link" href="${esc(p.link)}"${p.ext ? ' target="_blank" rel="noopener"' : ''}>${esc(p.label)}${p.ext ? ' \u2197' : ' \u2192'}</a></p></div>`).join('');
  const propCards = proposed.map((p) => `<div class="cp-card proj-card proposed"><div class="proj-top">${ic(p.icon)}<span class="proj-badge">Proposed</span></div><h3>${esc(p.title)}</h3></div>`).join('');
  const projHtml = `<section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">Foundation Funding Priorities</p><h1>Proposed Projects for Foundation Funding</h1>
<p class="cp-lead">Discover the active initiatives currently underway and the future projects envisioned to strengthen Oak Brook\u2019s parks and recreational spaces.</p></div></section>
<section class="cp-sec" style="border-top:0"><div class="wrap"><p class="cp-eyebrow">Active Initiatives</p><h2>Current Projects</h2>
<div class="proj-grid">${curCards}</div></div></section>
<section class="cp-sec alt"><div class="wrap"><p class="cp-eyebrow">Future Vision</p><h2>Proposed Projects</h2>
<p class="cp-sub">These proposed projects represent future opportunities for philanthropic funding and community partnership.</p>
<div class="proj-grid">${propCards}</div></div></section>
<section class="cp-cta"><div class="wrap"><h2>Help Bring Park Projects to Life</h2><p>Interested in supporting a current initiative or sponsoring a proposed community project?</p><div class="ab-cta-row">${btn('Donate Now', LGL.general, true)} ${btn('Contact Us', '/contact')}</div></div></section>`;
  writePage({ slug: 'proposed-projects-foundation-funding', type: 'page', title: 'Proposed Projects for Foundation Funding', layout: 'none', image: null, special: 'raw', html: projHtml, published: true });
}

// ---- FAQ: expandable WCAG-accessible accordion layout
const faqRaw = pick('faq');
const faqItems = [];
if (faqRaw) {
  const lines = cleanLines(faqRaw.text, 'Oak Brook Park District Foundation').filter(Boolean);
  for (let i = 0; i + 1 < lines.length; i += 2) faqItems.push([lines[i], lines[i + 1]]);
}
{
  const btn = (label, href) => `<a class="cms-btn cp-btn" href="${href}">${label}</a>`;
  const accordion = faqItems.map(([q, a], idx) => `<details class="faq-item"${idx === 0 ? ' open' : ''}><summary><span>${esc(q)}</span><i aria-hidden="true"></i></summary><div class="faq-ans"><p>${esc(a)}</p></div></details>`).join('\n');
  const faqHtml = `<section class="cp-hero"><div class="wrap"><p class="cp-eyebrow">Helpful Information</p><h1>Frequently Asked Questions</h1>
<p class="cp-lead">Find quick answers about commemorative benches, trees, and brick pavers, tax deductibility, and Oh! Bee Parks Honey.</p></div></section>
<section class="cp-sec" style="border-top:0"><div class="wrap narrow"><div class="faq-list">${accordion}</div></div></section>
<section class="cp-cta"><div class="wrap"><h2>Still Have a Question?</h2><p>Reach out to the Oak Brook Park District Foundation team and we\u2019ll be happy to help.</p><p>${btn('Contact Us', '/contact')}</p></div></section>`;
  writePage({ slug: 'faq', type: 'page', title: 'Frequently Asked Questions', layout: 'none', image: null, special: 'raw', html: faqHtml, published: true });
}

// ---- Remaining 6 Community Impact & Fund pages: unified modern layouts (preserving exact text, banners, galleries & embeds)
{
  const btn = (label, href, ext = false) => `<a class="cms-btn cp-btn" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${label}${ext ? ' \u2197' : ''}</a>`;
  const ic = (d) => `<span class="wg-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg></span>`;
  const banner = (src, alt) => `<div class="banner wide"><div class="wrap"><img src="${src}" alt="${esc(alt)}"></div></div>`;

  // 1. Apparao (Rao) Memorial Fund
  {
    const img = '/sites/default/files/images/Rao%20Memorial%20Page%20(1).jpg';
    const tier = (badge, title, names) => `<div class="cp-card donor-tier"><span class="proj-badge${badge === 'Lead' ? ' active' : ''}">${esc(title)}</span><ul class="donor-list">${names.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>`;
    const raoHtml = `${banner(img, 'Apparao (Rao) Memorial Fund')}
<section class="cp-sec" style="border-top:0"><div class="wrap cp-two">
  <div><p class="cp-eyebrow">Raise It for Rao</p><h1>In Memory of Apparao (Rao) Devata</h1>
    <p>Apparao (Rao) Devata was a familiar and welcoming presence in our parks and community spaces. He believed deeply in the power of parks to bring people together, especially through recreation and shared experiences like pickleball.</p>
    <p>Rao did not just enjoy these spaces. He invested his time, energy, and passion into them, inspiring others to do the same.</p>
    <p>This memorial fund was created in his name to honor his life, his values, and his vision for a stronger, more connected community.</p>
    <h2>Why This Fund Exists</h2>
    <p>The Apparao (Rao) Devata Memorial Fund carries forward Rao\u2019s vision by supporting the completion and enhancement of the outdoor pickleball project he cared so deeply about.</p>
    <p>Gifts to this fund directly support the development of high-quality, accessible pickleball facilities that serve players of all ages and skill levels.</p>
    <p>This is more than a memorial. It is a commitment to completing something meaningful that reflects Rao\u2019s impact on this community.</p>
  </div>
  <div class="story-aside">
    <div class="cp-card ab-card">${ic('<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/>')}<p class="cp-eyebrow">The Vision</p><h2>Completing the Pickleball Project</h2>
      <p>Rao\u2019s passion for pickleball was rooted in connection. He saw it as more than a sport, but as a place where people gather, build relationships, and strengthen community.</p>
      <p>This fund helps complete and enhance the pickleball project in a way that reflects that vision by supporting improvements that create a welcoming and vibrant space for play and gathering.</p>
    </div>
    <div class="cp-quote"><strong>What Your Gift Supports</strong>
      <ul class="check-list"><li>Development and improvement of outdoor pickleball courts</li><li>Enhancements that improve accessibility and player experience</li><li>Spaces designed to encourage connection and recreation</li></ul>
      <p style="margin:.8rem 0 0;font-size:.95rem;color:var(--muted)">Every gift helps move this project forward and brings us closer to completing something that honors Rao\u2019s legacy.</p>
    </div>
  </div>
</div></section>
<section class="cp-sec alt" id="donate-rao"><div class="wrap narrow">
  <p class="cp-eyebrow">Join the Campaign Today!</p><h2>Let\u2019s RAISE IT FOR RAO — Donate Below</h2>
  <div class="embed-card"><iframe src="${LGL.rao}" title="Apparao Rao Devata Memorial Fund Donation Form" style="width:100%;height:900px;border:0;border-radius:14px" loading="lazy"></iframe></div>
</div></section>
<section class="cp-sec"><div class="wrap">
  <p class="cp-eyebrow">Community Partners &amp; Donors</p><h2>Building Something Great Together</h2>
  <p class="cp-sub">This project is becoming a reality thanks to the incredible support of our community partners and donors. Thank you for investing in a stronger, more connected Oak Brook.</p>
  <div class="donor-grid">
    ${tier('Lead', 'Leadership Supporter', ["Pete's Fresh Market", 'Andalcio Family'])}
    ${tier('Founding', 'Founding Supporter', ['The Lucas Family', 'Grand Appliance-Downers Grove', 'The Drake Family', 'Kosey Family', 'Victory Badminton', 'Skah Foundation', 'CNH', 'Wagner Family'])}
    ${tier('Supporter', 'Supporter', ['John & Anne Madden', 'Karen Lockerbie', 'Chris Shaner', 'Flowers Enterprise', 'Chinni Mancilla', 'Robert Krufta', 'Tracy Morris', 'Srilatha Lakkaraju', 'Michael Kistalik'])}
  </div>
</div></section>`;
    writePage({ slug: 'apparao-rao-memorial-fund', type: 'page', title: 'Apparao (Rao) Memorial Fund', layout: 'none', image: img, imgAspect: 3, fit: 'contain', focus: '50% 30%', special: 'raw', html: raoHtml, published: true });
  }

  // 2. Oak Leaf Legacy
  {
    const img = '/sites/default/files/images/Little%20Philanthopist.png';
    const ollGallery = await galleryHtml([
      { src: '/sites/default/files/inline-images/OLLPR_Neilla_2023.jpg', alt: 'Foundation Board Members Sharing the Gift of Giving' },
      { src: '/sites/default/files/inline-images/kurt.png', alt: 'Foundation Board Member Kurt Wagner with a Young Philanthropist' },
    ]);
    const ollHtml = `${banner(img, 'The Oak Leaf Legacy—Philanthropy Rocks!')}
<section class="cp-sec" style="border-top:0"><div class="wrap cp-two">
  <div><p class="cp-eyebrow">Youth Philanthropy Program</p><h1>Empowering Tomorrow\u2019s Philanthropists: The Oak Leaf Legacy Program</h1>
    <p>Are you passionate about instilling the spirit of generosity and community support in the younger generation? Look no further than the Oak Leaf Legacy program, a youth-focused initiative dedicated to nurturing a love for philanthropy and instilling valuable life skills in the leaders of tomorrow.</p>
    <p>The Oak Leaf Legacy is not just a club; it\u2019s a transformative experience for young individuals, fostering a culture of giving and community empowerment. Through our program, participants are equipped with essential life skills, such as leadership, teamwork, and critical thinking, while simultaneously building unwavering confidence and deep-rooted compassion.</p>
    <p>At the core of our mission lies education. We emphasize the importance of research, best practices, and the principles of philanthropy. Our goal is to guide and encourage the youth to make informed and impactful charitable contributions, igniting a lifelong passion for giving back to the community.</p>
    <p>The Oak Leaf Legacy program is not just about learning, it\u2019s about doing. It\u2019s about nurturing a generation of empathetic, knowledgeable, and compassionate leaders who understand the impact of their contributions and stand ready to shape a brighter, more giving future.</p>
    <p>Join us in this journey of fostering a culture of giving, empowerment, and community support. Let\u2019s inspire the philanthropists of tomorrow today through the Oak Leaf Legacy program. Together, let\u2019s make a meaningful difference, one act of kindness at a time.</p>
  </div>
  <div class="story-aside">
    <div class="cp-card ab-card">${ic('<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>')}<p class="cp-eyebrow">Hands-On Giving</p><h2>$1,000 Program Gift</h2>
      <p>Not only does the Oak Leaf Legacy program offer invaluable education and skill development, but it also provides a practical means for young philanthropists to make a real difference. With a $1,000 donation as part of the program, half of this amount is directed to a 501c3 organization chosen by the participant, allowing them to actively support causes close to their hearts.</p>
      <p>The registration process is made simple through the Oak Brook Park District Foundation. Furthermore, a portion of the registration fee directly contributes to the child\u2019s chosen 501c3 organization, emphasizing our commitment to making philanthropy accessible and tangible for our young participants.</p>
      <p style="margin-top:.6rem">${btn('Sign Up Today', ACTIVENET, true)}</p>
    </div>
  </div>
</div></section>
<section class="cp-sec alt"><div class="wrap">
  <p class="cp-eyebrow">Philanthropy Rocks! — Making an Impact</p><h2>Organizations Supported by Young Philanthropists</h2>
  <p class="cp-sub">Through this program, young philanthropists have supported organizations and causes including:</p>
  <div class="pill-grid"><span class="org-pill">People\u2019s Resource Center</span><span class="org-pill">PAWS Chicago</span><span class="org-pill">Just Giants Rescue, Inc.</span><span class="org-pill muted-pill">And many more!</span></div>
  <p class="cp-note"><strong>Because philanthropy starts at any age.</strong></p>
  <div class="prose">${ollGallery}</div>
</div></section>`;
    writePage({ slug: 'oak-leaf-legacy-philanthopy-rocks', type: 'page', title: 'The Oak Leaf Legacy—Philanthropy Rocks!', layout: 'none', image: img, imgAspect: 3, fit: 'contain', focus: '50% 30%', special: 'raw', html: ollHtml, published: true });
  }

  // 3. How We Light the Way
  {
    const img = '/sites/default/files/images/Winter%20Lights%20Header.png';
    const lightHtml = `${banner(img, 'How We Light the Way')}
<section class="cp-sec" style="border-top:0"><div class="wrap cp-two">
  <div><p class="cp-eyebrow">Winter Lights at Central Park</p><h1>How the Foundation Helps Bring Winter Lights to Life at Central Park</h1>
    <p>Every winter, Oak Brook\u2019s Central Park becomes something special. With thousands of lights woven through wooded trails and snowy paths, the Winter Lights display offers a peaceful, beautiful escape right in our own backyard.</p>
    <p>What makes it even more meaningful? The work happening behind the scenes, with a special thanks to the Oak Brook Park District Foundation.</p>
  </div>
  <div class="cp-quote"><strong>Community Magic, Made Possible by Support</strong><br>Winter Lights at Central Park has grown into a favorite tradition for families, friends, and neighbors from Oak Brook and beyond. It\u2019s completely free to attend and open to everyone, which is exactly how it should be! From light tunnels to glowing trees and themed nights, the experience is meant to be fun, welcoming, and easy to enjoy.</div>
</div></section>
<section class="cp-sec alt"><div class="wrap">
  <p class="cp-eyebrow">What Your Support Covers</p><h2>Keeping Winter Lights Bright &amp; Free</h2>
  <p class="cp-sub">Each year, through sponsorship and donations, the Foundation helps cover:</p>
  <div class="cp-cards">
    <div class="cp-card wg-card">${ic('<path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48 2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48 2.83-2.83"/>')}<h3>Creative Additions</h3><p>New light features and creative additions</p></div>
    <div class="cp-card wg-card">${ic('<circle cx="12" cy="5" r="2"/><path d="M12 9v6m-4-4h8m-5 4-2 5m4-5 2 5"/>')}<h3>Accessibility Upgrades</h3><p>Accessibility upgrades, so people of all ages and abilities feel safe and included</p></div>
    <div class="cp-card wg-card">${ic('<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>')}<h3>Community Outreach</h3><p>Collaborations with local nonprofits for things like donation drives and community outreach</p></div>
  </div>
</div></section>
<section class="cp-sec"><div class="wrap ab-mv">
  <div class="cp-card ab-card"><p class="cp-eyebrow">Community Connection</p><h2>Building Something Bigger Than Lights</h2>
    <p>The Foundation believes parks should bring people together, and Winter Lights does just that. Whether it\u2019s families visiting after dinner, seniors out for an early evening walk, or friends meeting up for a photo under the lights, it\u2019s all about connection. That sense of community is what drives the Foundation\u2019s support. By keeping Winter Lights free and open, they help create something that feels welcoming and special, without a price tag.</p>
  </div>
  <div class="cp-card ab-card"><p class="cp-eyebrow">Lasting Memories</p><h2>Why It Matters</h2>
    <p>Supporting Winter Lights isn\u2019t just about pretty lights, it\u2019s about the people who come to enjoy them and the memories made each night! Together, we can keep making Winter Lights a bright spot in Oak Brook for years to come.</p>
  </div>
</div></section>
<section class="cp-cta"><div class="wrap"><h2>Want to Be Part of It?</h2><p>If Winter Lights has made your season a little brighter, consider helping us keep it going strong. Donations and sponsorships go directly toward enhancing the experience for everyone in the community.</p><p>${btn('Donate to Winter Lights', LGL.winter, true)}</p></div></section>`;
    writePage({ slug: 'how-we-light-way', type: 'page', title: 'How We Light the Way', layout: 'none', image: img, imgAspect: 3, fit: 'contain', focus: '50% 30%', special: 'raw', html: lightHtml, published: true });
  }

  // 4. Athlete of the Year
  {
    const img = '/sites/default/files/images/Athlete%20of%20the%20Year.png';
    const athHtml = `${banner(img, 'Athlete of the Year')}
<section class="cp-sec" style="border-top:0"><div class="wrap">
  <div class="wg-feature award-banner">
    <div><p class="cp-eyebrow" style="color:#fde68a">2025\u20132026 Honorees</p><h2>Athlete of the Year Awardees</h2>
      <ul class="award-list"><li><strong>Nico Castaldo</strong> — Football &amp; Track, Montini Catholic High School</li><li><strong>Valeria Monroy</strong> — Swimming &amp; Water Polo, Fenwick High School</li></ul>
    </div>
    <p><a class="cms-btn cp-btn" href="${PDF_ATHLETE}" download>Current Awardees (PDF) \u2193</a></p>
  </div>
</div></section>
<section class="cp-sec alt"><div class="wrap cp-two">
  <div><p class="cp-eyebrow">Since 1974</p><h1>Celebrating Character, Commitment, and Community Through Sport</h1>
    <p>Each year, the Athlete of the Year Committee proudly recognizes one outstanding young woman and one outstanding young man who exemplify what it means to be more than just an athlete. These individuals don\u2019t just play hard—they lead with heart, inspire their teammates, and make our community proud both on and off the field.</p>
    <p>This award is a celebration of dedication, resilience, and the kind of sportsmanship that lifts everyone around them. It\u2019s where talent meets character—and where Oak Brook comes together to cheer them on.</p>
    <h2>Rooted in Oak Brook Values</h2>
    <p>The Athlete of the Year Award began in 1974, inspired by Oak Brook\u2019s own Paul Butler. Co-sponsored by the Village of Oak Brook and Oak Brook Park District Foundation, it has grown into a proud tradition of recognizing the athletic achievements of local high school seniors who have earned a varsity letter. More importantly, it honors those who use their journey in sports to inspire their teammates, support their families, and positively impact the Oak Brook community.</p>
  </div>
  <div class="cp-card ab-card">${ic('<path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/>')}<p class="cp-eyebrow">Eligibility Criteria</p><h2>Who Can Be Nominated?</h2>
    <p style="color:var(--muted);margin:0 0 .5rem">The Committee welcomes nominations from High School Athletic Directors, coaches, or school officials for Senior student-athletes who meet the following criteria:</p>
    <ul class="check-list"><li>Must live in Oak Brook</li><li>Must be a high school senior who has earned a varsity letter in an individual or team sport</li><li>The Athletic Director, coach, or school official, can submit the required forms to the Athlete of the Year Award Committee</li><li>All graduating Oak Brook student-athletes are considered—no matter which high school they attend</li><li>Must demonstrate a positive impact on their athletic team, school, or community</li></ul>
  </div>
</div></section>
<section class="cp-sec"><div class="wrap ab-mv">
  <div class="cp-card ab-card"><p class="cp-eyebrow">Selection Process</p><h2>Community-Driven Selection</h2><p>A dedicated group of community members gathers each year to carefully review all nominations. Finalists are recommended by local high school, and the selection process typically takes place in mid to late spring ensuring athletes from fall, winter and spring have a full season to shine and be considered.</p></div>
  <div class="cp-card ab-card"><p class="cp-eyebrow">Recognition &amp; Honor</p><h2>A Celebration of Community Spirit</h2><p>The Athlete of the Year is honored at the Taste of Oak Brook, a community event filled with celebration and gratitude. Awardees receive a 1-year free membership to the Oak Brook Park District as well as a certificate recognizing their selection. In addition the winners\u2019 names will be etched onto a trophy displayed and supported by the Oak Brook Park District Foundation.</p></div>
</div></section>
<section class="cp-cta"><div class="wrap"><h2>Nominate a Difference-Maker &amp; Support Legacy</h2><p>Help us spotlight the student athletes who go above and beyond—or support the award, sponsor a celebration, or get involved.</p><div class="ab-cta-row">${btn('Submit a Nomination', LGL.nominate, true)} ${btn('Email Corporate & Community Relations', 'mailto:rjones@obparks.org')}</div></div></section>`;
    writePage({ slug: 'athlete-year', type: 'page', title: 'Athlete of the Year', layout: 'none', image: img, imgAspect: 3, fit: 'contain', focus: '50% 30%', special: 'raw', html: athHtml, published: true });
  }

  // 5. Dean Nature Sanctuary
  {
    const img = '/sites/default/files/images/Copy%20of%20Athlete%20of%20the%20Year.png';
    const deanGallery = await galleryHtml([
      { src: '/sites/default/files/inline-images/IMG_3373.jpg', alt: 'Dean Nature Sanctuary hives and grounds' },
      { src: '/sites/default/files/inline-images/20240925_145138.jpg', alt: 'Dean Nature Sanctuary maple grove' },
      { src: '/sites/default/files/inline-images/20240925_145314%20(002).png', alt: 'Dean Nature Sanctuary trail' },
      { src: '/sites/default/files/inline-images/20240925_144556%20(002).jpg', alt: 'Dean Nature Sanctuary native habitat' },
    ]);
    const deanHtml = `${banner(img, 'Dean Nature Sanctuary')}
<section class="cp-sec" style="border-top:0"><div class="wrap cp-two">
  <div><p class="cp-eyebrow">Sanctuary Apiary</p><h1>Oh! Bee Parks Honey</h1>
    <p>At the Dean Nature Sanctuary, a small yet powerful force is at work—our bees. These vital pollinators play a key role in supporting native plants, healthy food chains, and biodiversity right here in Oak Brook.</p>
    <p>With support from the Oak Brook Park District Foundation, several hives have been sustainably established within the sanctuary. The Foundation helps fund hive maintenance, education programs, and the careful harvesting of honey. The result? A thriving pollinator habitat that supports both the environment and the community.</p>
    <p>Proceeds from every bottle of honey sold at the Oak Brook Park District\u2019s Family Recreation Center Check-In Desk, combined with support from donors who believe in the cause, help build a stronger, more resilient ecosystem, one bee at a time.</p>
  </div>
  <div class="cp-card ab-card">
    <img src="/sites/default/files/images/Oh%20Bee%20Parks%20Honey.jpg" alt="Oh! Bee Parks Honey" style="max-height:180px;width:auto;object-fit:contain;margin:0 auto .5rem;border-radius:12px">
    <p class="cp-eyebrow">Why It Matters</p>
    <ul class="check-list"><li>Bees support one-third of the food we eat through pollination</li><li>Native bees and honeybees help keep our parks and natural areas in balance</li><li>Foundation-harvested honey is used in community based programs, and proceeds go directly back into local conservation efforts</li></ul>
  </div>
</div></section>
<section class="cp-sec alt"><div class="wrap">
  <p class="cp-eyebrow">A Living Legacy</p><h2>Bhoopalam Maple Grove</h2>
  <p class="cp-sub">Adjacent to the buzzing hives, a grove of native sugar maple trees is quietly taking root. These trees were made possible through a generous gift from the Bhoopalam-Devata family, longtime Oak Brook residents committed to enhancing community well-being and environmental health.</p>
  <div class="cp-cards">
    <div class="cp-card wg-card">${ic('<path d="M12 22v-6m0 0c-4 0-7-2.5-7-6 0-2 1-3.5 2.5-4.5C8 3.5 10 2 12 2s4 1.5 4.5 3.5C18 6.5 19 8 19 10c0 3.5-3 6-7 6z"/>')}<h3>Year-Round Beauty</h3><p>Beautify the sanctuary year-round</p></div>
    <div class="cp-card wg-card">${ic('<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>')}<h3>Pollinator Support</h3><p>Offer nectar for the sanctuary\u2019s honeybee population</p></div>
    <div class="cp-card wg-card">${ic('<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>')}<h3>Future Local Maple Syrup</h3><p>Will one day be harvested for locally made maple syrup, with proceeds benefiting the Foundation\u2019s mission</p></div>
  </div>
  <p class="cp-note"><strong>The Bhoopalam Maple Grove is more than a planting, it\u2019s a living legacy.</strong></p>
  <div class="prose">${deanGallery}</div>
</div></section>`;
    writePage({ slug: 'dean-nature-sanctuary', type: 'page', title: 'Dean Nature Sanctuary', layout: 'none', image: img, imgAspect: 3, fit: 'contain', focus: '50% 30%', special: 'raw', html: deanHtml, published: true });
  }

  // 6. Universal Playground
  {
    const img = '/sites/default/files/images/Universal%20Playground%20Header.png';
    const upHtml = `${banner(img, 'The Sandlot Universal Playground')}
<section class="cp-sec" style="border-top:0"><div class="wrap cp-two">
  <div><p class="cp-eyebrow">Universal Recreation in Oak Brook</p><h1>The Sandlot — A Universal Playground</h1>
    <p>Our goal is to ensure no one is left on the sidelines. We teamed up with the Oak Brook Park District to support universal recreation in Oak Brook and beyond by building The Sandlot, a Universal Playground. The Park District specially designed this all-inclusive space to serve all community members, regardless of age or ability.</p>
    <p>This one of a kind playground removes both physical and social barriers so ALL individuals can play side by side with their peers and family members. Play is a critical part of the social, emotional, cognitive, and physical development of every child as well as essential to developing cross-generational bonds.</p>
  </div>
  <div class="embed-card"><iframe src="https://www.youtube.com/embed/2v9Akwnabp0?wmode=opaque" title="Universal Playground video" allowfullscreen loading="lazy" style="width:100%;aspect-ratio:16/9;border:0;border-radius:14px;display:block"></iframe></div>
</div></section>
<section class="cp-sec alt"><div class="wrap">
  <p class="cp-eyebrow">Innovative All-Inclusive Design</p><h2>Featured Playground Highlights</h2>
  <div class="cp-cards">
    <div class="cp-card wg-card">${ic('<path d="M4 17 20 7M8 15v4m8-10v4"/>')}<h3>Dual-Track Zip Line</h3><p>Inclusive dual-track zip line built so friends and family members can ride together side by side.</p></div>
    <div class="cp-card wg-card">${ic('<path d="M12 3 21 12 12 21 3 12Z"/>')}<h3>Poured-in-Place Baseball Diamond</h3><p>Smooth, barrier-free poured-in-place surface baseball diamond accessible to all mobility levels.</p></div>
    <div class="cp-card wg-card">${ic('<path d="M3 19h18M4 15l8-8 8 8"/>')}<h3>Two Accessible Levels</h3><p>Two full levels of play completely accessible through thoughtfully integrated ramping.</p></div>
  </div>
</div></section>
<section class="cp-cta"><div class="wrap"><h2>Make a Difference in Your Community</h2><p>This one of a kind space would not be possible without your help. Your tax deductible donation will make a difference in countless lives for years to come. Or stop by the Oak Brook Park District to make your donation today. All checks should be made out to \u201cThe Oak Brook Park District Foundation.\u201d</p><p>${btn('Donate Now', LGL.general, true)}</p></div></section>`;
    writePage({ slug: 'universal-playground', type: 'page', title: 'Universal Playground', layout: 'none', image: img, imgAspect: 3, fit: 'contain', focus: '50% 30%', special: 'raw', html: upHtml, published: true });
  }
}

// ---- Contact
writePage({ slug: 'contact', type: 'page', title: 'Contact', layout: 'none', image: null, special: 'contact',
  html: '<p>Have a question, want to start a fundraiser, volunteer, or join a committee? Send us a message and a member of the Foundation will be in touch.</p>' });

// ---- News articles (ordered by the live /news listing when possible)
const artDir = path.join(BACKUP, 'articles');
const articles = fs.readdirSync(artDir).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(artDir, f)));
const newsList = pick('news');
const order = [];
if (newsList && newsList.text) {
  for (const l of newsList.text.split('\n').map((x) => x.trim()).filter(Boolean)) order.push(l.toLowerCase());
}
const rank = (a) => {
  const t = clean(a.title).toLowerCase();
  const i = order.indexOf(t);
  return i < 0 ? 9999 : i;
};
articles.sort((a, b) => rank(a) - rank(b));
let n = 0;
for (const a of articles) {
  const slug = (a.path || '').replace(/^\/news\//, '');
  if (!slug) continue;
  const title = clean(a.title);
  const img = (a.imgs || []).map((i) => original(i.src)).find(Boolean) || null;
  let html = toHtml(slug, a.text || '', title);
  const rest = extraImgs(a.imgs, img);
  html += await galleryHtml(rest);
  const ext = (a.links || []).filter((l) => /^https?:/.test(l.href) && !/obparksfoundation\.org|facebook\.com\/obparks|addtoany|obparks\.org\/?$/.test(l.href));
  const seen = new Set();
  const links = ext.filter((l) => !seen.has(l.href) && seen.add(l.href));
  if (links.length) html += `<h2>Links</h2><ul>${links.map((l) => `<li><a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.text && l.text.length < 90 ? l.text : l.href)}</a></li>`).join('')}</ul>`;
  const plain = (a.text || '').replace(/\s+/g, ' ');
  const summary = cleanLines(a.text || '', title).find((l) => l.length > 80 && !/^https?:\/\//i.test(l)) || '';
  writePage({ slug, type: 'article', title, layout: img ? 'header' : 'none', image: img, ...(await framing(slug, img)), html, summary: summary.slice(0, 220), order: n++ });
}

// ---- Site settings & menu
const site = {
  name: 'Oak Brook Park District Foundation',
  theme: 'parkland',
  donateUrl: LGL.general,
  home: {
    badge: '',
    title: 'Support Our Outdoor Pickleball Courts & Oak Brook Parks',
    text: 'The Oak Brook Park District Foundation is committed to assisting the Oak Brook Park District by securing philanthropic support on its behalf to enhance the use, growth and preservation of parks, open lands, facilities, and programs.',
    ctaText: 'Learn More & Donate',
    ctaUrl: '/news/raise-it-rao-community-vision-taking-shape',
    image: '/sites/default/files/2026-07/concert%201.jpg',
    featured: [
      { slug: 'universal-playground', label: 'Universal Play', blurb: 'A barrier-free playground with a dual-track zip line and a poured-in-place baseball diamond so every child can play side by side.' },
      { slug: 'apparao-rao-memorial-fund', label: 'Active Campaign', blurb: 'Help complete Oak Brook’s outdoor pickleball courts in honor of Apparao (Rao) Devata.' },
      { slug: 'oak-leaf-legacy-philanthopy-rocks', label: 'Youth Philanthropy', blurb: 'Teaching tomorrow’s philanthropists the power of time, talent, and treasure.' },
    ],
  },
  menu: [
    { id: 'm-home', title: 'Home', href: '/' },
    { id: 'm-impact', title: 'Community Impact', children: [
      { id: 'm-oll', title: 'Oak Leaf Legacy', slug: 'oak-leaf-legacy-philanthopy-rocks' },
      { id: 'm-light', title: 'How We Light the Way', slug: 'how-we-light-way' },
      { id: 'm-athlete', title: 'Athlete of the Year', slug: 'athlete-year' },
      { id: 'm-dean', title: 'Dean Nature Sanctuary', slug: 'dean-nature-sanctuary' },
      { id: 'm-up', title: 'Universal Playground', slug: 'universal-playground' },
    ] },
    { id: 'm-give', title: 'Ways to Give Back', slug: 'ways-give-back', children: [
      { id: 'm-give-main', title: 'Ways to Give Back', slug: 'ways-give-back' },
      { id: 'm-swim', title: 'Swim Central Video Display', href: LGL.swim },
      { id: 'm-shop', title: 'Park Shop', href: SHOP },
      { id: 'm-rao', title: 'Apparao (Rao) Memorial Fund', slug: 'apparao-rao-memorial-fund' },
      { id: 'm-comm', title: 'Commemorative Program', slug: 'commemorative-program' },
    ] },
    { id: 'm-projects', title: 'Projects', slug: 'proposed-projects-foundation-funding' },
    { id: 'm-news', title: 'News', href: '/news' },
    { id: 'm-faq', title: 'FAQs', slug: 'faq' },
    { id: 'm-about', title: 'About', slug: 'about' },
    { id: 'm-contact', title: 'Contact', slug: 'contact' },
  ],
  board,
  footer: {
    address: '1450 Forest Gate Road, Oak Brook, Illinois 60523',
    phone: '(630) 645-9521',
    hours: 'Monday - Friday 8:30am - 5pm',
    ein: '45-2428995',
    email: 'rjones@obparks.org',
    facebook: 'https://www.facebook.com/obparksfoundation/',
    parentName: 'Oak Brook Park District',
    parentUrl: 'http://www.obparks.org',
  },
  honey: {
    title: 'Oh! Bee Parks Honey',
    text: 'OH! Bee Parks Honey is 100% raw, all-natural, and harvested from the Dean Nature Sanctuary Apiary in Oak Brook, IL. Rich in antioxidants, it supports heart health, reduces inflammation, and boosts immunity—grab yours today at the Family Recreation Center Check-in Desk!',
    image: '/sites/default/files/images/Oh%20Bee%20Parks%20Honey.jpg',
  },
  linkPresets: [
    { label: 'General Donation', url: LGL.general },
    { label: 'Rao Memorial Fund', url: LGL.rao },
    { label: 'Commemorative Tree / Brick / Bench', url: LGL.dedicate },
    { label: 'Tribute / Honorary Gift', url: LGL.tribute },
    { label: 'Winter Lights Donation', url: LGL.winter },
    { label: 'Athlete of the Year Nomination', url: LGL.nominate },
    { label: 'Swim Central Video Display', url: LGL.swim },
    { label: 'Park Shop (SquadLocker)', url: SHOP },
    { label: 'Oak Leaf Legacy Sign-up (ActiveNet)', url: ACTIVENET },
  ],
  files: [
    { name: 'Athlete of the Year - Current Awardees.pdf', url: PDF_ATHLETE, size: '231 KB', type: 'PDF' },
  ],
};
if (!fs.existsSync(path.join(PUBLIC, 'sites/default/files/images/Oh Bee Parks Honey.jpg'))) site.honey.image = null;
fs.writeFileSync(path.join(OUT, 'site.json'), JSON.stringify(site, null, 2));

console.log(`pages written: ${written.length} (articles: ${written.filter((s) => true).length - PAGE_DEFS.length - 2})`);
console.log('board:', board.join(', '));


