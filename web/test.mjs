// Static build tests — run: node static/tests/test.mjs
// Uses the REAL playlists fetched to /tmp/static-test (fas.m3u,
// final.m3u, us.m3u — re-fetch them if the directory is gone):
//   curl -s -o /tmp/static-test/fas.m3u https://iptv-org.github.io/iptv/languages/fas.m3u
//   curl -s -o /tmp/static-test/final.m3u https://raw.githubusercontent.com/Samhouston010/persiana-tv-epg/main/final.m3u
//   curl -s -o /tmp/static-test/us.m3u https://iptv-org.github.io/iptv/countries/us.m3u
// Checks: data.js loads, feed counts match the server's known numbers,
// filters behave, no backend references anywhere in the static app.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const SAMPLES = '/tmp/static-test';

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

const dataSrc = readFileSync(join(STATIC, 'data.js'), 'utf-8');
const appSrc = readFileSync(join(STATIC, 'app.js'), 'utf-8');
const D = new Function(dataSrc + '; return {FEEDS,EXTRA_FAS,PLAYABLE_FAS,PERSIANA_DEAD,DEAD_URLS,NO_CORS_HOSTS,isUnplayableUrl,isNoCorsUrl,parseM3u,buildFeedRows,fetchableFeeds};')();

// --- data integrity ---
check('FEEDS: 194 feeds', Object.keys(D.FEEDS).length === 194, String(Object.keys(D.FEEDS).length));
check('fetchableFeeds: 193 (other dropped)', D.fetchableFeeds().length === 193);
check('EXTRA_FAS: 108 rows', D.EXTRA_FAS.length === 108);
check('PLAYABLE_FAS: 142 urls', D.PLAYABLE_FAS.size === 142);
check('PERSIANA_DEAD: 19 urls', D.PERSIANA_DEAD.size === 19);

// --- DarkNama (FaTv) channels — a source of the Iran feed, NOT a
// separate feed (Reza, 2026-12-02) ---
check('fas has darknama source', D.FEEDS.fas.sources.some((s) => s.key === 'darknama' && s.url === 'https://mahvareh-online.github.io/app/darknama.m3u'));
check('no separate darknama feed', !D.FEEDS.darknama);
const darknamaM3u = readFileSync(join(STATIC, 'darknama.m3u'), 'utf-8');
const darknamaRows = D.parseM3u(darknamaM3u);
check('darknama.m3u parses to 49 channels (tr/ar moved out)', darknamaRows.length === 49, String(darknamaRows.length));
check('darknama.m3u all https', darknamaRows.every((r) => r.url.startsWith('https://')));
check('darknama.m3u no dup urls', new Set(darknamaRows.map((r) => r.url)).size === 49);
check('darknama.m3u no Turkish/Arabic groups left', darknamaRows.every((r) => r.group !== 'ترکی' && r.group !== 'عربی'));
const darknamaTrM3u = readFileSync(join(STATIC, 'darknama-tr.m3u'), 'utf-8');
const darknamaTrRows = D.parseM3u(darknamaTrM3u);
check('darknama-tr.m3u parses to 24 channels', darknamaTrRows.length === 24, String(darknamaTrRows.length));
check('darknama-tr.m3u all Turkish group', darknamaTrRows.every((r) => r.group === 'ترکی'));
const darknamaArM3u = readFileSync(join(STATIC, 'darknama-ar.m3u'), 'utf-8');
const darknamaArRows = D.parseM3u(darknamaArM3u);
check('darknama-ar.m3u parses to 15 channels', darknamaArRows.length === 15, String(darknamaArRows.length));
check('tr feed has darknama-tr source', D.FEEDS.tr.sources.some((s) => s.key === 'darknama-tr' && s.url === 'https://mahvareh-online.github.io/app/darknama-tr.m3u'));
check('sa feed has darknama-ar source', D.FEEDS.sa.sources.some((s) => s.key === 'darknama-ar' && s.url === 'https://mahvareh-online.github.io/app/darknama-ar.m3u'));
check('NO_CORS_HOSTS: 17 entries', D.NO_CORS_HOSTS.length === 17, String(D.NO_CORS_HOSTS.length));
check('isNoCorsUrl: cp12 adabmedia (no CORS)', D.isNoCorsUrl('https://cp12.adabmedia.com/hls/funplus/stream.m3u8') === true);
check('isNoCorsUrl: cp11 adabmedia (has CORS) not flagged', D.isNoCorsUrl('https://cp11.adabmedia.com/hls2/sport.m3u8') === false);
check('isNoCorsUrl: daioncdn.net subdomain', D.isNoCorsUrl('https://trt.daioncdn.net/hls/x.m3u8') === true);

// --- filter unit checks ---
check('isUnplayableUrl: .mpd', D.isUnplayableUrl('https://x.example.com/a.mpd') === true);
check('isUnplayableUrl: onetv.app', D.isUnplayableUrl('https://ca-rt.onetv.app/hls/x.m3u8') === true);
check('isUnplayableUrl: dead ifilm dup', D.isUnplayableUrl('https://ncdn.telewebion.ir/ifilm/live/playlist.m3u8') === true);
check('isUnplayableUrl: normal stream ok', D.isUnplayableUrl('https://cp11.adabmedia.com/hls2/sport.m3u8') === false);
check('isNoCorsUrl: abntv.live', D.isNoCorsUrl('https://ib.abntv.live/hls/x.m3u8') === true);
check('isNoCorsUrl: bare host', D.isNoCorsUrl('https://abntv.live/hls/x.m3u8') === true);
check('isNoCorsUrl: subdomain', D.isNoCorsUrl('https://a.ib.abntv.live/hls/x.m3u8') === true);
check('isNoCorsUrl: lookalike not matched', D.isNoCorsUrl('https://notabntv.live/hls/x.m3u8') === false);
check('isNoCorsUrl: other host ok', D.isNoCorsUrl('https://cp11.adabmedia.com/hls2/sport.m3u8') === false);

// --- real playlist samples ---
const hasSamples = ['fas.m3u', 'final.m3u', 'us.m3u'].every((f) => existsSync(join(SAMPLES, f)));
if (!hasSamples) {
  console.log('SKIP real-playlist checks: /tmp/static-test samples missing (see header)');
} else {
  const fasText = readFileSync(join(SAMPLES, 'fas.m3u'), 'utf-8');
  const finalText = readFileSync(join(SAMPLES, 'final.m3u'), 'utf-8');
  const usText = readFileSync(join(SAMPLES, 'us.m3u'), 'utf-8');

  const fasParsed = D.parseM3u(fasText);
  check('parseM3u fas: 201 entries', fasParsed.length === 201, String(fasParsed.length));
  const finalParsed = D.parseM3u(finalText);
  check('parseM3u final: >100 entries', finalParsed.length > 100, String(finalParsed.length));
  const usParsed = D.parseM3u(usText);
  check('parseM3u us: >1000 entries', usParsed.length > 1000, String(usParsed.length));

  const fas = D.buildFeedRows('fas', { persiana: finalText, fas: fasText });
  check('fas feed: 283 rows (matches server)', fas.length === 283, String(fas.length));
  check('fas: has شبکه 3 (جایگزین)', fas.some((r) => r.name.includes('شبکه 3 (جایگزین)')));
  check('fas: has جم اسپورت', fas.some((r) => r.name === 'جم اسپورت'));
  check('fas: has بی‌بی‌سی فارسی (HD)', fas.some((r) => r.name.includes('بی‌بی‌سی فارسی (HD)')));
  check('fas: has ورزش (جایگزین)', fas.some((r) => r.name.includes('ورزش (جایگزین)')));
  check('fas: no .mpd rows', !fas.some((r) => r.url.includes('.mpd')));
  check('fas: no onetv.app rows', !fas.some((r) => r.url.includes('onetv.app')));
  check('fas: no duplicate urls', fas.length === new Set(fas.map((r) => r.url)).size);
  check('fas: all https', fas.every((r) => r.tier === 'https'));
  check('fas: 17 abntv rows (Android hides exactly these)', fas.filter((r) => D.isNoCorsUrl(r.url)).length === 17,
    String(fas.filter((r) => D.isNoCorsUrl(r.url)).length));

  const us = D.buildFeedRows('us', { us: usText });
  const usHttps = us.filter((r) => r.tier === 'https');
  check('us feed: 1387 https rows (server: ~1380)', usHttps.length === 1387, String(usHttps.length));
  check('us: no .mpd rows', !us.some((r) => r.url.includes('.mpd')));
  check('us: no duplicate urls', us.length === new Set(us.map((r) => r.url)).size);
}

// --- hidden.json ---
const hidden = JSON.parse(readFileSync(join(STATIC, 'hidden.json'), 'utf-8'));
check('hidden.json: empty list (documented)', Array.isArray(hidden.hidden) && hidden.hidden.length === 0);

// --- no backend anywhere in the static app ---
// (Match call patterns, not words — the header comments legitimately
// mention "Serverless", "/api" and "tgcloud" while explaining that
// the app does NOT use them.)
for (const [name, src] of [['app.js', appSrc], ['data.js', dataSrc]]) {
  check(name + ': no Serverless.call', !src.includes('Serverless.call'));
  check(name + ': no /api/ fetch', !src.includes("'/api") && !src.includes('"/api'));
  check(name + ': no Authorization header', !src.includes('Authorization'));
  check(name + ': no playbackFeedback', !src.includes('playbackFeedback'));
  check(name + ': no initDataUnsafe', !src.includes('initDataUnsafe'));
}
check('app.js: no tgcloud host', !appSrc.includes('tgcloud.ai'));
check('app.js: CloudStorage with localStorage fallback', appSrc.includes('CloudStorage') && appSrc.includes('localStorage'));

// --- analytics: frontend (no PII) ---
// The /event beacon is the ONE allowed network call to the Worker
// (absolute URL, so stats are recorded from any host — Worker,
// GitHub Pages, or a local file). The no-backend checks above still
// hold: no /api, no auth, no tgcloud.
check('app.js: exactly one /event beacon to the Worker',
  (appSrc.match(/fetch\('https:\/\/shabakehaye\.mahvareh\.workers\.dev\/event'/g) || []).length === 1);
check('app.js: no relative /event beacon (stats must work from Pages too)',
  !appSrc.includes("fetch('/event'"));
check('app.js: sendEvent allowlist has all 7 events',
  ['app_open', 'feed_open', 'play', 'search', 'favorite_add', 'favorite_remove', 'report']
    .every((e) => appSrc.includes("'" + e + "'")));
check('app.js: search event carries no query text',
  appSrc.includes("sendEvent('search')") && !appSrc.includes("sendEvent('search',"));
check('app.js: session id is random per tab (sessionStorage + randomUUID)',
  appSrc.includes('msat_session') && appSrc.includes('randomUUID'));
{
  const fnBody = appSrc.slice(appSrc.indexOf('function sendEvent'), appSrc.indexOf('function sendEvent') + 900);
  check('app.js: sendEvent payload has no query text', !fnBody.includes('query'));
  check('app.js: sendEvent payload has no initData', !fnBody.includes('initData'));
  check('app.js: sendEvent payload has no IP/UA', !fnBody.includes('CF-Connecting-IP') && !fnBody.includes('User-Agent'));
  check('app.js: sendEvent sends only event/session/feed/channel_id',
    fnBody.includes('event: name') && fnBody.includes('session: sessionId')
    && fnBody.includes('body.feed') && fnBody.includes('body.channel_id'));
}
check('app.js: play event wired with feed+channel_id',
  appSrc.includes("sendEvent('play', { feed: c.feed, channel_id: c.id })"));
check('app.js: feed_open wired', appSrc.includes("sendEvent('feed_open', { feed: currentFeed })"));
check('app.js: app_open wired once in init', (appSrc.match(/sendEvent\('app_open'\)/g) || []).length === 1);
check('app.js: report event carries channel', appSrc.includes("sendEvent('report', { feed: currentChannel.feed, channel_id: currentChannel.id })"));
check('app.js: play_failed event sent once per attempt', appSrc.includes("sendEvent('play_failed', { feed: c.feed, channel_id: c.id })") && appSrc.includes('failedSent'));
check('app.js: favorite add/remove wired',
  appSrc.includes("sendEvent(favorites.has(c.id) ? 'favorite_add' : 'favorite_remove'"));

// --- analytics: Worker (import the real worker.js) ---
import { pathToFileURL } from 'node:url';
const worker = await import(pathToFileURL(join(ROOT, 'worker-proxy', 'worker.js')).href);
const validate = worker.validateEventPayload;
const base = { event: 'play', session: 's-1', feed: 'fas', channel_id: 'fas|https://x.example.com/a.m3u8' };
check('validate: valid play payload', validate(base) === null);
check('validate: app_open without feed/channel_id', validate({ event: 'app_open', session: 's-1' }) === null);
check('validate: all 7 events allowed',
  ['app_open', 'feed_open', 'play', 'search', 'favorite_add', 'favorite_remove', 'report']
    .every((e) => validate({ event: e, session: 's' }) === null));
check('validate: bad event rejected', validate({ event: 'vpn', session: 's' }) !== null);
check('validate: missing session rejected', validate({ event: 'play' }) !== null);
check('validate: empty session rejected', validate({ event: 'play', session: '' }) !== null);
check('validate: session >64 rejected', validate({ event: 'play', session: 'x'.repeat(65) }) !== null);
check('validate: session 64 ok', validate({ event: 'play', session: 'x'.repeat(64) }) === null);
check('validate: feed >128 rejected', validate({ ...base, feed: 'x'.repeat(129) }) !== null);
check('validate: channel_id >128 rejected', validate({ ...base, channel_id: 'x'.repeat(129) }) !== null);
check('validate: channel_id wrong type rejected', validate({ ...base, channel_id: 42 }) !== null);
check('validate: unknown field rejected', validate({ ...base, query: 'جم' }) !== null);
check('validate: array rejected', validate([1, 2]) !== null);
check('validate: null rejected', validate(null) !== null);

const workerSrc = readFileSync(join(ROOT, 'worker-proxy', 'worker.js'), 'utf-8');
check('worker.js: never reads the request headers (no IP, no UA)',
  !workerSrc.includes('request.headers')); // the only outgoing UA is the Worker's own, to Pages
check('worker.js: country from request.cf only', workerSrc.includes('request.cf.country'));
check('worker.js: dataset satellite_tv_events', workerSrc.includes('satellite_tv_events'));
check('worker.js: no secret in file', !workerSrc.includes('AE_READ_TOKEN =') && !/Bearer [A-Za-z0-9_-]{10,}/.test(workerSrc.replace('Bearer \' + env.AE_READ_TOKEN', '')));

const captured = [];
const envWithBinding = { EVENTS: { writeDataPoint: (dp) => { captured.push(dp); } }, ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' };
async function postEvent(payload, env, rawBody) {
  const req = new Request('https://shabakehaye.mahvareh.workers.dev/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawBody !== undefined ? rawBody : JSON.stringify(payload),
  });
  try { req.cf = { country: 'IR' }; } catch (e) { /* undici may not allow cf */ }
  return worker.default.fetch(req, env);
}
{
  captured.length = 0;
  let res = await postEvent(base, envWithBinding);
  check('POST /event valid -> 204', res.status === 204, String(res.status));
  check('POST /event wrote one data point', captured.length === 1, String(captured.length));
  const dp = captured[0] || {};
  check('data point: index is event', JSON.stringify(dp.indexes) === JSON.stringify(['play']));
  check('data point: blobs [session, feed, channel_id, country]',
    JSON.stringify(dp.blobs) === JSON.stringify(['s-1', 'fas', 'fas|https://x.example.com/a.m3u8', reqCfCountry()]));
  check('data point: doubles [1]', JSON.stringify(dp.doubles) === JSON.stringify([1]));
  function reqCfCountry() {
    // The test request carries cf.country = 'IR' when undici allows
    // the assignment; otherwise the Worker falls back to ''.
    const probe = new Request('https://example.com/');
    try { probe.cf = { country: 'IR' }; } catch (e) { return ''; }
    return probe.cf && probe.cf.country === 'IR' ? 'IR' : '';
  }
  res = await postEvent(base, {}); // binding missing (local dev)
  check('POST /event without binding -> still 204', res.status === 204, String(res.status));
  res = await postEvent({ event: 'vpn', session: 's' }, envWithBinding);
  check('POST /event bad event -> 400', res.status === 400, String(res.status));
  res = await postEvent({ ...base, channel_id: 'x'.repeat(2000) }, envWithBinding);
  check('POST /event oversize body -> 400', res.status === 400, String(res.status));
  res = await postEvent(null, envWithBinding, '{not json');
  check('POST /event malformed JSON -> 400', res.status === 400, String(res.status));
  res = await postEvent({ ...base, query: 'جم' }, envWithBinding);
  check('POST /event unknown field -> 400', res.status === 400, String(res.status));
  check('rejected events wrote nothing extra', captured.length === 1, String(captured.length));
}

// CORS: the app posts to the absolute Worker URL from any host
// (Worker, GitHub Pages, local file), so /event must answer CORS.
{
  const pre = await worker.default.fetch(
    new Request('https://shabakehaye.mahvareh.workers.dev/event', {
      method: 'OPTIONS',
      headers: { 'Origin': 'https://mahvareh-online.github.io', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
    }),
    {},
  );
  check('OPTIONS /event preflight -> 204', pre.status === 204, String(pre.status));
  check('OPTIONS /event allows any origin', pre.headers.get('Access-Control-Allow-Origin') === '*');
  check('OPTIONS /event allows POST + content-type',
    (pre.headers.get('Access-Control-Allow-Methods') || '').includes('POST')
    && (pre.headers.get('Access-Control-Allow-Headers') || '').includes('content-type'));
  const res = await postEvent(base, envWithBinding);
  check('POST /event response allows any origin', res.headers.get('Access-Control-Allow-Origin') === '*');
}

// --- analytics: /stats page ---
check('STATS_QUERIES: all five queries present',
  ['dau', 'totals', 'topFeeds', 'topChannels', 'topCountries'].every((k) => typeof worker.STATS_QUERIES[k] === 'string'));
for (const [k, q] of Object.entries(worker.STATS_QUERIES)) {
  check('STATS_QUERIES.' + k + ': dataset + 7-day window',
    q.includes('satellite_tv_events') && q.includes("INTERVAL '7' DAY"));
  check('STATS_QUERIES.' + k + ': sample-corrected counts',
    q.includes('sum(_sample_interval)') || q.includes('count(DISTINCT blob1)'));
}
{
  // aeQuery must send the RAW SQL as the body (the AE SQL API rejects a
  // JSON {"query": ...} envelope with 422) and parse the real {meta, data}
  // shape (row objects, no success/result envelope) into row arrays.
  // Proven live 2026-12-01: JSON body -> 422, unquoted INTERVAL -> 422,
  // raw SQL + quoted interval -> 200 with the written event.
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: init && init.body });
    return new Response(JSON.stringify({
      meta: [{ name: 'event', type: 'String' }, { name: 'n', type: 'UInt64' }],
      data: [{ event: 'app_open', n: '3' }],
      rows: 1,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const rows = await worker.aeQuery(
      { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e', AE_READ_TOKEN: 'tok' },
      worker.STATS_QUERIES.totals,
    );
    check('aeQuery: sends raw SQL body, not a JSON envelope',
      calls.length === 1 && typeof calls[0].body === 'string' && calls[0].body.startsWith('SELECT'),
      String(calls[0] && calls[0].body && calls[0].body.slice(0, 40)));
    check('aeQuery: parses {meta,data} into row arrays',
      Array.isArray(rows) && rows.length === 1 && rows[0][0] === 'app_open' && rows[0][1] === '3',
      JSON.stringify(rows));
  } finally {
    globalThis.fetch = realFetch;
  }
}
{
  const res = await worker.default.fetch(
    new Request('https://shabakehaye.mahvareh.workers.dev/stats', { method: 'GET' }),
    { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' }, // no AE_READ_TOKEN
  );
  const text = await res.text();
  check('GET /stats (public page removed) -> 200 private notice',
    res.status === 200 && text.includes('آمار این سرویس عمومی نیست'), String(res.status));
}
{
  const res = await worker.default.fetch(
    new Request('https://shabakehaye.mahvareh.workers.dev/stats.json', { method: 'GET' }),
    { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' }, // no AE_READ_TOKEN
  );
  const body = await res.json();
  check('GET /stats.json without token -> 503 stats_not_configured',
    res.status === 503 && body.error === 'stats_not_configured', String(res.status));
}
{
  const today = new Date().toISOString().slice(0, 10);
  const data = worker.buildStatsJson({
    dau: [['2026-11-30', 900], [today, 1022]],
    totals: [['app_open', 1500.4], ['play', 3200.2], ['search', 400], ['favorite_add', 55], ['report', 3]],
    topFeeds: [['fas', 800.1], ['us', 120]],
    topChannels: [['fas|https://cp11.adabmedia.com/hls2/tv3test.m3u8', 45.6]],
    topCountries: [['IR', 2900], ['DE', 12]],
    playsByDay: [[today, 3200.2]],
    searchesByDay: [[today, 400]],
    topFavorites: [['fas|https://cp11.adabmedia.com/hls2/tv3test.m3u8', 12]],
    playsByFeed: [['fas', 2500], ['us', 300]],
    dauByCountry: [['IR', 800], ['DE', 150]],
    hourly: [[20, 500], [21, 700]],
    topReports: [['fas|https://ncdn.telewebion.ir/tv3/live/playlist.m3u8', 9]],
    playFailedByChannel: [['fas|https://ncdn.telewebion.ir/tv3/live/playlist.m3u8', 30]],
    totalUsers7d: [[4200]],
  }, '2026-12-02 12:00:00 UTC');
  check('buildStatsJson: shape', data.updatedAt === '2026-12-02 12:00:00 UTC'
    && data.dau.length === 2 && data.totals.length === 5 && data.topFeeds.length === 2
    && data.topChannels.length === 1 && data.topCountries.length === 2);
  check('buildStatsJson: today DAU', data.dau.find((d) => d.day === today)?.users === 1022);
  check('buildStatsJson: counts rounded (no sampling fractions)', data.totals.find((t) => t.event === 'play')?.n === 3200);
  check('buildStatsJson: channel id shortened, not raw URL dump',
    data.topChannels[0].channel === 'fas — cp11.adabmedia.com/hls2/tv3test.m3u8');
  check('buildStatsJson: new series present', data.playsByDay.length === 1
    && data.searchesByDay.length === 1 && data.topFavorites.length === 1
    && data.playsByFeed.length === 2 && data.dauByCountry.length === 2
    && data.hourly.length === 2 && data.topReports.length === 1
    && data.playFailedByChannel.length === 1);
  check('buildStatsJson: totalUsers7d', data.totalUsers7d === 4200);
  const empty = worker.buildStatsJson({ dau: [], totals: [], topFeeds: [], topChannels: [], topCountries: [] }, 'x');
  check('buildStatsJson: empty data -> empty arrays',
    empty.dau.length === 0 && empty.totals.length === 0 && empty.topFeeds.length === 0
    && empty.playsByDay.length === 0 && empty.totalUsers7d === 0);
}

// --- PWA: installable as an app ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('PWA: index.html links the manifest', indexHtml.includes('rel="manifest"') && indexHtml.includes('manifest.webmanifest'));
  check('PWA: index.html has theme-color', indexHtml.includes('name="theme-color"'));
  check('PWA: index.html registers the service worker',
    indexHtml.includes("navigator.serviceWorker.register('sw.js')"));
  const manifest = JSON.parse(readFileSync(join(STATIC, 'manifest.webmanifest'), 'utf-8'));
  check('PWA: manifest has name + short_name', typeof manifest.name === 'string' && manifest.name.length > 0 && typeof manifest.short_name === 'string');
  check('PWA: manifest display standalone', manifest.display === 'standalone');
  check('PWA: manifest has 192 + 512 icons',
    manifest.icons.some((i) => i.sizes === '192x192') && manifest.icons.some((i) => i.sizes === '512x512'));
  check('PWA: manifest has a maskable icon', manifest.icons.some((i) => i.purpose === 'maskable'));
  check('PWA: manifest icons exist in static/',
    manifest.icons.every((i) => existsSync(join(STATIC, i.src))));
  const swSrc = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  check('PWA: sw.js caches the app shell', swSrc.includes('caches.open') && swSrc.includes('./app.js') && swSrc.includes('./data.js'));
  check('PWA: sw.js never caches playlists/streams (same-origin GETs only)',
    swSrc.includes('url.origin !== self.location.origin') && swSrc.includes("method !== 'GET'"));
  check('PWA: sw.js skips analytics', swSrc.includes('/event'));
}

// --- Default language + app fonts ---
{
  const stylesSrc = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  check('fonts: @font-face SiteBody (body text) from the Worker',
    stylesSrc.includes("font-family: 'SiteBody'") && stylesSrc.includes('/fonts/body-vf.woff2'));
  check('fonts: @font-face SiteHeadings (headings) from the Worker',
    stylesSrc.includes("font-family: 'SiteHeadings'") && stylesSrc.includes('/fonts/headings-vf.woff2'));
  check('fonts: no real font names in the app CSS',
    !stylesSrc.includes('IranSans') && !stylesSrc.includes('Anjoman') && !stylesSrc.includes('IRANSans'));
  check('fonts: body text uses SiteBody first',
    /body\s*\{[^}]*font-family:\s*'SiteBody'/.test(stylesSrc));
  check('fonts: brand title uses SiteHeadings',
    /\.brand-title\s*\{[^}]*'SiteHeadings'/.test(stylesSrc));
  check('fonts: now-playing + list names use SiteHeadings',
    /\.np-name\s*\{[^}]*'SiteHeadings'/.test(stylesSrc) && /\.item-name\s*\{[^}]*'SiteHeadings'/.test(stylesSrc));
  const detectFn = appSrc.slice(appSrc.indexOf('function detectLang()'), appSrc.indexOf('function detectLang()') + 600);
  check('lang: default is Persian (no device-language detection)',
    detectFn.includes("return 'fa'") && !detectFn.includes('navigator.language'));
  check('lang: a saved language choice is still respected',
    detectFn.includes('localStorage.getItem(LANG_KEY)'));
}

// --- Brand name: ماهواره آنلاین ---
{
  const manifest = JSON.parse(readFileSync(join(STATIC, 'manifest.webmanifest'), 'utf-8'));
  check('brand: manifest name is ماهواره آنلاین', manifest.name === 'ماهواره آنلاین');
  check('brand: manifest short_name is ماهواره آنلاین', manifest.short_name === 'ماهواره آنلاین');
  check('brand: fa brandTitle is ماهواره آنلاین', appSrc.includes("brandTitle: 'ماهواره آنلاین'"));
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('brand: no ماهواره زنده left in the app shell',
    !indexHtml.includes('ماهواره زنده') && !manifest.name.includes('ماهواره زنده')
    && !appSrc.includes("brandTitle: 'ماهواره زنده'"));
}

// --- Install deep-link (?install=android | ?install=ios) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('install: app has the install modal', indexHtml.includes('id="installModal"') && indexHtml.includes('id="installModalTitle"') && indexHtml.includes('id="installModalSteps"') && indexHtml.includes('id="installModalClose"'));
  check('install: app reads the install param', appSrc.includes("new URLSearchParams(location.search).get('install')"));
  check('install: app captures beforeinstallprompt', appSrc.includes("addEventListener('beforeinstallprompt'"));
  check('install: app cleans the install param from the URL', appSrc.includes("history.replaceState(null, '', location.pathname)"));
  check('install: iOS guide keys in all 5 languages',
    (appSrc.match(/installIosTitle:/g) || []).length === 5
    && (appSrc.match(/installIosStep1:/g) || []).length === 5
    && (appSrc.match(/installAndroidHint:/g) || []).length === 5);
  check('install: Android fallback hint + close key', appSrc.includes('installAndroidHint') && appSrc.includes('installClose'));
  const stylesSrc = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  check('install: modal styles exist', stylesSrc.includes('.install-modal') && stylesSrc.includes('.install-modal-card'));
  for (const [page, android, ios] of [
    ['index.html', 'نصب روی اندروید', 'نصب روی iOS'],
    ['en/index.html', 'Install on Android', 'Install on iOS'],
  ]) {
    const landing = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`install: landing ${page} links to /app/?install=android`, landing.includes('/app/?install=android'));
    check(`install: landing ${page} links to /app/?install=ios`, landing.includes('/app/?install=ios'));
    check(`install: landing ${page} has the Android + iOS icons`, landing.includes('fill-rule="evenodd"') && landing.includes('M12.152 6.896'));
    check(`install: landing ${page} has no leftover landing-page hint`, !landing.includes('id="iosHint"') && !landing.includes('id="installAndroid"'));
  }
}

// --- sdm.telewebion.com IRIB alternates (unverified, phone test needed) ---
{
  const sdm = D.EXTRA_FAS.filter((r) => r.url.includes('sdm.telewebion.com'));
  check('sdm: 8 alternates', sdm.length === 8);
  check('sdm: all 8 expected channels',
    ['شبکه 1 (جایگزین)', 'شبکه 2 (جایگزین)', 'شبکه 3 (تلوبیون)', 'شبکه 4 (جایگزین)', 'شبکه تهران (جایگزین)', 'نسیم (جایگزین)', 'خبر (جایگزین)', 'ورزش (تلوبیون)']
      .every((n) => sdm.some((r) => r.name === n)));
  check('sdm: all URLs follow the live/{slug}/{slug}-720p pattern',
    sdm.every((r) => /^https:\/\/sdm\.telewebion\.com\/live\/[a-z0-9]+\/[a-z0-9]+-720p\/index\.m3u8$/.test(r.url)));
  check('sdm: no duplicate name with the adabmedia alternates',
    !sdm.some((r) => r.name === 'شبکه 3 (جایگزین)' || r.name === 'ورزش (جایگزین)'));
  check('sdm: all have a Telewebion logo', sdm.every((r) => r.logo && r.logo.includes('static.telewebion.ir')));
}

// --- Playback-failure hint: try once with the VPN on ---
{
  check('vpn: fa playFail tells the user to try with VPN on',
    appSrc.includes('یه بار با فیلترشکن روشن امتحان کن'));
  check('vpn: fa playFailShort tells the user to try with VPN on',
    appSrc.includes("playFailShort: 'پخش نشد — یه بار با فیلترشکن روشن امتحان کن.'"));
  check('vpn: all 5 languages mention VPN in the play-fail text',
    (appSrc.match(/VPN/g) || []).length >= 10);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
