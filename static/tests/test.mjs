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
const D = new Function(dataSrc + '; return {FEEDS,EXTRA_FAS,PLAYABLE_FAS,PERSIANA_DEAD,DEAD_URLS,NO_CORS_HOSTS,isUnplayableUrl,isNoCorsUrl,parseM3u,buildFeedRows,fetchableFeeds,parseNameQuality,qualityBadgeLabel,channelQuality,setQualityMap,displayChannelName,ADULT_BY_FEED,ADULT_URLS,isAdultChannel,adultTailCount,orderAdultNearEnd};')();

// --- data integrity ---
check('FEEDS: 195 feeds', Object.keys(D.FEEDS).length === 195, String(Object.keys(D.FEEDS).length));
check('fetchableFeeds: 194 (other dropped)', D.fetchableFeeds().length === 194);
check('EXTRA_FAS: 108 rows', D.EXTRA_FAS.length === 108);
check('PLAYABLE_FAS: 142 urls', D.PLAYABLE_FAS.size === 142);
check('PERSIANA_DEAD: 19 urls', D.PERSIANA_DEAD.size === 19);

// --- DarkNama (FaTv) channels — a source of the Iran feed, NOT a
// separate feed (Reza, 2026-12-02) ---
check('fas has darknama source', D.FEEDS.fas.sources.some((s) => s.key === 'darknama' && s.url === 'https://mahvareh-online.github.io/app/darknama.m3u'));
check('fas has darknama-alt source', D.FEEDS.fas.sources.some((s) => s.key === 'darknama-alt' && s.url === 'https://mahvareh-online.github.io/app/darknama-alt.m3u'));
check('no separate darknama feed', !D.FEEDS.darknama);
const darknamaM3u = readFileSync(join(STATIC, 'darknama.m3u'), 'utf-8');
const darknamaRows = D.parseM3u(darknamaM3u);
check('darknama.m3u parses to 49 channels (tr/ar moved out)', darknamaRows.length === 49, String(darknamaRows.length));
check('darknama.m3u all https', darknamaRows.every((r) => r.url.startsWith('https://')));
check('darknama.m3u no dup urls', new Set(darknamaRows.map((r) => r.url)).size === 49);
check('darknama.m3u no Turkish/Arabic groups left', darknamaRows.every((r) => r.group !== 'ترکی' && r.group !== 'عربی'));
// DarkNama alternate servers (FaTv sources[]) — verified live
// 2026-12-08: 39 rows in the Iran feed + TRT 1's alternate in the
// Turkey feed. Every row carries the FaTv channel_image as its logo.
const darknamaAltM3u = readFileSync(join(STATIC, 'darknama-alt.m3u'), 'utf-8');
const darknamaAltRows = D.parseM3u(darknamaAltM3u);
check('darknama-alt.m3u parses to 179 channels', darknamaAltRows.length === 179, String(darknamaAltRows.length));
check('darknama-alt.m3u all https', darknamaAltRows.every((r) => r.url.startsWith('https://')));
check('darknama-alt.m3u no dup urls', new Set(darknamaAltRows.map((r) => r.url)).size === 179);
// 71 alternate servers added 2026-12-11 (Reza approved): 70 Telewebion
// Aburayhan «(جایگزین)» rows (playlist + segment verified; iOS-only,
// CORS restricted to telewebion.ir) + VOA Persian alternate
// (voaphls.wns.live, CORS *). «(جایگزین ۲)» where an sdm/adabmedia
// alternate already holds the «(جایگزین)» name. Persiana Sports
// alternates were all dead on probe — none added.
check('darknama-alt.m3u 71 alternate-server rows', darknamaAltRows.slice(54, 125).length === 71
  && darknamaAltRows.slice(54, 125).every((r) => /\(جایگزین( ۲)?\)$/.test(r.name)));
check('darknama-alt.m3u Telewebion alternates on aburayhan hosts',
  darknamaAltRows.slice(54, 124).every((r) => /^https:\/\/live-aburayhan11\d\d\.telewebion\.ir\//.test(r.url)));
check('darknama-alt.m3u VOA alternate present (CORS *)',
  darknamaAltRows.some((r) => r.name === 'صدای آمریکا (جایگزین)' && r.url === 'https://voaphls.wns.live/hls/stream.m3u8'));
check('darknama-alt.m3u no new Persiana Sports alternate (all dead on probe)',
  darknamaAltRows.slice(54, 125).every((r) => !/پرشیانا اسپورت/.test(r.name)));
// First 40 rows are the FaTv alternates (FaTv logo each). The 14 rows
// added 2026-12-11 (deep Persian search) carry source logos where the
// source had one; کارون / شبکه مکران / شبکه یک پلاس have none (red tile).
check('darknama-alt.m3u FaTv rows have FaTv logos', darknamaAltRows.slice(0, 40).every((r) => r.logo && r.logo.includes('DarkNamaTv/FaTv')));
check('darknama-alt.m3u deep-search rows present', ['سیمای آزادی','ایران پرس','ایرنا','شبکه هادی','FX TV','Arvan TV','کارون','شبکه مکران','شبکه یک پلاس','Kayhan TV','1 TV Afghanistan'].every((n) => darknamaAltRows.some((r) => r.name === n)));
check('darknama-alt.m3u Afghan rows grouped افغانستان', darknamaAltRows.filter((r) => r.group === 'افغانستان').length === 6);
check('darknama-alt.m3u no Turkish group (TRT 1 went to tr)', darknamaAltRows.every((r) => r.group !== 'ترکی'));
// GEM Series re-added 2026-12-08 at Reza's request with the one working
// FaTv server (cp12 "سرور مناسب ایران ۱", iOS-only, no CORS) after the
// 2026-11-27 removal. The other 7 FaTv GEM Series servers are dead.
check('darknama-alt.m3u has GEM Series (cp12 Iran server)',
  darknamaAltRows.some((r) => r.name.includes('جم سریس') && r.url === 'https://cp12.adabmedia.com/hls/live1/stream.m3u8'));
const darknamaTrM3u = readFileSync(join(STATIC, 'darknama-tr.m3u'), 'utf-8');
const darknamaTrRows = D.parseM3u(darknamaTrM3u);
check('darknama-tr.m3u parses to 25 channels (TRT 1 alternate added)', darknamaTrRows.length === 25, String(darknamaTrRows.length));
check('darknama-tr.m3u all Turkish group', darknamaTrRows.every((r) => r.group === 'ترکی'));
const darknamaArM3u = readFileSync(join(STATIC, 'darknama-ar.m3u'), 'utf-8');
const darknamaArRows = D.parseM3u(darknamaArM3u);
check('darknama-ar.m3u parses to 15 channels', darknamaArRows.length === 15, String(darknamaArRows.length));
check('tr feed has darknama-tr source', D.FEEDS.tr.sources.some((s) => s.key === 'darknama-tr' && s.url === 'https://mahvareh-online.github.io/app/darknama-tr.m3u'));
check('sa feed has darknama-ar source', D.FEEDS.sa.sources.some((s) => s.key === 'darknama-ar' && s.url === 'https://mahvareh-online.github.io/app/darknama-ar.m3u'));
check('NO_CORS_HOSTS: 27 entries', D.NO_CORS_HOSTS.length === 27, String(D.NO_CORS_HOSTS.length));
check('isNoCorsUrl: aburayhan telewebion (CORS restricted)', D.isNoCorsUrl('https://live-aburayhan1108.telewebion.ir/ek/karoon/live/576p/index.m3u8') === true);
check('isNoCorsUrl: aburayhan1113 telewebion (alternate rows)', D.isNoCorsUrl('https://live-aburayhan1113.telewebion.ir/ek/esfahan/live/576p/index.m3u8') === true);
check('isNoCorsUrl: voaphls.wns.live not flagged (CORS *)', D.isNoCorsUrl('https://voaphls.wns.live/hls/stream.m3u8') === false);
check('isNoCorsUrl: ncdn telewebion not flagged (parent not listed)', D.isNoCorsUrl('https://ncdn.telewebion.ir/x/live/playlist.m3u8') === false);
check('isNoCorsUrl: cp12 adabmedia (no CORS)', D.isNoCorsUrl('https://cp12.adabmedia.com/hls/funplus/stream.m3u8') === true);
check('isNoCorsUrl: cp11 adabmedia (has CORS) not flagged', D.isNoCorsUrl('https://cp11.adabmedia.com/hls2/sport.m3u8') === false);
check('isNoCorsUrl: piraxy tamashaland (alt, no CORS)', D.isNoCorsUrl('https://piraxy.tamashaland.com/cors?url=https://x.wns.live/hls/stream.m3u8') === true);
check('isNoCorsUrl: live.playstop.me (alt, CORS since 2026-12-14 probe)', D.isNoCorsUrl('https://live.playstop.me/LS-63503-4/index.m3u8') === false);
check('isNoCorsUrl: Iran International main (cloudfront, CORS * master+variant+segment 2026-12-14)', D.isNoCorsUrl('https://d234zyvf3b6a4t.cloudfront.net/out/v1/abe3211a88b84dafa7a48b8fb2678895/index.m3u8') === false);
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
  // Upstream drift 2026-12-12: iptv-org fas.m3u grew (283 -> 296
  // two-source rows, abntv 17 -> 20, us 1387 -> 1405); the full
  // merged fas feed still totals 470 (new rows dedupe/filter out).
  check('fas feed: 296 rows (matches server)', fas.length === 296, String(fas.length));
  check('fas: has شبکه 3 (جایگزین)', fas.some((r) => r.name.includes('شبکه 3 (جایگزین)')));
  check('fas: has جم اسپورت', fas.some((r) => r.name === 'جم اسپورت'));
  check('fas: has بی‌بی‌سی فارسی (HD marker stripped to badge height)',
    fas.some((r) => r.name === 'بی‌بی‌سی فارسی' && r.qualityHeight === 720));
  check('fas: has ورزش (جایگزین)', fas.some((r) => r.name.includes('ورزش (جایگزین)')));
  check('fas: no .mpd rows', !fas.some((r) => r.url.includes('.mpd')));
  check('fas: no onetv.app rows', !fas.some((r) => r.url.includes('onetv.app')));
  check('fas: no duplicate urls', fas.length === new Set(fas.map((r) => r.url)).size);
  check('fas: all https', fas.every((r) => r.tier === 'https'));
  check('fas: 19 no-CORS rows (subset; Iran Intl cloudfront gained CORS 2026-12-14)', fas.filter((r) => D.isNoCorsUrl(r.url)).length === 19,
    String(fas.filter((r) => D.isNoCorsUrl(r.url)).length));

  const us = D.buildFeedRows('us', { us: usText });
  const usHttps = us.filter((r) => r.tier === 'https');
  check('us feed: 1405 https rows (server: ~1400)', usHttps.length === 1405, String(usHttps.length));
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
// The app reports exactly ONE event — 'app_open', once per tab.
// That is the only stat the app collects: how many users it has.
check('app.js: exactly one /event beacon to the Worker',
  (appSrc.match(/fetch\('https:\/\/mahvareh-online\.reza-shakeri\.workers\.dev\/event'/g) || []).length === 1);
check('app.js: no relative /event beacon (stats must work from Pages too)',
  !appSrc.includes("fetch('/event'"));
check('app.js: sendEvent allowlist app_open + sponsor events',
  appSrc.includes("new Set(['app_open', 'sponsor_impression', 'sponsor_click'])"));
check('app.js: no other event is sent',
  !appSrc.includes("sendEvent('play'") && !appSrc.includes("sendEvent('feed_open'")
  && !appSrc.includes("sendEvent('search'") && !appSrc.includes("sendEvent('favorite_")
  && !appSrc.includes("sendEvent('report'") && !appSrc.includes("sendEvent('play_failed'"));
check('app.js: user id is persistent per browser (localStorage, not sessionStorage)',
  appSrc.includes('msat_user') && appSrc.includes('localStorage')
  && !appSrc.includes('msat_session')
  && (appSrc.match(/sessionStorage\./g) || []).length === (appSrc.match(/sessionStorage\.(get|set)Item\('msat_adult_ok'/g) || []).length);
{
  const fnBody = appSrc.slice(appSrc.indexOf('function sendEvent'), appSrc.indexOf('function sendEvent') + 900);
  check('app.js: sendEvent payload has no query text', !fnBody.includes('query'));
  check('app.js: sendEvent payload has no initData', !fnBody.includes('initData'));
  check('app.js: sendEvent payload has no IP/UA', !fnBody.includes('CF-Connecting-IP') && !fnBody.includes('User-Agent'));
  check('app.js: sendEvent sends only event/session',
    fnBody.includes('event: name') && fnBody.includes('session: sessionId')
    && !fnBody.includes('body.feed') && !fnBody.includes('body.channel_id'));
}
check('app.js: app_open wired once in init', (appSrc.match(/sendEvent\('app_open'\)/g) || []).length === 1);

// --- analytics: Worker (import the real worker.js) ---
import { pathToFileURL } from 'node:url';
const worker = await import(pathToFileURL(join(ROOT, 'worker-proxy', 'worker.js')).href);
const validate = worker.validateEventPayload;
const base = { event: 'app_open', session: 's-1' };
check('validate: valid app_open payload', validate(base) === null);
check('validate: only app_open allowed',
  validate({ event: 'app_open', session: 's' }) === null);
check('validate: other events rejected',
  ['feed_open', 'play', 'search', 'favorite_add', 'favorite_remove', 'report', 'play_failed', 'vpn']
    .every((e) => validate({ event: e, session: 's' }) !== null));
check('validate: missing session rejected', validate({ event: 'app_open' }) !== null);
check('validate: empty session rejected', validate({ event: 'app_open', session: '' }) !== null);
check('validate: session >64 rejected', validate({ event: 'app_open', session: 'x'.repeat(65) }) !== null);
check('validate: session 64 ok', validate({ event: 'app_open', session: 'x'.repeat(64) }) === null);
check('validate: feed field rejected', validate({ ...base, feed: 'fas' }) !== null);
check('validate: channel_id field rejected', validate({ ...base, channel_id: 'fas|https://x.example.com/a.m3u8' }) !== null);
check('validate: unknown field rejected', validate({ ...base, query: 'جم' }) !== null);
check('validate: array rejected', validate([1, 2]) !== null);
check('validate: null rejected', validate(null) !== null);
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
  const req = new Request('https://mahvareh-online.reza-shakeri.workers.dev/event', {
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
  check('data point: index is event', JSON.stringify(dp.indexes) === JSON.stringify(['app_open']));
  check('data point: blobs [session, empty, empty, country]',
    JSON.stringify(dp.blobs) === JSON.stringify(['s-1', '', '', reqCfCountry()]));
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
  res = await postEvent({ event: 'play', session: 's' }, envWithBinding);
  check('POST /event play rejected -> 400', res.status === 400, String(res.status));
  res = await postEvent({ ...base, session: 'x'.repeat(2000) }, envWithBinding);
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
    new Request('https://mahvareh-online.reza-shakeri.workers.dev/event', {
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
// The app collects exactly ONE stat (total users), so there is
// exactly ONE query: all-time distinct app_open sessions.
check('STATS_QUERIES: only the totalUsers query exists',
  Object.keys(worker.STATS_QUERIES).length === 1
  && typeof worker.STATS_QUERIES.totalUsers === 'string');
check('STATS_QUERIES.totalUsers: dataset, all-time (no 7-day window)',
  worker.STATS_QUERIES.totalUsers.includes('satellite_tv_events')
  && !worker.STATS_QUERIES.totalUsers.includes("INTERVAL '7' DAY"));
check('STATS_QUERIES.totalUsers: distinct sessions',
  worker.STATS_QUERIES.totalUsers.includes('count(DISTINCT blob1)'));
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
      worker.STATS_QUERIES.totalUsers,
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
    new Request('https://mahvareh-online.reza-shakeri.workers.dev/stats', { method: 'GET' }),
    { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' }, // no AE_READ_TOKEN
  );
  const text = await res.text();
  check('GET /stats (public page removed) -> 200 private notice',
    res.status === 200 && text.includes('آمار این سرویس عمومی نیست'), String(res.status));
}
{
  const res = await worker.default.fetch(
    new Request('https://mahvareh-online.reza-shakeri.workers.dev/stats.json', { method: 'GET' }),
    { ACCOUNT_ID: 'f25a0c789fab71c00b1a76ac5aad3b1e' }, // no AE_READ_TOKEN
  );
  const body = await res.json();
  check('GET /stats.json without token -> 503 stats_not_configured',
    res.status === 503 && body.error === 'stats_not_configured', String(res.status));
}
{
  // The ONE stat: total users = app users (all-time distinct
  // sessions) + bot users (registered Telegram users, snapshot).
  const data = worker.buildStatsJson({
    totalUsers: [[4200]],
  }, '2026-12-02 12:00:00 UTC');
  check('buildStatsJson: shape', data.updatedAt === '2026-12-02 12:00:00 UTC'
    && typeof data.appUsers === 'number' && typeof data.botUsers === 'number'
    && typeof data.totalUsers === 'number');
  check('buildStatsJson: appUsers (all-time distinct sessions)', data.appUsers === 4200);
  check('buildStatsJson: botUsers from snapshot', data.botUsers === worker.BOT_STATS_SNAPSHOT.usersTotal);
  check('buildStatsJson: totalUsers is the sum', data.totalUsers === data.appUsers + data.botUsers);
  check('buildStatsJson: no other stats returned',
    Object.keys(data).sort().join(',') === 'appUsers,botUsers,totalUsers,updatedAt');
  const empty = worker.buildStatsJson({ totalUsers: [] }, 'x');
  check('buildStatsJson: empty data -> zeros',
    empty.appUsers === 0 && empty.totalUsers === empty.botUsers);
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

// --- Brand name: in-app localized (fa ماهواره آنلاین), launcher Mahvareh Online ---
{
  const manifest = JSON.parse(readFileSync(join(STATIC, 'manifest.webmanifest'), 'utf-8'));
  check('brand: manifest name is Mahvareh Online', manifest.name === 'Mahvareh Online');
  check('brand: manifest short_name is Mahvareh Online', manifest.short_name === 'Mahvareh Online');
  check('brand: fa brandTitle is ماهواره آنلاین', appSrc.includes("brandTitle: 'ماهواره آنلاین'"));
  check('brand: en brandTitle is Mahvareh Online', (appSrc.match(/brandTitle: 'Mahvareh Online'/g) || []).length === 1);
  check('brand: apple home-screen title is Mahvareh Online (launcher name)',
    readFileSync(join(STATIC, 'index.html'), 'utf-8').includes('apple-mobile-web-app-title" content="Mahvareh Online"'));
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
  for (const page of ['index.html', 'en/index.html']) {
    const landing = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    // approved 2026-12-15 redesign: Android = direct APK, iOS = install link
    check(`install: landing ${page} links to the Android APK`, landing.includes('releases/latest/download/mahvareh-online.apk'));
    check(`install: landing ${page} links to /app/?install=ios`, landing.includes('/app/?install=ios'));
    check(`install: landing ${page} has no leftover landing-page hint`, !landing.includes('id="iosHint"') && !landing.includes('id="installAndroid"'));
  }
}

// --- landing in 5 languages (fa/en/ar/zh/ru) ---
{
  const pages = [['index.html', 'fa'], ['en/index.html', 'en'], ['ar/index.html', 'ar'], ['zh/index.html', 'zh'], ['ru/index.html', 'ru']];
  for (const [page, code] of pages) {
    const html = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`landing ${code}: html lang`, html.includes(`<html lang="${code}"`));
    check(`landing ${code}: hreflang alternates + x-default`,
      ['fa', 'en', 'ar', 'zh', 'ru', 'x-default'].every((c) => html.includes(`hreflang="${c}"`)));
    // dropdown switcher (Reza 2026-12-15: «منو کشویی باشه نه اینجوری کنار هم»)
    check(`landing ${code}: language dropdown (button + menu, current checked)`,
      html.includes('class="lang-switch"') && html.includes('class="lang-btn"')
      && html.includes('aria-expanded="false"') && html.includes('class="lang-menu"')
      && html.includes('aria-current="true"'));
    check(`landing ${code}: dropdown links all 5 languages, no pill row`,
      ['https://mahvareh-online.github.io/"', '/en/"', '/ar/"', '/zh/"', '/ru/"'].every((u) => html.includes(`href="https://mahvareh-online.github.io${u === 'https://mahvareh-online.github.io/"' ? '/"' : u}`))
      && !html.includes('.lang-switch{order:3;flex-basis:100%')
      && !html.includes('.lang-switch a:not([aria-current]){display:none}'));
    check(`landing ${code}: 500+ Persian channels stat`, html.includes('۵۰۰') || html.includes('500+'));
    // header (Reza 2026-12-15: balanced size — between zoomed-out and
    // zoomed-in; brand name visible on mobile too, in headings font;
    // header CTA is text «تماشای آنلاین», no play icon; ~14px mobile buttons).
    check(`landing ${code}: header balanced + brand headings font + text CTA`,
      html.includes('<span class="brand-name">')
      && html.includes(".brand{display:flex;align-items:center;gap:10px;min-width:0;flex:0 1 auto;overflow:hidden;font-family:'SiteHeadings'")
      && !html.includes('.brand-name{display:none}')
      && html.includes('.nav-cta{height:38px;min-height:38px;padding:0 12px;font-size:13.5px}')
      && html.includes('height:42px;padding:0 18px')
      && html.includes('class="cta-label"')
      && !html.includes('cta-play')
      && html.includes('.lang-btn{height:38px;min-height:38px;padding:0 9px;font-size:0;gap:4px}')
      // Reza 2026-12-15: logo + brand text a bit bigger
      && html.includes('font-size:21px;text-decoration:none}')
      && html.includes('.brand img{width:42px;height:42px')
      && html.includes('.brand{gap:8px;font-size:18px}.brand img{width:38px;height:38px')
      && html.includes('.brand{gap:5px;font-size:16px}.brand img{width:38px;height:38px}'));
    check(`landing ${code}: buttons (app/apk/tv)`,
      html.includes('https://mahvareh-online.github.io/app/')
      && html.includes('releases/latest/download/mahvareh-online.apk')
      && html.includes('https://mahvareh-online.github.io/tv/'));
  }
  const ar = readFileSync(join(ROOT, 'docs', 'ar/index.html'), 'utf-8');
  check('landing ar: RTL', ar.includes('<html lang="ar" dir="rtl">'));
  // approved 2026-12-15 taste-skill redesign: phone mock, no 3D globe
  for (const [page] of pages) {
    const html = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`landing ${page}: redesign (phone mock, no hero-3d)`,
      html.includes('class="phone"') && !html.includes('hero-3d'));
  }
  // approved 2026-12-15 preview2 (frontend-design/guidelines/sleek): orbit rings,
  // channel ticker, skip link, theme-color — all 5 languages
  for (const [page] of pages) {
    const html = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`landing ${page}: preview2 (ticker + skip + orbit + theme)`,
      html.includes('class="ticker"') && html.includes('class="skip" href="#main"')
      && html.includes('<main id="main">') && html.includes('.hero::after')
      && html.includes('name="theme-color"') && html.includes('width="42" height="42"'));
  }
  // 2026-12-15 Reza: ticker shows channel logos, not names (16 logos x2 loop)
  for (const [page] of pages) {
    const html = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    const ticker = html.match(/<div class="ticker"[\s\S]*?<\/div><\/div>/)?.[0] || '';
    check(`landing ${page}: ticker logos (32 imgs, lazy, onerror-hide)`,
      (ticker.match(/<img /g) || []).length === 32
      && ticker.includes('loading="lazy"') && ticker.includes('onerror=')
      && ticker.includes('class="logo light"'));
  }
  // 2026-12-15 Reza: counter effect + live «نصب فعال» from Worker stats.json
  for (const [page] of pages) {
    const html = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`landing ${page}: installs stat + counter (live fetch, fallback, IO, reduced-motion)`,
      html.includes('class="stat installs"')
      && html.includes('data-installs')
      && (html.match(/data-count=/g) || []).length === 5
      && html.includes("fetch('https://mahvareh-online.reza-shakeri.workers.dev/stats.json')")
      && html.includes('totalUsers')
      && html.includes('IntersectionObserver')
      && html.includes('prefers-reduced-motion: reduce')
      && html.includes('tabular-nums')
      && html.includes('grid-template-columns:repeat(5,1fr)'));
  }
  // 2026-12-15 Reza: donation wallets + Iranian card, collapsible, copy buttons
  // (9 rows: TON, grouped EVM, Solana, BTC, LTC, BCH, DOGE, Tron, card)
  for (const [page] of pages) {
    const html = readFileSync(join(ROOT, 'docs', page), 'utf-8');
    check(`landing ${page}: donate section (9 copy rows, details, EVM grouped)`,
      html.includes('<section class="donate" id="donate">')
      && (html.match(/class="dcopy"/g) || []).length === 9
      && (html.match(/data-copy="/g) || []).length === 9
      && html.includes('Ethereum · BNB Chain')
      && html.includes('Avalanche')
      && html.includes("querySelectorAll('.dcopy')")
      && html.indexOf('class="donate"') < html.indexOf('<section class="closing">'));
  }
  const sitemap = readFileSync(join(ROOT, 'docs', 'sitemap.xml'), 'utf-8');
  check('sitemap: all 5 landing URLs + hreflang',
    ['https://mahvareh-online.github.io/', '/en/', '/ar/', '/zh/', '/ru/'].every((u) => sitemap.includes(u))
    && sitemap.includes('xhtml:link'));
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


// --- 2026-12-11 features: EPG, continue watching, audio-only, PiP,
// sleep timer, wake lock, share deep link, radio ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const tvSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvHtml = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  // Radio feed + playlist
  check('radio: feed wired to Pages radio.m3u', D.FEEDS.radio && D.FEEDS.radio.url === 'https://mahvareh-online.github.io/app/radio.m3u');
  const radioRows = D.parseM3u(readFileSync(join(STATIC, 'radio.m3u'), 'utf-8'));
  check('radio: 60 stations', radioRows.length === 60, String(radioRows.length));
  check('radio: all https', radioRows.every((r) => r.url.startsWith('https://')));
  check('radio: IRIB stations present', ['رادیو ایران', 'رادیو جوان', 'رادیو پیام'].every((n) => radioRows.some((r) => r.name === n)));
  check('radio: no-CORS path entry flags IRIB radio only',
    D.isNoCorsUrl('https://ncdn.telewebion.ir/radioiran/live/playlist.m3u8')
    && !D.isNoCorsUrl('https://ncdn.telewebion.ir/tv3/live/playlist.m3u8'));
  check('radio: label in all 5 languages (phone+tv)',
    (appSrc.match(/radioLabel:/g) || []).length === 5 && (tvSrc.match(/radioLabel:/g) || []).length === 5);
  // EPG
  check('epg: two lazy XMLTV sources, no stale final.xml',
    appSrc.includes('sepehr-irib-epg/main/sepehr.xml')
    && appSrc.includes('persiana-tv-epg/main/persiana.xml')
    && !appSrc.includes('persiana-tv-epg/main/final'));
  check('epg: placeholder titles filtered', appSrc.includes('میان برنامه') && appSrc.includes('isPlaceholderTitle'));
  check('epg: now/next hooks in phone+tv shells',
    indexHtml.includes('id="npEpg"') && tvHtml.includes('id="npEpg"')
    && appSrc.includes('fillEpgLines') && tvSrc.includes('fillEpgLines'));
  check('epg: strings in all 5 languages (phone+tv)',
    (appSrc.match(/epgNow:/g) || []).length === 5 && (tvSrc.match(/epgNow:/g) || []).length === 5);
  // Continue watching
  check('history: shared localStorage key phone+tv',
    appSrc.includes("HIST_KEY = 'msat_history_v1'") && tvSrc.includes("HIST_KEY = 'msat_history_v1'"));
  check('history: phone row + tv chip', indexHtml.includes('id="continueRow"') && tvSrc.includes("'recent'"));
  // Audio-only / PiP / sleep / wake lock / share (phone)
  check('audio-only: overlay + rendition parsing',
    indexHtml.includes('id="audioOverlay"') && appSrc.includes('parseAudioRenditions') && appSrc.includes('setAudioOnly'));
  check('pip: standard + iOS presentation mode, hidden when unsupported',
    appSrc.includes('requestPictureInPicture') && appSrc.includes('webkitSetPresentationMode') && appSrc.includes('PIP_SUPPORTED'));
  check('sleep: steps + remaining label (phone+tv)',
    appSrc.includes('SLEEP_STEPS = [0, 15, 30, 60, 90]') && tvSrc.includes('SLEEP_STEPS = [0, 15, 30, 60, 90]'));
  check('wake lock: acquire/release/visibility (phone+tv)',
    appSrc.includes("navigator.wakeLock.request('screen')") && tvSrc.includes("navigator.wakeLock.request('screen')"));
  check('share: deep link encode/decode + web share + clipboard fallback',
    appSrc.includes('encodeChannelLink') && appSrc.includes('decodeChannelLink')
    && appSrc.includes('navigator.share') && appSrc.includes('navigator.clipboard.writeText')
    && appSrc.includes("get('ch')"));
  check('features: new strings in all 5 languages',
    ['continueTitle', 'audioOnly', 'pipLabel', 'sleepLabel', 'shareLabel'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  const swSrc = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  check('PWA: sw cache bumped to mahvareh-v64-fullscreen-tv-subtitles', swSrc.includes("CACHE = 'mahvareh-v64-fullscreen-tv-subtitles'"));
  // Desktop fullscreen (2026-12-31 report: icon dead on computer):
  // real fullscreen targets the player box so the exit button +
  // subtitle overlay stay inside it, each attempt is timeout-raced
  // (embedders that never settle the promise fall through to the
  // pseudo fallback), webkit-prefixed APIs are covered, and the
  // pseudo fallback lifts .player above the pinned desktop search.
  check('fullscreen: player box first, then video, then iOS native',
    appSrc.includes('requestFsOn(videoWrap)')
    && appSrc.indexOf('requestFsOn(videoWrap)') < appSrc.indexOf('requestFsOn(video)')
    && appSrc.includes('video.webkitEnterFullscreen'));
  check('fullscreen: attempts timeout-raced, webkit prefixes covered',
    appSrc.includes('Promise.race') && appSrc.includes('webkitRequestFullscreen')
    && appSrc.includes('webkitFullscreenElement') && appSrc.includes('webkitfullscreenchange'));
  const stylesFs62 = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  check('fullscreen: :fullscreen letterbox + pseudo lifts player over search',
    stylesFs62.includes('.video-wrap:fullscreen video')
    && stylesFs62.includes('.video-wrap:-webkit-full-screen video')
    && stylesFs62.includes('.player.fs-on { z-index: 9999; }')
    && appSrc.includes("playerBox.classList.add('fs-on')"));
  // Fullscreen captions (2026-12-31, @BehzadSavari: subtitles not
  // displayed in fullscreen): with captions loading/on, video-only
  // and iOS-native fullscreen (overlay outside the element) are
  // never used — player-box real fullscreen or CSS pseudo only;
  // a native-controls video fullscreen is swapped to pseudo with
  // an honest hint; overlay lifted above controls in :fullscreen.
  check('fullscreen captions: video-only/native skipped while captions on',
    appSrc.includes('function subtitlesActiveForFs()')
    && appSrc.indexOf('if (subtitlesActiveForFs()) return false;')
      < appSrc.indexOf('requestFsOn(video)')
    && (appSrc.match(/fsSubtitleHint:/g) || []).length === 5);
  check('fullscreen captions: native video FS swapped to pseudo + hint',
    appSrc.includes('fsElement() === video && subtitlesActiveForFs()')
    && appSrc.includes('webkitbeginfullscreen')
    && appSrc.includes('webkitendfullscreen')
    && appSrc.includes('showFsSubtitleHint()'));
  check('fullscreen captions: overlay above controls in :fullscreen/pseudo',
    stylesFs62.includes('.video-wrap:fullscreen .subtitle-overlay')
    && stylesFs62.includes('.video-wrap:-webkit-full-screen .subtitle-overlay')
    && stylesFs62.includes('.video-wrap.fs-fallback .subtitle-overlay'));
  // Desktop search (2026-12-31): wide screens get a two-column
  // layout with the search+chips pinned atop the list column, so
  // search can never scroll under the sticky player / below the
  // fold; the sidebar wrapper is a plain block on mobile.
  const stylesCss61 = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  check('desktop: sidebar wraps continue+controls+list',
    readFileSync(join(STATIC, 'index.html'), 'utf-8').includes('<div class="side">')
    && readFileSync(join(STATIC, 'index.html'), 'utf-8').indexOf('class="side"') < readFileSync(join(STATIC, 'index.html'), 'utf-8').indexOf('id="search"'));
  check('desktop: >=900px two-column layout, search pinned sticky',
    stylesCss61.includes('@media (min-width: 900px)')
    && stylesCss61.includes('grid-template-areas: "top top" "player side"')
    && /\.controls \{[^}]*position: sticky/.test(stylesCss61.slice(stylesCss61.indexOf('@media (min-width: 900px)'))));
  check('desktop: search has magnifier icon + UI-side placeholder',
    stylesCss61.includes('background-image: url("data:image/svg+xml')
    && stylesCss61.includes('#search::placeholder'));
  // Asset version tokens must match the SW cache version, so a fresh
  // index.html never loads stale cached app.js/styles.css (dead gear
  // button, 2026-12-14). Bump both together on every release.
  const swVer = (swSrc.match(/CACHE = 'mahvareh-v(\d+)-/) || [])[1];
  const idxHtml34 = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('PWA: asset ?v= tokens match sw cache version',
    !!swVer && ['app.js', 'styles.css', 'data.js'].every((f) => idxHtml34.includes(f + '?v=' + swVer))
    && appSrc.includes('subtitles-worker.js?v=' + swVer));
  // Player tool buttons: inline SVG icons, no emoji (2026-12-14).
  const tvIdxHtml = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  const tvAppSrcIcons = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const toolBtnIds = ['favBtn', 'qualityBtn', 'sleepBtn', 'pipBtn', 'audioBtn', 'shareBtn', 'recBtn', 'subtitleBtn', 'subSettingsBtn', 'vlcBtn', 'fsBtn'];
  check('icons: every player tool button carries an inline SVG icon',
    toolBtnIds.every((id) => new RegExp('id="' + id + '"[^>]*><svg class="btn-icon[ "]').test(idxHtml34))
    && ['favBtn', 'qualityBtn', 'sleepBtn', 'exitBtn', 'fullscreenBtn', 'subtitleBtn', 'subSettingsBtn'].every(
      (id) => new RegExp('id="' + id + '"[^>]*><svg class="btn-icon[ "]').test(tvIdxHtml)));
  check('icons: no emoji left in player buttons (markup or JS labels)',
    !/(?:⏰|🎧|⚙|⧉|↗|●|⛶)/u.test(idxHtml34 + tvIdxHtml)
    && !/textContent = '[^']*(?:⏰|🎧|⚙|⧉|↗|●|⛶|☆|★)/u.test(appSrc + tvAppSrcIcons)
    && appSrc.includes('function setBtnBadge') && tvAppSrcIcons.includes('function setBtnBadge'));
  const stylesSrc2 = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  // Skeleton loader (2026-12-12): initial/feed/search loading shows
  // placeholder rows, never the «چیزی پیدا نشد» empty text.
  check('loader: phone skeleton rows + phase-gated empty text',
    appSrc.includes('appendSkeletonRows') && appSrc.includes("phase !== 'ready'")
    && stylesSrc2.includes('.skel-row') && stylesSrc2.includes('prefers-reduced-motion'));
  const tvAppSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvStylesSrc = readFileSync(join(STATIC, 'tv', 'styles.css'), 'utf-8');
  check('loader: TV skeleton tiles + phase-gated empty text',
    tvAppSrc.includes('appendSkeletonTiles') && tvAppSrc.includes("phase !== 'ready'")
    && tvStylesSrc.includes('.skel-tile') && tvStylesSrc.includes('prefers-reduced-motion'));
  // Player control bar: name row + justified two-row tools bar +
  // report link on its own line (2026-12-12 tidy-up).
  check('tools bar: np-head + np-tools structure, all 9 buttons inside',
    indexHtml.includes('class="np-head"') && indexHtml.includes('class="np-tools"')
    && ['favBtn', 'qualityBtn', 'sleepBtn', 'pipBtn', 'audioBtn', 'shareBtn', 'recBtn', 'subtitleBtn', 'vlcBtn']
      .every((id) => indexHtml.indexOf('class="np-tools"') < indexHtml.indexOf('id="' + id + '"')
        && indexHtml.indexOf('id="' + id + '"') < indexHtml.indexOf('id="reportBtn"')));
  check('tools bar: icon-only justified rows (5 per row, 44px targets)',
    stylesSrc2.includes('.np-tools > button { flex: 1 1 16%')
    && stylesSrc2.includes('height: 44px')
    && stylesSrc2.includes('.subtitle-overlay'));
  // Icon-only buttons (2026-12-14): no visible label text; only the
  // record timer span remains, badges carry sleep/subtitle values,
  // quality flashes a toast.
  check('icon-only: no btn-label except record timer, badges + toast present',
    (idxHtml34.match(/class="btn-label"/g) || []).length === 1
    && idxHtml34.includes('id="recBtn"') && idxHtml34.indexOf('class="btn-label"') > idxHtml34.indexOf('id="recBtn"')
    && (idxHtml34.match(/class="btn-badge"/g) || []).length === 3
    && !tvIdxHtml.includes('class="btn-label"')
    && (tvIdxHtml.match(/class="btn-badge"/g) || []).length === 3
    && idxHtml34.includes('id="qualityToast"')
    && appSrc.includes('showQualityToast') && appSrc.includes('function setBtnName'));
  check('PWA: rec scripts in sw shell precache',
    swSrc.includes("'./mp4-muxer.js?v=") && swSrc.includes("'./rec-mp4.js?v="));
}

// --- 2026-12-12 recording (morteza08 PR #1, merged into code repo;
// ported from web/ into static/ so builds keep it) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  check('recording: button + scripts in shell',
    indexHtml.includes('id="recBtn"')
    && indexHtml.includes('<script src="mp4-muxer.js?v=')
    && indexHtml.includes('<script src="rec-mp4.js?v='));
  check('recording: capture paths present (FRAG_LOADED + MediaRecorder fallback)',
    appSrc.includes('FRAG_LOADED') && appSrc.includes('MediaRecorder')
    && appSrc.includes('startRecording') && appSrc.includes('stopRecording'));
  check('recording: strings in all 5 languages',
    ['recLabel', 'recStop', 'recSaved', 'recFail'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  check('recording: mp4 remuxer files present in static/',
    existsSync(join(STATIC, 'mp4-muxer.js')) && existsSync(join(STATIC, 'rec-mp4.js')));
  check('recording: native HLS kept for Apple, hls.js first elsewhere',
    appSrc.includes('preferNativeHls()') && appSrc.includes('nativeOk && (!hlsJsOk || (preferNativeHls() && !subForceHls))'));
}



// --- 2026-12-12 live subtitles prototype (in-browser Whisper) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const swSrc = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  const workerSrc = readFileSync(join(STATIC, 'subtitles-worker.js'), 'utf-8');
  check('subtitles: button + caption overlay in shell',
    indexHtml.includes('id="subtitleBtn"') && indexHtml.includes('id="subtitleOverlay"')
    && indexHtml.includes('id="subtitleProgressBar"'));
  check('subtitles: lazy — no worker/model/CDN reference in the shell',
    !indexHtml.includes('subtitles-worker') && !indexHtml.includes('transformers')
    && !indexHtml.includes('huggingface'));
  check('subtitles: workers created only from toggle/preload/warm paths',
    appSrc.includes("new Worker('tiny-subtitles-worker.js?v=")
    && appSrc.includes("new Worker('subtitles-worker.js?v=")
    && appSrc.includes('async function toggleSubtitles()')
    && appSrc.includes('function preloadSubtitleModels()')
    && !appSrc.includes('@huggingface/transformers'));
  check('subtitles: whisper-base q8, per-request language/task, CDN import in worker',
    workerSrc.includes('onnx-community/whisper-base') && workerSrc.includes("dtype: 'q8'")
    && !workerSrc.includes("language: 'fa'")
    && workerSrc.includes("job.language !== 'auto'")
    && workerSrc.includes("job.task === 'translate'")
    && workerSrc.includes('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1'));
  check('subtitles: model/worker NOT in sw precache',
    !swSrc.includes("'./subtitles-worker.js'") && !swSrc.includes('jsdelivr')
    && !swSrc.includes('huggingface.co'));
  check('subtitles: strings in all 5 languages',
    ['subtitleLabel', 'subtitleNoAudio', 'subtitleIosUnsupported',
     'subtitleLoadFail', 'subtitleUnsupported', 'subtitleSettings', 'subLangLabel',
     'subLangAuto', 'subOutputLabel', 'subOutputSame', 'subOutputEn',
     'subSizeLabel', 'subSizeSmall', 'subSizeMedium', 'subSizeLarge',
     'subEngineLabel', 'subEngineWhisper', 'subEngineTelegram',
     'subTargetLabel', 'subPreload', 'subPreloadReady', 'subDetecting',
     'subStorageCached', 'subStorageSaved', 'subStorageNotSaved',
     'subDetectFail'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  check('subtitles: audible path kept, only capture tap disconnects',
    appSrc.includes('subSourceNode.connect(subAudioCtx.destination)')
    && appSrc.includes('subSourceNode.disconnect(subCaptureNode)')
    && !appSrc.includes('subSourceNode.disconnect()'));
  check('subtitles: 8s windows, 16kHz downsample, silence verdict',
    appSrc.includes('SUB_WINDOW_S = 8') && appSrc.includes('SUB_TARGET_RATE = 16000')
    && appSrc.includes('subtitleDownsample') && appSrc.includes('SUB_SILENCE_S = 4'));
  // Apple segment-fetch audio (2026-12-14 round 2): WebKit tap
  // is exact-zero for native HLS AND hls.js/MMS on Reza's
  // iPhone, so Apple fetches HLS segments directly, demuxes
  // AAC, decodeAudioData; video element never touched.
  check('subtitles: Android uses segment path too (Nokia tap delivered nothing)',
    appSrc.includes("return /Android/i.test(navigator.userAgent || '')"));
  check('subtitles: Apple segment path (parsers/demux/decode, no tap)',
    appSrc.includes('function subtitleSegmentMode()')
    && appSrc.includes('function parseSubtitleMaster(')
    && appSrc.includes('function parseSubtitleMedia(')
    && appSrc.includes('function subtitleDemuxTsAudio(')
    && appSrc.includes('function subtitleWrapAacMp4(')
    && appSrc.includes('decodeAudioData')
    && !appSrc.includes("video.crossOrigin = 'anonymous'"));
  // Settings (2026-12-14): language auto default, translate-to-
  // English output, size; persisted; no listening overlay.
  check('subtitles: settings persisted, auto default, gear+panel in HTML',
    appSrc.includes("SUB_SETTINGS_KEY = 'msat_sub_settings_v1'")
    && appSrc.includes("let subSettings = { lang: 'auto', engine: 'whisper', target: 'same', targetExplicit: false, size: 'medium', showSource: false }")
    && indexHtml.includes('data-sub-show="both"')
    && appSrc.includes('migrateSubSettings(')
    && indexHtml.includes('id="subEngineSelect"')
    && indexHtml.includes('id="subTargetSelect"')
    && indexHtml.includes('id="subPreloadBtn"')
    && appSrc.includes('localStorage.setItem(SUB_SETTINGS_KEY')
    && indexHtml.includes('id="subSettingsBtn"')
    && indexHtml.includes('id="subSettings"')
    && indexHtml.includes('id="subLangSelect"')
    && indexHtml.includes('data-sub-size="large"'));
  check('subtitles: dispatch carries plan language/task, size applies to overlay',
    appSrc.includes('language: subPlan.src || subSettings.lang')
    && appSrc.includes("task: subPlan.translate === 'whisper-en' ? 'translate' : 'transcribe'")
    && appSrc.includes('subtitleTextEl.style.fontSize'));
  check('subtitles: no listening/loading overlay text over video',
    !appSrc.includes('subtitleListening') && !appSrc.includes('در حال گوش دادن')
    && !appSrc.includes('subtitleLoadingText'));
  check('subtitles: gear visibility follows CC (Iran Intl CORS shows both)',
    appSrc.includes('subSettingsBtn.hidden = !dataAccess || isEmbed')
    && appSrc.includes('subtitleBtn.hidden = !dataAccess || isEmbed')
    && appSrc.includes('recBtn.hidden = !dataAccess || isEmbed'));
  check('subtitles: segment loop stops on toggle/fail, error not duplicated',
    appSrc.includes('stopSubtitleSegments()')
    && appSrc.includes("failSubtitles('subtitleNoAudio', false, false)")
    && !appSrc.includes('setStatus(S(messageKey), true)'));
}

// --- 2026-12-12 quality badges (name-parsed + probed fas map) ---
{
  check('quality: name marker parsed + stripped',
    D.parseNameQuality('Iran International (1080p)').height === 1080
    && D.parseNameQuality('Iran International (1080p)').name === 'Iran International'
    && D.parseNameQuality('شبکه سه HD').height === 720
    && D.parseNameQuality('Foo (SD)').height === 360
    && D.parseNameQuality('HD').height === null
    && D.parseNameQuality('بدون کیفیت').height === null);
  check('quality: labels bucketed (4K/1440/1080/720/576/480/SD)',
    [2160, 1440, 1082, 720, 576, 486, 360].map(D.qualityBadgeLabel).join(',')
      === '4K,1440p,1080p,720p,576p,480p,SD');
  D.setQualityMap({ 'https://example.com/a.m3u8': 576 });
  check('quality: probed height beats name marker',
    D.channelQuality({ name: 'Foo (1080p)', url: 'https://example.com/a.m3u8', feed: 'fas' }).label === '576p');
  check('quality: name fallback + unknown + radio excluded',
    D.channelQuality({ name: 'Foo (720p)', url: 'https://example.com/b.m3u8', feed: 'us' }).label === '720p'
    && D.channelQuality({ name: 'Foo', url: 'https://example.com/c.m3u8', feed: 'us' }) === null
    && D.channelQuality({ name: 'رادیو (720p)', url: 'https://example.com/a.m3u8', feed: 'radio' }) === null);
  const qmap = JSON.parse(readFileSync(join(STATIC, 'quality.json'), 'utf-8'));
  const qvals = Object.values(qmap);
  check('quality: probed fas map baked in (>100 entries, numeric heights)',
    qvals.length > 100 && qvals.every((h) => Number.isInteger(h) && h >= 144 && h <= 4320),
    String(qvals.length));
  const swSrcQ = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  check('quality: quality.json in sw precache + badge CSS phone/tv',
    swSrcQ.includes("'./quality.json'")
    && readFileSync(join(STATIC, 'styles.css'), 'utf-8').includes('.quality-badge')
    && readFileSync(join(STATIC, 'tv', 'styles.css'), 'utf-8').includes('.quality-badge'));
}

// --- 2026-12-12 CORS fallback chain (native attempt + VLC + embed) ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const tvSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvHtml = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  // Capability-based visibility: no-CORS rows hide only where the
  // browser has no native HLS (Android now shows them, like iOS/TV).
  check('cors: phone visibility keyed off native-HLS capability',
    appSrc.includes('NATIVE_HLS_CAPABLE')
    && appSrc.includes("video.canPlayType('application/vnd.apple.mpegurl')")
    && appSrc.includes('if (!NATIVE_HLS_CAPABLE && isNoCorsUrl(c.url)) return false;')
    && !appSrc.includes("PLATFORM === 'android';\n  return rows.filter"));
  check('cors: TV visibility still capability-based',
    tvSrc.includes('if (!NATIVE_HLS && isNoCorsUrl(c.url)) return false;'));
  // Native attempt + watchdog on phone and TV.
  check('cors: native attempt watchdog (phone+tv)',
    appSrc.includes('function startNativeAttempt(url, seq, failMsg, load)')
    && appSrc.includes('NATIVE_ATTEMPT_TIMEOUT_MS = 8000')
    && tvSrc.includes('NATIVE_ATTEMPT_TIMEOUT_MS = 8000')
    && tvSrc.includes('clearNativeAttempt()'));
  check('cors: no-CORS skips hls.js + quality fetch (phone)',
    appSrc.includes('const useNativeAttempt = noCors && nativeOk && !preferNativeHls() && !subForceHls;')
    && appSrc.includes('if (isHls && dataAccess) fetchQualityLevels(streamUrl, seq);')
    && appSrc.includes('const dataAccess = !noCors || proxyMode;'));
  // Sticky playback error (Reza's iPhone, 2026-12-12): per-load
  // token + loadstart arming on phone and TV, handlers installed
  // inside loadStream before the resource is assigned.
  check('sticky-error: per-load token + loadstart arming (phone+tv)',
    appSrc.includes('function beginLoad(url, seq, nativeSrc, failMsg)')
    && appSrc.includes('function invalidateActiveLoad()')
    && appSrc.includes("addEventListener('loadstart'")
    && tvSrc.includes('function beginLoad(url, seq, nativeSrc)')
    && tvSrc.includes('function invalidateActiveLoad()')
    && tvSrc.includes("addEventListener('loadstart'"));
  check('sticky-error: no post-load handler assignment in play() (phone+tv)',
    !appSrc.includes('video.onerror = () => fail(')
    && !tvSrc.includes("video.onerror = () => fail(S('playFail'));"));
  // VLC deep links per platform + buttons (tool + failure panel).
  check('vlc: intent / x-callback / vlc:// formats',
    appSrc.includes("'intent://' + rest")
    && appSrc.includes('package=org.videolan.vlc;type=video/*')
    && appSrc.includes('vlc-x-callback://x-callback-url/stream?url=')
    && appSrc.includes("'vlc://' + url"));
  check('vlc: tool button + failure panel [VLC][alt][report] in shell',
    indexHtml.includes('id="vlcBtn"') && indexHtml.includes('id="vlcFailBtn"')
    && indexHtml.includes('id="altBtn"') && indexHtml.includes('id="reportFailBtn"')
    && appSrc.includes('vlcFailBtn.hidden = !noCors'));
  check('vlc: strings in all 5 languages',
    ['vlcLabel', 'nativeFail', 'reportShort'].every(
      (k) => (appSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  check('vlc: no VLC on TV', !tvSrc.includes('vlc') && !tvHtml.includes('vlc'));
  // Dormant iframe embed: data plumbing + player mechanism, no
  // current channel carries an embed URL.
  const embedRows = D.parseM3u('#EXTM3U\n#EXTINF:-1 tvg-id="X" embed-url="https://example.com/player",Test TV\nhttps://example.com/x.m3u8\n');
  check('embed: parseM3u reads embed-url, strips it from the name',
    embedRows.length === 1 && embedRows[0].embed === 'https://example.com/player'
    && embedRows[0].name === 'Test TV');
  const embedFeed = D.buildFeedRows('us', { us: '#EXTM3U\n#EXTINF:-1 embed-url="https://example.com/player",Test TV\nhttps://example.com/x.m3u8\n' });
  check('embed: buildFeedRows carries embed onto the row',
    embedFeed.some((r) => r.name === 'Test TV' && r.embed === 'https://example.com/player'));
  check('embed: no current fas/darknama row carries an embed URL',
    !darknamaRows.some((r) => r.embed) && !darknamaAltRows.some((r) => r.embed));
  check('embed: iframe mechanism in phone+tv shells and players',
    indexHtml.includes('id="embedFrame"') && tvHtml.includes('id="embedFrame"')
    && appSrc.includes('function showEmbedPlayer(c)') && tvSrc.includes('function showEmbedPlayer(c)')
    && appSrc.includes('channelEmbedUrl(c)') && tvSrc.includes('channelEmbedUrl(c)'));
}

// --- 2026-12-12 CORS proxy Worker + app wiring (disabled) ---
// proxy-worker/ is a separate Worker (quota isolation); the app
// button stays hidden until PROXY_BASE is set after deploy.
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const proxySrc = readFileSync(join(ROOT, 'proxy-worker', 'worker.js'), 'utf-8');
  const proxyToml = readFileSync(join(ROOT, 'proxy-worker', 'wrangler.toml'), 'utf-8');
  check('proxy: ships disabled (PROXY_BASE empty)',
    appSrc.includes("const PROXY_BASE = '';"));
  check('proxy: fail-panel button in shell, gated on PROXY_BASE',
    indexHtml.includes('id="proxyFailBtn"')
    && appSrc.includes('proxyFailBtn.hidden = !(PROXY_BASE && noCors && !proxyMode)'));
  check('proxy: manual only — fresh tap clears proxy choice',
    appSrc.includes("else { triedUrls = new Set([c.url]); proxyForUrl = ''; }")
    && appSrc.includes('function playViaProxy()'));
  check('proxy: label in all 5 languages',
    (appSrc.match(/proxyLabel:/g) || []).length === 5);
  check('proxy: worker is mahvareh-proxy, separate from stats worker',
    proxyToml.includes('name = "mahvareh-proxy"')
    && !proxySrc.includes('analytics') && !proxySrc.includes('/event'));
  check('proxy: allowlist mirrors NO_CORS_HOSTS (27 entries)',
    D.NO_CORS_HOSTS.length === 27
    && D.NO_CORS_HOSTS.every((h) => proxySrc.includes("'" + h + "'")));
  check('proxy: signed rewritten URLs + https/private rejection',
    proxySrc.includes('HMAC') && proxySrc.includes('isPrivateHost')
    && proxySrc.includes("u.protocol !== 'https:'"));
}

// --- 2026-12-21 Android live-load UI ---
{
  const patch = readFileSync(join(ROOT, 'android-app', 'scripts', 'patch-android.mjs'), 'utf-8');
  const capCfg = readFileSync(join(ROOT, 'android-app', 'capacitor.config.ts'), 'utf-8');
  check('android live-load: phone+TV live URLs', patch.includes('https://mahvareh-online.github.io/app/') && patch.includes('https://mahvareh-online.github.io/tv/'));
  check('android live-load: bundled fallback on error/timeout', patch.includes('loadFallback') && patch.includes('REMOTE_TIMEOUT_MS'));
  check('android live-load: localStorage migration keys', ['msat_favs_v1','msat_history_v1','msat_lang','msat_user'].every((k) => patch.includes(k)));
  check('android live-load: back+fullscreen preserved', patch.includes('__mahvarehHandleBack') && patch.includes('onShowCustomView'));
  check('android live-load: allowNavigation live host', capCfg.includes("allowNavigation: ['mahvareh-online.github.io']"));
  check('android version 1.0.2 code 3', patch.includes('versionCode 3') && patch.includes('versionName "1.0.2"'));
  // 2026-12-24: blob downloads die in Android WebView — native bridge.
  check('android rec save: JS bridge installed', patch.includes('addJavascriptInterface(new RecordingBridge(), "MahvarehNative")'));
  check('android rec save: MediaStore Downloads + legacy permission', patch.includes('MediaStore.Downloads') && patch.includes('WRITE_EXTERNAL_STORAGE') && patch.includes('Mahvareh Online'));
  check('android rec save: chunked bridge protocol', ['saveRecordingStart','saveRecordingChunk','saveRecordingFinish','saveRecordingAbort'].every((k) => patch.includes(k)));
  // 2026-12-25 TV false fallback: rendered online UI was yanked to
  // bundled by the 12s watchdog / subresource errors.
  check('android live-load: ready signal locks online, generous timeout',
    patch.includes('pageReady') && patch.includes('onLiveReady')
    && patch.includes('REMOTE_TIMEOUT_MS = 30000'));
  check('android live-load: fallback only on live main-document error',
    patch.includes('isLiveMainUrl(failingUrl)') && patch.includes('request.isForMainFrame()')
    && !patch.includes('isLiveUrl(failingUrl)'));
  check('live pages signal pageReady to shell (phone+TV)',
    readFileSync(join(ROOT, 'static', 'app.js'), 'utf-8').includes('MahvarehNative.pageReady')
    && readFileSync(join(ROOT, 'static', 'tv', 'app.js'), 'utf-8').includes('MahvarehNative.pageReady'));
  check('android source pill: native injects online/local', patch.includes('injectSource(view, "online")') && patch.includes('injectSource(view, "local")'));
  const appSrc2 = readFileSync(join(ROOT, 'static', 'app.js'), 'utf-8');
  check('rec save: page streams blob to native bridge in chunks', appSrc2.includes('recSaveBlobNative') && appSrc2.includes('512 * 1024') && appSrc2.includes('window.MahvarehNative'));
  check('rec save: web anchor download kept as fallback', appSrc2.includes('a.download = name'));
  check('source pill: labels in all 5 languages (phone+TV)',
    (appSrc2.match(/sourceOnline:/g) || []).length === 5
    && (readFileSync(join(ROOT, 'static', 'tv', 'app.js'), 'utf-8').match(/sourceOnline:/g) || []).length === 5);
  check('source pill: markup in phone+TV headers',
    readFileSync(join(ROOT, 'static', 'index.html'), 'utf-8').includes('id="sourcePill"')
    && readFileSync(join(ROOT, 'static', 'tv', 'index.html'), 'utf-8').includes('id="sourcePill"'));
  // 2026-12-24 Reza: pill beside the title text, same row (not under subtitle).
  check('source pill: beside title in brand-row (phone+TV)',
    ['static/index.html', 'static/tv/index.html'].every((f) => {
      const h = readFileSync(join(ROOT, f), 'utf-8');
      const row = h.indexOf('class="brand-row"');
      return row > -1 && h.indexOf('id="brandTitle"', row) > row
        && h.indexOf('id="sourcePill"', row) > h.indexOf('id="brandTitle"', row)
        && h.indexOf('id="brandSub"', row) > h.indexOf('id="sourcePill"', row);
    }));
}


// --- sponsor card (2026-12-25) ---
{
  const sp = JSON.parse(readFileSync(join(STATIC, 'sponsors.json'), 'utf-8'));
  check('sponsors.json: sponsors array, max 3', Array.isArray(sp.sponsors) && sp.sponsors.length <= 3);
  const tvSrc = readFileSync(join(ROOT, 'static', 'tv', 'app.js'), 'utf-8');
  check('sponsor: labels in all 5 languages (phone+TV)',
    (appSrc.match(/sponsorHouseTitle:/g) || []).length === 5
    && (tvSrc.match(/sponsorHouseTitle:/g) || []).length === 5);
  check('sponsor: phone card labeled, house card, not fav/search',
    appSrc.includes("sponsor-pill") && appSrc.includes('جای اسپانسر شما اینجاست')
    && appSrc.includes("currentFeed === 'fav'") && appSrc.includes('insertSponsorCard'));
  check('sponsor: TV tile, not fav/recent/search',
    tvSrc.includes('sponsor-tile') && tvSrc.includes("currentFeed === 'recent'"));
  check('sponsor: random position 3-8 both apps',
    appSrc.includes('2 + Math.floor(Math.random() * 6)')
    && tvSrc.includes('2 + Math.floor(Math.random() * 6)'));
  check('sponsor: impression+click events wired',
    appSrc.includes("sendEvent('sponsor_impression'") && appSrc.includes("sendEvent('sponsor_click'")
    && tvSrc.includes("sendEvent('sponsor_click'"));
  check('validate: sponsor events + detail ok',
    validate({ event: 'sponsor_impression', session: 's', detail: 'house' }) === null
    && validate({ event: 'sponsor_click', session: 's', detail: 'acme' }) === null
    && validate({ event: 'sponsor_click', session: 's', detail: 'x'.repeat(65) }) !== null);
  check('sponsor: subtitle justified when wrapping, last line start (phone+TV)',
    readFileSync(join(STATIC,'styles.css'),'utf-8').includes('.sponsor-text { white-space: normal; text-align: justify; text-align-last: start; }')
    && readFileSync(join(STATIC,'tv','styles.css'),'utf-8').includes('text-align: justify; text-align-last: start;')
    && tvSrc.includes("group.className = 'tile-group sponsor-text'"));
  check('landing: sponsor section all 5 languages',
    ['docs/index.html','docs/en/index.html','docs/ar/index.html','docs/zh/index.html','docs/ru/index.html']
      .every((f) => readFileSync(join(ROOT, f), 'utf-8').includes('id="sponsors"')));
}


// --- 2026-12-30 subtitle v2: engine + 82 target languages ---
{
  const indexHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const swSrc = readFileSync(join(STATIC, 'sw.js'), 'utf-8');
  const tinySrc = readFileSync(join(STATIC, 'tiny-subtitles-worker.js'), 'utf-8');
  check('subv2: tinytest flag only seeds defaults, settings gear is the UI',
    appSrc.includes('tinyFlagDecision')
    && appSrc.includes("localStorage.getItem('msat_tinytest')")
    && indexHtml.includes('id="subEngineSelect"')
    && indexHtml.includes('id="subTargetSelect"')
    && !indexHtml.includes('tinytest'));
  check('subv2: lazy — no model/WASM reference in shell or sw precache',
    !indexHtml.includes('dkaraush') && !swSrc.includes('dkaraush')
    && !swSrc.includes("'./tiny-subtitles-worker.js'")
    && !swSrc.includes("'./subtitles-worker.js'"));
  check('subv2: sw preserves tiny model cache across shell bumps',
    swSrc.includes("k !== 'mahvareh-tinytest-v1'"));
  check('subv2: worker packs per source language, ps has none (Whisper route)',
    tinySrc.includes('en-ru-uk.tzf.gz') && tinySrc.includes('fa.tzf.gz')
    && tinySrc.includes('ar.tzf.gz') && tinySrc.includes('tr-az.tzf.gz')
    && tinySrc.includes('hi-mr-ur.tzf.gz') && tinySrc.includes('silero_vad.onnx.gz')
    && tinySrc.includes('tinylid.bin.gz')
    && appSrc.includes("TINY_ASR_LANGS = ['fa', 'en', 'ar', 'tr', 'ur']"));
  check('subv2: worker OPFS store + cache migration + persist, errors reported',
    tinySrc.includes("OPFS_DIR = 'mahvareh-models-v2'")
    && tinySrc.includes('createModelStore')
    && tinySrc.includes('getDirectory')
    && tinySrc.includes("CACHE_NAME = 'mahvareh-tinytest-v1'")
    && tinySrc.includes('requestPersist')
    && tinySrc.includes('not-stored'));
  { // playback-sync pacing (Reza 2026-12-30: captions ahead
    // of heard audio): start index + release time pure helpers
    const grab = (name) => {
      const m = appSrc.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n\\}'));
      return m ? new Function(m[0] + '; return ' + name + ';')() : null;
    };
    const startIdx = grab('subtitleSegStartIndex');
    const releaseAt = grab('subtitleSegReleaseAt');
    const segs = Array.from({ length: 20 }, (_, i) => ({ seq: i, dur: 3.84 }));
    // delay 12s + lead 4s = 16s back from live edge = 5 segments
    const idx = startIdx ? startIdx(segs, 12, 4) : -1;
    const rel = releaseAt ? releaseAt(100000, 12, 0, 3.84, 4) : 0;
    check('subsync: start at player position minus lead, release paced to playback',
      idx === 15
      && startIdx(segs, null, 4) === 18
      && Math.abs(rel - (100000 + (12 - 3.84 - 4) * 1000)) < 1
      && releaseAt(100000, null, 0, 3.84, 4) === 100000
      && appSrc.includes('subtitleQueueSegmentPcm')
      && appSrc.includes('SUB_SYNC_LEAD_S = 4'),
      'idx=' + idx + ' rel=' + rel);
  }
  { // caption tail: newest words must survive the 2-line clamp
    const m = appSrc.match(/function captionTail\([\s\S]*?\n\}/);
    const tail = m ? new Function(m[0] + '; return captionTail;')() : null;
    const long = 'one two three four five six seven eight nine ten eleven twelve';
    const out = tail ? tail(long, 30) : '';
    check('subsync: caption tail keeps newest words within two lines',
      !!tail && tail('short text', 30) === 'short text'
      && out.startsWith('… ') && out.endsWith('twelve')
      && out.length <= 34 && !out.includes('one'),
      out);
  }
  { // line pager: complete lines, sentence-aware, reading time
    const m1 = appSrc.match(/function takeCaptionLine\([\s\S]*?\n\}/);
    const m2 = appSrc.match(/function captionReadMs\([\s\S]*?\n\}/);
    const take = m1 ? new Function(m1[0] + '; return takeCaptionLine;')() : null;
    const read = m2 ? new Function(m2[0] + '; return captionReadMs;')() : null;
    const words = 'the quick brown fox jumps over the lazy dog near the river bank today'.split(' ');
    const [line1, rest1] = take ? take(words, 30) : ['', []];
    const [line2] = take ? take('this is a full sentence. and then more words follow here now'.split(' '), 60) : [''];
    check('subsync: caption pager takes complete lines with reading time',
      !!take && !!read
      && line1.length <= 30 && rest1.join(' ').startsWith('the lazy')
      && line2 === 'this is a full sentence.'
      && read(10, 0) >= 1800 && read(60, 0) <= 3600
      && read(60, 5) < read(60, 0),
      line1 + ' | ' + line2);
  }
  { // stream feed: pager starts from stable partial prefix
    const m = appSrc.match(/function streamNewWords\([\s\S]*?\n\}/);
    const feed = m ? new Function(m[0] + '; return streamNewWords;')() : null;
    const [fresh1, total1] = feed ? feed([], 'one two three four five six', 0) : [[], 0];
    const [fresh2, total2] = feed
      ? feed(['one', 'two', 'three'], 'four five six seven', total1) : [[], 0];
    check('subsync: pager feeds from stable partial, commits do not duplicate',
      !!feed && fresh1.join(' ') === 'one two three' && total1 === 3
      && fresh2.join(' ') === 'four' && total2 === 4,
      fresh1.join(' ') + ' | ' + fresh2.join(' '));
  }
  check('subsync: source line opt-in, subtitle language only by default',
    appSrc.includes("showSource: false")
    && appSrc.includes('subSettings.showSource === true')
    && appSrc.includes("data-sub-show")
    && appSrc.includes('subShowBoth'));
  check('subv2: sentence split + bounded queue + lag guard in app',
    appSrc.includes('function tinySplitSentences(')
    && appSrc.includes('function tinyEnqueue(')
    && appSrc.includes('function tinyShouldDropAudio(')
    && appSrc.includes('function planSubtitles(')
    && appSrc.includes('function migrateSubSettings('));

  // TT_LANGS completeness vs upstream models/models.json
  // snapshot fetched 2026-12-30 (83 entries = core + 82 packs).
  const upstream = ['en', 'ru', 'zh', 'uk', 'uz', 'es', 'ar', 'fa', 'tr', 'de',
    'fr', 'vi', 'id', 'ko', 'pt', 'it', 'pl', 'he', 'ja', 'sr', 'my', 'ro',
    'nl', 'cs', 'th', 'el', 'sk', 'bg', 'be', 'hu', 'bn', 'km', 'ms', 'hi',
    'kk', 'hr', 'az', 'tg', 'am', 'no', 'sv', 'fi', 'da', 'ky', 'hy', 'ca',
    'bs', 'lt', 'ur', 'mt', 'ka', 'sl', 'mn', 'lv', 'mk', 'af', 'et', 'sq',
    'ku', 'mr', 'ta', 'te', 'ml', 'si', 'tk', 'kn', 'pa', 'gu', 'or', 'as',
    'lo', 'is', 'tt', 'ba', 'yue', 'tl', 'gl', 'so', 'cy', 'jv', 'ps', 'ne'];
  const ttMatch = appSrc.match(/const TT_LANGS = \[([\s\S]*?)\];/);
  const appLangs = ttMatch ? [...ttMatch[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]) : [];
  check('subv2: TT_LANGS == upstream 82-language list exactly',
    JSON.stringify(appLangs) === JSON.stringify(upstream),
    appLangs.length + ' langs');

  // Model store behavior with fakes (OPFS / Cache / fetch):
  // download once -> OPFS raw; second run no fetch; v1 cache
  // hit migrates without fetch; corrupt entry re-downloads;
  // storage failure is reported, never swallowed.
  const vm = await import('node:vm');
  const { gzipSync } = await import('node:zlib');
  const sandbox = {
    console, setTimeout, clearTimeout, TextEncoder, TextDecoder,
    Blob, Response, performance, WebAssembly,
    DecompressionStream: globalThis.DecompressionStream,
    self: { postMessage() {}, onmessage: null },
    navigator: {},
    fetch: async () => { throw new Error('no fetch in sandbox'); },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(tinySrc, sandbox);
  const T = sandbox.__mahvarehTiny;
  check('subv2: worker test hook exposes store + pack tables',
    !!T && Object.keys(T.ASR_PACKS).sort().join(',') === 'ar,en,fa,tr,ur'
    && !('ps' in T.ASR_PACKS));

  const rawModel = new TextEncoder().encode('fake-model-bytes-0123456789');
  const gzModel = gzipSync(rawModel);
  const def = { url: 'https://example.com/models/fa.tzf.gz', size: gzModel.length, gz: true, name: 'fa.tzf.gz' };
  const makeOpfs = () => {
    const files = new Map();
    const dir = {
      files,
      async getDirectoryHandle() { return dir; },
      async getFileHandle(name, opts) {
        if (!files.has(name)) {
          if (!opts || !opts.create) {
            const e = new Error('not found'); e.name = 'NotFoundError'; throw e;
          }
          files.set(name, new Uint8Array(0));
        }
        return {
          async getFile() {
            const data = files.get(name);
            return {
              arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
              text: async () => new TextDecoder().decode(data),
            };
          },
          async createSyncAccessHandle() {
            return {
              truncate() { files.set(name, new Uint8Array(0)); },
              write(data) { files.set(name, new Uint8Array(data)); },
              flush() {}, close() {},
            };
          },
        };
      },
    };
    return { storage: { getDirectory: async () => dir, persist: async () => true }, dir };
  };
  const makeCaches = (seed) => {
    const map = new Map(seed || []);
    return {
      map,
      async open() {
        return {
          async match(url) {
            const buf = map.get(url);
            return buf ? { arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) } : null;
          },
          async put(url, res) { map.set(url, new Uint8Array(await res.arrayBuffer())); },
          async delete(url) { return map.delete(url); },
        };
      },
    };
  };
  const okFetch = (counter) => async () => {
    counter.n++;
    return {
      ok: true, status: 200,
      headers: { get: (h) => (h === 'content-length' ? String(gzModel.length) : null) },
      body: null,
      arrayBuffer: async () => gzModel.buffer.slice(gzModel.byteOffset, gzModel.byteOffset + gzModel.byteLength),
    };
  };
  const envOf = (opfs, caches, fetchFn) => ({
    navigator: opfs ? { storage: opfs.storage } : {},
    caches, fetch: fetchFn, sleep: async () => {},
    DecompressionStream: globalThis.DecompressionStream,
  });

  { // download -> OPFS; second store instance -> OPFS hit, no fetch
    const opfs = makeOpfs();
    const counter = { n: 0 };
    const store1 = T.createModelStore(envOf(opfs, makeCaches(), okFetch(counter)));
    const buf1 = await store1.get(def);
    const store2 = T.createModelStore(envOf(opfs, makeCaches(), okFetch(counter)));
    const buf2 = await store2.get(def);
    const rep2 = store2.report();
    check('subv2 store: download stored decompressed in OPFS, reuse without fetch',
      counter.n === 1
      && new TextDecoder().decode(buf1) === 'fake-model-bytes-0123456789'
      && new TextDecoder().decode(buf2) === 'fake-model-bytes-0123456789'
      && rep2.cachedBytes > 0 && rep2.store === 'opfs'
      && rep2.errors.length === 0);
  }
  { // v1 Cache Storage hit -> migrated to OPFS, no fetch
    const opfs = makeOpfs();
    const counter = { n: 0 };
    const caches = makeCaches([[def.url, new Uint8Array(gzModel)]]);
    const store = T.createModelStore(envOf(opfs, caches, okFetch(counter)));
    const buf = await store.get(def);
    const repM = store.report();
    check('subv2 store: tinytest v1 cache reused + migrated, not re-downloaded',
      counter.n === 0
      && new TextDecoder().decode(buf) === 'fake-model-bytes-0123456789'
      && repM.migratedBytes > 0
      && opfs.dir.files.has('fa.tzf.gz.raw'));
  }
  { // corrupt OPFS entry (meta size mismatch) -> re-download, reported
    const opfs = makeOpfs();
    opfs.dir.files.set('fa.tzf.gz.raw', new Uint8Array([1, 2, 3]));
    opfs.dir.files.set('fa.tzf.gz.meta', new TextEncoder().encode(
      JSON.stringify({ url: def.url, rawSize: 999 })));
    const counter = { n: 0 };
    const store = T.createModelStore(envOf(opfs, makeCaches(), okFetch(counter)));
    const buf = await store.get(def);
    const repC = store.report();
    check('subv2 store: corrupt OPFS entry detected, re-downloaded, reported',
      counter.n === 1
      && new TextDecoder().decode(buf) === 'fake-model-bytes-0123456789'
      && repC.errors.some((e) => e.startsWith('opfs-corrupt')));
  }
  { // no OPFS + cache.put throws (the v1 silent bug) -> reported
    const counter = { n: 0 };
    const badCaches = {
      async open() {
        return {
          async match() { return null; },
          async put() { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; },
        };
      },
    };
    const store = T.createModelStore(envOf(null, badCaches, okFetch(counter)));
    const buf = await store.get(def);
    const rep = store.report();
    check('subv2 store: storage failure reported (not swallowed like v1)',
      new TextDecoder().decode(buf) === 'fake-model-bytes-0123456789'
      && rep.errors.some((e) => e.startsWith('cache-write'))
      && rep.errors.some((e) => e.startsWith('not-stored')),
      JSON.stringify(rep));
  }
  // --- 2026-12-30 iPhone fix: gzip accounting, retry/resume,
  // variant fallback, corrupt-cache eviction, concurrency cap.
  // Root cause: Pages serves .wasm gzip-encoded (Content-
  // Length = compressed 303900 for tinyasr.wasm) while fetch
  // hands over the decoded 885977 bytes; v2 compared them
  // and called a good download 'short'.
  const fakeWasm = new Uint8Array(64);
  fakeWasm.set([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  const wasmDef = {
    url: 'https://example.com/web/tinyasr.wasm', size: fakeWasm.length,
    gz: false, exact: true, name: 'tinyasr.wasm',
  };
  const respOf = (bytes, headers, status = 200) => ({
    ok: status >= 200 && status < 300, status,
    headers: { get: (h) => (headers && headers[h.toLowerCase()]) || null },
    body: null,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  });
  { // gzip transport encoding: header is compressed size, body decoded
    const opfs = makeOpfs();
    let n = 0;
    const fetchFn = async () => {
      n++;
      return respOf(fakeWasm, {
        'content-length': '21', 'content-encoding': 'gzip',
      });
    };
    const store = T.createModelStore(envOf(opfs, makeCaches(), fetchFn));
    const buf = await store.get(wasmDef);
    const store2 = T.createModelStore(envOf(opfs, makeCaches(), fetchFn));
    const buf2 = await store2.get(wasmDef);
    check('subv2fix: gzip-encoded wasm accepted (decoded body vs compressed header), cached in OPFS',
      n === 1 && buf.byteLength === fakeWasm.length
      && buf2.byteLength === fakeWasm.length
      && opfs.dir.files.has('tinyasr.wasm.raw'));
  }
  { // cross-origin gzip: Content-Encoding hidden from JS (no
    // Access-Control-Expose-Headers upstream), so the decoded
    // wasm arrives under the compressed Content-Length with
    // NO encoding header. Accept it in one fetch, never
    // Range-resume it (that was Reza's HTTP 416, 2026-12-30:
    // rejected 885977-byte body kept as resume state, retry
    // asked bytes=885977- of a 303900-byte encoded file).
    const seenRanges = [];
    let n = 0;
    const fetchFn = async (url, opts) => {
      n++;
      seenRanges.push(opts && opts.headers && opts.headers.Range);
      return respOf(fakeWasm, { 'content-length': '21' });
    };
    const store = T.createModelStore(envOf(makeOpfs(), makeCaches(), fetchFn));
    const buf = await store.get(wasmDef);
    check('subv2fix: cross-origin decoded wasm (encoding header hidden) accepted, no Range',
      n === 1 && buf.byteLength === fakeWasm.length
      && seenRanges.every((r) => !r),
      JSON.stringify(seenRanges));
  }
  { // HTTP 416 on a resume retry: drop resume, restart clean
    const seenRanges = [];
    let n = 0;
    const fetchFn = async (url, opts) => {
      n++;
      seenRanges.push(opts && opts.headers && opts.headers.Range);
      if (n === 1) {
        let sent = false;
        return {
          ok: true, status: 200,
          headers: { get: (h) => (h === 'content-length' ? String(gzModel.length) : null) },
          body: {
            getReader: () => ({
              async read() {
                if (!sent) { sent = true; return { done: false, value: new Uint8Array(gzModel.slice(0, 10)) }; }
                throw new Error('connection reset');
              },
            }),
          },
        };
      }
      if (n === 2) return respOf(new Uint8Array(0), {}, 416);
      return respOf(new Uint8Array(gzModel), { 'content-length': String(gzModel.length) });
    };
    const store = T.createModelStore(envOf(makeOpfs(), makeCaches(), fetchFn));
    const buf = await store.get(def);
    check('subv2fix: HTTP 416 clears resume and restarts from byte 0',
      n === 3 && seenRanges[1] === 'bytes=10-' && !seenRanges[2]
      && new TextDecoder().decode(buf) === 'fake-model-bytes-0123456789',
      JSON.stringify(seenRanges));
  }
  { // short download, then success on retry
    let n = 0;
    const fetchFn = async () => {
      n++;
      return n === 1
        ? respOf(gzModel.slice(0, 5), { 'content-length': String(gzModel.length) })
        : respOf(new Uint8Array(gzModel), { 'content-length': String(gzModel.length) });
    };
    const store = T.createModelStore(envOf(makeOpfs(), makeCaches(), fetchFn));
    const buf = await store.get(def);
    check('subv2fix: short download retried, then succeeds',
      n === 2 && new TextDecoder().decode(buf) === 'fake-model-bytes-0123456789');
  }
  { // mid-stream drop resumes with Range, 206 appends
    const seenRanges = [];
    let n = 0;
    const fetchFn = async (url, opts) => {
      n++;
      seenRanges.push(opts && opts.headers && opts.headers.Range);
      if (n === 1) {
        let sent = false;
        return {
          ok: true, status: 200,
          headers: { get: (h) => (h === 'content-length' ? String(gzModel.length) : null) },
          body: {
            getReader: () => ({
              async read() {
                if (!sent) { sent = true; return { done: false, value: new Uint8Array(gzModel.slice(0, 10)) }; }
                throw new Error('connection reset');
              },
            }),
          },
        };
      }
      return respOf(new Uint8Array(gzModel.slice(10)),
        { 'content-length': String(gzModel.length - 10) }, 206);
    };
    const store = T.createModelStore(envOf(makeOpfs(), makeCaches(), fetchFn));
    const buf = await store.get(def);
    check('subv2fix: dropped stream resumes via Range and completes',
      n === 2 && seenRanges[1] === 'bytes=10-'
      && new TextDecoder().decode(buf) === 'fake-model-bytes-0123456789',
      JSON.stringify(seenRanges));
  }
  { // network failure: 3 attempts, error names file + attempts + kind
    let n = 0;
    const fetchFn = async () => { n++; throw new Error('offline'); };
    const store = T.createModelStore(envOf(makeOpfs(), makeCaches(), fetchFn));
    let err = null;
    try { await store.get(def); } catch (e) { err = e; }
    check('subv2fix: network error after 3 attempts names file/reason/kind',
      n === 3 && err && err.kind === 'network' && err.attempts === 3
      && err.message.includes('fa.tzf.gz') && err.message.includes('3 attempts'),
      err && err.message);
  }
  { // HTTP 404 is not retried and is not a 'check internet' error
    let n = 0;
    const fetchFn = async () => { n++; return respOf(new Uint8Array(0), {}, 404); };
    const store = T.createModelStore(envOf(makeOpfs(), makeCaches(), fetchFn));
    let err = null;
    try { await store.get(def); } catch (e) { err = e; }
    check('subv2fix: HTTP 404 fails once, kind=http',
      n === 1 && err && err.kind === 'http' && err.message.includes('HTTP 404'),
      err && err.message);
  }
  { // corrupt Cache Storage entry evicted + re-downloaded
    const counter = { n: 0 };
    const caches = makeCaches([[def.url, new Uint8Array([9, 9, 9, 9])]]);
    const store = T.createModelStore(envOf(makeOpfs(), caches, okFetch(counter)));
    const buf = await store.get(def);
    const rep = store.report();
    check('subv2fix: corrupt cache entry detected, evicted, re-fetched',
      counter.n === 1
      && new TextDecoder().decode(buf) === 'fake-model-bytes-0123456789'
      && rep.errors.some((e) => e.startsWith('cache-corrupt')));
  }
  { // corrupt OPFS wasm (bad magic, meta agrees) re-downloaded
    const opfs = makeOpfs();
    opfs.dir.files.set('tinyasr.wasm.raw', new Uint8Array(64).fill(7));
    opfs.dir.files.set('tinyasr.wasm.meta', new TextEncoder().encode(
      JSON.stringify({ url: wasmDef.url, rawSize: 64 })));
    let n = 0;
    const fetchFn = async () => {
      n++;
      return respOf(fakeWasm, { 'content-length': String(fakeWasm.length) });
    };
    const store = T.createModelStore(envOf(opfs, makeCaches(), fetchFn));
    const buf = await store.get(wasmDef);
    check('subv2fix: corrupt OPFS wasm detected by magic, re-fetched',
      n === 1 && buf.byteLength === 64 && new Uint8Array(buf)[1] === 0x61);
  }
  { // variant fallback: relaxed unsupported -> plain loads
    const badModule = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 9, 9, 9, 9]);
    const emptyModule = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    const defs = [
      { name: 'tinyasr-relaxed.wasm', url: 'x/relaxed', size: 8, gz: false, exact: true },
      { name: 'tinyasr.wasm', url: 'x/plain', size: 8, gz: false, exact: true },
    ];
    const getFn = async (d) => (d.name.includes('relaxed') ? badModule.buffer : emptyModule.buffer);
    const exportsObj = await T.pickWasm(defs, {}, 'TinyASR', getFn, async () => {});
    let err = null;
    try {
      await T.pickWasm(defs, {}, 'TinyASR',
        async () => { throw new Error('tinyasr.wasm: network error (offline) (after 3 attempts)'); },
        async () => {});
    } catch (e) { err = e; }
    check('subv2fix: wasm variant fallback + aggregated failure reasons',
      !!exportsObj && err && err.kind === 'network'
      && err.message.includes('TinyASR WASM failed')
      && err.message.includes('network error'));
  }
  { // at most 2 downloads in flight at once
    let active = 0;
    let maxActive = 0;
    const fetchFn = async () => {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 15));
      active--;
      return respOf(new Uint8Array(gzModel), { 'content-length': String(gzModel.length) });
    };
    const store = T.createModelStore(envOf(makeOpfs(), makeCaches(), fetchFn));
    const defs = [0, 1, 2, 3, 4].map((i) => ({
      url: 'https://example.com/models/m' + i + '.tzf.gz',
      size: gzModel.length, gz: true, name: 'm' + i + '.tzf.gz',
    }));
    await Promise.all(defs.map((d) => store.get(d)));
    check('subv2fix: download parallelism capped at 2', maxActive === 2,
      'maxActive=' + maxActive);
  }
}


// --- Adult (18+) channels (2026-12-31): inside country feeds, no
// separate adult category, marked for the play() warning gate ---
{
  check('adult: no separate adult/xxx feed', !D.FEEDS.adult && !D.FEEDS.xxx);
  const counts = Object.fromEntries(Object.entries(D.ADULT_BY_FEED).map(([k, v]) => [k, v.length]));
  check('adult: counts us20 ca1 ru1 mx2 ae1 jp2',
    counts.us === 20 && counts.ca === 1 && counts.ru === 1 && counts.mx === 2 && counts.ae === 1 && counts.jp === 2,
    JSON.stringify(counts));
  check('adult: every feed key is a real country feed',
    Object.keys(D.ADULT_BY_FEED).every((k) => D.FEEDS[k] && D.FEEDS[k].url));
  check('adult: cap 20 per country',
    Object.values(D.ADULT_BY_FEED).every((v) => v.length <= 20));
  check('adult: all https, no dup urls',
    [...D.ADULT_URLS].every((u) => u.startsWith('https://'))
    && D.ADULT_URLS.size === Object.values(D.ADULT_BY_FEED).flat().length);
  const usRows = D.buildFeedRows('us', { us: '#EXTM3U\n#EXTINF:-1,Regular TV\nhttps://example.com/reg.m3u8\n' });
  const usAdult = usRows.filter((r) => r.adult);
  check('adult: us feed rows carry adult:true + 18+ group',
    usAdult.length === 20 && usAdult.every((r) => r.feed === 'us' && r.group.includes('18+')));
  check('adult: regular row not marked',
    usRows.find((r) => r.name === 'Regular TV').adult === false);
  const ruRows = D.buildFeedRows('ru', { ru: '#EXTM3U\n' });
  check('adult: ru feed has the Russian row', ruRows.length === 1 && ruRows[0].adult === true);
  const fasRows = D.buildFeedRows('fas', {});
  check('adult: none in the Iran feed', fasRows.every((r) => !r.adult));
  check('adult: isAdultChannel by flag and by snapshot url',
    D.isAdultChannel({ adult: true, url: 'https://x/y.m3u8' })
    && D.isAdultChannel({ url: 'https://cdn.adultiptv.net/milf.m3u8' })
    && !D.isAdultChannel({ url: 'https://example.com/reg.m3u8' })
    && !D.isAdultChannel(null));
  check('adult: gate wired in phone app (5 languages + session)',
    (appSrc.match(/adultTitle:/g) || []).length === 5
    && appSrc.includes('isAdultChannel(c) && !adultConfirmed')
    && appSrc.includes("sessionStorage.setItem('msat_adult_ok'"));
  const tvSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  check('adult: gate wired in TV app (5 languages + remote zone)',
    (tvSrc.match(/adultTitle:/g) || []).length === 5
    && tvSrc.includes('isAdultChannel(c) && !adultConfirmed')
    && tvSrc.includes("setFocus('adult', 0)"));
  check('adult: 18+ badge kept on phone + TV rows',
    appSrc.includes('adultBadge()') && tvSrc.includes('adultBadge()')
    && appSrc.includes("b.textContent = '18+'") && tvSrc.includes("b.textContent = '18+'"));

  // --- Adult ordering (Reza, 2026-12-31): near the end of each
  // country list, not exactly last, a few normal channels after ---
  const m3uOf = (n) => '#EXTM3U\n' + Array.from({ length: n }, (_, i) =>
    '#EXTINF:-1,Channel ' + String(i).padStart(3, '0') + '\nhttps://example.com/c' + i + '.m3u8\n').join('');
  // Large feed (us: 200 normal + 20 adult): adult block starts at
  // 190, exactly 10 normal channels after it, none before it early.
  const bigRows = D.buildFeedRows('us', { us: m3uOf(200) });
  const bigAdultIdx = bigRows.map((r, i) => (r.adult ? i : -1)).filter((i) => i >= 0);
  check('adult order: big feed adult block near end (190/220, tail 10)',
    bigRows.length === 220 && bigAdultIdx.length === 20
    && bigAdultIdx[0] === 190 && bigAdultIdx[19] === 209
    && bigRows.slice(210).every((r) => !r.adult)
    && bigRows.slice(0, 190).every((r) => !r.adult),
    'first=' + bigAdultIdx[0] + ' last=' + bigAdultIdx[19] + ' len=' + bigRows.length);
  // Small feed (ae: 20 normal + 1 adult): tail scales to 2.
  const aeRows = D.buildFeedRows('ae', { ae: m3uOf(20) });
  check('adult order: small feed adult at 18/21, 2 normal after',
    aeRows.length === 21 && aeRows[18].adult === true
    && aeRows.slice(19).every((r) => !r.adult)
    && aeRows.slice(0, 18).every((r) => !r.adult));
  // Tiny feed (ru: 1 normal + 1 adult): no room for a tail, adult
  // last rather than first.
  const ruTiny = D.buildFeedRows('ru', { ru: m3uOf(1) });
  check('adult order: tiny feed adult after the sole normal row',
    ruTiny.length === 2 && !ruTiny[0].adult && ruTiny[1].adult === true);
  // No-adult feed: plain alphabetical order untouched.
  const deRows = D.buildFeedRows('de', { de: '#EXTM3U\n#EXTINF:-1,Zeta\nhttps://example.com/z.m3u8\n#EXTINF:-1,Alpha\nhttps://example.com/a.m3u8\n' });
  check('adult order: no-adult feed stays alphabetical',
    deRows.map((r) => r.name).join(',') === 'Alpha,Zeta');
  check('adult order: tail counts scale and cap at 10',
    D.adultTailCount(0) === 0 && D.adultTailCount(1) === 0
    && D.adultTailCount(2) === 1 && D.adultTailCount(20) === 2
    && D.adultTailCount(50) === 5 && D.adultTailCount(1000) === 10);
  // Search results (cap 200): 300 normal + 20 adult matches, input
  // name-sorted (adult names first) — cap trims the normal bulk,
  // adult block lands at 170..189 with 10 normal matches after it.
  const searchIn = [
    ...Array.from({ length: 20 }, (_, i) => ({ name: 'Adult ' + i, url: 'https://x/a' + i, adult: true })),
    ...Array.from({ length: 300 }, (_, i) => ({ name: 'Channel ' + String(i).padStart(3, '0'), url: 'https://x/c' + i })),
  ];
  const searchOut = D.orderAdultNearEnd(searchIn, 200);
  check('adult order: search cap keeps adult near end (170/200, tail 10)',
    searchOut.length === 200
    && searchOut.slice(0, 170).every((r) => !r.adult)
    && searchOut.slice(170, 190).every((r) => r.adult)
    && searchOut.slice(190).every((r) => !r.adult));
  // Specific search (few matches): adult still not first, 1 normal after.
  const specific = D.orderAdultNearEnd([
    { name: 'Adult A', url: 'https://x/aa', adult: true },
    { name: 'Adult B', url: 'https://x/ab', adult: true },
    { name: 'Channel 1', url: 'https://x/1' },
    { name: 'Channel 2', url: 'https://x/2' },
    { name: 'Channel 3', url: 'https://x/3' },
  ], 200);
  check('adult order: specific search adult before last normal match',
    specific.map((r) => r.name).join(',') === 'Channel 1,Channel 2,Adult A,Adult B,Channel 3');
  // All-adult / no-adult search results pass through (capped).
  check('adult order: all-adult and no-adult results unchanged',
    D.orderAdultNearEnd(searchIn.slice(0, 20), 200).length === 20
    && D.orderAdultNearEnd(searchIn.slice(20), 200).length === 200
    && D.orderAdultNearEnd(searchIn.slice(20), 200).every((r) => !r.adult));
  check('adult order: search wired the same on phone + TV',
    appSrc.includes('orderAdultNearEnd(matches, SEARCH_CAP)')
    && tvSrc.includes('orderAdultNearEnd(matches, SEARCH_CAP)'));
}



// --- 2026-12-31: LG webOS compat + catchup + DLNA cast ---
{
  const tvSrc2 = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvHtml2 = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  const tvCss2 = readFileSync(join(STATIC, 'tv', 'styles.css'), 'utf-8');
  const compatJs = readFileSync(join(STATIC, 'tv', 'compat.js'), 'utf-8');
  const compatCss = readFileSync(join(STATIC, 'tv', 'compat.css'), 'utf-8');
  const patchSrc = readFileSync(join(STATIC, '..', 'android-app', 'scripts', 'patch-android.mjs'), 'utf-8');

  // webOS: compat loads before data/app, hls.js is lazy, LG UA
  // forces native HLS, remote keyCodes mapped (461 back, media).
  check('webos: compat.js+css load before data.js/app.js',
    tvHtml2.indexOf('compat.css') < tvHtml2.indexOf('styles.css')
    && tvHtml2.indexOf('src="compat.js') < tvHtml2.indexOf('src="../data.js')
    && !tvHtml2.includes('<script src="../hls.min.js">'));
  check('webos: LG UA forces native HLS, hls.js lazy-loaded',
    tvSrc2.includes('IS_WEBOS') && tvSrc2.includes('loadHlsJs')
    && tvSrc2.includes("s.src = '../hls.min.js'"));
  check('webos: remote keyCodes 461/10009/media/color mapped',
    tvSrc2.includes('kc === 461') && tvSrc2.includes('kc === 10009')
    && tvSrc2.includes('kc === 415') && tvSrc2.includes('kc === 412')
    && tvSrc2.includes("'MediaRewind'"));
  check('webos: compat polyfills fetch/AbortController/play-promise',
    compatJs.includes('window.fetch') && compatJs.includes('AbortController')
    && compatJs.includes('HTMLMediaElement.prototype.play')
    && !/=>|const |let |`/.test(compatJs.replace(/\/\/[^\n]*/g, '')));
  check('webos: compat.css has concrete colors + grid fallback',
    compatCss.includes('body { background: #0d0d0f')
    && compatCss.includes('@supports not (display: grid)'));
  check('webos: tv styles have no flex gap / inset shorthand',
    !/^\s*gap\s*:/m.test(tvCss2) && !/^\s*inset\s*:/m.test(tvCss2)
    && !/[{;]\s*gap\s*:/.test(tvCss2) && !/[{;]\s*inset\s*:/.test(tvCss2));

  // Catchup: window parsing on both players (extract + run).
  for (const [label, src] of [['phone', appSrc], ['tv', tvSrc2]]) {
    const m = /function parsePlaylistWindow\(text\) \{[\s\S]*?\n\}/.exec(src);
    check('catchup ' + label + ': parsePlaylistWindow present', !!m);
    if (m) {
      const fn = new Function(m[0] + '; return parsePlaylistWindow;')();
      const media = '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:EVENT\n'
        + Array.from({ length: 360 }, () => '#EXTINF:10,\nseg.ts').join('\n');
      const info = fn(media);
      check('catchup ' + label + ': 360x10s window = 3600s EVENT',
        info.windowSec === 3600 && info.segments === 360
        && info.playlistType === 'EVENT');
      const live = '#EXTM3U\n' + Array.from({ length: 6 },
        () => '#EXTINF:6,\nseg.ts').join('\n');
      check('catchup ' + label + ': 36s live window stays unsupported',
        fn(live).windowSec === 36 && fn(live).windowSec < 1800);
    }
    check('catchup ' + label + ': probe + seek + offsets wired',
      src.includes('probeCatchup(masterUrl, seq, text)')
      && src.includes('function seekToOffset')
      && src.includes('CATCHUP_OFFSETS = [1800, 3600, 7200, 14400, 21600]'));
  }
  // parseM3u keeps catchup attrs.
  const rows = D.parseM3u('#EXTM3U\n#EXTINF:-1 catchup="default" '
    + 'catchup-source="https://x/live.m3u8?utc={utc}" catchup-days="2",Ch\n'
    + 'https://x/live.m3u8\n');
  check('catchup: parseM3u keeps catchup attrs',
    rows.length === 1 && rows[0].catchup === 'default'
    && rows[0].catchupSource.includes('{utc}')
    && rows[0].catchupDays === '2');

  // DLNA: native bridge + phone UI, hidden without bridge.
  check('dlna: native SSDP + AVTransport in android patch',
    patchSrc.includes('dlnaDiscover') && patchSrc.includes('239.255.255.250')
    && patchSrc.includes('SetAVTransportURI')
    && patchSrc.includes('CHANGE_WIFI_MULTICAST_STATE'));
  check('dlna: phone UI gated on native bridge, no-subtitle note',
    appSrc.includes('castSupported()')
    && appSrc.includes('window.__mahvarehDlnaResult')
    && appSrc.includes('زیرنویس روی تلویزیون نمیاد'));
}


// --- TV live subtitles (2026-12-31, @BehzadSavari: Android TV had
// no subtitle option) ---
{
  const tvHtml = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  const tvSrc = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvStyles = readFileSync(join(STATIC, 'tv', 'styles.css'), 'utf-8');
  const tvEngine = readFileSync(join(STATIC, 'tv', 'subtitles.js'), 'utf-8');
  check('tv subtitles: CC + gear icon buttons in player bar',
    tvHtml.includes('id="subtitleBtn"') && tvHtml.includes('id="subSettingsBtn"')
    && tvHtml.indexOf('id="subtitleBtn"') > tvHtml.indexOf('class="player-bar"'));
  check('tv subtitles: overlay + status inside video-wrap (fullscreen-safe)',
    tvHtml.indexOf('id="subtitleOverlay"') > tvHtml.indexOf('id="videoWrap"')
    && tvHtml.indexOf('id="subtitleOverlay"') < tvHtml.indexOf('class="player-bar"')
    && tvHtml.includes('id="subStatus"')
    && tvStyles.includes('.subtitle-overlay')
    && !tvStyles.includes('.controls-hidden .subtitle-overlay'));
  check('tv subtitles: settings panel rows (engine/lang/target/size/show/preload)',
    ['engine', 'lang', 'target', 'size', 'show', 'preload'].every(
      (r) => tvHtml.includes('data-sub-row="' + r + '"'))
    && tvHtml.includes('id="subEngineSelect"')
    && tvHtml.includes('id="subLangSelect"')
    && tvHtml.includes('id="subTargetSelect"')
    && tvHtml.includes('data-sub-size="large"')
    && tvHtml.includes('data-sub-show="both"'));
  check('tv subtitles: remote-focusable (player zone + panel zone + back)',
    tvSrc.includes('bar.push(ccBtn)') && tvSrc.includes('bar.push(ccGearBtn)')
    && tvSrc.includes("focusZone === 'subSettings'")
    && tvSrc.includes('function cycleSubSetting')
    && tvSrc.includes('if (subPanelOpen) { closeSubSettings(); return true; }'));
  check('tv subtitles: lazy engine load, capability gate, honest unsupported',
    tvSrc.includes('function loadSubtitleEngine()')
    && tvSrc.includes('probeModuleWorker')
    && tvSrc.includes("loadScriptOnce('subtitles.js?v='")
    && tvSrc.includes('showSubUnsupported')
    && !/<script[^>]+subtitles\.js/.test(tvHtml));
  check('tv subtitles: same engine/settings as phone (generated, segment path)',
    tvEngine.includes('GENERATED by scripts/gen-tv-subtitles.mjs')
    && tvEngine.includes('TinyASR') && tvEngine.includes('TinyTranslate')
    && tvEngine.includes('msat_sub_settings_v1')
    && tvEngine.includes('function subtitleSegmentLoop')
    && tvEngine.includes('function preferNativeHls() { return true; }')
    && tvEngine.includes("../tiny-subtitles-worker.js?v=64")
    && tvEngine.includes('const SUB_SIZES = { small: 24, medium: 32, large: 42 }'));
  check('tv subtitles: channel change / exit / quality hooks wired',
    (tvSrc.match(/onSubtitleChannelChange\(\)/g) || []).length >= 2
    && tvSrc.includes('if (tvSubtitlesActive()) stopSubtitles(false);'));
  check('tv subtitles: fullscreen never video-only while captions on',
    tvSrc.includes('if (tvSubtitlesActive()) {')
    && tvSrc.includes('fsEl === video && tvSubtitlesActive()'));
  check('tv subtitles: strings in all 5 languages',
    ['subtitleLabel', 'subtitleUnsupported', 'subtitleSettings',
     'subTargetLabel', 'subStageAudio', 'fsSubtitleHint'].every(
      (k) => (tvSrc.match(new RegExp(k + ':', 'g')) || []).length === 5));
  // Generated engine must match the generator output exactly
  // (drift guard: edit the phone engine, regenerate, never fork).
  const { generateTvSubtitles, phoneAssetVersion } =
    await import('../../scripts/gen-tv-subtitles.mjs');
  const regen = generateTvSubtitles(appSrc,
    phoneAssetVersion(readFileSync(join(STATIC, 'index.html'), 'utf-8')));
  check('tv subtitles: generated engine matches phone engine (no drift)',
    regen === tvEngine);
}


// --- 2027-01-01: Samsung TV landing redirect + legacy compat ---
{
  const LANDINGS = [
    ['index.html', 'fa', 'tv/'],
    ['en/index.html', 'en', '../tv/'],
    ['ar/index.html', 'ar', '../tv/'],
    ['zh/index.html', 'zh', '../tv/'],
    ['ru/index.html', 'ru', '../tv/'],
  ];
  const SAMSUNG_TV = 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/4.0 Chrome/76.0.3809.146 TV Safari/537.36';
  const LG_TV = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/68.0.3440.106 Safari/537.36 WebAppManager';
  const ANDROID_TV = 'Mozilla/5.0 (Linux; Android TV 11; BRAVIA 4K) AppleWebKit/537.36 Chrome/90.0.4430.91 Safari/537.36';
  const SAMSUNG_PHONE = 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/20.0 Chrome/106.0.5249.126 Mobile Safari/537.36';
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

  function runHeadScript(src, ua, search, savedLang, supportsAll) {
    const m = /<script>\n\/\* TV browsers[\s\S]*?<\/script>/.exec(src);
    if (!m) return null;
    const code = m[0].replace(/^<script>/, '').replace(/<\/script>$/, '');
    const out = { replaced: null, classes: '', banner: null, store: {} };
    if (savedLang) out.store.msat_lang = savedLang;
    let domReady = null;
    const document = {
      documentElement: { className: '' },
      body: { firstChild: null, insertBefore(el) { out.banner = el; } },
      addEventListener(ev, fn) { if (ev === 'DOMContentLoaded') domReady = fn; },
      getElementById() { return null; },
      createElement() {
        return { children: [], appendChild(c) { this.children.push(c); },
                 focus() { this.focused = true; } };
      },
    };
    const window = {
      location: { search: search || '',
                  replace(u) { out.replaced = u; } },
      localStorage: {
        getItem(k) { return k in out.store ? out.store[k] : null; },
        setItem(k, v) { out.store[k] = v; },
      },
      CSS: { supports: () => !!supportsAll },
    };
    new Function('navigator', 'window', 'document', code)(
      { userAgent: ua }, window, document);
    out.classes = document.documentElement.className;
    if (domReady) domReady();
    return out;
  }

  const styles = [];
  for (const [rel, lang, href] of LANDINGS) {
    const src = readFileSync(join(ROOT, 'docs', rel), 'utf-8');
    styles.push(/<style>([\s\S]*?)<\/style>/.exec(src)[1]);
    check('tv-redirect ' + lang + ': head script before style/title render',
      src.indexOf('tv-browser') > -1
      && src.indexOf('tv-browser') < src.indexOf('<style>')
      && src.indexOf('tv-browser') < src.indexOf('<title>'));
    const samsung = runHeadScript(src, SAMSUNG_TV, '', null, true);
    check('tv-redirect ' + lang + ': Samsung Tizen -> ' + href + ' + lang seeded',
      samsung && samsung.replaced === href
      && samsung.store.msat_lang === lang
      && samsung.classes.includes('tv-browser'));
    const phone = runHeadScript(src, SAMSUNG_PHONE, '', null, true);
    const iphone = runHeadScript(src, IPHONE, '', null, true);
    check('tv-redirect ' + lang + ': Samsung phone / iPhone NOT redirected',
      phone && phone.replaced === null && !phone.classes.includes('tv-browser')
      && iphone && iphone.replaced === null);
    const escape = runHeadScript(src, SAMSUNG_TV, '?noredirect', null, true);
    check('tv-redirect ' + lang + ': ?noredirect stays + focused TV banner',
      escape && escape.replaced === null && !!escape.banner
      && escape.banner.children.length === 2
      && escape.banner.children[1].href === href
      && escape.banner.children[1].focused === true);
    const legacy = runHeadScript(src, IPHONE, '', null, false);
    check('tv-compat ' + lang + ': legacy/no-grid classes on old engine',
      legacy && legacy.classes.includes('legacy')
      && legacy.classes.includes('no-grid'));
  }
  check('tv-compat: style block identical on all 5 landings',
    styles.every((s) => s === styles[0]));
  check('tv-compat: concrete dark colors + banner + grid fallback CSS',
    styles[0].includes('body{background:#0b0b0d;color:#f5f5f4}')
    && styles[0].includes('.tv-banner{')
    && styles[0].includes('html.no-grid .hero-grid')
    && styles[0].includes('html.legacy h1{font-size:52px}')
    && styles[0].includes('.hero{min-height:100vh;min-height:100svh;'));

  const faSrc = readFileSync(join(ROOT, 'docs', 'fa', 'index.html'), 'utf-8');
  const lg = runHeadScript(
    readFileSync(join(ROOT, 'docs', 'en', 'index.html'), 'utf-8'),
    LG_TV, '?utm=x', 'ru', true);
  check('tv-redirect en: LG webOS -> ../tv/ keeping query, saved lang kept',
    lg && lg.replaced === '../tv/?utm=x' && lg.store.msat_lang === 'ru');
  const atv = runHeadScript(
    readFileSync(join(ROOT, 'docs', 'ar', 'index.html'), 'utf-8'),
    ANDROID_TV, '', null, true);
  check('tv-redirect ar: Android TV/BRAVIA -> ../tv/',
    atv && atv.replaced === '../tv/' && atv.store.msat_lang === 'ar');
  check('tv-redirect fa stub: TV -> ../tv/, noredirect preserved',
    faSrc.includes("window.location.replace('../tv/' + search)")
    && faSrc.includes("window.location.replace('../' + search)")
    && faSrc.includes('noredirect'));

  const tvSrc3 = readFileSync(join(STATIC, 'tv', 'app.js'), 'utf-8');
  const tvHtml3 = readFileSync(join(STATIC, 'tv', 'index.html'), 'utf-8');
  check('tizen: UA detected + native HLS forced like webOS',
    tvSrc3.includes('IS_TIZEN') && tvSrc3.includes('/SMART-TV|Tizen/i')
    && tvSrc3.includes('if (IS_WEBOS || IS_TIZEN) NATIVE_HLS = true;'));
  check('tizen: Back 10009 + XF86Back + arrows/Enter mapped',
    tvSrc3.includes('kc === 10009') && tvSrc3.includes("'XF86Back'")
    && tvSrc3.includes('kc === 37') && tvSrc3.includes('kc === 13'));
  check('tizen: tv assets cache-busted to v65',
    (tvHtml3.match(/\?v=65/g) || []).length === 5
    && !tvHtml3.includes('?v=64'));
}


console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
