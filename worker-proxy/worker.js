// Watch Satellite TV — Cloudflare Worker, STATIC-ONLY build.
// Serves the static files from the GitHub Pages copy, records
// anonymous usage events, and serves the stats as JSON for Reza's
// private Muse Space. No tgcloud proxy, no database, no secrets in
// this file, no Telegram dependency. The app fetches its playlists
// directly in the browser (both hosts send
// Access-Control-Allow-Origin: *), so the Worker is only a
// same-origin file server for the address users already know:
// https://shabakehaye.mahvareh.workers.dev
// (GitHub Pages alone would serve the same files, but the Worker URL
// is the established address — BotFather points at it — and
// workers.dev is directly reachable from Iran.)
// Video playback never touches the Worker: phones stream straight
// from the channel CDNs (hls.js / native HLS).
// COST: $0 on Workers Free (100,000 req/day; ~4-5 static requests
// per session + ~10-20k event writes/day at ~1,000 DAU). Deploy
// needs Reza's Cloudflare API key (see README.md).
//
// ANALYTICS (anonymous, Cloudflare Analytics Engine):
//   POST /event — the app's fire-and-forget beacon. Payload is
//     exactly {event, session, feed?, channel_id?}: no IP, no
//     Telegram user id, no persistent user id, no search query text,
//     no free text of any kind. The only identity is a random
//     per-tab session id (regenerated every tab session). The app
//     posts to the ABSOLUTE Worker URL, so events are recorded no
//     matter where the app is opened from (Worker, GitHub Pages, or
//     a local file) — /event answers CORS * (OPTIONS preflight +
//     Access-Control-Allow-Origin on every response). The Worker
//     adds only the 2-letter country from request.cf.country — it
//     never reads or stores CF-Connecting-IP, User-Agent, or any
//     other header. One data point per event in the
//     `satellite_tv_events` dataset (binding EVENTS): indexes
//     [event]; blobs [session, feed, channel_id, country];
//     doubles [1]. Retention: 3 months. If the binding is missing
//     (local dev) the write is skipped and the endpoint still
//     returns 204 — analytics never breaks the app.
//   GET /stats.json — the stats as JSON (for Reza's private Muse
//     Space). Same aggregates as the old /stats page: dau, totals,
//     topFeeds, topChannels, topCountries. CORS * so the Space can
//     fetch it. Cached in memory for 5 minutes (one render = 5 AE
//     queries; the AE read quota is 10,000/day on Workers Free).
//   GET /stats — the old public stats page. REMOVED 2026-12-02 at
//     Reza's request (stats are private now, shown only in his Muse
//     Space). Returns a short notice instead of the numbers.

const PAGES = 'https://mahvareh-online.github.io/app';

// --- /fonts/*: webfonts from this Worker's Static Assets ---
// The two variable webfonts live in ./assets/fonts/ (deployed with
// this Worker only — never in the GitHub repo). Only the two known
// files are served; anything else under /fonts/ is 404. CORS * so
// the GitHub Pages copy of the site can load them too. No Referer
// check here: the privacy tests forbid reading request headers
// (see test.mjs "never reads the request headers"), and a Referer
// check would not stop a determined download anyway.
const FONT_FILES = new Set(['body-vf.woff2', 'headings-vf.woff2']);
async function handleFont(request, env) {
  const url = new URL(request.url);
  const name = url.pathname.slice('/fonts/'.length);
  if (!FONT_FILES.has(name)) return new Response('Not found', { status: 404 });
  if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
    return new Response('Not found', { status: 404 });
  }
  const res = await env.ASSETS.fetch(request);
  if (!res.ok) return new Response('Not found', { status: 404 });
  const out = new Headers(res.headers);
  out.set('Access-Control-Allow-Origin', '*');
  out.set('Cache-Control', 'public, max-age=31536000');
  out.set('Content-Type', 'font/woff2');
  return new Response(res.body, { status: 200, headers: out });
}

// --- /event: validation (pure, unit-tested in static/tests/test.mjs) ---
export const EVENT_ALLOWLIST = new Set([
  'app_open', 'feed_open', 'play', 'search',
  'favorite_add', 'favorite_remove', 'report',
]);
const EVENT_FIELDS = new Set(['event', 'session', 'feed', 'channel_id']);
const MAX_BODY_CHARS = 1024; // ~1 KB size cap

// Returns an error string, or null when the payload is valid.
export function validateEventPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'bad payload';
  for (const k of Object.keys(body)) {
    if (!EVENT_FIELDS.has(k)) return 'bad field: ' + k;
  }
  if (!EVENT_ALLOWLIST.has(body.event)) return 'bad event';
  if (typeof body.session !== 'string' || body.session.length < 1 || body.session.length > 64) return 'bad session';
  if (body.feed !== undefined && (typeof body.feed !== 'string' || body.feed.length > 128)) return 'bad feed';
  if (body.channel_id !== undefined && (typeof body.channel_id !== 'string' || body.channel_id.length > 128)) return 'bad channel_id';
  return null;
}

async function handleEvent(request, env) {
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) return new Response('too large', { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } });
    body = JSON.parse(text);
  } catch (e) {
    return new Response('bad json', { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } });
  }
  const err = validateEventPayload(body);
  if (err) return new Response(err, { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } });
  // Country only, from the edge — never CF-Connecting-IP, User-Agent,
  // or any other header. Analytics Engine may sample at high volume;
  // counts below use sum(_sample_interval) to correct for that.
  const country = (request.cf && request.cf.country) || '';
  if (env.EVENTS && typeof env.EVENTS.writeDataPoint === 'function') {
    try {
      env.EVENTS.writeDataPoint({
        indexes: [body.event],
        blobs: [body.session, body.feed || '', body.channel_id || '', country],
        doubles: [1],
      });
    } catch (e) { /* analytics must never break the response */ }
  }
  return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });
}

// --- /stats: Analytics Engine SQL API (pure queries + renderer) ---
// Columns in the satellite_tv_events dataset: timestamp, index1
// (event), blob1 (session), blob2 (feed), blob3 (channel_id),
// blob4 (country), double1 (=1), _sample_interval (sampling weight).
export const STATS_QUERIES = {
  dau: "SELECT toDate(timestamp) AS day, count(DISTINCT blob1) AS dau FROM satellite_tv_events WHERE timestamp >= now() - INTERVAL '7' DAY GROUP BY day ORDER BY day",
  totals: "SELECT index1 AS event, sum(_sample_interval) AS n FROM satellite_tv_events WHERE timestamp >= now() - INTERVAL '7' DAY GROUP BY event ORDER BY n DESC",
  topFeeds: "SELECT blob2 AS feed, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'feed_open' AND timestamp >= now() - INTERVAL '7' DAY AND blob2 != '' GROUP BY feed ORDER BY n DESC LIMIT 10",
  topChannels: "SELECT blob3 AS channel_id, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'play' AND timestamp >= now() - INTERVAL '7' DAY AND blob3 != '' GROUP BY channel_id ORDER BY n DESC LIMIT 10",
  topCountries: "SELECT blob4 AS country, sum(_sample_interval) AS n FROM satellite_tv_events WHERE timestamp >= now() - INTERVAL '7' DAY AND blob4 != '' GROUP BY country ORDER BY n DESC LIMIT 10",
  playsByDay: "SELECT toDate(timestamp) AS day, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'play' AND timestamp >= now() - INTERVAL '7' DAY GROUP BY day ORDER BY day",
  searchesByDay: "SELECT toDate(timestamp) AS day, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'search' AND timestamp >= now() - INTERVAL '7' DAY GROUP BY day ORDER BY day",
  topFavorites: "SELECT blob3 AS channel_id, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'favorite_add' AND timestamp >= now() - INTERVAL '7' DAY AND blob3 != '' GROUP BY channel_id ORDER BY n DESC LIMIT 10",
  playsByFeed: "SELECT blob2 AS feed, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'play' AND timestamp >= now() - INTERVAL '7' DAY AND blob2 != '' GROUP BY feed ORDER BY n DESC LIMIT 10",
  dauByCountry: "SELECT blob4 AS country, count(DISTINCT blob1) AS n FROM satellite_tv_events WHERE timestamp >= now() - INTERVAL '7' DAY AND blob4 != '' GROUP BY country ORDER BY n DESC LIMIT 10",
  hourly: "SELECT toHour(timestamp) AS hour, sum(_sample_interval) AS n FROM satellite_tv_events WHERE timestamp >= now() - INTERVAL '7' DAY GROUP BY hour ORDER BY hour",
  topReports: "SELECT blob3 AS channel_id, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'report' AND timestamp >= now() - INTERVAL '7' DAY AND blob3 != '' GROUP BY channel_id ORDER BY n DESC LIMIT 10",
  playFailedByChannel: "SELECT blob3 AS channel_id, sum(_sample_interval) AS n FROM satellite_tv_events WHERE index1 = 'play_failed' AND timestamp >= now() - INTERVAL '7' DAY AND blob3 != '' GROUP BY channel_id ORDER BY n DESC LIMIT 10",
  totalUsers7d: "SELECT count(DISTINCT blob1) AS n FROM satellite_tv_events WHERE timestamp >= now() - INTERVAL '7' DAY",
};

export async function aeQuery(env, sql) {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${env.ACCOUNT_ID}/analytics_engine/sql`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.AE_READ_TOKEN, 'Content-Type': 'text/plain' },
      body: sql,
    },
  );
  const json = await res.json();
  if (!res.ok) throw new Error('AE query failed');
  // The AE SQL API takes the RAW SQL as the body (a JSON {"query": ...}
  // envelope is rejected with 422) and returns { meta: [{name, type}],
  // data: [{col: value}, ...] } — no success/result envelope. Convert each
  // row object to an array in SELECT order so buildStatsJson keeps
  // receiving row arrays.
  const cols = (json.meta || []).map((m) => m.name);
  return (json.data || []).map((row) => cols.map((c) => row[c]));
}

export function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const EVENT_FA = {
  app_open: 'باز شدن اپ',
  feed_open: 'باز شدن فید',
  play: 'پخش کانال',
  search: 'جستجو',
  favorite_add: 'افزودن به علاقه‌مندی',
  favorite_remove: 'حذف از علاقه‌مندی',
  report: 'گزارش خرابی',
};

function fmtNum(n) {
  return Math.round(Number(n) || 0).toLocaleString('fa-IR');
}

// Shorten a channel_id ("feed|https://host/path…") for display: the
// channel NAME is never stored (anonymous design), so the stream URL
// is the identifier. Show feed + host/path, truncated.
function shortChannelId(id) {
  const parts = String(id || '').split('|');
  const feed = parts[0] || '';
  const url = parts.slice(1).join('|').replace(/^https?:\/\//, '');
  const short = url.length > 60 ? url.slice(0, 60) + '…' : url;
  return feed ? feed + ' — ' + short : short;
}

// data: { dau, totals, topFeeds, topChannels, topCountries } — each
// an array of row arrays in the SELECT order of STATS_QUERIES.
// Stats data is cached in memory for 5 minutes so the SQL API
// (10,000 read queries/day on Workers Free) is not hammered: one
// fetch = 5 queries, at most ~1,440 queries/day even if the JSON
// endpoint is hit constantly. The cache holds the raw query rows;
// the JSON endpoint and (formerly) the HTML page both read from it.
let statsCache = { at: 0, data: null };
const STATS_TTL_MS = 5 * 60 * 1000;

async function fetchStatsData(env) {
  if (!env.AE_READ_TOKEN) return null;
  const now = Date.now();
  if (statsCache.data && now - statsCache.at < STATS_TTL_MS) return statsCache.data;
  const [dau, totals, topFeeds, topChannels, topCountries, playsByDay, searchesByDay, topFavorites, playsByFeed, dauByCountry, hourly, topReports, playFailedByChannel, totalUsers7d] = await Promise.all([
    aeQuery(env, STATS_QUERIES.dau),
    aeQuery(env, STATS_QUERIES.totals),
    aeQuery(env, STATS_QUERIES.topFeeds),
    aeQuery(env, STATS_QUERIES.topChannels),
    aeQuery(env, STATS_QUERIES.topCountries),
    aeQuery(env, STATS_QUERIES.playsByDay),
    aeQuery(env, STATS_QUERIES.searchesByDay),
    aeQuery(env, STATS_QUERIES.topFavorites),
    aeQuery(env, STATS_QUERIES.playsByFeed),
    aeQuery(env, STATS_QUERIES.dauByCountry),
    aeQuery(env, STATS_QUERIES.hourly),
    aeQuery(env, STATS_QUERIES.topReports),
    aeQuery(env, STATS_QUERIES.playFailedByChannel),
    aeQuery(env, STATS_QUERIES.totalUsers7d),
  ]);
  const data = buildStatsJson(
    { dau, totals, topFeeds, topChannels, topCountries, playsByDay, searchesByDay, topFavorites, playsByFeed, dauByCountry, hourly, topReports, playFailedByChannel, totalUsers7d },
    new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
  );
  statsCache = { at: now, data };
  return data;
}

// Pure transform: raw AE row arrays (in STATS_QUERIES SELECT order)
// -> the JSON object the Space consumes. Exported for tests.
export function buildStatsJson(rows, updatedAt) {
  const num = (v) => Math.round(Number(v) || 0);
  return {
    updatedAt,
    dau: (rows.dau || []).map((r) => ({ day: r[0], users: num(r[1]) })),
    totals: (rows.totals || []).map((r) => ({ event: r[0], n: num(r[1]) })),
    topFeeds: (rows.topFeeds || []).map((r) => ({ feed: r[0], n: num(r[1]) })),
    topChannels: (rows.topChannels || []).map((r) => ({ channel: shortChannelId(r[0]), n: num(r[1]) })),
    topCountries: (rows.topCountries || []).map((r) => ({ country: r[0], n: num(r[1]) })),
    playsByDay: (rows.playsByDay || []).map((r) => ({ day: r[0], n: num(r[1]) })),
    searchesByDay: (rows.searchesByDay || []).map((r) => ({ day: r[0], n: num(r[1]) })),
    topFavorites: (rows.topFavorites || []).map((r) => ({ channel: shortChannelId(r[0]), n: num(r[1]) })),
    playsByFeed: (rows.playsByFeed || []).map((r) => ({ feed: r[0], n: num(r[1]) })),
    dauByCountry: (rows.dauByCountry || []).map((r) => ({ country: r[0], users: num(r[1]) })),
    hourly: (rows.hourly || []).map((r) => ({ hour: num(r[0]), n: num(r[1]) })),
    topReports: (rows.topReports || []).map((r) => ({ channel: shortChannelId(r[0]), n: num(r[1]) })),
    playFailedByChannel: (rows.playFailedByChannel || []).map((r) => ({ channel: shortChannelId(r[0]), n: num(r[1]) })),
    totalUsers7d: num((rows.totalUsers7d || [])[0]?.[0]),
  };
}

// GET /stats.json — stats as JSON for Reza's private Muse Space.
async function handleStatsJson(env) {
  try {
    const data = await fetchStatsData(env);
    if (!data) {
      return new Response(JSON.stringify({ error: 'stats_not_configured' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }
    return new Response(JSON.stringify(data), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: 'no_data' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
}

// GET /stats — the public page is gone (private stats now, 2026-12-02).
function handleStatsRemoved() {
  return new Response(
    '<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>آمار</title>'
    + '<style>body{font-family:Tahoma,sans-serif;background:#111;color:#eee;padding:16px;line-height:1.8}h1{color:#ff0000}</style></head><body>'
    + '<h1>📊 آمار</h1><p>آمار این سرویس عمومی نیست.</p>'
    + '<p><a href="/" style="color:#ff6b6b">← بازگشت به اپ</a></p>'
    + '</body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // CORS preflight for /event: the app posts to the absolute Worker
    // URL from any host (Worker, GitHub Pages, local file), and the
    // JSON content-type triggers a preflight. Answer it here.
    if (request.method === 'OPTIONS' && url.pathname === '/event') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'content-type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    if (request.method === 'POST' && url.pathname === '/event') {
      return handleEvent(request, env);
    }
    if (request.method === 'GET' && url.pathname === '/stats.json') {
      return handleStatsJson(env);
    }
    if (request.method === 'GET' && url.pathname === '/stats') {
      return handleStatsRemoved();
    }
    if (request.method === 'GET' && url.pathname.startsWith('/fonts/')) {
      return handleFont(request, env);
    }
    const page = url.pathname === '/' ? '/index.html' : url.pathname;
    const res = await fetch(PAGES + page, {
      headers: { 'User-Agent': 'watch-satellite-tv-worker/1.0' },
    });
    if (res.status === 404 && page !== '/index.html') {
      return new Response('Not found', { status: 404 });
    }
    const out = new Headers(res.headers);
    out.set('Cache-Control', 'public, max-age=300');
    return new Response(res.body, { status: res.status, headers: out });
  },
};
