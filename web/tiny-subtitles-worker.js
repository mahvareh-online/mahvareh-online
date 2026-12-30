// HIDDEN TEST worker (2026-12-30, Reza: «یه تست مخفی انگلیسی به
// فارسی روی ماهواره آنلاین بساز») — created ONLY when the page URL
// carries ?tinytest=1 (or the flag it stores) AND the user taps
// «زیرنویس زنده». Normal users never download any of this; the
// Whisper path (subtitles-worker.js) is untouched.
//
// Pipeline: TinyASR streaming English ASR (en-ru-uk model, session
// language 'en') -> committed sentences (split in app.js) ->
// TinyTranslate en->fa. Both engines are single-threaded WASM
// (multi-thread needs cross-origin isolation, which GitHub Pages
// cannot send); relaxed-SIMD build where the browser validates it,
// plain SIMD next, scalar for TinyTranslate as last resort
// (TinyASR has no scalar build).
//
// Models/WASM are fetched cross-origin from the projects' own
// GitHub Pages (Access-Control-Allow-Origin: *, verified
// 2026-12-30 with curl HEAD + Origin header) and cached in Cache
// Storage ('mahvareh-tinytest-v1', preserved by sw.js activate)
// so a second run does not re-download ~83 MB. Nothing here is in
// the service-worker precache. Apache-2.0 (both projects).
//
// Protocol (app.js is the only caller):
//   in : {type:'load'} | {type:'audio', x:Float32Array 16kHz}
//        | {type:'translate', id, text} | {type:'reset'}
//        | {type:'stop'}
//   out: {type:'progress', file, loaded, total}
//        | {type:'ready', cached}
//        | {type:'asr', committed, partial, ackSec}
//        | {type:'translation-partial', id, text}
//        | {type:'translation', id, text, ms, firstMs}
//        | {type:'translation-error', id, message}
//        | {type:'error', stage:'load'|'inference', message}

const ASR_BASE = 'https://dkaraush.github.io/tinyasr/';
const TT_BASE = 'https://dkaraush.github.io/tinytranslate/';
const CACHE_NAME = 'mahvareh-tinytest-v1';

// Sizes verified 2026-12-30 (curl HEAD). Used only to announce
// download totals up front; the real Content-Length wins on fetch.
const FILES = {
  asrWasm: { url: ASR_BASE + 'web/tinyasr-relaxed.wasm', size: 881201, gz: false },
  asrWasmPlain: { url: ASR_BASE + 'web/tinyasr.wasm', size: 885977, gz: false },
  asrModel: { url: ASR_BASE + 'models/en-ru-uk.tzf.gz', size: 33400935, gz: true },
  asrVad: { url: ASR_BASE + 'models/silero_vad.onnx.gz', size: 1936861, gz: true },
  ttWasm: { url: TT_BASE + 'web/tinytranslate-relaxed.wasm', size: 574915, gz: false },
  ttWasmPlain: { url: TT_BASE + 'web/tinytranslate.wasm', size: 573742, gz: false },
  ttWasmScalar: { url: TT_BASE + 'web/tinytranslate-scalar.wasm', size: 447901, gz: false },
  ttCore: { url: TT_BASE + 'models/core.ttpack.gz', size: 25417297, gz: true },
  ttEn: { url: TT_BASE + 'models/en.ttpack.gz', size: 3379341, gz: true },
  ttEnIn: { url: TT_BASE + 'models/en_in.ttpack.gz', size: 7045355, gz: true },
  ttFa: { url: TT_BASE + 'models/fa.ttpack.gz', size: 3387800, gz: true },
  ttFaOut: { url: TT_BASE + 'models/fa_out.ttpack.gz', size: 7398815, gz: true },
};
// Announced (and downloaded) on load; wasm fallbacks only if the
// relaxed build does not validate in this browser.
const LOAD_KEYS = ['asrWasm', 'asrModel', 'asrVad',
  'ttWasm', 'ttCore', 'ttEn', 'ttEnIn', 'ttFa', 'ttFaOut'];

let asr = null; // tinyasr exports
let asrModels = 0;
let asrSession = 0;
let tt = null; // tinytranslate exports
let ttTranslator = 0;
let ready = false;
let loading = null;
let ackSec = 0;
let cacheHits = 0;
let cacheMisses = 0;

function post(msg) { self.postMessage(msg); }
function progress(key, loaded, total) {
  post({ type: 'progress', file: FILES[key].url, loaded, total });
}

// --- download + cache -------------------------------------------------
async function fetchFile(key) {
  const f = FILES[key];
  let cache = null;
  try { if (typeof caches !== 'undefined') cache = await caches.open(CACHE_NAME); } catch (e) { cache = null; }
  if (cache) {
    try {
      const hit = await cache.match(f.url);
      if (hit) {
        const buf = await hit.arrayBuffer();
        if (buf.byteLength > 0) {
          cacheHits++;
          progress(key, buf.byteLength, buf.byteLength);
          return buf;
        }
      }
    } catch (e) { /* fall through to network */ }
  }
  cacheMisses++;
  const res = await fetch(f.url);
  if (!res || !res.ok) throw new Error(f.url.split('/').pop() + ': HTTP ' + (res && res.status));
  const total = Number(res.headers.get('content-length')) || f.size;
  let buf;
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const parts = [];
    let got = 0;
    let lastPost = 0;
    progress(key, 0, total);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      const now = Date.now();
      if (now - lastPost >= 250 || got >= total) {
        lastPost = now;
        progress(key, got, total);
      }
    }
    buf = await new Blob(parts).arrayBuffer();
  } else {
    buf = await res.arrayBuffer();
    progress(key, buf.byteLength, total);
  }
  if (cache) {
    try {
      await cache.put(f.url, new Response(buf.slice(0), {
        headers: { 'Content-Type': f.gz ? 'application/gzip' : 'application/wasm' },
      }));
    } catch (e) { /* quota/private mode: run uncached, next run re-downloads */ }
  }
  return buf;
}

async function gunzip(buf, key) {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf; // already plain
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream unavailable (old browser) for ' + key);
  }
  progress(key, FILES[key].size, FILES[key].size); // stage heartbeat for the load timer
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// --- wasm helpers -----------------------------------------------------
function makeHelpers(ex, allocName, deallocName) {
  const mem = () => new Uint8Array(ex.memory.buffer);
  return {
    mem,
    str(p) {
      if (!p) return '';
      const m = mem();
      let e = p;
      while (m[e]) e++;
      return new TextDecoder().decode(m.slice(p, e));
    },
    put(bytes) {
      const p = ex[allocName](bytes.length);
      if (!p) throw new Error('WASM allocation failed (' + bytes.length + ' bytes)');
      mem().set(bytes, p);
      return [p, bytes.length];
    },
    free(pair) { ex[deallocName](pair[0], pair[1]); },
  };
}

async function pickWasm(keys, imports, label) {
  let lastErr = null;
  for (const key of keys) {
    try {
      const buf = await fetchFile(key);
      if (!WebAssembly.validate(buf)) {
        lastErr = new Error(label + ' build ' + key + ' not supported by this browser');
        continue;
      }
      return new WebAssembly.Instance(new WebAssembly.Module(buf), imports).exports;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error(label + ' WASM unavailable');
}

// --- engine load ------------------------------------------------------
async function loadEngines() {
  if (ready) { post({ type: 'ready', cached: cacheMisses === 0 }); return; }
  if (loading) return loading;
  loading = (async () => {
    try {
      for (const key of LOAD_KEYS) progress(key, 0, FILES[key].size);

      // Phase A: TinyASR (wasm + model + Silero VAD).
      const [asrExports, modelGz, vadGz] = await Promise.all([
        pickWasm(['asrWasm', 'asrWasmPlain'],
          { env: { now: () => performance.now() / 1000 } }, 'TinyASR'),
        fetchFile('asrModel'),
        fetchFile('asrVad'),
      ]);
      asr = asrExports;
      const A = makeHelpers(asr, 'tinyasr_alloc', 'tinyasr_dealloc');
      const model = A.put(new Uint8Array(await gunzip(modelGz, 'asrModel')));
      const vad = A.put(new Uint8Array(await gunzip(vadGz, 'asrVad')));
      const err = asr.tinyasr_alloc(512);
      A.mem()[err] = 0;
      asrModels = asr.tinyasr_load(model[0], model[1], vad[0], vad[1], err, 512);
      const asrErr = asrModels ? '' : A.str(err);
      A.free(model); A.free(vad); asr.tinyasr_dealloc(err, 512);
      if (!asrModels) throw new Error('TinyASR model load failed: ' + (asrErr || 'unknown'));
      startSession();

      // Phase B: TinyTranslate (wasm + core + en/fa packs).
      const [ttExports, coreGz, enGz, enInGz, faGz, faOutGz] = await Promise.all([
        pickWasm(['ttWasm', 'ttWasmPlain', 'ttWasmScalar'], {}, 'TinyTranslate'),
        fetchFile('ttCore'),
        fetchFile('ttEn'),
        fetchFile('ttEnIn'),
        fetchFile('ttFa'),
        fetchFile('ttFaOut'),
      ]);
      tt = ttExports;
      const T = makeHelpers(tt, 'tinytranslate_alloc', 'tinytranslate_dealloc');
      const terr = tt.tinytranslate_alloc(256);
      T.mem()[terr] = 0;
      const coreBuf = T.put(new Uint8Array(await gunzip(coreGz, 'ttCore')));
      const core = tt.tinytranslate_core_load(coreBuf[0], coreBuf[1], terr, 256);
      const coreErr = core ? '' : T.str(terr);
      T.free(coreBuf);
      if (!core) {
        tt.tinytranslate_dealloc(terr, 256);
        throw new Error('TinyTranslate core load failed: ' + (coreErr || 'unknown'));
      }
      const packBufs = [];
      for (const [gz, key] of [[enGz, 'ttEn'], [enInGz, 'ttEnIn'], [faGz, 'ttFa'], [faOutGz, 'ttFaOut']]) {
        packBufs.push(T.put(new Uint8Array(await gunzip(gz, key))));
      }
      T.mem()[terr] = 0;
      ttTranslator = tt.tinytranslate_load(core,
        packBufs[0][0], packBufs[0][1], packBufs[1][0], packBufs[1][1],
        packBufs[2][0], packBufs[2][1], packBufs[3][0], packBufs[3][1], terr, 256);
      const ttErr = ttTranslator ? '' : T.str(terr);
      for (const p of packBufs) T.free(p);
      tt.tinytranslate_dealloc(terr, 256);
      if (!ttTranslator) throw new Error('TinyTranslate en->fa load failed: ' + (ttErr || 'unknown'));

      ready = true;
      post({ type: 'ready', cached: cacheMisses === 0 });
    } catch (e) {
      post({ type: 'error', stage: 'load', message: String((e && e.message) || e) });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

// --- ASR session ------------------------------------------------------
function wordsText(words) {
  return (words || []).map((w, i) => (i && !w.join ? ' ' : '') + (w.text || '')).join('');
}

function startSession() {
  const A = makeHelpers(asr, 'tinyasr_alloc', 'tinyasr_dealloc');
  const lang = A.put(new TextEncoder().encode('en\0'));
  const err = asr.tinyasr_alloc(512);
  A.mem()[err] = 0;
  // beam 1 (greedy full-context pass), like the upstream web demo.
  asrSession = asr.tinyasr_session_new(asrModels, lang[0], asr.tinyasr_clock(), 1, 0, err, 512);
  const msg = asrSession ? '' : A.str(err);
  A.free(lang);
  asr.tinyasr_dealloc(err, 512);
  ackSec = 0;
  if (!asrSession) throw new Error('TinyASR session failed: ' + (msg || 'unknown'));
}

function emitEvents(json) {
  let committed = '';
  let partial = null;
  for (const e of JSON.parse(json || '[]')) {
    if (e.type === 'commit' && e.words && e.words.length) {
      const text = wordsText(e.words);
      committed += (committed && !e.words[0].join ? ' ' : '') + text;
    } else if (e.type === 'partial') {
      partial = wordsText(e.open);
      if (e.tail && e.tail.length) {
        partial += (partial && !e.tail[0].join ? ' ' : '') + wordsText(e.tail);
      }
    }
    // 'eou' (end of turn) and 'replace' (only with tinypar, not
    // loaded here) need no caption action.
  }
  post({ type: 'asr', committed, partial, ackSec });
}

function pushAudio(x) {
  if (!ready || !asrSession || !x || !x.length) return;
  const p = asr.tinyasr_alloc(x.length * 4);
  if (!p) throw new Error('TinyASR audio allocation failed');
  new Float32Array(asr.memory.buffer, p, x.length).set(x);
  let json;
  try {
    json = makeHelpers(asr, 'tinyasr_alloc', 'tinyasr_dealloc')
      .str(asr.tinyasr_session_push(asrSession, p, x.length));
  } finally {
    asr.tinyasr_dealloc(p, x.length * 4);
  }
  ackSec += x.length / 16000;
  emitEvents(json);
}

function finishSession() {
  if (!asrSession) return;
  try {
    emitEvents(makeHelpers(asr, 'tinyasr_alloc', 'tinyasr_dealloc')
      .str(asr.tinyasr_session_finish(asrSession)));
  } catch (e) { /* session is being dropped anyway */ }
  try { asr.tinyasr_session_free(asrSession); } catch (e) { /* already gone */ }
  asrSession = 0;
}

// --- translation ------------------------------------------------------
function translate(id, text) {
  const clean = String(text || '').trim().slice(0, 500);
  if (!clean) {
    post({ type: 'translation', id, text: '', ms: 0, firstMs: 0 });
    return;
  }
  const T = makeHelpers(tt, 'tinytranslate_alloc', 'tinytranslate_dealloc');
  const inp = T.put(new TextEncoder().encode(clean));
  const t0 = performance.now();
  let stream = 0;
  try {
    stream = tt.tinytranslate_stream_new(ttTranslator, inp[0], inp[1], 1, 4, 0);
    if (!stream) throw new Error('TinyTranslate stream failed to start');
    let last = '';
    let firstMs = 0;
    let steps = 0;
    for (;;) {
      const p = tt.tinytranslate_stream_next(stream);
      if (!p) break;
      steps++;
      if (!firstMs) firstMs = performance.now() - t0;
      const txt = T.str(p);
      if (txt !== last) {
        last = txt;
        if (steps % 4 === 0) post({ type: 'translation-partial', id, text: last });
      }
    }
    post({
      type: 'translation', id, text: last,
      ms: Math.round(performance.now() - t0), firstMs: Math.round(firstMs),
    });
  } catch (e) {
    post({ type: 'translation-error', id, message: String((e && e.message) || e) });
  } finally {
    if (stream) { try { tt.tinytranslate_stream_free(stream); } catch (e) { /* gone */ } }
    T.free(inp);
  }
}

self.onmessage = (event) => {
  const msg = event.data || {};
  try {
    if (msg.type === 'load') {
      loadEngines();
    } else if (msg.type === 'audio') {
      pushAudio(msg.x);
    } else if (msg.type === 'translate') {
      if (!ready) {
        post({ type: 'translation-error', id: msg.id, message: 'models not loaded yet' });
      } else {
        translate(msg.id, msg.text);
      }
    } else if (msg.type === 'reset') {
      if (ready) {
        finishSession();
        startSession();
        post({ type: 'asr', committed: '', partial: '', ackSec: 0, reset: true });
      }
    } else if (msg.type === 'stop') {
      finishSession();
    }
  } catch (e) {
    post({ type: 'error', stage: 'inference', message: String((e && e.message) || e) });
  }
};
