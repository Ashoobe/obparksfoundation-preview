'use strict';
// Content storage on Azure Blob Storage.
//  - container "content": site.json, pages/<slug>.json, messages/<ts>.json
//  - container "media":   files uploaded by staff (images, PDFs...)
// The repository content (api/seed, copied from /content at build time) is the starting point. Anything staff
// edit is written to Blob Storage and takes priority over the seed, so redeploying never overwrites staff edits.
const fs = require('node:fs');
const path = require('node:path');
const { BlobServiceClient } = require('@azure/storage-blob');

const CONN = process.env.STORAGE_CONNECTION_STRING || process.env.AzureWebJobsStorage;
const SEED = path.join(__dirname, '..', 'seed');
let svc, content, media, ready;

function init() {
  if (!ready) {
    if (!CONN) throw new Error('STORAGE_CONNECTION_STRING is not configured');
    svc = BlobServiceClient.fromConnectionString(CONN);
    content = svc.getContainerClient('content');
    media = svc.getContainerClient('media');
    ready = Promise.all([content.createIfNotExists(), media.createIfNotExists()]);
  }
  return ready;
}

const seedFile = (rel) => {
  const p = path.join(SEED, rel);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
};

async function readBlobJson(name) {
  await init();
  const b = content.getBlockBlobClient(name);
  if (!(await b.exists())) return null;
  const buf = await b.downloadToBuffer();
  return JSON.parse(buf.toString('utf8'));
}
async function writeBlobJson(name, obj) {
  await init();
  const data = Buffer.from(JSON.stringify(obj));
  await content.getBlockBlobClient(name).uploadData(data, { blobHTTPHeaders: { blobContentType: 'application/json' } });
}

let listCache = null;
const invalidate = () => { listCache = null; };

async function getSite() {
  return (await readBlobJson('site.json')) || seedFile('site.json');
}
async function putSite(site) { await writeBlobJson('site.json', site); }

async function getPage(slug) {
  const b = await readBlobJson(`pages/${slug}.json`);
  if (b) return b.deleted ? null : b;
  return seedFile(`pages/${slug}.json`);
}
async function putPage(slug, page) { invalidate(); await writeBlobJson(`pages/${slug}.json`, page); }
async function deletePage(slug) { invalidate(); await writeBlobJson(`pages/${slug}.json`, { slug, deleted: true }); }

async function listPages() {
  if (listCache && Date.now() - listCache.t < 10000) return listCache.v;
  await init();
  const map = new Map();
  const dir = path.join(SEED, 'pages');
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) {
      const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      map.set(p.slug, p);
    }
  }
  const jobs = [];
  for await (const item of content.listBlobsFlat({ prefix: 'pages/' })) {
    jobs.push(readBlobJson(item.name));
  }
  for (const p of await Promise.all(jobs)) {
    if (!p) continue;
    if (p.deleted) map.delete(p.slug); else map.set(p.slug, p);
  }
  const v = [...map.values()];
  listCache = { t: Date.now(), v };
  return v;
}

async function putMedia(name, buffer, contentType) {
  await init();
  await media.getBlockBlobClient(name).uploadData(buffer, { blobHTTPHeaders: { blobContentType: contentType, blobCacheControl: 'public, max-age=31536000, immutable' } });
}
async function getMedia(name) {
  await init();
  const b = media.getBlockBlobClient(name);
  if (!(await b.exists())) return null;
  const props = await b.getProperties();
  return { buffer: await b.downloadToBuffer(), contentType: props.contentType || 'application/octet-stream' };
}

async function addMessage(msg) { await writeBlobJson(`messages/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.json`, msg); }
async function listMessages() {
  await init();
  const names = [];
  for await (const item of content.listBlobsFlat({ prefix: 'messages/' })) names.push(item.name);
  names.sort().reverse();
  return Promise.all(names.slice(0, 200).map(readBlobJson));
}

module.exports = { getSite, putSite, getPage, putPage, deletePage, listPages, putMedia, getMedia, addMessage, listMessages };
