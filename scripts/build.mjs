// Build the Mini App static site: copy web/ -> dist/ and place the
// chosen v3 logo as dist/logo.webp. Run before every push — `push`
// uploads dist/ as-is and never runs the build.
//
// The same files are ALSO copied to docs/app/: the Mini App is hosted
// on GitHub Pages there (https://watch-satellite-tv.github.io/
// watch-satellite-tv/app/) because tgcloud.ai does not load for many
// users in Iran (ERR_CONNECTION_REFUSED) while Pages does. The backend
// stays on tgcloud — the app talks to it through
// Telegram.WebApp.Serverless.call, which routes via Telegram's own
// servers, so the static host can move without touching the API.
// Keep docs/app/ in every GitHub sync that touches web/.
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const pagesApp = join(root, 'docs', 'app');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(root, 'web'), dist, { recursive: true });

rmSync(pagesApp, { recursive: true, force: true });
mkdirSync(pagesApp, { recursive: true });
cpSync(join(root, 'web'), pagesApp, { recursive: true });

const logo = join(
  root,
  'media-generation-watch-satellite-tv-logo-v3-0-2b204f0d-e168-4ec6-aee5-bf1b6d8bb9ab.webp',
);
if (existsSync(logo)) {
  copyFileSync(logo, join(dist, 'logo.webp'));
  copyFileSync(logo, join(pagesApp, 'logo.webp'));
  console.log('logo: v3 -> dist/logo.webp + docs/app/logo.webp');
} else {
  console.warn('logo: v3 file not found, logo.webp not written');
}
console.log('build: web/ -> dist/ + docs/app/ done');
