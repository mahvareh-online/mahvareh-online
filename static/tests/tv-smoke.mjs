// TV smoke test — runs the REAL static/tv/app.js in a stubbed browser
// (node:vm) against a local HTTP server serving static/ on
// 127.0.0.1:8932, plus the real playlist origins for feed fetches.
// Usage: node static/tests/tv-smoke.mjs
// Asserts: init loads the fas feed end-to-end (real fetch + parse),
// the grid renders, D-pad keys move focus (ArrowRight/Down/Left/Up,
// Up from the first row reaches the chips, Up again reaches the
// language select), Enter plays a channel (player overlay opens),
// Back/Escape returns to the grid, number keys jump to a feed chip,
// and «منبع دیگه» switches to the sdm alternate for شبکه 1.

import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const TV = join(STATIC, 'tv');
const PORT = 8932;
const BASE = 'http://127.0.0.1:' + PORT + '/';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

// --- tiny static file server for static/ ---
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.m3u': 'audio/x-mpegurl', '.png': 'image/png' };
const server = createServer((req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, BASE).pathname).replace(/^\/+/, '');
    const file = join(STATIC, p);
    if (!existsSync(file) || !file.startsWith(STATIC)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch (e) { res.writeHead(500); res.end(); }
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

// --- minimal DOM stubs (same shape as dom-smoke, plus a recorded
// keydown listener so the test can dispatch real D-pad keys) ---
function makeEl(tag = 'div') {
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: {},
    dataset: {},
    _classes: new Set(),
    classList: {
      add(c) { el._classes.add(c); },
      remove(c) { el._classes.delete(c); },
      toggle(c, force) { if (force === undefined) { if (el._classes.has(c)) el._classes.delete(c); else el._classes.add(c); } else if (force) el._classes.add(c); else el._classes.delete(c); },
      contains(c) { return el._classes.has(c); },
    },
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
    focus() {},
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

const listeners = {};
const store = new Map();
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  AbortController,
  URL,
  navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) SmartTV', language: 'fa-IR' },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  },
  document: {
    title: '',
    documentElement: makeEl('html'),
    getElementById: (id) => getEl(id),
    createElement: (tag) => makeEl(tag),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  },
  window: null,
  fetch: (url, opts) => {
    const abs = String(url).startsWith('http') ? String(url) : BASE + String(url).replace(/^\.\.\//, '');
    return fetch(abs, opts);
  },
};
sandbox.window = {
  addEventListener() {},
  innerWidth: 1920,
  innerHeight: 1080,
  open() {},
  Hls: undefined,
};
sandbox.window.window = sandbox.window;
sandbox.self = sandbox.window;
vm.createContext(sandbox);

// Dispatch a synthetic keydown through the app's real document handler.
function key(k) {
  (listeners.keydown || []).forEach((fn) => fn({ key: k, preventDefault() {} }));
}

// Load data.js then tv/app.js (same order as tv/index.html).
for (const f of ['data.js', 'tv/app.js']) {
  vm.runInContext(readFileSync(join(STATIC, f), 'utf-8'), sandbox, { filename: f });
}

async function waitFor(cond, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  console.log('TIMEOUT waiting for: ' + label);
  return false;
}

const ev = (code) => vm.runInContext(code, sandbox);
const gridEl = getEl('grid');
const chipsEl = getEl('chips');
const statusEl = getEl('status');
const countEl = getEl('count');
const overlayEl = getEl('playerOverlay');

await waitFor(() => gridEl.children.length > 0, 30000, 'fas feed grid to render');
check('fas feed rendered (first page, 60 tiles)', gridEl.children.length === 60, 'got ' + gridEl.children.length);
// The TV sandbox has no native HLS (canPlayType ''), so the no-CORS
// filter applies — 36 no-CORS rows are hidden (17 ib.abntv.live incl.
// GEM, 5 cp12.adabmedia.com, 14 assorted incl. DarkNama), exactly
// like Android on the phone app: 340 - 36 = 304. A TV browser WITH
// native HLS would show all 340.
check('count text shows 304 (340 minus 36 no-CORS rows)', String(countEl.textContent).includes('۳۰۴'), JSON.stringify(countEl.textContent));
check('status cleared after load', statusEl.textContent === '', JSON.stringify(statusEl.textContent));
check('chips rendered: fav + 193 feeds', chipsEl.children.length === 194, 'got ' + chipsEl.children.length);
check('cols is 6 at 1920px wide', ev('cols') === 6, 'got ' + ev('cols'));
check('initial focus: grid, first tile', ev('focusZone') === 'grid' && ev('focusIndex') === 0);
check('focused tile has the focus ring', gridEl.children[0].children[0].classList.contains('focused'));

// D-pad: Right / Down / Left / Up across the grid.
key('ArrowRight');
check('ArrowRight moves focus to tile 1', ev('focusIndex') === 1);
key('ArrowDown');
check('ArrowDown moves one row (tile 7)', ev('focusIndex') === 7, 'got ' + ev('focusIndex'));
key('ArrowLeft');
check('ArrowLeft moves focus to tile 6', ev('focusIndex') === 6);
key('ArrowUp');
check('ArrowUp moves back to tile 0', ev('focusIndex') === 0);
key('ArrowLeft');
check('ArrowLeft clamps at the first tile (focus never lost)', ev('focusZone') === 'grid' && ev('focusIndex') === 0);

// Up from the first row reaches the chips, then the language select.
key('ArrowUp');
check('ArrowUp from first row moves to search', ev('focusZone') === 'search' && ev('focusIndex') === 0);
key('ArrowUp');
check('ArrowUp from search moves to chips', ev('focusZone') === 'chips');
key('ArrowUp');
check('ArrowUp from chips moves to language select', ev('focusZone') === 'lang');
key('ArrowDown');
check('ArrowDown from language select returns to chips', ev('focusZone') === 'chips');
key('ArrowDown');
check('ArrowDown from chips moves to search', ev('focusZone') === 'search');
key('ArrowDown');
check('ArrowDown from search returns to grid', ev('focusZone') === 'grid' && ev('focusIndex') === 0);

// Search: typing in the field searches ALL feeds; clearing it
// restores the current feed. (The input listener is a no-op in the
// sandbox DOM, so the test calls runSearch directly — the same
// function the debounced input handler calls.)
const searchInputEl = getEl('searchInput');
const searchClearEl = getEl('searchClear');
check('search field exists with Persian placeholder', !!searchInputEl && (searchInputEl.placeholder || '').includes('جستجو'));
check('search clear button starts hidden', searchClearEl.hidden === true);
await ev('runSearch("شبکه 1")');
await waitFor(() => ev('channels.length') > 0, 30000, 'search results for شبکه 1');
check('search shows only matching channels', ev('channels.length') > 0 && ev('channels.every(c => c.name.includes("شبکه 1"))'));
check('search clear button appears once there is a query', searchClearEl.hidden === false);
// Clear the search: the Iran feed comes back.
ev('clearSearch()');
await waitFor(() => ev('searchQuery') === '' && ev('channels.length') > 100, 30000, 'feed restored after clear');
check('clear restores the feed', ev('searchQuery') === '' && ev('channels.length') > 100);
check('search clear button hides again', searchClearEl.hidden === true);

// Number key jumps to a feed chip.
const thirdChipKey = ev('chipEls[2]._feedKey');
key('3');
check('number key 3 selects the 3rd feed chip', ev('currentFeed') === thirdChipKey, 'got ' + ev('currentFeed') + ', want ' + thirdChipKey);
await waitFor(() => gridEl.children.length > 0 && ev('currentFeed') === thirdChipKey, 30000, 'third feed to load');
// Back to the Iran feed for the play test.
key('2');
await waitFor(() => gridEl.children.length > 0 && ev('currentFeed') === 'fas', 30000, 'fas feed to reload');

// Enter plays the focused channel; Back returns to the grid.
key('Enter');
check('Enter plays the focused channel (player opens)', ev('playerOpen') === true && overlayEl.hidden === false);
check('currentChannel is set', !!(ev('currentChannel') && ev('currentChannel').name));
check('player focus defaults to Back', ev('focusZone') === 'player' && ev('focusedElement()') === getEl('backBtn'));
key('Escape');
check('Back/Escape closes the player', ev('playerOpen') === false && overlayEl.hidden === true);
check('Back returns focus to the played tile', ev('focusZone') === 'grid' && ev('focusIndex') === 0);

// Exit button: a floating ✕ in the top corner of the player, always
// visible even when the TV crops the bottom bar (overscan). It is
// part of the player D-pad zone (after Back) and exits on Enter.
const exitBtnEl = getEl('exitBtn');
check('exit button exists in the player', !!exitBtnEl);
key('Enter');
check('player re-opens for the exit test', ev('playerOpen') === true);
check('player focus still defaults to Back', ev('focusZone') === 'player' && ev('focusedElement()') === getEl('backBtn'));
key('ArrowRight');
check('ArrowRight from Back reaches the exit button', ev('focusedElement()') === exitBtnEl);
key('Enter');
check('Enter on the exit button closes the player', ev('playerOpen') === false && overlayEl.hidden === true);

// TV remote compatibility (Reza's Panasonic, 2026-12-03): some TV
// browsers do not set e.key — they only set e.keyCode — and some
// fire keypress instead of keydown for the OK button. The player
// must open from a bare keyCode 13, and a keypress Enter must not
// double-activate.
function keyCodeOnly(kc) {
  (listeners.keydown || []).forEach((fn) => fn({ keyCode: kc, preventDefault() {} }));
}
keyCodeOnly(13);
check('keyCode-only Enter (no e.key) plays the focused channel', ev('playerOpen') === true && overlayEl.hidden === false);
key('Escape');
check('Escape closes the player again', ev('playerOpen') === false);
// keypress Enter right after a keydown Enter must not play twice:
// one keydown Enter opens the player; the duplicate keypress is ignored.
key('Enter');
const firstChannel = ev('currentChannel && currentChannel.name');
(listeners.keypress || []).forEach((fn) => fn({ key: 'Enter', type: 'keypress', preventDefault() {} }));
check('keypress Enter duplicate does not re-play', ev('playerOpen') === true && ev('currentChannel && currentChannel.name') === firstChannel);
key('Escape');

// Player overlay positioning: old TV browsers do not support the
// `inset` shorthand, so the overlay must use explicit edges.
const tvCss = readFileSync(join(TV, 'styles.css'), 'utf-8');
check('player overlay uses explicit edges (no inset shorthand)',
  tvCss.includes('.player-overlay') && !/\.player-overlay\s*\{[^}]*inset:/s.test(tvCss)
  && tvCss.includes('top: 0') && tvCss.includes('bottom: 0'));
// Spacing is margins, NOT `gap`: old TV browsers ignore `gap` in
// flexbox and grid, which left every button and tile touching no
// matter how large the gap was set (Reza, 2026-12-03).
check('TV styles use no CSS gap property (margins instead)',
  !/^\s*gap:/m.test(tvCss));
// Tile layout: the flex row lives in a <div class="tile-inner">
// inside the <button>, NOT on the button itself — old TV browsers
// do not lay out flexbox correctly inside a <button>, so the logo
// and the text collapsed together (Reza, 2026-12-03).
check('tile button is not a flex container',
  !/\.tile\s*\{[^}]*display:\s*flex/s.test(tvCss));
check('tile inner div is the flex row',
  tvCss.includes('.tile-inner { display: flex;'));
check('tile logo gap is a physical margin (not logical)',
  tvCss.includes('[dir="rtl"] .tile-logo') && tvCss.includes('margin-left: 32px;'));
check('TV grid has roomy margin spacing (18px tiles)',
  tvCss.includes('.grid > li { margin: 18px; }') && tvCss.includes('margin: -18px;'));
check('TV tiles keep text 32px from the logo',
  tvCss.includes('margin-inline-end: 32px;'));

// «منبع دیگه»: same regression as the phone app (2026-12-01) — the
// fas feed holds both «شبکه 1» (ncdn) and its sdm alternate.
const base1 = ev('feedCache.get("fas").rows.find(r => r.name === "شبکه 1")');
check('seed: شبکه 1 in fas rows', !!base1);
sandbox.__base = base1;
ev('currentChannel = __base');
ev('triedUrls = new Set([__base.url])');
await ev('tryAlternate()');
check('tryAlternate switches to شبکه 1 (جایگزین)', ev('currentChannel && currentChannel.name') === 'شبکه 1 (جایگزین)');

// --- Playback quality selector (hls.js only, D-pad) ---
// Fake hls.js class, assigned into the sandbox so the TV app's
// `new window.Hls()` picks it up.
class FakeHls {
  static isSupported() { return true; }
  static Events = { MANIFEST_PARSED: 'MANIFEST_PARSED', ERROR: 'ERROR' };
  constructor() {
    this.levels = [];
    this.currentLevel = -1;
    this._handlers = {};
    FakeHls.instances.push(this);
  }
  loadSource() {}
  attachMedia() {}
  on(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); }
  destroy() {}
  emit(ev) { (this._handlers[ev] || []).forEach((fn) => fn()); }
}
FakeHls.instances = [];
sandbox.window.Hls = FakeHls;

const qBtn = getEl('qualityBtn');
const qch = ev('feedCache.get("fas").rows.find(r => r.url.includes(".m3u8"))');
check('seed: an HLS channel exists for the TV quality test', !!qch);
sandbox.__qch = qch;
if (ev('playerOpen')) key('Escape');
FakeHls.instances = [];
ev('play(__qch)');
check('TV play creates an hls.js instance', FakeHls.instances.length === 1, 'got ' + FakeHls.instances.length);
const qhls = FakeHls.instances[0];
check('TV quality button hidden before levels are known', qBtn.hidden === true);
check('TV player focus defaults to Back', ev('focusedElement()') === getEl('backBtn'));
qhls.levels = [{ height: 1080 }, { height: 720 }, { height: 480 }];
qhls.emit('MANIFEST_PARSED');
check('TV quality button appears for a 3-level stream', qBtn.hidden === false);
check('TV quality starts at Auto', qBtn.textContent === 'خودکار', JSON.stringify(qBtn.textContent));
check('TV focus stays on Back when the quality button appears', ev('focusedElement()') === getEl('backBtn'));
key('ArrowLeft');
check('TV ArrowLeft from Back reaches the quality button', ev('focusedElement()') === qBtn);
key('Enter');
check('TV Enter cycles to 1080p', qBtn.textContent === '1080p' && qhls.currentLevel === 0, 'label=' + qBtn.textContent + ' level=' + qhls.currentLevel);
key('Enter');
check('TV Enter cycles to 720p', qBtn.textContent === '720p' && qhls.currentLevel === 1, 'label=' + qBtn.textContent + ' level=' + qhls.currentLevel);
key('Enter');
check('TV Enter cycles to 480p', qBtn.textContent === '480p' && qhls.currentLevel === 2, 'label=' + qBtn.textContent + ' level=' + qhls.currentLevel);
key('Enter');
check('TV Enter cycles back to Auto', qBtn.textContent === 'خودکار' && qhls.currentLevel === -1, 'label=' + qBtn.textContent + ' level=' + qhls.currentLevel);
// Single-level: button hides and focus falls back to Back.
FakeHls.instances = [];
ev('play(__qch)');
const qhls1 = FakeHls.instances[0];
qhls1.levels = [{ height: 720 }];
qhls1.emit('MANIFEST_PARSED');
check('TV quality button hidden for a single-level stream', qBtn.hidden === true);
check('TV focus is on Back after the quality button hides', ev('focusedElement()') === getEl('backBtn'));
// Native HLS: the TV reports native support, so no hls.js instance.
ev('NATIVE_HLS = true');
FakeHls.instances = [];
ev('play(__qch)');
check('TV native HLS creates no hls.js instance', FakeHls.instances.length === 0);
check('TV quality button hidden with native HLS', qBtn.hidden === true);
ev('NATIVE_HLS = false');
if (ev('playerOpen')) key('Escape');

// The TV app reports exactly ONE analytics event: app_open.
const tvSrc = readFileSync(join(TV, 'app.js'), 'utf-8');
check('tv app sends only the app_open event',
  (tvSrc.match(/sendEvent\('/g) || []).length === 1 && tvSrc.includes("sendEvent('app_open')"));
check('tv app has no Telegram dependency (no WebApp/CloudStorage/initData/tgcloud)',
  !tvSrc.includes('Telegram.WebApp') && !tvSrc.includes('CloudStorage')
  && !tvSrc.includes('initData') && !tvSrc.includes('tgcloud'));
check('tv app loads the shared data.js (no duplicated channel data)',
  !tvSrc.includes('const FEEDS =') && !tvSrc.includes('function parseM3u'));

server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
