// DOM smoke test — runs the REAL static/app.js in a stubbed browser
// (node:vm) against a local HTTP server serving static/ on
// 127.0.0.1:8931, plus the real playlist origins for feed fetches.
// Usage: (cd static && python3 -m http.server 8931 &) then
//   node static/tests/dom-smoke.mjs
// Asserts: init loads the fas feed end-to-end (real fetch + parse),
// chips/list render, favorites toggle persists to localStorage, and
// the client-side search finds a channel across feeds.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const BASE = 'http://127.0.0.1:8931/';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// --- minimal DOM stubs ---
function makeEl(tag = 'div') {
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    textContent: '',
    value: '',
    hidden: false,
    src: '',
    alt: '',
    loading: '',
    _innerHTML: '',
    appendChild(c) { this.children.push(c); return c; },
    replaceWith(c) { /* logo fallback: no-op in stub */ },
    addEventListener() {},
    setAttribute() {},
    getAttribute() { return null; },
    removeAttribute() {},
    load() {},
    pause() {},
    play() { return Promise.resolve(); },
    scrollIntoView() {},
    canPlayType() { return ''; },
    requestFullscreen() { return Promise.resolve(); },
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return el._innerHTML; },
    set(v) { el._innerHTML = v; el.children = []; },
  });
  return el;
}

const els = new Map();
function getEl(id) {
  if (!els.has(id)) els.set(id, makeEl());
  return els.get(id);
}

const store = new Map();
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  AbortController,
  URL,
  navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', language: 'fa-IR' },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  },
  document: {
    title: '',
    documentElement: makeEl('html'),
    getElementById: (id) => getEl(id),
    querySelector: (sel) => getEl(sel === '.video-wrap' ? 'videoWrap' : sel),
    createElement: (tag) => makeEl(tag),
    addEventListener() {},
  },
  window: null,
  fetch: (url, opts) => {
    const abs = String(url).startsWith('http') ? String(url) : BASE + String(url);
    return fetch(abs, opts);
  },
};
sandbox.window = {
  addEventListener() {},
  innerHeight: 800,
  scrollY: 0,
  open() {},
  Hls: undefined,
  Telegram: undefined,
};
sandbox.window.window = sandbox.window;
sandbox.self = sandbox.window;
vm.createContext(sandbox);

// Load data.js then app.js (same order as index.html).
for (const f of ['data.js', 'app.js']) {
  vm.runInContext(readFileSync(join(STATIC, f), 'utf-8'), sandbox, { filename: f });
}

// Wait for init() to finish loading the fas feed (real network).
async function waitFor(cond, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log('TIMEOUT waiting for: ' + label);
  return false;
}

const listEl = getEl('list');
const chipsEl = getEl('chips');
const statusEl = getEl('status');
const countEl = getEl('count');

await waitFor(() => listEl.children.length > 0, 30000, 'fas feed list to render');
check('fas feed rendered (first page, 100 rows)', listEl.children.length === 100, 'got ' + listEl.children.length);
check('count text shows 291 (fa digits)', String(countEl.textContent).includes('۲۹۱'), JSON.stringify(countEl.textContent));
check('status cleared after load', statusEl.textContent === '', JSON.stringify(statusEl.textContent));
check('chips rendered: fav + 193 feeds', chipsEl.children.length === 194, 'got ' + chipsEl.children.length);

// Favorites toggle (localStorage backend in a plain browser).
// NOTE: feedCache/favorites are top-level const/let in app.js — they
// are NOT properties of the global object, so read them via runInContext.
const ev = (code) => vm.runInContext(code, sandbox);
const firstRow = ev('feedCache.get("fas").rows.find(r => r.name === "جم اسپورت")');
check('seed: جم اسپورت in fas rows', !!firstRow);
sandbox.__row = firstRow;
ev('toggleFav(__row)');
check('favorite saved to localStorage', (store.get('msat_favs_v1') || '').includes('جم اسپورت'));
check('favorite in memory', ev('favorites.has(__row.id)'));
ev('toggleFav(__row)');
check('favorite removed', !ev('favorites.has(__row.id)') && !(store.get('msat_favs_v1') || '').includes('جم اسپورت'));

// Client-side search across feeds (fetches the rest in background).
const results = await ev('searchAllClient("جم")');
check('search "جم" finds جم اسپورت', results.some((r) => r.name === 'جم اسپورت'));
check('search "جم" returns >1 result', results.length > 1, 'got ' + results.length);
check('search results deduped by url', results.length === new Set(results.map((r) => r.url)).size);
check('search fetched extra feeds into cache', ev('feedCache.size') > 1, 'cache feeds: ' + ev('feedCache.size'));

// «منبع دیگه» (regression 2026-12-01, Reza's report: tapping it left
// the status stuck on «در حال جستجو»): feedCache values are
// {rows, fetchedAt} objects, and the fast path must read entry.rows —
// passing the value itself to visibleRows threw (objects have no
// .filter), so the alternate was never found and the status never
// cleared. Here the fas feed holds both «شبکه 1» (ncdn) and its sdm
// alternate «شبکه 1 (جایگزین)» — tryAlternate must switch to it.
const base1 = ev('feedCache.get("fas").rows.find(r => r.name === "شبکه 1")');
const sdm1 = ev('feedCache.get("fas").rows.find(r => r.name === "شبکه 1 (جایگزین)")');
check('seed: شبکه 1 and its sdm alternate in fas rows', !!base1 && !!sdm1);
sandbox.__base = base1;
ev('currentChannel = __base');
ev('triedUrls = new Set([__base.url])');
await ev('tryAlternate()');
check('tryAlternate switches to شبکه 1 (جایگزین)', ev('currentChannel && currentChannel.name') === 'شبکه 1 (جایگزین)');
check('tryAlternate clears the searching status', statusEl.textContent !== '' && !String(statusEl.textContent).includes('جستجو'), JSON.stringify(statusEl.textContent));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
