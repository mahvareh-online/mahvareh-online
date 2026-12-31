// Patches the generated android/ project for phone + Android TV:
// - AndroidManifest: Leanback launcher, TV banner, optional leanback/
//   touchscreen features (one APK installs on phones AND TVs),
//   cleartext off (streams are https).
// - Launcher icons (all densities + adaptive) and 320x180 TV banner,
//   generated from ../static/icon-512.png with sharp.
// - No splash at all (Reza, 2026-12-13: «کلا اسپلش اسکرین اولیه
//   رو نمی خوام»): Capacitor's default white splash (blue X) and
//   the later dark+red-logo splash are both gone — splash
//   drawables are plain #0d0d0f, the launch theme has no splash
//   drawable, and the Android 12+ system splash gets a
//   transparent icon. The app opens straight to the dark UI.
// - MainActivity: live-load UI from GitHub Pages (phone /app/,
//   TV /tv/) with bundled www/ fallback + localStorage migration;
//   native TV detection (UiMode television / Leanback feature)
//   picks the TV URL; the JS boot router in
//   sync-www.mjs is only a fallback for odd firmware. It also routes
//   the Android Back button into the page (one step back at a time:
//   player -> grid, search -> feed) and only exits at the root, and
//   installs a WebChromeClient subclass that really shows HTML5
//   fullscreen custom views (Capacitor's default instantly cancels
//   them, so ⛶ did nothing on Reza's TV, 2026-12-13).
// - Release signing + version: app/build.gradle gets versionCode 3 /
//   versionName "1.0.2" (DLNA cast bridge, 2026-12-31) and a release signingConfig read from env
//   (KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD).
//   No env = unsigned release build, so local patching still works;
//   CI release job supplies the secrets. Keystore never in repo.
// Idempotent: safe to run after every `cap sync` / fresh `cap add android`.
// CI runs this because android/ is regenerated there, not committed.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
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

// DLNA cast: SSDP discovery needs Wi-Fi multicast.
once('CHANGE_WIFI_MULTICAST_STATE',
  '    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />\n' +
  '    <uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />\n',
  '    <application');
once('WRITE_EXTERNAL_STORAGE',
  '    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />\n',
  '    <application');
// Optional TV features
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

// TV banner: FULL-BLEED 16:9 (Reza, 2026-12-13: «لوگوی
// اپلیکیشن هم بساز و جوری که کادر رو پر کنه و کناره هاش رو
// expand کن» — the old banner was the square logo centered on
// dark, leaving dark bars on both sides of the launcher tile).
// The canvas is the logo's own vertical red gradient extended
// edge to edge (stops sampled from icon-512.png: 242,64,60 at
// the top to 165,16,54 at the bottom), and the square artwork
// is composited full-height in the center with its left/right
// edges alpha-faded into that gradient, so there is no square
// seam, no dark bar, and the baked white rounded corners of
// the icon fade out instead of showing as white triangles.
const drawable = join(main, 'res', 'drawable');
mkdirSync(drawable, { recursive: true });
async function makeBanner(w, h, outPath) {
  const bgSvg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">` +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#f2403c"/>' +
    '<stop offset="0.25" stop-color="#e1343a"/>' +
    '<stop offset="0.5" stop-color="#cd2838"/>' +
    '<stop offset="0.75" stop-color="#b91c39"/>' +
    '<stop offset="1" stop-color="#a51036"/>' +
    `</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`;
  // Horizontal alpha mask: transparent at both edges, opaque in
  // the middle 70% — the artwork melts into the gradient.
  const maskSvg = `<svg width="${h}" height="${h}" xmlns="http://www.w3.org/2000/svg">` +
    '<defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#000"/>' +
    '<stop offset="0.15" stop-color="#fff"/>' +
    '<stop offset="0.85" stop-color="#fff"/>' +
    '<stop offset="1" stop-color="#000"/>' +
    `</linearGradient></defs><rect width="${h}" height="${h}" fill="url(#m)"/></svg>`;
  const art = await sharp(logo).resize(h, h).ensureAlpha()
    .composite([{ input: Buffer.from(maskSvg), blend: 'dest-in' }])
    .png().toBuffer();
  await sharp(Buffer.from(bgSvg))
    .composite([{ input: art, gravity: 'center' }]).png()
    .toFile(outPath);
}
// 320x180 is the xhdpi banner size; ship density variants so
// the big launcher tile is not an upscaled blur, plus the
// plain drawable/ fallback.
await makeBanner(320, 180, join(drawable, 'tv_banner.png'));
for (const [d, w, h] of [['xhdpi', 320, 180], ['xxhdpi', 480, 270], ['xxxhdpi', 640, 360]]) {
  const dir = join(main, 'res', `drawable-${d}`);
  mkdirSync(dir, { recursive: true });
  await makeBanner(w, h, join(dir, 'tv_banner.png'));
}

// --- No splash: plain dark drawables, no logo ---
// Overwrite Capacitor's default white splash.png wherever it
// exists with a plain #0d0d0f canvas (original dimensions kept),
// so nothing — no blue X, no red logo — flashes at launch.
const DARK = { r: 13, g: 13, b: 15, alpha: 1 }; // #0d0d0f, app bg
let splashCount = 0;
for (const entry of readdirSync(join(main, 'res'))) {
  if (!/^drawable(-land|-port)?(-[a-z]+)?$/.test(entry)) continue;
  const splashPath = join(main, 'res', entry, 'splash.png');
  if (!existsSync(splashPath)) continue;
  const meta = await sharp(splashPath).metadata();
  const buf = await sharp({ create: { width: meta.width, height: meta.height, channels: 4, background: DARK } })
    .png().toBuffer();
  writeFileSync(splashPath, buf);
  splashCount++;
}
// Transparent icon for the Android 12+ system splash, so the
// launcher logo does not show there either.
writeFileSync(join(drawable, 'splash_icon_transparent.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<shape xmlns:android="http://schemas.android.com/apk/res/android"\n' +
  '    android:shape="rectangle">\n' +
  '    <solid android:color="@android:color/transparent" />\n' +
  '</shape>\n');

// Dark window backgrounds so no white shows before the UI.
// (AppTheme.NoActionBar ships android:background @null = white.)
const stylesPath = join(main, 'res', 'values', 'styles.xml');
if (existsSync(stylesPath)) {
  let st = readFileSync(stylesPath, 'utf8');
  // Deterministic whole-block rewrites: idempotent by construction.
  st = st.replace(/<style name="AppTheme\.NoActionBar"[\s\S]*?<\/style>/,
    '<style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">\n' +
    '        <item name="windowActionBar">false</item>\n' +
    '        <item name="windowNoTitle">true</item>\n' +
    '        <item name="android:background">#0d0d0f</item>\n' +
    '        <item name="android:windowBackground">#0d0d0f</item>\n' +
    '    </style>');
  st = st.replace(/<style name="AppTheme\.NoActionBarLaunch"[\s\S]*?<\/style>/,
    '<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n' +
    '        <item name="android:background">#0d0d0f</item>\n' +
    '        <item name="android:windowBackground">#0d0d0f</item>\n' +
    '    </style>');
  writeFileSync(stylesPath, st);
}
// Android 12+ system splash: dark bg + transparent icon (no logo),
// handing off to the launch theme above (same plain dark).
const v31Dir = join(main, 'res', 'values-v31');
mkdirSync(v31Dir, { recursive: true });
writeFileSync(join(v31Dir, 'styles.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n\n' +
  '    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n' +
  '        <item name="android:background">#0d0d0f</item>\n' +
  '        <item name="android:windowBackground">#0d0d0f</item>\n' +
  '        <item name="android:windowSplashScreenBackground">#0d0d0f</item>\n' +
  '        <item name="android:windowSplashScreenAnimatedIcon">@drawable/splash_icon_transparent</item>\n' +
  '        <item name="android:windowSplashScreenIconBackgroundColor">#0d0d0f</item>\n' +
  '    </style>\n\n</resources>\n');

// --- MainActivity: native TV detection ---
// Deterministic rewrite (idempotent). On a TV, load the TV UI
// directly instead of relying on WebView UA/screen heuristics.
const activityPath = join(main, 'java', 'com', 'mahvareh', 'watchtv', 'MainActivity.java');
mkdirSync(dirname(activityPath), { recursive: true });
writeFileSync(activityPath, `package com.mahvareh.watchtv;

import android.Manifest;
import android.app.DownloadManager;
import android.app.UiModeManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;


// Generated by android-app/scripts/patch-android.mjs — do not edit
// the copy under android/ (regenerated in CI).
//
// Live-load UI (Reza, 2026-12-21: «اندروید هم زنده از سایت بخونه»):
// the app loads the same live UI as web/iOS from GitHub Pages
// (phone: /app/, TV: /tv/), so site updates reach Android without
// an APK update. The bundled www/ UI stays as fallback: if the
// remote page never signals ready (pageReady bridge / page
// finished) within REMOTE_TIMEOUT_MS, or its main document errors
// before ready, the bundled copy loads instead. Once the live page
// has rendered, NEVER switch: on TV the page renders long before
// onPageFinished (slow subresources), so the old 12s watchdog +
// any-subresource error yanked a working online UI back to the
// bundled copy seconds after it appeared (Reza, 2026-12-25). Capacitor's server.url was not
// used: it is a single URL (no phone/TV split) and its errorPath
// cannot carry the localStorage migration below.
//
// Origin change: bundled UI runs on https://localhost, live UI on
// https://mahvareh-online.github.io — different localStorage.
// Before switching, we snapshot the app keys from the bundled
// origin and write them into the live origin (only where absent),
// so favorites/history/language/user id survive the move.
public class MainActivity extends BridgeActivity {

    private static final String LIVE_PHONE_URL = "https://mahvareh-online.github.io/app/";
    private static final String LIVE_TV_URL = "https://mahvareh-online.github.io/tv/";
    private static final long REMOTE_TIMEOUT_MS = 30000;
    private static final long BUNDLED_WAIT_MS = 4000;
    private static final String[] MIGRATE_KEYS = {
            "msat_favs_v1", "msat_history_v1", "msat_lang",
            "msat_sub_settings_v1", "msat_user"
    };

    // HTML5 fullscreen custom view (element requestFullscreen).
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private int originalSystemUiVisibility;

    // Live-load state machine: bundled -> remote -> done | fallback.
    private String liveUrl;
    private String fallbackUrl;
    private String phase = "bundled";
    private String migratedJson;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable remoteTimeout;
    private Runnable bundledWait;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        installFullscreenChromeClient();
        installRecordingBridge();
        boolean tv = isTelevision();
        liveUrl = tv ? LIVE_TV_URL : LIVE_PHONE_URL;
        String appUrl = getBridge() != null ? getBridge().getAppUrl() : null;
        if (appUrl != null && !appUrl.endsWith("/")) appUrl += "/";
        fallbackUrl = appUrl != null ? appUrl + (tv ? "tv/index.html" : "") : null;
        installLiveLoadClient();
        if (tv && fallbackUrl != null) {
            // Bundled TV UI first (also the migration source), then live.
            getBridge().getWebView().loadUrl(fallbackUrl);
        }
        // If the bundled page never finishes, go live without migration.
        bundledWait = new Runnable() {
            @Override
            public void run() {
                if ("bundled".equals(phase)) loadLive();
            }
        };
        handler.postDelayed(bundledWait, BUNDLED_WAIT_MS);
    }

    // Deprecated error callback: works on every API level
    // (minSdk 22); the timeout covers HTTP errors/hangs.
    private void installLiveLoadClient() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        getBridge().getWebView().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if ("bundled".equals(phase) && isBundledUrl(url)) {
                    injectSource(view, "local");
                    snapshotAndGoLive(view);
                } else if ("remote".equals(phase) && isLiveUrl(url)) {
                    phase = "done";
                    cancelTimers();
                    injectSource(view, "online");
                    injectMigration(view);
                } else if ("done".equals(phase) && isLiveUrl(url)) {
                    injectSource(view, "online");
                } else if ("fallback".equals(phase) && isBundledUrl(url)) {
                    injectSource(view, "local");
                }
            }


            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode,
                                        String description, String failingUrl) {
                // Deprecated callback fires for SUBRESOURCES too;
                // only the live main document failing before ready
                // means fallback. A dead logo/font/script on an
                // otherwise rendered page must not switch UIs.
                if ("remote".equals(phase) && isLiveMainUrl(failingUrl)) {
                    loadFallback(view);
                    return;
                }
                super.onReceivedError(view, errorCode, description, failingUrl);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if ("remote".equals(phase) && request != null
                        && request.isForMainFrame()
                        && isLiveMainUrl(String.valueOf(request.getUrl()))) {
                    loadFallback(view);
                    return;
                }
                super.onReceivedError(view, request, error);
            }

        });
    }

    private boolean isLiveUrl(String url) {
        return url != null && url.startsWith("https://mahvareh-online.github.io/");
    }

    // The live main document itself (not a subresource on the host).
    private boolean isLiveMainUrl(String url) {
        if (url == null || liveUrl == null) return false;
        String clean = url.split("[?#]")[0];
        return clean.equals(liveUrl) || clean.equals(liveUrl + "index.html");
    }

    // Live page rendered (bridge pageReady): lock in online mode.
    // After this, no timer or subresource error may switch to the
    // bundled UI. Migration still runs exactly once here if the
    // page beat onPageFinished to it.
    private void onLiveReady() {
        if (!"remote".equals(phase)) return;
        phase = "done";
        cancelTimers();
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView view = getBridge().getWebView();
            injectSource(view, "online");
            injectMigration(view);
        }
    }

    private boolean isBundledUrl(String url) {
        if (url == null || fallbackUrl == null) return false;
        String host = Uri.parse(url).getHost();
        String fallbackHost = Uri.parse(fallbackUrl).getHost();
        return host != null && host.equals(fallbackHost);
    }

    private void snapshotAndGoLive(final WebView view) {
        StringBuilder js = new StringBuilder("(function(){try{var o={};");
        for (String key : MIGRATE_KEYS) {
            js.append("var v=localStorage.getItem('").append(key).append("');")
              .append("if(v!==null)o['").append(key).append("']=v;");
        }
        js.append("return btoa(unescape(encodeURIComponent(JSON.stringify(o))));}catch(e){return '';}})()");
        view.evaluateJavascript(js.toString(), new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                migratedJson = value;
                if ("bundled".equals(phase)) loadLive();
            }
        });
    }

    private void loadLive() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        phase = "remote";
        if (bundledWait != null) handler.removeCallbacks(bundledWait);
        final WebView view = getBridge().getWebView();
        view.loadUrl(liveUrl);
        remoteTimeout = new Runnable() {
            @Override
            public void run() {
                if ("remote".equals(phase)) loadFallback(view);
            }
        };
        handler.postDelayed(remoteTimeout, REMOTE_TIMEOUT_MS);
    }

    private void loadFallback(WebView view) {
        phase = "fallback";
        cancelTimers();
        if (fallbackUrl != null) view.loadUrl(fallbackUrl);
    }

    private void cancelTimers() {
        if (remoteTimeout != null) handler.removeCallbacks(remoteTimeout);
        if (bundledWait != null) handler.removeCallbacks(bundledWait);
    }

    // Write snapshot keys into the live origin only where absent,
    // so a returning live user never loses newer data. Reload once
    // if anything was written so the UI picks favorites up.
    // Snapshot is base64(JSON) from the bundled origin.
    private void injectMigration(WebView view) {
        if (migratedJson == null) return;
        String b64 = migratedJson.replaceAll("[^A-Za-z0-9+/=]", "");
        migratedJson = null;
        if (b64.isEmpty()) return;
        String js = "(function(){try{var data=JSON.parse(decodeURIComponent(escape(atob('"
                + b64 + "'))));var wrote=false;"
                + "for(var k in data){if(localStorage.getItem(k)===null){"
                + "localStorage.setItem(k,data[k]);wrote=true;}}"
                + "if(wrote)location.reload();}catch(e){}})()";
        view.evaluateJavascript(js, null);
    }


    // --- Recording save bridge + source indicator ---
    // Android WebView silently drops blob: a[download] clicks, so
    // recordings never saved (Reza, 2026-12-24). The page streams
    // the blob here in base64 chunks; we write a temp file, then
    // publish to Downloads/Mahvareh Online (MediaStore on API 29+,
    // public Downloads with legacy permission below that, app
    // Downloads folder as last resort) and toast the result.
    private static final int REQ_WRITE_DOWNLOADS = 4711;
    private RecSave pendingLegacySave;

    private static class RecSave {
        String name;
        String mime;
        File tmp;
        OutputStream out;
    }

    public class RecordingBridge {
        private final Map<String, RecSave> saves = new HashMap<>();

        // Live phone/TV page calls this as soon as its UI renders,
        // long before onPageFinished on a slow TV. Bundled/fallback
        // pages calling it are ignored (phase guard in onLiveReady).
        @JavascriptInterface
        public void pageReady() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    onLiveReady();
                }
            });
        }

        @JavascriptInterface
        public String saveRecordingStart(String name, String mime) {
            try {
                RecSave s = new RecSave();
                s.name = sanitizeFileName(name);
                s.mime = (mime == null || mime.isEmpty()) ? "video/mp4" : mime;
                s.tmp = File.createTempFile("rec-", ".part", getCacheDir());
                s.out = new FileOutputStream(s.tmp);
                String id = UUID.randomUUID().toString();
                saves.put(id, s);
                return id;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean saveRecordingChunk(String id, String base64) {
            RecSave s = saves.get(id);
            if (s == null || s.out == null) return false;
            try {
                s.out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveRecordingFinish(final String id) {
            final RecSave s = saves.remove(id);
            if (s == null) return false;
            try {
                if (s.out != null) s.out.close();
            } catch (Exception e) { /* publish what we have */ }
            s.out = null;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    publishRecording(s);
                }
            });
            return true;
        }

        @JavascriptInterface
        public void saveRecordingAbort(String id) {
            RecSave s = saves.remove(id);
            if (s == null) return;
            try {
                if (s.out != null) s.out.close();
            } catch (Exception e) { /* ignore */ }
            if (s.tmp != null) s.tmp.delete();
        }

        // --- DLNA cast bridge (2026-12-31) ---
        // Discovers DLNA renderers (TVs) on the LAN via SSDP and
        // sends the stream URL with AVTransport
        // SetAVTransportURI + Play. The TV then fetches the stream
        // itself, so subtitles (rendered in this WebView) do not
        // go to the TV — the page says so in the cast panel.
        // Results return via window.__mahvarehDlnaResult(json).
        @JavascriptInterface
        public void dlnaDiscover() {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    discoverDlna();
                }
            }).start();
        }

        @JavascriptInterface
        public void dlnaCast(final int id, final String url, final String title) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    boolean ok = castDlna(id, url, title);
                    dlnaResult("{\\"type\\":\\"cast\\",\\"id\\":" + id
                            + ",\\"ok\\":" + ok + "}");
                }
            }).start();
        }

        @JavascriptInterface
        public void dlnaStop(final int id) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    stopDlna(id);
                    dlnaResult("{\\"type\\":\\"stopped\\",\\"id\\":" + id + "}");
                }
            }).start();
        }

    }


    // --- DLNA cast implementation ---
    // SSDP discovery + AVTransport SOAP over raw sockets. Raw
    // sockets (not HttpURLConnection) because the app keeps
    // usesCleartextTraffic=false: DLNA control URLs are plain
    // http on the LAN, and the cleartext policy must not be
    // weakened for the whole app just to talk to a TV. A socket
    // to a LAN address the user picked from discovery is the
    // narrow exception.
    private static class DlnaDevice {
        String name;
        String controlUrl;
        String location;
    }

    private final java.util.List<DlnaDevice> dlnaDevices =
            new java.util.ArrayList<>();

    private void dlnaResult(final String json) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (getBridge() == null || getBridge().getWebView() == null) return;
                String js = "window.__mahvarehDlnaResult && "
                        + "window.__mahvarehDlnaResult("
                        + org.json.JSONObject.quote(json) + ")";
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void discoverDlna() {
        java.util.LinkedHashMap<String, String> locations =
                new java.util.LinkedHashMap<>();
        android.net.wifi.WifiManager.MulticastLock lock = null;
        java.net.DatagramSocket socket = null;
        try {
            android.net.wifi.WifiManager wifi =
                    (android.net.wifi.WifiManager) getApplicationContext()
                            .getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                lock = wifi.createMulticastLock("mahvareh-dlna");
                lock.setReferenceCounted(false);
                lock.acquire();
            }
            socket = new java.net.DatagramSocket();
            socket.setSoTimeout(500);
            java.net.InetAddress group =
                    java.net.InetAddress.getByName("239.255.255.250");
            String[] targets = {
                    "urn:schemas-upnp-org:device:MediaRenderer:1",
                    "urn:schemas-upnp-org:service:AVTransport:1"
            };
            for (String st : targets) {
                String msg = "M-SEARCH * HTTP/1.1\\r\\n"
                        + "HOST: 239.255.255.250:1900\\r\\n"
                        + "MAN: \\"ssdp:discover\\"\\r\\n"
                        + "MX: 2\\r\\n"
                        + "ST: " + st + "\\r\\n\\r\\n";
                byte[] data = msg.getBytes("UTF-8");
                socket.send(new java.net.DatagramPacket(
                        data, data.length, group, 1900));
            }
            long deadline = System.currentTimeMillis() + 3500;
            byte[] buf = new byte[4096];
            while (System.currentTimeMillis() < deadline) {
                try {
                    java.net.DatagramPacket packet =
                            new java.net.DatagramPacket(buf, buf.length);
                    socket.receive(packet);
                    String resp = new String(packet.getData(), 0,
                            packet.getLength(), "UTF-8");
                    String location = headerValue(resp, "LOCATION");
                    if (location != null && !location.isEmpty()) {
                        locations.put(location, location);
                    }
                } catch (java.net.SocketTimeoutException e) {
                    // keep listening until the deadline
                }
            }
        } catch (Exception e) {
            // discovery is best-effort; empty list is reported
        } finally {
            if (socket != null) socket.close();
            if (lock != null && lock.isHeld()) lock.release();
        }

        java.util.List<DlnaDevice> found = new java.util.ArrayList<>();
        for (String location : locations.keySet()) {
            try {
                DlnaDevice d = describeDlna(location);
                if (d != null) found.add(d);
            } catch (Exception e) {
                // skip devices that do not answer their description
            }
        }
        synchronized (dlnaDevices) {
            dlnaDevices.clear();
            dlnaDevices.addAll(found);
        }
        StringBuilder json = new StringBuilder(
                "{\\"type\\":\\"devices\\",\\"devices\\":[");
        for (int i = 0; i < found.size(); i++) {
            if (i > 0) json.append(",");
            json.append("{\\"id\\":").append(i)
                    .append(",\\"name\\":")
                    .append(org.json.JSONObject.quote(found.get(i).name))
                    .append("}");
        }
        json.append("]}");
        dlnaResult(json.toString());
    }

    private String headerValue(String resp, String name) {
        for (String line : resp.split("\\r?\\n")) {
            int colon = line.indexOf(':');
            if (colon > 0 && line.substring(0, colon).trim()
                    .equalsIgnoreCase(name)) {
                return line.substring(colon + 1).trim();
            }
        }
        return null;
    }

    // Fetch the device description XML and pull out the friendly
    // name + AVTransport control URL. Returns null when the
    // device has no AVTransport service (not a renderer).
    private DlnaDevice describeDlna(String location) throws Exception {
        String xml = httpRaw(location, "GET", null, null);
        if (xml == null) return null;
        String control = null;
        int svc = xml.indexOf("AVTransport");
        while (svc >= 0 && control == null) {
            int tag = xml.indexOf("<controlURL>", svc);
            int end = tag >= 0 ? xml.indexOf("</controlURL>", tag) : -1;
            if (tag >= 0 && end > tag) {
                control = xml.substring(tag + 12, end).trim();
            }
            svc = xml.indexOf("AVTransport", svc + 1);
        }
        if (control == null || control.isEmpty()) return null;
        DlnaDevice d = new DlnaDevice();
        d.location = location;
        d.name = xmlTag(xml, "friendlyName");
        if (d.name == null || d.name.isEmpty()) d.name = "TV";
        String base = xmlTag(xml, "URLBase");
        java.net.URL baseUrl = new java.net.URL(
                base != null && !base.isEmpty() ? base : location);
        d.controlUrl = new java.net.URL(baseUrl, control).toString();
        return d;
    }

    private String xmlTag(String xml, String tag) {
        String open = "<" + tag + ">";
        String close = "</" + tag + ">";
        int a = xml.indexOf(open);
        if (a < 0) return null;
        int b = xml.indexOf(close, a + open.length());
        if (b < 0) return null;
        return xmlUnescape(xml.substring(a + open.length(), b).trim());
    }

    private String xmlEscape(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;")
                .replace(">", "&gt;").replace("\\"", "&quot;");
    }

    private String xmlUnescape(String s) {
        if (s == null) return null;
        return s.replace("&lt;", "<").replace("&gt;", ">")
                .replace("&quot;", "\\"").replace("&amp;", "&");
    }

    private boolean castDlna(int id, String url, String title) {
        DlnaDevice d;
        synchronized (dlnaDevices) {
            if (id < 0 || id >= dlnaDevices.size()) return false;
            d = dlnaDevices.get(id);
        }
        if (url == null || !(url.startsWith("http://")
                || url.startsWith("https://"))) return false;
        try {
            String didl = "<DIDL-Lite "
                    + "xmlns=\\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\\" "
                    + "xmlns:dc=\\"http://purl.org/dc/elements/1.1/\\" "
                    + "xmlns:upnp=\\"urn:schemas-upnp-org:metadata-1-0/upnp/\\">"
                    + "<item id=\\"0\\" parentID=\\"-1\\" restricted=\\"1\\">"
                    + "<dc:title>" + xmlEscape(title) + "</dc:title>"
                    + "<upnp:class>object.item.videoItem</upnp:class>"
                    + "<res protocolInfo=\\"http-get:*:application/vnd.apple.mpegurl:*\\">"
                    + xmlEscape(url) + "</res></item></DIDL-Lite>";
            String setUri = soapEnvelope("SetAVTransportURI",
                    "<InstanceID>0</InstanceID>"
                    + "<CurrentURI>" + xmlEscape(url) + "</CurrentURI>"
                    + "<CurrentURIMetaData>" + xmlEscape(didl)
                    + "</CurrentURIMetaData>");
            String resp = httpRaw(d.controlUrl, "POST", setUri,
                    "urn:schemas-upnp-org:service:AVTransport:1#SetAVTransportURI");
            if (resp == null || resp.contains("Fault")) return false;
            String play = soapEnvelope("Play",
                    "<InstanceID>0</InstanceID><Speed>1</Speed>");
            resp = httpRaw(d.controlUrl, "POST", play,
                    "urn:schemas-upnp-org:service:AVTransport:1#Play");
            return resp != null && !resp.contains("Fault");
        } catch (Exception e) {
            return false;
        }
    }

    private void stopDlna(int id) {
        DlnaDevice d;
        synchronized (dlnaDevices) {
            if (id < 0 || id >= dlnaDevices.size()) return;
            d = dlnaDevices.get(id);
        }
        try {
            httpRaw(d.controlUrl, "POST",
                    soapEnvelope("Stop", "<InstanceID>0</InstanceID>"),
                    "urn:schemas-upnp-org:service:AVTransport:1#Stop");
        } catch (Exception e) {
            // stopping is best-effort
        }
    }

    private String soapEnvelope(String action, String inner) {
        return "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>"
                + "<s:Envelope "
                + "xmlns:s=\\"http://schemas.xmlsoap.org/soap/envelope/\\" "
                + "s:encodingStyle=\\"http://schemas.xmlsoap.org/soap/encoding/\\">"
                + "<s:Body><u:" + action + " "
                + "xmlns:u=\\"urn:schemas-upnp-org:service:AVTransport:1\\">"
                + inner + "</u:" + action + "></s:Body></s:Envelope>";
    }

    // Minimal HTTP/1.1 over a raw socket (see the cleartext note
    // above). Returns the response body, or null on failure.
    private String httpRaw(String urlStr, String method, String body,
                           String soapAction) throws Exception {
        java.net.URL url = new java.net.URL(urlStr);
        int port = url.getPort() > 0 ? url.getPort() : 80;
        String path = url.getFile();
        if (path == null || path.isEmpty()) path = "/";
        java.net.Socket socket = new java.net.Socket();
        try {
            socket.connect(new java.net.InetSocketAddress(
                    url.getHost(), port), 4000);
            socket.setSoTimeout(6000);
            StringBuilder req = new StringBuilder();
            req.append(method).append(" ").append(path)
                    .append(" HTTP/1.1\\r\\n");
            req.append("Host: ").append(url.getHost())
                    .append(":").append(port).append("\\r\\n");
            req.append("Connection: close\\r\\n");
            req.append("User-Agent: MahvarehOnline/1.0 DLNA\\r\\n");
            byte[] bodyBytes = body == null ? null : body.getBytes("UTF-8");
            if (bodyBytes != null) {
                req.append("Content-Type: text/xml; charset=\\"utf-8\\"\\r\\n");
                req.append("Content-Length: ")
                        .append(bodyBytes.length).append("\\r\\n");
            }
            if (soapAction != null) {
                req.append("SOAPAction: \\"").append(soapAction)
                        .append("\\"\\r\\n");
            }
            req.append("\\r\\n");
            OutputStream out = socket.getOutputStream();
            out.write(req.toString().getBytes("UTF-8"));
            if (bodyBytes != null) out.write(bodyBytes);
            out.flush();
            InputStream in = socket.getInputStream();
            java.io.ByteArrayOutputStream all =
                    new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) all.write(buf, 0, n);
            String resp = new String(all.toByteArray(), "UTF-8");
            int split = resp.indexOf("\\r\\n\\r\\n");
            if (split < 0) return null;
            String head = resp.substring(0, split);
            String respBody = resp.substring(split + 4);
            if (!head.contains(" 200")) return null;
            if (head.toLowerCase().contains("transfer-encoding: chunked")) {
                respBody = dechunk(respBody);
            }
            return respBody;
        } finally {
            try { socket.close(); } catch (Exception e) { /* ignore */ }
        }
    }

    private String dechunk(String body) {
        StringBuilder out = new StringBuilder();
        int i = 0;
        while (i < body.length()) {
            int eol = body.indexOf("\\r\\n", i);
            if (eol < 0) break;
            int size;
            try {
                size = Integer.parseInt(
                        body.substring(i, eol).trim(), 16);
            } catch (NumberFormatException e) {
                break;
            }
            if (size <= 0) break;
            int start = eol + 2;
            out.append(body, start, Math.min(body.length(), start + size));
            i = start + size + 2;
        }
        return out.toString();
    }

    private void installRecordingBridge() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        final WebView webView = getBridge().getWebView();
        webView.addJavascriptInterface(new RecordingBridge(), "MahvarehNative");
        // Plain http(s) downloads (not recordings) go through the
        // system DownloadManager into the same folder.
        webView.setDownloadListener(new android.webkit.DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent,
                                        String contentDisposition, String mimeType,
                                        long contentLength) {
                if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) return;
                try {
                    String name = android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType);
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimeType);
                    req.setNotificationVisibility(
                            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(
                            Environment.DIRECTORY_DOWNLOADS, "Mahvareh Online/" + sanitizeFileName(name));
                    DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                    if (dm != null) dm.enqueue(req);
                } catch (Exception e) { /* download is best-effort */ }
            }
        });
    }

    private String sanitizeFileName(String name) {
        String n = (name == null || name.trim().isEmpty()) ? "recording.mp4" : name.trim();
        return n.replaceAll("[\\\\\\\\/:*?\\\"<>|]", "_");
    }

    private void publishRecording(RecSave s) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                publishMediaStore(s);
                return;
            }
            if (ContextCompat.checkSelfPermission(this,
                    Manifest.permission.WRITE_EXTERNAL_STORAGE)
                    == PackageManager.PERMISSION_GRANTED) {
                publishLegacy(s);
                return;
            }
            pendingLegacySave = s;
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                    REQ_WRITE_DOWNLOADS);
        } catch (Exception e) {
            publishAppFolder(s);
        }
    }


    @android.annotation.TargetApi(29)
    private void publishMediaStore(RecSave s) throws Exception {
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, s.name);
        values.put(MediaStore.Downloads.MIME_TYPE, s.mime);
        values.put(MediaStore.Downloads.RELATIVE_PATH,
                Environment.DIRECTORY_DOWNLOADS + "/Mahvareh Online");
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri uri = getContentResolver().insert(
                MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IllegalStateException("MediaStore insert failed");
        OutputStream out = getContentResolver().openOutputStream(uri);
        if (out == null) throw new IllegalStateException("MediaStore open failed");
        copyFile(s.tmp, out);
        out.close();
        values.clear();
        values.put(MediaStore.Downloads.IS_PENDING, 0);
        getContentResolver().update(uri, values, null, null);
        s.tmp.delete();
        toastSaved(s.name);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions,
                                           int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_WRITE_DOWNLOADS || pendingLegacySave == null) return;
        RecSave s = pendingLegacySave;
        pendingLegacySave = null;
        if (grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            try {
                publishLegacy(s);
                return;
            } catch (Exception e) { /* fall through */ }
        }
        publishAppFolder(s);
    }

    private void publishLegacy(RecSave s) throws Exception {
        File dir = new File(Environment.getExternalStoragePublicDirectory(
                Environment.DIRECTORY_DOWNLOADS), "Mahvareh Online");
        if (!dir.exists()) dir.mkdirs();
        File dest = uniqueFile(dir, s.name);
        OutputStream out = new FileOutputStream(dest);
        copyFile(s.tmp, out);
        out.close();
        s.tmp.delete();
        MediaScannerConnection.scanFile(this,
                new String[]{dest.getAbsolutePath()},
                new String[]{s.mime}, null);
        toastSaved(dest.getName());
    }

    private void publishAppFolder(RecSave s) {
        try {
            File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) dir = getFilesDir();
            File dest = uniqueFile(dir, s.name);
            OutputStream out = new FileOutputStream(dest);
            copyFile(s.tmp, out);
            out.close();
            s.tmp.delete();
            Toast.makeText(this, "ذخیره شد: " + dest.getAbsolutePath(),
                    Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "ذخیره‌ی ضبط نشد", Toast.LENGTH_LONG).show();
        }
    }

    private File uniqueFile(File dir, String name) {
        File dest = new File(dir, name);
        if (!dest.exists()) return dest;
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            dest = new File(dir, base + " (" + i + ")" + ext);
            if (!dest.exists()) return dest;
        }
        return dest;
    }

    private void copyFile(File src, OutputStream out) throws Exception {
        InputStream in = new FileInputStream(src);
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        out.flush();
    }

    private void toastSaved(String name) {
        Toast.makeText(this,
                "ذخیره شد در Downloads/Mahvareh Online: " + name,
                Toast.LENGTH_LONG).show();
    }

    // Tell the page whether it is the live (online) UI or the
    // bundled (local) fallback, for the header source pill.
    private void injectSource(WebView view, String source) {
        view.evaluateJavascript(
                "window.__mahvarehSource='" + source + "';"
                        + "window.dispatchEvent(new Event('mahvareh-source'));",
                null);
    }

    @Override
    public void onDestroy() {
        cancelTimers();
        super.onDestroy();
    }

    // Capacitor's BridgeWebChromeClient.onShowCustomView() calls
    // callback.onCustomViewHidden() immediately, so HTML5
    // requestFullscreen is cancelled before it starts and the ⛶
    // button appears dead (Reza's Android TV, 2026-12-13).
    // Subclass it (dialogs, permissions, file chooser keep
    // working) and show the custom view for real: full-screen
    // child of the decor view, WebView hidden, immersive sticky.
    private void installFullscreenChromeClient() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        final WebView webView = getBridge().getWebView();
        webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                FrameLayout decor = (FrameLayout) getWindow().getDecorView();
                originalSystemUiVisibility = decor.getSystemUiVisibility();
                decor.addView(customView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                webView.setVisibility(View.GONE);
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                decor.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
            }

            @Override
            public void onHideCustomView() {
                hideCustomView();
            }
        });
    }

    private void hideCustomView() {
        if (customView == null) return;
        FrameLayout decor = (FrameLayout) getWindow().getDecorView();
        decor.removeView(customView);
        customView = null;
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setVisibility(View.VISIBLE);
        }
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        decor.setSystemUiVisibility(originalSystemUiVisibility);
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
    }

    // Back = one step back inside the app, not straight out of it.
    // A native fullscreen custom view exits first; otherwise ask
    // the page (window.__mahvarehHandleBack in phone/TV UI):
    // true = it took a step back (player -> grid, search -> feed,
    // fullscreen/modal closed); false / no handler = root, exit.
    @Override
    public void onBackPressed() {
        if (customView != null) {
            hideCustomView();
            return;
        }
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(window.__mahvarehHandleBack && window.__mahvarehHandleBack()) ? '1' : '0'",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || !value.contains("1")) {
                            MainActivity.super.onBackPressed();
                        }
                    }
                });
    }

    private boolean isTelevision() {
        UiModeManager uiMode = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        if (uiMode != null
                && uiMode.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) {
            return true;
        }
        return getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK);
    }
}
`);

// --- Release version + signing (env-driven, optional) ---
const gradlePath = join(android, 'app', 'build.gradle');
if (existsSync(gradlePath)) {
  let g = readFileSync(gradlePath, 'utf8');
  g = g.replace(/versionCode\s+\d+/, 'versionCode 3');
  g = g.replace(/versionName\s+"[^"]*"/, 'versionName "1.0.2"');
  if (!g.includes('mahvareh-release-signing')) {
    // signingConfig line inside the existing buildTypes.release
    // first (before signingConfigs adds another `release {`).
    g = g.replace(/(buildTypes\s*\{\s*release\s*\{)/,
      '$1\n            // mahvareh-release-signing\n' +
      '            if (System.getenv("KEYSTORE_PATH")) {\n' +
      '                signingConfig signingConfigs.release\n' +
      '            }');
    g = g.replace(/(\n    buildTypes \{)/,
      '\n    // mahvareh-release-signing: credentials come from CI secrets\n' +
      '    // via env; absent env = unsigned release (local-safe).\n' +
      '    signingConfigs {\n' +
      '        release {\n' +
      '            if (System.getenv("KEYSTORE_PATH")) {\n' +
      '                storeFile file(System.getenv("KEYSTORE_PATH"))\n' +
      '                storeType "PKCS12"\n' +
      '                storePassword System.getenv("KEYSTORE_PASSWORD")\n' +
      '                keyAlias System.getenv("KEY_ALIAS")\n' +
      '                keyPassword System.getenv("KEY_PASSWORD")\n' +
      '            }\n' +
      '        }\n' +
      '    }$1');
  }
  writeFileSync(gradlePath, g);
}

console.log(`android/ patched: leanback + banner + icons + no splash (${splashCount} plain-dark drawables) + TV MainActivity + release v1.0.2 live-load signing (phone & TV, one APK)`);
