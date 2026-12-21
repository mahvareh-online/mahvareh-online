import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mahvareh.watchtv',
  appName: 'Mahvareh Online',
  webDir: 'www',
  server: {
    // Live-load UI (2026-12-21): MainActivity loads the live site
    // (mahvareh-online.github.io/app/ or /tv/) with the bundled
    // www/ as fallback. allowNavigation keeps in-page navigation
    // on the live host inside the WebView instead of opening the
    // external browser. Stream/playlist traffic goes directly to
    // the public hosts exactly like the web version.
    androidScheme: 'https',
    allowNavigation: ['mahvareh-online.github.io'],
  },
  android: {
    // Streams are https; no cleartext needed.
    allowMixedContent: false,
    // WebView background before first paint: app bg, no white flash
    // between the splash and the UI.
    backgroundColor: '#0d0d0f',
  },
};

export default config;
