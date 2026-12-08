# Watch Satellite TV — Worker, STATIC-ONLY (LIVE)

Status: **LIVE since 2026-12-01 ~15:00 Tehran; current URL https://mahvareh-online.reza-shakeri.workers.dev, Version e7054ad8** (font-assets deploy 2026-12-01 ~17:38). History: proxy Worker since 2026-11-30 ~13:47 (subdomain `instagram-in-telegram`, name `mahvareh`); 2026-12-01 ~12:42 subdomain changed to `mahvareh` by Reza in the dashboard and Worker renamed to `shabakehaye` (Version 8d07808d); 2026-12-01 ~15:00 cut over to fully static (no backend, no database, no tokens); 2026-12-01 ~16:52 Pages base moved to the repo root `mahvareh-online.github.io` (Worker PAGES updated, Version 87459249); 2026-12-01 ~17:38 font assets added (Version e7054ad8). BotFather Menu Button must point at the current URL.

## What it does now

Serves the static app from the GitHub Pages copy (`mahvareh-online.github.io/app`). Nothing else:

- **No `/api/*`** — POST `/api/getChannels` returns 404. The app fetches its playlists directly in the browser (both playlist hosts send `Access-Control-Allow-Origin: *`) and parses m3u client-side (`data.js`).
- **No tgcloud, no database, no secrets.** The tgcloud app still runs the bot's chat-side admin/support (`/admin`, `/stats`, support inbox) — a separate path, unaffected by this Worker.
- **Video never touches the Worker** — phones stream straight from the channel CDNs.
- **Webfonts (`GET /fonts/*`)** — two variable webfonts served from this Worker's Static Assets (`./assets/fonts/`, deployed with the Worker only — the files are never in the GitHub repo). Only the two known files are served (anything else is 404); CORS `*` so the Pages copy of the site can load them; long cache (1 year). The landing page loads them via `@font-face`.
- **Anonymous analytics** (see "Analytics" below): `POST /event` records aggregate usage events in Cloudflare Analytics Engine; `GET /stats` renders the public stats page. No IP, no user id, no query text, no free text.

## Analytics (anonymous, Cloudflare only)

- **`POST /event`** — the app's fire-and-forget beacon. Payload is
  exactly `{event, session, feed?, channel_id?}`; the allowlist is
  `app_open, feed_open, play, search, favorite_add, favorite_remove,
  report`. The Worker validates strictly (400 otherwise: unknown
  event, missing/empty/>64-char session, `feed`/`channel_id` >128
  chars or wrong type, unknown fields, body >~1 KB, malformed JSON)
  and writes ONE data point to the `satellite_tv_events` dataset
  (binding `EVENTS` in `wrangler.toml`): `indexes: [event]`,
  `blobs: [session, feed, channel_id, country]`, `doubles: [1]`.
  Country is the 2-letter code from `request.cf.country` — the
  Worker never reads `request.headers` (no IP, no User-Agent). If
  the binding is missing (local dev) the write is skipped and the
  endpoint still returns 204. Retention: 3 months.
- **`GET /stats`** — public stats page (Persian, RTL, red theme):
  daily active users (distinct sessions) for 7 days + today, top 10
  feeds, top 10 played channels (shown as `feed — host/path`,
  because channel names are never stored), totals for app opens /
  plays / searches / favorites / reports, top countries. It runs 5
  SQL queries against Analytics Engine (see `STATS_QUERIES` in
  `worker.js` — all use `sum(_sample_interval)` for
  sample-corrected counts and `count(DISTINCT blob1)` for DAU) and
  caches the render for 5 minutes. It needs the `AE_READ_TOKEN`
  Worker secret (below); without it the page says the token is not
  configured. No data yet (before the first events) shows a "no data
  yet" page, not an error.
- **Budget (Workers Free, all $0):** 100,000 Analytics Engine writes
  per day and 10,000 read queries per day. Expected volume at ~1,000
  DAU: ~10–20k events/day. The stats page uses at most ~1,440 read
  queries/day (5 queries per render, one render per 5 min).
- **Token setup (deploy-time, needs the API key, transient):**
  1. Create an API token with **Account → Analytics Engine → Read**
     (dashboard → My Profile → API Tokens → Create Token).
  2. `cd worker-proxy && wrangler secret put AE_READ_TOKEN` (paste
     the token; it lives as a Worker secret, never in a file).
  3. `wrangler deploy` from `worker-proxy/` (carries the `EVENTS`
     binding and `ACCOUNT_ID`, a public account identifier set as a
     var in `wrangler.toml` — not a secret).

## Files

- `worker.js` — statics + `POST /event` + `GET /stats` + `GET /fonts/*`
  (~360 lines, including the exported `validateEventPayload`,
  `STATS_QUERIES` and `renderStatsHtml` used by the tests in
  `static/tests/test.mjs`).
- `wrangler.toml` — deploy config (name `shabakehaye`, main `worker.js`,
  `EVENTS` Analytics Engine binding, `ACCOUNT_ID` var, `ASSETS`
  Static Assets binding for `./assets/fonts/`).
- `assets/fonts/` — the two variable webfonts (`body-vf.woff2`,
  `headings-vf.woff2`). Local only, deployed with the Worker —
  never committed to GitHub (binary files cannot be pushed via the
  snapshot API, and the owner does not want them in the repo).

## Deploy (Reza's Cloudflare account — the one behind rezashakeri.com)

Browser OAuth login is dead (Turnstile rejects the cloud browser even for Reza by hand). The only working route is the API key, transient:

```sh
python3 ~/workspace/custom-connectors/custom.cloudflare/bin/cf-deploy-gak < key.txt
# reads the Global API Key from stdin only, verifies it, then
# `wrangler deploy` from worker-proxy/ — never prints or stores the key
```

Then in BotFather: `/mybots` → @watch_satellite_tv_bot → Bot Settings →
Menu Button → Configure Menu Button → paste the workers.dev URL.

## Checks, in order

1. **GET `/`** → 200 app shell (4,068 B).
2. **GET `/app.js`** → 200 (35,960 B) and **GET `/data.js`** → 200 (54,886 B).
3. **POST `/api/getChannels`** → 404 (no backend any more — expected).
4. **POST `/event`** with `{"event":"app_open","session":"test"}` → 204; with a bad event → 400.
5. **GET `/stats`** → 200 (not-configured page until `AE_READ_TOKEN` is set; real stats once events land).
6. **GET `/fonts/body-vf.woff2`** → 200 (`font/woff2`, 103,288 B) and **GET `/fonts/headings-vf.woff2`** → 200 (197,928 B); **GET `/fonts/other.woff2`** → 404.
6. **Phone check (Reza):** open the Worker URL in a plain browser AND from the bot's Open button — channels must load and play; favorites must save (Telegram CloudStorage path is unproven until a real WebView runs it); search must return results. Then confirm a real event shows on `/stats`. If it fails, report what the phone showed — do not revert on a guess.

## Risks / unknowns (honest list)

- **workers.dev reachability in Iran is proven** (Reza's phone test 2026-11-30, VPN off, Worker URL opened in Safari) — but only his re-test after this cutover proves the static app end-to-end.
- **Free-plan headroom:** 100,000 req/day; ~4–5 static requests per session + ~10–20k event writes/day at ~1,000 DAU. $0.
- **GitHub Pages is the static source** — `scripts/build.mjs` copies `web/` → `dist/` AND `docs/app/`; every frontend change ships via GitHub sync (owner/repo `mahvareh-online`), no Worker redeploy needed. `static/` is the frontend source of truth; `web/` is a copy of it after sync #33.
- **The D1 database `satellite-tv` is unused** (created 2026-12-01, schema applied, 0.13 MB, $0 while idle). Delete only if Reza asks (`wrangler d1 delete satellite-tv`, needs the API key).
- **Rollback:** the old proxy `worker.js` is in git history (commit before 71d36142) — restore it and `wrangler deploy` to go back to tgcloud in one deploy; the tgcloud app is untouched.
