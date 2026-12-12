// Patches the generated android/ project for phone + Android TV:
// - AndroidManifest: Leanback launcher, TV banner, optional leanback/
//   touchscreen features (one APK installs on phones AND TVs),
//   cleartext off (streams are https).
// - Launcher icons (all densities + adaptive) and 320x180 TV banner,
//   generated from ../static/icon-512.png with sharp.
// Idempotent: safe to run after every `cap sync` / fresh `cap add android`.
// CI runs this because android/ is regenerated there, not committed.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const android = join(root, 'android');
const main = join(android, 'app', 'src', 'main');
const manifestPath = join(main, 'AndroidManifest.xml');
if (!existsSync(manifestPath)) {
  console.error('android/ not found — run `npx cap add android` first');
  process.exit(1);
}

let m = readFileSync(manifestPath, 'utf8');
const once = (marker, insert, anchor) => {
  if (!m.includes(marker)) m = m.replace(anchor, insert + anchor);
};

// Optional TV features so the same APK installs everywhere.
once('android.software.leanback',
  '    <uses-feature android:name="android.software.leanback" android:required="false" />\n' +
  '    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />\n',
  '    <application');
// TV banner + no cleartext on <application ...>
if (!m.includes('android:banner')) {
  m = m.replace('<application', '<application android:banner="@drawable/tv_banner" android:usesCleartextTraffic="false"');
}
// Leanback launcher category next to the normal LAUNCHER category.
once('LEANBACK_LAUNCHER',
  '                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />\n',
  '            </intent-filter>');
writeFileSync(manifestPath, m);

// App name in strings.xml
const stringsPath = join(main, 'res', 'values', 'strings.xml');
if (existsSync(stringsPath)) {
  let s = readFileSync(stringsPath, 'utf8');
  s = s.replace(/(<string name="app_name">)[^<]*(<\/string>)/, '$1Mahvareh Online$2');
  s = s.replace(/(<string name="title_activity_main">)[^<]*(<\/string>)/, '$1Mahvareh Online$2');
  writeFileSync(stringsPath, s);
}

// Icons + banner from the current logo.
const logo = join(root, '..', 'static', 'icon-512.png');
const densities = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, px] of Object.entries(densities)) {
  const dir = join(main, 'res', `mipmap-${d}`);
  mkdirSync(dir, { recursive: true });
  await sharp(logo).resize(px, px).png().toFile(join(dir, 'ic_launcher.png'));
  await sharp(logo).resize(px, px).png().toFile(join(dir, 'ic_launcher_round.png'));
  // Adaptive foreground: artwork at ~66% centered, transparent padding.
  const fg = Math.round(px * 2.25); // 108dp canvas
  const art = Math.round(fg * 0.66);
  const artBuf = await sharp(logo).resize(art, art).png().toBuffer();
  await sharp({ create: { width: fg, height: fg, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: artBuf, gravity: 'center' }]).png()
    .toFile(join(dir, 'ic_launcher_foreground.png'));
}
// Adaptive background = logo red.
const bgPath = join(main, 'res', 'values', 'ic_launcher_background.xml');
writeFileSync(bgPath,
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#C8102E</color>\n</resources>\n');

// TV banner 320x180: logo centered on app dark background.
const drawable = join(main, 'res', 'drawable');
mkdirSync(drawable, { recursive: true });
const bannerArt = await sharp(logo).resize(180, 180).png().toBuffer();
await sharp({ create: { width: 320, height: 180, channels: 4, background: { r: 13, g: 13, b: 15, alpha: 1 } } })
  .composite([{ input: bannerArt, gravity: 'center' }]).png()
  .toFile(join(drawable, 'tv_banner.png'));

console.log('android/ patched: leanback + banner + icons (phone & TV, one APK)');
