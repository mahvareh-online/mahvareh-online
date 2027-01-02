const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(__dirname + '/../static/chromecast.js', 'utf8');

function setup({ native = false, fail = false, cancel = false, noDevices = false } = {}) {
  const buttons = () => ({ hidden: true, handlers: {}, classList: { toggle() {} },
    setAttribute() {}, addEventListener(k, f) { this.handlers[k] = f; } });
  const castBtn = buttons(), castStopBtn = buttons();
  const calls = { pause: 0, loads: [], errors: [], scripts: [], stopped: false };
  let connected = null;
  const listeners = {};
  const target = { getCastDevice: () => ({ friendlyName: 'Living room' }),
    async loadMedia(r) { calls.loads.push(r); if (fail) throw new Error('failed'); },
    endSession(stop) { calls.stopped = stop; connected = null; listeners.session({ sessionState: 'ended' }); } };
  const context = { setOptions(o) { calls.options = o; },
    addEventListener(k, f) { listeners[k] = f; }, getCastState: () => noDevices ? 'none' : 'available',
    getCurrentSession: () => connected,
    async requestSession() { if (cancel) throw { code: 'cancel' }; connected = target; } };
  const sandbox = { URL, window: { isSecureContext: true },
    document: { createElement: () => ({}), head: { appendChild: s => calls.scripts.push(s) } },
    castBtn, castStopBtn, castPanel: { hidden: true }, castTitleEl: {}, castNoteEl: {}, castListEl: {},
    castSupported: () => native, updateCastBtn() {}, currentChannel: { name: 'News', url: 'https://tv.test/live.m3u8' },
    currentStreamUrl: 'blob:local', proxyMode: false, channelEmbedUrl: c => c.embed,
    video: { pause() { calls.pause++; } }, setStatus(s, error) { if (error) calls.errors.push(s); }, S: s => s,
    location: { href: 'https://example.test/app/' },
    chrome: { cast: { ErrorCode: { CANCEL: 'cancel' }, AutoJoinPolicy: { ORIGIN_SCOPED: 'origin' }, media: {
      DEFAULT_MEDIA_RECEIVER_APP_ID: 'default', StreamType: { LIVE: 'live' },
      MediaInfo: function(url, type) { this.contentId = url; this.contentType = type; },
      GenericMediaMetadata: function() {}, LoadRequest: function(media) { this.media = media; },
    } } },
    cast: { framework: { CastContext: { getInstance: () => context },
      CastState: { NO_DEVICES_AVAILABLE: 'none' }, SessionState: { SESSION_ENDED: 'ended' },
      CastContextEventType: { CAST_STATE_CHANGED: 'cast', SESSION_STATE_CHANGED: 'session' } } },
  };
  vm.runInNewContext(source, sandbox);
  sandbox.window.__onGCastApiAvailable?.(true);
  return { sandbox, calls, castBtn, castStopBtn };
}
test('loads the original live stream and pauses only after success; stop ends receiver', async () => {
  const x = setup();
  assert.equal(x.castBtn.hidden, false);
  await x.castBtn.handlers.click();
  assert.equal(x.calls.loads[0].media.contentId, 'https://tv.test/live.m3u8');
  assert.equal(x.calls.loads[0].media.streamType, 'live');
  assert.equal(x.calls.pause, 1);
  x.castStopBtn.handlers.click();
  assert.equal(x.calls.stopped, true);
  assert.equal(x.sandbox.castPanel.hidden, true);
});
test('failed load preserves local playback', async () => {
  const x = setup({ fail: true }); await x.castBtn.handlers.click();
  assert.equal(x.calls.pause, 0); assert.equal(x.calls.errors.length, 1);
});
test('cancel is silent and preserves local playback', async () => {
  const x = setup({ cancel: true }); await x.castBtn.handlers.click();
  assert.equal(x.calls.pause, 0); assert.equal(x.calls.errors.length, 0);
});
test('native Android keeps its DLNA path without loading Google SDK', () => {
  const x = setup({ native: true }); assert.equal(x.calls.scripts.length, 0);
});
test('selected HLS variant is used, proxy and blob URLs are excluded', async () => {
  const x = setup(); x.sandbox.currentStreamUrl = 'https://tv.test/720.m3u8?token=abc';
  await x.castBtn.handlers.click();
  assert.equal(x.calls.loads[0].media.contentId, x.sandbox.currentStreamUrl);
  x.sandbox.proxyMode = true;
  await x.castBtn.handlers.click();
  assert.equal(x.calls.loads[1].media.contentId, x.sandbox.currentChannel.url);
});
test('embed channels hide the button', () => {
  const x = setup(); x.sandbox.currentChannel.embed = 'https://tv.test/player';
  x.sandbox.updateCastBtn(); assert.equal(x.castBtn.hidden, true);
});

test("Cast stays visible when no receiver is detected", () => {
  const x = setup({ noDevices: true });
  assert.equal(x.castBtn.hidden, false);
});
