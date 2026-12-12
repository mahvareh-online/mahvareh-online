// Unit tests for the Capacitor Android / Android TV native bridge, stream
// unlocking (NO_CORS_HOSTS, http://, DASH .mpd), MediaStore chunked writes,
// and TV remote key mapping.
// Run: node --test static/tests/native-bridge.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STATIC = join(ROOT, 'static');
const ANDROID = join(ROOT, 'android');

const dataSrc = readFileSync(join(STATIC, 'data.js'), 'utf-8');
const bridgeSrc = readFileSync(join(STATIC, 'native-bridge.js'), 'utf-8');

function createBridgeContext({ mockPlugin = null, pathname = '/', search = '' } = {}) {
  const classes = new Set();
  const cssVars = new Map();
  const attrs = new Map();
  const ctx = {
    console,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    URL,
    URLSearchParams,
    devicePixelRatio: 2,
    location: { pathname, search },
    document: {
      documentElement: {
        classList: {
          add: (c) => classes.add(c),
          remove: (c) => classes.delete(c),
          contains: (c) => classes.has(c),
        },
        style: {
          setProperty: (k, v) => cssVars.set(k, v),
        },
        setAttribute: (k, v) => attrs.set(k, String(v)),
      },
    },
    __NATIVE_MEDIA_MOCK__: mockPlugin,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(dataSrc, ctx);
  vm.runInContext(bridgeSrc, ctx);
  return { ctx, classes, cssVars, attrs };
}

test('web browser mode: NativeTv is inactive and .mpd remains blocked', () => {
  const { ctx } = createBridgeContext();
  assert.equal(ctx.NativeTv.isNative(), false);
  assert.equal(ctx.NativeTv.supportsDash(), false);
  assert.equal(ctx.NativeTv.supportsHttp(), false);
  assert.equal(ctx.NativeTv.supportsNoCors(), false);
  assert.equal(ctx.NativeTv.supportsMediaStore(), false);
  assert.equal(ctx.isUnplayableUrl('https://stream.example.com/live.mpd'), true);
  assert.equal(ctx.isNoCorsUrl('https://live-aburayhan1108.telewebion.ir/ek/karoon/live/576p/index.m3u8'), true);
});

test('Capacitor Android native mode unlocks DASH .mpd, http://, and NO_CORS_HOSTS', async () => {
  const listeners = new Map();
  const mockPlugin = {
    addListener: (ev, fn) => { listeners.set(ev, fn); },
    getEnvironment: async () => ({
      isNative: true,
      isTv: false,
      sdkInt: 35,
      supportsDash: true,
      supportsHttp: true,
      supportsNoCors: true,
      supportsMediaStore: true,
      supportsPip: true,
    }),
  };
  const { ctx, classes } = createBridgeContext({ mockPlugin });
  await ctx.NativeTv.init();

  assert.equal(ctx.NativeTv.isNative(), true);
  assert.equal(ctx.NativeTv.isTv(), false);
  assert.equal(ctx.NativeTv.supportsDash(), true);
  assert.equal(ctx.NativeTv.supportsHttp(), true);
  assert.equal(ctx.NativeTv.supportsNoCors(), true);
  assert.equal(ctx.NativeTv.supportsPip(), true);
  assert.equal(classes.has('native-android'), true);
  assert.equal(classes.has('native-android-tv'), false);

  // DASH .mpd is now playable via Media3 ExoPlayer, while dead URLs stay blocked
  assert.equal(ctx.isUnplayableUrl('https://stream.example.com/live.mpd'), false);
  assert.equal(ctx.isUnplayableUrl('https://ca-rt.onetv.app/hls/x.m3u8'), true);
  assert.equal(ctx.isUnplayableUrl('https://ncdn.telewebion.ir/ifilm/live/playlist.m3u8'), true);

  // buildFeedRows preserves both http:// and .mpd streams when native ExoPlayer is active
  const sampleM3u = [
    '#EXTM3U',
    '#EXTINF:-1 group-title="خبر",IRIB HTTP',
    'http://example.com/live/irib1.m3u8',
    '#EXTINF:-1 group-title="ورزش",DASH Live',
    'https://example.com/live/sport.mpd',
    '#EXTINF:-1 group-title="عمومی",Telewebion Alt',
    'https://live-aburayhan1108.telewebion.ir/ek/karoon/live/576p/index.m3u8',
    '#EXTINF:-1 group-title="رادیو",IRIB Radio',
    'https://ncdn.telewebion.ir/radio/javan/playlist.m3u8',
  ].join('\n');

  const rows = ctx.buildFeedRows('us', { us: sampleM3u });
  assert.equal(rows.length, 4);
  assert.equal(rows.some((r) => r.tier === 'http'), true);
  assert.equal(rows.some((r) => r.url.endsWith('.mpd')), true);
  assert.equal(rows.some((r) => r.url.includes('live-aburayhan1108.telewebion.ir')), true);
  assert.equal(rows.some((r) => r.url.includes('ncdn.telewebion.ir/radio')), true);
});

test('saveBlobToMediaStore streams large payloads in 512 KB chunks without data loss', async () => {
  const chunks = [];
  let finished = null;
  const mockPlugin = {
    beginMediaWrite: async ({ filename, mimeType }) => {
      assert.equal(filename, 'IRIB1-part1.mp4');
      assert.equal(mimeType, 'video/mp4');
      return { sessionId: 'sess-42' };
    },
    appendMediaChunk: async ({ sessionId, data }) => {
      assert.equal(sessionId, 'sess-42');
      chunks.push(Buffer.from(data, 'base64'));
      return { bytesWritten: chunks.reduce((s, b) => s + b.length, 0) };
    },
    finishMediaWrite: async ({ sessionId }) => {
      assert.equal(sessionId, 'sess-42');
      finished = Buffer.concat(chunks);
      return { uri: 'content://media/external/video/media/99', displayName: 'IRIB1-part1.mp4', bytesWritten: finished.length };
    },
  };
  const { ctx } = createBridgeContext({ mockPlugin });

  // 1.1 MB synthetic MP4 payload -> should split into 3 chunks (512K + 512K + remainder)
  const payload = new Uint8Array(1100 * 1024);
  for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;

  const res = await ctx.NativeTv.saveBlobToMediaStore(payload, 'IRIB1-part1.mp4', 'video/mp4');
  assert.equal(res.ok, true);
  assert.equal(chunks.length, 3);
  assert.equal(res.bytesWritten, payload.length);
  assert.equal(Buffer.compare(finished, Buffer.from(payload)), 0);
});

test('saveBlobToMediaStore aborts cleanly on chunk write failure', async () => {
  let abortedSession = null;
  const mockPlugin = {
    beginMediaWrite: async () => ({ sessionId: 'sess-err' }),
    appendMediaChunk: async () => { throw new Error('disk full'); },
    abortMediaWrite: async ({ sessionId }) => { abortedSession = sessionId; },
  };
  const { ctx } = createBridgeContext({ mockPlugin });

  const res = await ctx.NativeTv.saveBlobToMediaStore(new Uint8Array([1, 2, 3, 4]), 'test.mp4', 'video/mp4');
  assert.equal(res.ok, false);
  assert.equal(abortedSession, 'sess-err');
});

test('Android TV remote key mapping and event forwarding work end-to-end', async () => {
  const pluginListeners = new Map();
  const mockPlugin = {
    addListener: (ev, fn) => { pluginListeners.set(ev, fn); },
    getEnvironment: async () => ({
      isNative: true,
      isTv: true,
      sdkInt: 34,
      supportsDash: true,
      supportsHttp: true,
      supportsNoCors: true,
      supportsMediaStore: true,
      supportsPip: false,
    }),
  };
  const { ctx, classes } = createBridgeContext({ mockPlugin, pathname: '/tv/index.html' });
  await ctx.NativeTv.init();

  assert.equal(ctx.NativeTv.isTv(), true);
  assert.equal(ctx.NativeTv.supportsPip(), false);
  assert.equal(classes.has('native-android-tv'), true);

  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('DPAD_UP'), 'ArrowUp');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('DPAD_DOWN'), 'ArrowDown');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('DPAD_LEFT'), 'ArrowLeft');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('DPAD_RIGHT'), 'ArrowRight');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('DPAD_CENTER'), 'Enter');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('BACK'), 'Escape');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('CHANNEL_UP'), 'ChannelUp');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('CHANNEL_DOWN'), 'ChannelDown');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('MEDIA_PLAY_PAUSE'), 'MediaPlayPause');
  assert.equal(ctx.NativeTv.mapRemoteKeyToDomKey('5'), '5');

  const received = [];
  ctx.NativeTv.on('remoteKey', (e) => received.push(e.key));
  pluginListeners.get('remoteKey')({ key: 'CHANNEL_UP' });
  assert.deepEqual(received, ['CHANNEL_UP']);
});

test('measureElementBounds converts CSS pixels to physical pixels using devicePixelRatio', () => {
  const { ctx } = createBridgeContext();
  const bounds = ctx.NativeTv.measureElementBounds({
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 320, height: 180 }),
  });
  assert.deepEqual({ ...bounds }, { x: 20, y: 40, width: 640, height: 360, dpr: 2 });
});

test('Android Capacitor + Kotlin native project integrity checks', () => {
  const requiredFiles = [
    'capacitor.config.json',
    'android/build.gradle',
    'android/variables.gradle',
    'android/app/build.gradle',
    'android/app/src/main/AndroidManifest.xml',
    'android/app/src/mobile/AndroidManifest.xml',
    'android/app/src/tv/AndroidManifest.xml',
    'android/app/src/tv/res/values/strings.xml',
    'android/app/src/tv/res/drawable/tv_banner.png',
    'android/app/src/main/res/layout/native_player_view.xml',
    'android/app/src/main/res/xml/network_security_config.xml',
    'android/app/src/main/java/com/mahvarehonline/app/MainActivity.kt',
    'android/app/src/main/java/com/mahvarehonline/app/PlaybackService.kt',
    'android/app/src/main/java/com/mahvarehonline/app/NativeMediaPlugin.kt',
    'android/app/src/main/java/com/mahvarehonline/app/MediaStoreWriter.kt',
    'android/app/src/main/java/com/mahvarehonline/app/NativeHlsRecorder.kt',
  ];
  for (const rel of requiredFiles) {
    assert.equal(existsSync(join(ROOT, rel)), true, `Missing required file: ${rel}`);
  }
  assert.equal(
    existsSync(join(ANDROID, 'app/src/main/java/com/mahvarehonline/app/MainActivity.java')),
    false,
    'Legacy MainActivity.java must be removed so MainActivity.kt does not collide',
  );
  assert.equal(
    existsSync(join(ANDROID, 'app/src/main/java/io/github/mahvarehonline/app')),
    false,
    'Old io.github.mahvarehonline.app package directory must be removed',
  );

  const mainManifest = readFileSync(join(ANDROID, 'app/src/main/AndroidManifest.xml'), 'utf-8');
  assert.match(mainManifest, /android:usesCleartextTraffic="true"/);
  assert.match(mainManifest, /\.PlaybackService/);
  assert.match(mainManifest, /\$\{applicationId\}\.fileprovider/);

  const mobileManifest = readFileSync(join(ANDROID, 'app/src/mobile/AndroidManifest.xml'), 'utf-8');
  assert.match(mobileManifest, /android\.intent\.category\.LAUNCHER/);
  assert.match(mobileManifest, /android:supportsPictureInPicture="true"/);
  assert.doesNotMatch(mobileManifest, /LEANBACK_LAUNCHER/);

  const tvManifest = readFileSync(join(ANDROID, 'app/src/tv/AndroidManifest.xml'), 'utf-8');
  assert.match(tvManifest, /android\.intent\.category\.LEANBACK_LAUNCHER/);
  assert.match(tvManifest, /android\.hardware\.touchscreen[\s\S]*android:required="false"/);
  assert.match(tvManifest, /android:banner="@drawable\/tv_banner"/);
  assert.match(tvManifest, /android:screenOrientation="landscape"/);

  const appGradle = readFileSync(join(ANDROID, 'app/build.gradle'), 'utf-8');
  assert.match(appGradle, /applicationId\s+"com\.mahvarehonline\.app"/);
  assert.match(appGradle, /buildConfig\s+true/);
  assert.match(appGradle, /productFlavors\s*\{/);
  assert.match(appGradle, /applicationIdSuffix\s+"\.tv"/);
  assert.match(appGradle, /IS_TV_FLAVOR/);
  assert.match(appGradle, /org\.jetbrains\.kotlin\.android/);
  assert.match(appGradle, /media3-exoplayer-hls/);
  assert.match(appGradle, /media3-exoplayer-dash/);
  assert.match(appGradle, /media3-session/);
  assert.match(appGradle, /media3-datasource-okhttp/);
  assert.match(appGradle, /tvImplementation\s+"androidx\.leanback:leanback/);

  const mainKt = readFileSync(join(ANDROID, 'app/src/main/java/com/mahvarehonline/app/MainActivity.kt'), 'utf-8');
  assert.match(mainKt, /package com\.mahvarehonline\.app/);
  assert.match(mainKt, /registerPlugin\(NativeMediaPlugin::class\.java\)/);
  assert.match(mainKt, /dispatchKeyEvent/);
  assert.match(mainKt, /BuildConfig\.IS_TV_FLAVOR/);
  assert.match(mainKt, /\/tv\/index\.html/);
  assert.match(mainKt, /WindowCompat\.setDecorFitsSystemWindows/);
  assert.match(mainKt, /BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE/);
  assert.match(mainKt, /detectNavMode/);
  assert.match(mainKt, /isVerticalScrollBarEnabled\s*=\s*false/);
  assert.match(mainKt, /isHorizontalScrollBarEnabled\s*=\s*false/);
  assert.match(mainKt, /CoordinatorLayout\.LayoutParams/);
  assert.match(mainKt, /setTheme\(R\.style\.AppTheme_NoActionBar\)/);
  assert.match(mainKt, /R\.layout\.native_player_view/);
  assert.match(mainKt, /textZoom\s*=\s*100/);
  assert.match(mainKt, /SYSTEM_UI_FLAG_IMMERSIVE_STICKY/);

  const playerLayoutXml = readFileSync(join(ANDROID, 'app/src/main/res/layout/native_player_view.xml'), 'utf-8');
  assert.match(playerLayoutXml, /app:surface_type="texture_view"/);
  assert.match(playerLayoutXml, /app:use_artwork="false"/);

  const stylesXml = readFileSync(join(ANDROID, 'app/src/main/res/values/styles.xml'), 'utf-8');
  assert.match(stylesXml, /android:windowBackground">@drawable\/splash/);
  assert.doesNotMatch(stylesXml, /android:background">@drawable\/splash/);

  const pluginKt = readFileSync(join(ANDROID, 'app/src/main/java/com/mahvarehonline/app/NativeMediaPlugin.kt'), 'utf-8');
  assert.match(pluginKt, /ContextCompat\.getMainExecutor/);
  assert.doesNotMatch(pluginKt, /MoreExecutors\.directExecutor/);
  assert.match(pluginKt, /PlaybackService\.activePlayer/);
  assert.match(pluginKt, /resolveRenderPlayer/);

  const phoneHtml = readFileSync(join(STATIC, 'index.html'), 'utf-8');
  const tvHtml = readFileSync(join(STATIC, 'tv/index.html'), 'utf-8');
  const phoneCss = readFileSync(join(STATIC, 'styles.css'), 'utf-8');
  const tvCss = readFileSync(join(STATIC, 'tv/styles.css'), 'utf-8');
  const tvJs = readFileSync(join(STATIC, 'tv/app.js'), 'utf-8');
  assert.match(phoneHtml, /viewport-fit=cover/);
  assert.match(tvHtml, /viewport-fit=cover/);
  assert.match(tvHtml, /id="tvSidebar"/);
  assert.match(tvHtml, /id="tvStage"/);
  assert.match(tvHtml, /id="stageTitle"/);
  assert.doesNotMatch(tvHtml, /<video[^>]*\bcontrols\b/);
  assert.match(phoneCss, /html\.native-android[\s\S]*scrollbar-width:\s*none/);
  assert.match(tvCss, /html\.native-android[\s\S]*scrollbar-width:\s*none/);
  assert.match(tvCss, /\.tv-shell[\s\S]*display:\s*flex/);
  assert.match(tvCss, /\.tv-sidebar[\s\S]*flex:\s*0 0 var\(--sidebar-w\)/);
  assert.match(tvCss, /\.tile-media[\s\S]*aspect-ratio:\s*16 \/ 9/);
  assert.match(tvCss, /\.tile-logo-wrap[\s\S]*width:\s*74px/);
  assert.match(tvCss, /\.player-overlay\.hud-hidden\s+\.player-bar/);
  assert.match(tvJs, /towardSidebar\s*=\s*isRtl\(\)\s*\?\s*'right'\s*:\s*'left'/);
  assert.match(tvJs, /activeChipIndex/);
  assert.match(tvJs, /function showPlayerHud\(/);
  assert.match(tvJs, /function hidePlayerHud\(/);
});

test('safe-area insets sync across gesture, 3-button, landscape side-nav, and immersive fullscreen', async () => {
  const pluginListeners = new Map();
  const mockPlugin = {
    addListener: async (ev, cb) => { pluginListeners.set(ev, cb); return { remove: async () => {} }; },
    getEnvironment: async () => ({
      isNative: true,
      isTv: false,
      insets: { top: 36, bottom: 20, left: 0, right: 0, navMode: 'gesture', isFullscreen: false },
    }),
  };
  const { ctx, cssVars, attrs } = createBridgeContext({ mockPlugin });
  await ctx.NativeTv.init();

  assert.equal(cssVars.get('--safe-top'), '36px');
  assert.equal(cssVars.get('--safe-bottom'), '20px');
  assert.equal(attrs.get('data-nav-mode'), 'gesture');

  const updates = [];
  ctx.NativeTv.on('insetsChange', (ev) => updates.push(ev));

  // Switch to 3-button navigation (portrait)
  pluginListeners.get('insetsChange')({ top: 36, bottom: 48, left: 0, right: 0, navMode: 'three-button' });
  assert.equal(cssVars.get('--safe-bottom'), '48px');
  assert.equal(attrs.get('data-nav-mode'), 'three-button');

  // Rotate to landscape with 3-button nav on right edge + invalid negative top clamped
  pluginListeners.get('insetsChange')({ top: -5, bottom: 0, left: 32, right: 48, navMode: 'three-button' });
  assert.equal(cssVars.get('--safe-top'), '0px');
  assert.equal(cssVars.get('--safe-left'), '32px');
  assert.equal(cssVars.get('--safe-right'), '48px');

  // Swipe-up / immersive fullscreen hides system bars
  pluginListeners.get('insetsChange')({ top: 0, bottom: 0, left: 0, right: 0, navMode: 'none', isFullscreen: true });
  assert.equal(cssVars.get('--safe-bottom'), '0px');
  assert.equal(attrs.get('data-nav-mode'), 'none');
  assert.equal(updates.length, 3);
  assert.equal(ctx.NativeTv.getSafeInsets().isFullscreen, true);
});
