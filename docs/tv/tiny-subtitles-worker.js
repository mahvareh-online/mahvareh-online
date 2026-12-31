// Tiny engine worker (v2, 2026-12-30): TinyASR streaming ASR
// (Telegram model) + TinyTranslate, behind the subtitle settings
// gear (engine choice + target language). Created ONLY when the
// user taps «زیرنویس زنده» or the settings preload button, and
// only when the chosen plan needs it — Whisper-only plans never
// create it. Nothing here is in the service-worker precache.
//
// Pipeline shapes (app.js computes the plan, this worker obeys):
//   asr 'tiny'  : TinyASR pack for src -> committed sentences
//   asr 'none'  : translate-only (Whisper ASR in the other
//                 worker feeds sentences here)
//   tt {src,tgt}: TinyTranslate src->tgt (null = no translation,
//                 e.g. target == source: no TT download at all)
//   detect      : tinylid spoken-language ID first (channel
//                 language 'auto'); audio is buffered here while
//                 detecting, app.js then sends the real load.
//
// Models/WASM are fetched cross-origin from the projects' own
// GitHub Pages (Access-Control-Allow-Origin: *, verified
// 2026-12-30) and stored DECOMPRESSED in OPFS
// ('mahvareh-models-v2') so repeat runs skip both the download
// and the gunzip. Fallback chain per file: OPFS -> Cache
// Storage 'mahvareh-tinytest-v1' (the hidden-test cache; a hit
// there is migrated into OPFS, never re-downloaded) -> network
// -> store in OPFS, or back into Cache Storage if OPFS is
// unavailable/fails. WASM binaries go through the same store,
// so they are not re-downloaded every session either.
// Downloads retry 3x with backoff (Range-resume when the body
// is not transport-encoded), at most 2 large files at once
// (Safari chokes on wider parallelism), and validate by magic
// bytes + consistent size accounting: GitHub Pages serves the
// .wasm files gzip-encoded (Content-Length = compressed wire
// size, e.g. tinyasr.wasm 303900) while fetch transparently
// decodes the body (885977 bytes) — comparing those two
// numbers was the 2026-12-30 iPhone 'short download
// 885977/303900' failure on a perfectly good download.
// Storage failures are REPORTED in the
// ready message, never swallowed (v1 swallowed cache.put
// errors, so on Reza's iPhone the model silently re-downloaded
// every run). navigator.storage.persist() is requested on
// load. Apache-2.0 (both projects).
//
// Protocol (app.js is the only caller):
//   in : {type:'load', asr:'tiny'|'none', src, tt:{src,tgt}|null}
//        | {type:'detect', ttTgt}  (ttTgt prefetches TT core+
//        |   target packs while detecting; may be null)
//        | {type:'audio', x:Float32Array 16kHz}
//        | {type:'translate', id, text} | {type:'reset'}
//        | {type:'stop'}
//   out: {type:'progress', file, loaded, total}
//        | {type:'detecting', storage}
//        | {type:'detected', lang, prob}
//        | {type:'ready', cached, storage}
//        | {type:'asr', committed, partial, ackSec}
//        | {type:'translation-partial', id, text}
//        | {type:'translation', id, text, ms, firstMs}
//        | {type:'translation-error', id, message}
//        | {type:'error', stage:'load'|'detect'|'inference', message}
// storage = {store:'opfs'|'cache'|'mixed'|'none', persisted,
//   cachedBytes, downloadedBytes, migratedBytes, errors:[...]}

const ASR_BASE = 'https://dkaraush.github.io/tinyasr/';
const TT_BASE = 'https://dkaraush.github.io/tinytranslate/';
const CACHE_NAME = 'mahvareh-tinytest-v1'; // v1 hidden-test cache, kept
const OPFS_DIR = 'mahvareh-models-v2';

// TinyASR pack per source language (upstream web demo MODELS
// list + HEAD-verified 2026-12-30, CORS *). Pashto has NO
// TinyASR pack (ps.tzf.gz = 404) — app.js routes ps through
// Whisper ASR + TinyTranslate instead.
const ASR_PACKS = {
  en: { file: 'en-ru-uk.tzf.gz', size: 33400935 },
  fa: { file: 'fa.tzf.gz', size: 35815700 },
  ar: { file: 'ar.tzf.gz', size: 31288207 },
  tr: { file: 'tr-az.tzf.gz', size: 31313514 },
  ur: { file: 'hi-mr-ur.tzf.gz', size: 31845599 },
};
// TinyTranslate pack sizes are uniform-ish per kind (sampled
// en/fa/ar/tr/ps/ur 2026-12-30); exact Content-Length wins on
// fetch, these only announce progress totals up front.
const TT_SIZES = { core: 25417297, base: 3400000, in: 7050000, out: 7450000 };

// size = bytes fetch hands us: the DECODED size for .wasm
// (Pages gzip-encodes them on the wire; identity sizes below,
// HEAD-verified 2026-12-30), the .gz file size for packs
// (served as application/gzip, no transport encoding).
// exact=true only where size is byte-exact (WASM); TT pack
// sizes are sampled approximations, progress-only.
function fileDef(url, size, gz, exact) {
  return { url, size: size || 0, gz: !!gz, exact: !!exact, name: url.split('/').pop() };
}
const WASM_FILES = {
  asrWasm: fileDef(ASR_BASE + 'web/tinyasr-relaxed.wasm', 881201, false, true),
  asrWasmPlain: fileDef(ASR_BASE + 'web/tinyasr.wasm', 885977, false, true),
  ttWasm: fileDef(TT_BASE + 'web/tinytranslate-relaxed.wasm', 574915, false, true),
  ttWasmPlain: fileDef(TT_BASE + 'web/tinytranslate.wasm', 573742, false, true),
  ttWasmScalar: fileDef(TT_BASE + 'web/tinytranslate-scalar.wasm', 447901, false, true),
};
const VAD_FILE = fileDef(ASR_BASE + 'models/silero_vad.onnx.gz', 1936861, true);
const LID_FILE = fileDef(ASR_BASE + 'models/tinylid.bin.gz', 3878012, true);
const TT_CORE_FILE = fileDef(TT_BASE + 'models/core.ttpack.gz', TT_SIZES.core, true);
function asrPackFile(src) {
  const p = ASR_PACKS[src];
  return p ? fileDef(ASR_BASE + 'models/' + p.file, p.size, true) : null;
}
function ttPackFile(code, kind) { // kind: '' | '_in' | '_out'
  const size = kind === '_in' ? TT_SIZES.in : kind === '_out' ? TT_SIZES.out : TT_SIZES.base;
  return fileDef(TT_BASE + 'models/' + code + kind + '.ttpack.gz', size, true);
}

// --- model store: OPFS (decompressed) -> Cache -> network -----
// env is injectable so tests can drive fakes; in the worker it
// is the real globals.
function createModelStore(env) {
  const stats = {
    cachedBytes: 0, downloadedBytes: 0, migratedBytes: 0,
    stores: new Set(), errors: [], persisted: null,
  };
  let opfsDirPromise = null;
  const sleep = typeof env.sleep === 'function'
    ? env.sleep : (ms) => new Promise((r) => setTimeout(r, ms));

  // At most 2 network downloads at once: v2 fired up to ~7 in
  // parallel (ASR pack + VAD + lid + TT core + 4 packs) and
  // Safari is the first to truncate under that pressure.
  // Storage hits never take a slot.
  let downloadSlots = 2;
  const downloadQueue = [];
  async function withDownloadSlot(fn) {
    if (downloadSlots <= 0) await new Promise((r) => downloadQueue.push(r));
    else downloadSlots--;
    try { return await fn(); } finally {
      const next = downloadQueue.shift();
      if (next) next(); else downloadSlots++;
    }
  }

  function hasWasmMagic(buf) {
    const h = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    return h[0] === 0x00 && h[1] === 0x61 && h[2] === 0x73 && h[3] === 0x6d; // \0asm
  }
  function hasGzipMagic(buf) {
    const h = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    return h[0] === 0x1f && h[1] === 0x8b;
  }
  // Integrity of a DECODED buffer (what fetch/OPFS/Cache hand
  // us). Returns a reason string or null. Exact-size only for
  // WASM; packs are checked by magic + non-empty, and their
  // loaders reject truncated content downstream.
  function validateDecoded(def, buf) {
    if (!buf || buf.byteLength === 0) return 'empty download';
    if (def.name.endsWith('.wasm')) {
      if (!hasWasmMagic(buf)) return 'not a WASM binary (bad magic)';
      if (def.exact && def.size > 0 && buf.byteLength !== def.size) {
        return 'size mismatch ' + buf.byteLength + '/' + def.size;
      }
    }
    return null;
  }
  // Integrity of a stored/downloaded .gz-origin buffer BEFORE
  // gunzip: it must still carry the gzip magic (a raw model
  // here means a half-written or wrong-format entry).
  function validateStored(def, buf) {
    if (!buf || buf.byteLength === 0) return 'empty entry';
    if (def.gz && !hasGzipMagic(buf)) return 'missing gzip magic';
    if (!def.gz) return validateDecoded(def, buf);
    return null;
  }
  function downloadError(def, kind, reason, attempts) {
    const e = new Error(def.name + ': ' + reason
      + (attempts > 1 ? ' (after ' + attempts + ' attempts)' : ''));
    e.kind = kind; // 'network' | 'http' | 'integrity'
    e.file = def.name;
    e.attempts = attempts;
    return e;
  }

  function opfsDir() {
    if (!opfsDirPromise) {
      opfsDirPromise = (async () => {
        const storage = env.navigator && env.navigator.storage;
        if (!storage || typeof storage.getDirectory !== 'function') return null;
        const root = await storage.getDirectory();
        return root.getDirectoryHandle(OPFS_DIR, { create: true });
      })().catch((e) => {
        stats.errors.push('opfs-unavailable: ' + errText(e));
        return null;
      });
    }
    return opfsDirPromise;
  }

  async function opfsRead(def) {
    const dir = await opfsDir();
    if (!dir) return null;
    try {
      const metaHandle = await dir.getFileHandle(def.name + '.meta');
      const meta = JSON.parse(await (await metaHandle.getFile()).text());
      if (!meta || meta.url !== def.url || !(meta.rawSize > 0)) return null;
      const handle = await dir.getFileHandle(def.name + '.raw');
      const buf = await (await handle.getFile()).arrayBuffer();
      // Integrity: exact recorded size, a .gz-origin file must
      // not still carry the gzip magic, WASM must carry its
      // magic + exact size (half-written or wrong-format
      // entries are treated as misses, reported, re-fetched).
      if (buf.byteLength !== meta.rawSize
          || (def.gz && hasGzipMagic(buf))
          || validateDecoded(def, buf)) {
        stats.errors.push('opfs-corrupt: ' + def.name);
        return null;
      }
      return buf;
    } catch (e) {
      return null; // not stored yet (NotFoundError) — normal miss
    }
  }

  async function opfsWrite(def, rawBuf) {
    const dir = await opfsDir();
    if (!dir) return false;
    const writeOne = async (name, data) => {
      const handle = await dir.getFileHandle(name, { create: true });
      if (typeof handle.createSyncAccessHandle === 'function') {
        const access = await handle.createSyncAccessHandle();
        try {
          access.truncate(0);
          access.write(data, { at: 0 });
          access.flush();
        } finally { access.close(); }
      } else if (typeof handle.createWritable === 'function') {
        const writable = await handle.createWritable();
        await writable.write(data);
        await writable.close();
      } else {
        throw new Error('OPFS write API unavailable');
      }
    };
    // Data first, meta last: a crash between them leaves an
    // orphan .raw with no meta, which opfsRead treats as miss.
    await writeOne(def.name + '.raw', rawBuf);
    const meta = JSON.stringify({ url: def.url, rawSize: rawBuf.byteLength, ts: Date.now() });
    await writeOne(def.name + '.meta', new TextEncoder().encode(meta));
    return true;
  }

  async function cacheRead(def) {
    if (!env.caches) return null;
    try {
      const cache = await env.caches.open(CACHE_NAME);
      const hit = await cache.match(def.url);
      if (!hit) return null;
      const buf = await hit.arrayBuffer();
      // A corrupt/partial cached entry must not poison every
      // future run: validate, evict, and fall through to the
      // network instead of handing garbage to the loaders.
      const bad = validateStored(def, buf);
      if (bad) {
        stats.errors.push('cache-corrupt: ' + def.name + ' (' + bad + ')');
        try { if (cache.delete) await cache.delete(def.url); } catch (e) { /* refetch anyway */ }
        return null;
      }
      return buf;
    } catch (e) {
      stats.errors.push('cache-read: ' + errText(e));
      return null;
    }
  }

  // Drop every stored copy of a file (OPFS + Cache). Used when
  // a stored WASM passes magic/size but fails to compile —
  // the next get() re-downloads instead of failing forever.
  async function evict(def) {
    try {
      const dir = await opfsDir();
      if (dir && dir.removeEntry) {
        await dir.removeEntry(def.name + '.meta').catch(() => {});
        await dir.removeEntry(def.name + '.raw').catch(() => {});
      }
    } catch (e) { /* best effort */ }
    try {
      if (env.caches) {
        const cache = await env.caches.open(CACHE_NAME);
        if (cache.delete) await cache.delete(def.url);
      }
    } catch (e) { /* best effort */ }
  }

  async function cacheWrite(def, gzBuf) {
    if (!env.caches) return false;
    const cache = await env.caches.open(CACHE_NAME);
    await cache.put(def.url, new Response(gzBuf.slice(0), {
      headers: { 'Content-Type': def.gz ? 'application/gzip' : 'application/wasm' },
    }));
    return true;
  }

  async function gunzip(buf, def) {
    const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    if (head[0] !== 0x1f || head[1] !== 0x8b) return buf; // already plain
    if (typeof env.DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream unavailable (old browser) for ' + def.name);
    }
    return new Response(new Blob([buf]).stream()
      .pipeThrough(new env.DecompressionStream('gzip'))).arrayBuffer();
  }

  // One download attempt. `resume` carries partial chunks from
  // a previous attempt (only for bodies WITHOUT transport
  // encoding — Range applies to the encoded representation,
  // and fetch decodes transparently, so resuming a gzip body
  // by decoded offset would corrupt it; those restart clean).
  async function fetchOnce(def, onProgress, resume) {
    // Range-resume only where the offset is in the same units
    // the server ranges over. Exact-size files are the WASM
    // binaries: Pages gzip-encodes them, so the server ranges
    // over the COMPRESSED bytes (tinyasr.wasm 303900) while
    // resume.len counts DECODED bytes (885977) — resuming
    // asked for bytes=885977- and got HTTP 416 on Reza's
    // iPhone (2026-12-30). WASM is <1MB; restart it clean.
    if (def.exact || (def.size > 0 && resume.len >= def.size)) {
      resume.parts = []; resume.len = 0;
    }
    const headers = {};
    if (resume.len > 0) headers.Range = 'bytes=' + resume.len + '-';
    let res;
    try {
      res = await env.fetch(def.url, Object.keys(headers).length ? { headers } : undefined);
    } catch (e) {
      throw downloadError(def, 'network', 'network error (' + errText(e) + ')', 0);
    }
    if (!res || !res.ok) {
      const status = res && res.status;
      const e = downloadError(def, 'http', 'HTTP ' + status, 0);
      // 416 = our Range offset was past the end (encoded vs
      // decoded units, or the file changed): drop the resume
      // state and retry from byte 0 instead of failing.
      e.retryable = status === 429 || status >= 500 || status === 416;
      e.clearResume = status === 416;
      throw e;
    }
    // Transport encoding (gzip/br/deflate): Content-Length is
    // the COMPRESSED wire size while the body fetch hands us
    // is already DECODED — the two must never be compared
    // (tinyasr.wasm: header 303900, body 885977; comparing
    // them failed every WASM download on Reza's iPhone).
    const encoding = String(res.headers.get('content-encoding') || '').toLowerCase();
    const transportEncoded = /(^|,)\s*(gzip|br|deflate|x-gzip)\s*(,|$)/.test(encoding);
    const declared = Number(res.headers.get('content-length')) || 0;
    const ranged = resume.len > 0 && res.status === 206;
    if (resume.len > 0 && !ranged) { resume.parts = []; resume.len = 0; }
    const resumeBefore = resume.len;
    // Progress total in the same units as the body bytes:
    // decoded size when transport-encoded (def.size is the
    // decoded size), declared length otherwise.
    const total = (transportEncoded || def.exact)
      ? (def.size || 0)
      : ((declared > 0 ? declared + (ranged ? resume.len : 0) : 0) || def.size);
    let buf;
    try {
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const parts = resume.parts;
        let got = resume.len;
        let lastPost = 0;
        if (onProgress) onProgress(got, total);
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          got += value.length;
          resume.len = got;
          const now = Date.now();
          if (onProgress && (now - lastPost >= 250 || got >= total)) {
            lastPost = now;
            onProgress(got, total);
          }
        }
        buf = await new Blob(parts).arrayBuffer();
      } else {
        const body = await res.arrayBuffer();
        buf = ranged
          ? await new Blob([...resume.parts, new Uint8Array(body)]).arrayBuffer()
          : body;
        if (onProgress) onProgress(buf.byteLength, total);
      }
    } catch (e) {
      // Mid-stream drop: keep resume.parts/len for the retry
      // (dropped by fetchNetwork if transport-encoded).
      const err = downloadError(def, 'network',
        'connection dropped at ' + resume.len + ' bytes (' + errText(e) + ')', 0);
      err.transportEncoded = transportEncoded;
      throw err;
    }
    // A .gz pack must arrive as gzip bytes; a WASM must carry
    // its magic + exact decoded size. (Transport-encoded .gz
    // would already be decoded once — accept raw model bytes
    // then; upstream does not do this today.)
    const bad = (def.gz && !transportEncoded)
      ? validateStored(def, buf) : validateDecoded(def, buf);
    if (!transportEncoded && declared > 0) {
      const expected = declared + (ranged ? resumeBefore : 0);
      if (buf.byteLength !== expected) {
        // Cross-origin, Content-Encoding is NOT exposed to JS
        // (upstream sends no Access-Control-Expose-Headers, and
        // it is not a CORS-safelisted response header), so a
        // gzip-encoded WASM arrives DECODED (885977 bytes)
        // under a compressed Content-Length (303900) with no
        // header to tell us. A body LARGER than declared that
        // passes magic + exact-size validation is that decoded
        // body — accept it. (Rejecting it kept the full decoded
        // buffer as resume state, the retry Range-resumed past
        // the encoded end, and the server answered HTTP 416 —
        // Reza's iPhone, 2026-12-30, both WASM variants.)
        const decodedOverWire = buf.byteLength > expected && !bad;
        if (!decodedOverWire) {
          const err = downloadError(def, 'integrity',
            (buf.byteLength < expected ? 'short download ' : 'size mismatch ')
            + buf.byteLength + '/' + expected, 0);
          err.transportEncoded = false;
          // An over-complete rejected body must never become
          // resume state: its length is not a valid offset.
          err.clearResume = buf.byteLength >= expected;
          throw err;
        }
      }
    }
    if (bad) {
      const err = downloadError(def, 'integrity', bad, 0);
      err.transportEncoded = transportEncoded;
      throw err;
    }
    return buf;
  }

  // 3 attempts, backoff 0.6s/1.8s, Range-resume for plain
  // bodies. The final error names the file, the attempt
  // count and the real reason; kind tells app.js whether
  // 'check your internet' is honest ('network' only).
  async function fetchNetwork(def, onProgress) {
    return withDownloadSlot(async () => {
      const resume = { parts: [], len: 0 };
      let lastErr = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          return await fetchOnce(def, onProgress, resume);
        } catch (e) {
          lastErr = e;
          if (e && (e.transportEncoded || e.clearResume)) {
            resume.parts = []; resume.len = 0;
          }
          const retryable = !e || e.kind !== 'http' || e.retryable;
          if (!retryable || attempt === 3) {
            const reason = String((e && e.message) || e).replace(def.name + ': ', '');
            throw downloadError(def, (e && e.kind) || 'network', reason, attempt);
          }
          await sleep(attempt === 1 ? 600 : 1800);
        }
      }
      throw lastErr; // unreachable
    });
  }

  // Returns the DECOMPRESSED buffer. onProgress(loaded,total)
  // reports download bytes; a storage hit reports full at once.
  async function get(def, onProgress) {
    const fromOpfs = await opfsRead(def);
    if (fromOpfs) {
      stats.cachedBytes += def.size || fromOpfs.byteLength;
      stats.stores.add('opfs');
      if (onProgress) onProgress(def.size || fromOpfs.byteLength, def.size || fromOpfs.byteLength);
      return fromOpfs;
    }
    const fromCache = await cacheRead(def);
    if (fromCache) {
      let raw = null;
      try {
        raw = await gunzip(fromCache, def);
        if (!raw || raw.byteLength === 0) throw new Error('empty after gunzip');
      } catch (e) {
        // Corrupt cached gzip: evict and re-download below
        // instead of failing every run on the same entry.
        stats.errors.push('cache-corrupt: ' + def.name + ' (' + errText(e) + ')');
        await evict(def);
        raw = null;
      }
      if (raw) {
      stats.cachedBytes += def.size || fromCache.byteLength;
      stats.stores.add('cache');
      if (onProgress) onProgress(def.size || fromCache.byteLength, def.size || fromCache.byteLength);
      // Migrate into OPFS so the next run skips gunzip too;
      // failure here is reported, not fatal.
      try {
        if (await opfsWrite(def, raw)) {
          stats.migratedBytes += def.size || fromCache.byteLength;
          stats.stores.add('opfs');
        }
      } catch (e) {
        stats.errors.push('opfs-migrate ' + def.name + ': ' + errText(e));
      }
      return raw;
      }
    }
    const downloaded = await fetchNetwork(def, onProgress);
    stats.downloadedBytes += downloaded.byteLength;
    const raw = await gunzip(downloaded, def);
    let stored = false;
    try {
      stored = await opfsWrite(def, raw);
      if (stored) stats.stores.add('opfs');
    } catch (e) {
      stats.errors.push('opfs-write ' + def.name + ': ' + errText(e));
    }
    if (!stored) {
      try {
        if (await cacheWrite(def, downloaded)) {
          stored = true;
          stats.stores.add('cache');
        }
      } catch (e) {
        // v1 swallowed exactly this — the re-download bug.
        stats.errors.push('cache-write ' + def.name + ': ' + errText(e));
      }
    }
    if (!stored) stats.errors.push('not-stored: ' + def.name);
    return raw;
  }

  async function requestPersist() {
    try {
      const storage = env.navigator && env.navigator.storage;
      if (storage && typeof storage.persist === 'function') {
        stats.persisted = await storage.persist();
      } else if (storage && typeof storage.persisted === 'function') {
        stats.persisted = await storage.persisted();
      }
    } catch (e) {
      stats.errors.push('persist: ' + errText(e));
    }
    return stats.persisted;
  }

  // Per-phase report: byte counts/errors since the previous
  // report, so the status line describes THIS load, not the
  // whole session.
  let reported = { cachedBytes: 0, downloadedBytes: 0, migratedBytes: 0, errors: 0 };
  function report() {
    const stores = [...stats.stores];
    const out = {
      store: stores.length === 0 ? 'none' : stores.length === 1 ? stores[0] : 'mixed',
      persisted: stats.persisted,
      cachedBytes: stats.cachedBytes - reported.cachedBytes,
      downloadedBytes: stats.downloadedBytes - reported.downloadedBytes,
      migratedBytes: stats.migratedBytes - reported.migratedBytes,
      errors: stats.errors.slice(reported.errors, reported.errors + 6),
    };
    reported = {
      cachedBytes: stats.cachedBytes,
      downloadedBytes: stats.downloadedBytes,
      migratedBytes: stats.migratedBytes,
      errors: stats.errors.length,
    };
    return out;
  }

  return { get, evict, requestPersist, report, stats };
}

function errText(e) {
  return String((e && (e.name + ': ' + e.message)) || e || 'unknown').slice(0, 140);
}

// --- worker state ---------------------------------------------------
const store = createModelStore({
  navigator: typeof navigator !== 'undefined' ? navigator : null,
  caches: typeof caches !== 'undefined' ? caches : null,
  fetch: (...a) => fetch(...a),
  DecompressionStream: typeof DecompressionStream !== 'undefined' ? DecompressionStream : undefined,
});

let asr = null; // tinyasr exports (also hosts tinylid)
let asrModels = 0;
let asrPackSrc = null; // src language of the loaded pack
let asrSession = 0;
let asrSessionLang = null;
let lid = 0;
let lidLangs = [];
let tt = null; // tinytranslate exports
let ttCore = 0;
let ttTranslator = 0;
let ttPair = null; // 'src>tgt'
let ready = false;
let loading = null;
let ackSec = 0;
let detectState = null; // {chunks, samples, ttTgt, decided}

function post(msg) { self.postMessage(msg); }
function progress(def, loaded, total) {
  post({ type: 'progress', file: def.url, loaded, total });
}
function getFile(def) {
  return store.get(def, (loaded, total) => progress(def, loaded, total));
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

// Try WASM variants in order (relaxed-SIMD -> plain SIMD ->
// scalar where it exists). A variant that downloads fine but
// fails WebAssembly.validate is simply unsupported here
// (old Safari) — fall through without re-downloading. A
// variant that validates but fails to compile is corrupt:
// evict its stored copy and re-fetch ONCE before falling
// through, so a poisoned cache entry cannot fail every run.
// The final error names every variant and its real reason.
async function pickWasm(defs, imports, label, getFn, evictFn) {
  const get = getFn || getFile;
  const evict = evictFn || ((def) => store.evict(def));
  const failures = [];
  for (const def of defs) {
    for (let round = 0; round < 2; round++) {
      try {
        const buf = await get(def);
        if (!WebAssembly.validate(buf)) {
          failures.push(def.name + ': not supported by this browser');
          break;
        }
        try {
          const module = await WebAssembly.compile(buf);
          return new WebAssembly.Instance(module, imports).exports;
        } catch (e) {
          if (round === 0) { await evict(def); continue; }
          failures.push(def.name + ': compile failed (' + errText(e) + ')');
        }
      } catch (e) {
        failures.push(String((e && e.message) || e));
        break;
      }
    }
  }
  const err = new Error(label + ' WASM failed — ' + failures.join('; '));
  err.kind = failures.some((f) => f.includes('network error')
    || f.includes('connection dropped')) ? 'network' : 'integrity';
  throw err;
}

async function ensureAsrWasm() {
  if (asr) return asr;
  asr = await pickWasm([WASM_FILES.asrWasm, WASM_FILES.asrWasmPlain],
    { env: { now: () => performance.now() / 1000 } }, 'TinyASR');
  return asr;
}
async function ensureTtWasm() {
  if (tt) return tt;
  tt = await pickWasm([WASM_FILES.ttWasm, WASM_FILES.ttWasmPlain, WASM_FILES.ttWasmScalar],
    {}, 'TinyTranslate');
  return tt;
}

// --- ASR model/session ------------------------------------------------
async function loadAsrModel(src) {
  const pack = asrPackFile(src);
  if (!pack) throw new Error('no TinyASR pack for language: ' + src);
  if (asrModels && asrPackSrc === src) return; // reuse across restarts
  const [modelBuf, vadBuf] = await Promise.all([getFile(pack), getFile(VAD_FILE)]);
  const A = makeHelpers(asr, 'tinyasr_alloc', 'tinyasr_dealloc');
  const model = A.put(new Uint8Array(modelBuf));
  const vad = A.put(new Uint8Array(vadBuf));
  const err = asr.tinyasr_alloc(512);
  A.mem()[err] = 0;
  const models = asr.tinyasr_load(model[0], model[1], vad[0], vad[1], err, 512);
  const msg = models ? '' : A.str(err);
  A.free(model); A.free(vad); asr.tinyasr_dealloc(err, 512);
  if (!models) throw new Error('TinyASR model load failed: ' + (msg || 'unknown'));
  finishSession();
  if (asrModels && typeof asr.tinyasr_free === 'function') {
    try { asr.tinyasr_free(asrModels); } catch (e) { /* replaced anyway */ }
  }
  asrModels = models;
  asrPackSrc = src;
}

function startSession(lang) {
  finishSession();
  const A = makeHelpers(asr, 'tinyasr_alloc', 'tinyasr_dealloc');
  const langB = A.put(new TextEncoder().encode(lang + '\0'));
  const err = asr.tinyasr_alloc(512);
  A.mem()[err] = 0;
  // beam 1 (greedy full-context pass), like the upstream web demo.
  asrSession = asr.tinyasr_session_new(asrModels, langB[0], asr.tinyasr_clock(), 1, 0, err, 512);
  const msg = asrSession ? '' : A.str(err);
  A.free(langB);
  asr.tinyasr_dealloc(err, 512);
  ackSec = 0;
  asrSessionLang = lang;
  if (!asrSession) throw new Error('TinyASR session failed: ' + (msg || 'unknown'));
}

function finishSession() {
  if (!asrSession) return;
  try {
    emitEvents(makeHelpers(asr, 'tinyasr_alloc', 'tinyasr_dealloc')
      .str(asr.tinyasr_session_finish(asrSession)));
  } catch (e) { /* session is being dropped anyway */ }
  try { asr.tinyasr_session_free(asrSession); } catch (e) { /* already gone */ }
  asrSession = 0;
  asrSessionLang = null;
}

function wordsText(words) {
  return (words || []).map((w, i) => (i && !w.join ? ' ' : '') + (w.text || '')).join('');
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
  }
  post({ type: 'asr', committed, partial, ackSec });
}

function pushAudio(x) {
  if (detectState && !detectState.decided) {
    detectState.chunks.push(x);
    detectState.samples += x.length;
    maybeDetect();
    return;
  }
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

// --- TinyTranslate ------------------------------------------------------
async function loadTtPair(src, tgt) {
  const pair = src + '>' + tgt;
  if (ttTranslator && ttPair === pair) return; // reuse
  const defs = [ttPackFile(src, ''), ttPackFile(src, '_in'),
    ttPackFile(tgt, ''), ttPackFile(tgt, '_out')];
  // Core (25 MB) downloads in parallel with the packs; the
  // core handle itself is reused across pair switches.
  const [coreBuf, ...packBufsRaw] = await Promise.all([
    ttCore ? Promise.resolve(null) : getFile(TT_CORE_FILE),
    ...defs.map((d) => getFile(d)),
  ]);
  const T = makeHelpers(tt, 'tinytranslate_alloc', 'tinytranslate_dealloc');
  const terr = tt.tinytranslate_alloc(256);
  try {
    if (!ttCore) {
      const coreB = T.put(new Uint8Array(coreBuf));
      T.mem()[terr] = 0;
      ttCore = tt.tinytranslate_core_load(coreB[0], coreB[1], terr, 256);
      const coreErr = ttCore ? '' : T.str(terr);
      T.free(coreB);
      if (!ttCore) throw new Error('TinyTranslate core load failed: ' + (coreErr || 'unknown'));
    }
    const packBufs = packBufsRaw.map((b) => T.put(new Uint8Array(b)));
    T.mem()[terr] = 0;
    const translator = tt.tinytranslate_load(ttCore,
      packBufs[0][0], packBufs[0][1], packBufs[1][0], packBufs[1][1],
      packBufs[2][0], packBufs[2][1], packBufs[3][0], packBufs[3][1], terr, 256);
    const ttErr = translator ? '' : T.str(terr);
    for (const p of packBufs) T.free(p);
    if (!translator) throw new Error('TinyTranslate ' + pair + ' load failed: ' + (ttErr || 'unknown'));
    if (ttTranslator && typeof tt.tinytranslate_free === 'function') {
      try { tt.tinytranslate_free(ttTranslator); } catch (e) { /* replaced anyway */ }
    }
    ttTranslator = translator;
    ttPair = pair;
  } finally {
    tt.tinytranslate_dealloc(terr, 256);
  }
}

function translate(id, text) {
  const clean = String(text || '').trim().slice(0, 500);
  if (!clean) {
    post({ type: 'translation', id, text: '', ms: 0, firstMs: 0 });
    return;
  }
  if (!ttTranslator) {
    post({ type: 'translation-error', id, message: 'translation model not loaded' });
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

// --- tinylid detection --------------------------------------------------
async function loadLid() {
  if (lid) return;
  await ensureAsrWasm();
  const buf = await getFile(LID_FILE);
  const L = makeHelpers(asr, 'tinylid_alloc', 'tinylid_dealloc');
  const model = L.put(new Uint8Array(buf));
  lid = asr.tinylid_load(model[0], model[1]);
  L.free(model);
  if (!lid) throw new Error('tinylid load failed');
  const n = asr.tinylid_num_languages(lid);
  lidLangs = [];
  for (let i = 0; i < n; i++) lidLangs.push(L.str(asr.tinylid_language(lid, i)));
}

const DETECT_MIN_SAMPLES = 5 * 16000; // decide after ~5 s of audio
const DETECT_MAX_SAMPLES = 12 * 16000; // decide anyway by ~12 s
const DETECT_MIN_PROB = 0.35;

function maybeDetect() {
  if (!detectState || detectState.decided || !lid) return;
  if (detectState.samples < DETECT_MIN_SAMPLES) return;
  const joined = new Float32Array(detectState.samples);
  let offset = 0;
  for (const c of detectState.chunks) { joined.set(c, offset); offset += c.length; }
  const n = lidLangs.length;
  const a = asr.tinylid_alloc(joined.length * 4);
  const o = asr.tinylid_alloc(n * 4);
  let lang = null;
  let prob = 0;
  try {
    new Float32Array(asr.memory.buffer, a, joined.length).set(joined);
    const rc = asr.tinylid_predict(lid, a, joined.length, 16000, 0, o);
    if (rc === 0) {
      const probs = new Float32Array(asr.memory.buffer, o, n);
      let best = -1;
      for (let i = 0; i < n; i++) if (probs[i] > prob) { prob = probs[i]; best = i; }
      if (best >= 0) lang = lidLangs[best];
    }
  } finally {
    asr.tinylid_dealloc(a, joined.length * 4);
    asr.tinylid_dealloc(o, n * 4);
  }
  // Unsure and more audio may still come: wait for a longer clip.
  if ((!lang || prob < DETECT_MIN_PROB) && detectState.samples < DETECT_MAX_SAMPLES) return;
  detectState.decided = true;
  detectState.chunks = [];
  detectState.samples = 0;
  if (!lang || lang === 'other') {
    post({ type: 'error', stage: 'detect', message: 'language not recognized' });
    detectState = null;
    return;
  }
  post({ type: 'detected', lang, prob: Math.round(prob * 100) / 100 });
}

let queuedLoad = null; // latest load/detect asked during a load
async function startDetect(ttTgt) {
  if (loading) { queuedLoad = { detect: true, ttTgt }; return loading; }
  loading = (async () => {
    try {
      store.requestPersist();
      detectState = { chunks: [], samples: 0, decided: false };
      ready = false;
      // Prefetch TT core + target packs while the user audio
      // accumulates for detection (src packs wait for the verdict).
      const prefetch = [];
      if (ttTgt) {
        prefetch.push(ensureTtWasm());
        if (!ttCore) prefetch.push(getFile(TT_CORE_FILE));
        prefetch.push(getFile(ttPackFile(ttTgt, '')), getFile(ttPackFile(ttTgt, '_out')));
      }
      await Promise.all([loadLid(), ...prefetch]);
      post({ type: 'detecting', storage: store.report() });
      maybeDetect(); // audio may have arrived during the download
    } catch (e) {
      detectState = null;
      post({ type: 'error', stage: 'detect', kind: (e && e.kind) || 'load', message: String((e && e.message) || e) });
    } finally {
      loading = null;
      runQueuedLoad();
    }
  })();
  return loading;
}

function runQueuedLoad() {
  if (!queuedLoad) return;
  const q = queuedLoad;
  queuedLoad = null;
  if (q.detect) startDetect(q.ttTgt);
  else loadEngines(q);
}

// --- load orchestration -------------------------------------------------
// All downloads run in parallel (v1 did ASR phase, then TT
// phase, sequentially); wasm compiles overlap the downloads.
async function loadEngines(cfg) {
  if (loading) { queuedLoad = cfg; return loading; }
  loading = (async () => {
    try {
      store.requestPersist();
      detectState = null;
      ready = false;
      const jobs = [];
      if (cfg.lid) jobs.push(loadLid()); // preload for 'auto' plans
      if (cfg.prefetchTtTgt) {
        jobs.push(ensureTtWasm());
        if (!ttCore) jobs.push(getFile(TT_CORE_FILE));
        jobs.push(getFile(ttPackFile(cfg.prefetchTtTgt, '')),
          getFile(ttPackFile(cfg.prefetchTtTgt, '_out')));
      }
      if (cfg.asr === 'tiny') {
        jobs.push(ensureAsrWasm().then(() => loadAsrModel(cfg.src)));
      }
      if (cfg.tt) {
        jobs.push(ensureTtWasm().then(() => loadTtPair(cfg.tt.src, cfg.tt.tgt)));
      }
      await Promise.all(jobs);
      if (cfg.asr === 'tiny') startSession(cfg.src);
      ready = true;
      const storage = store.report();
      post({
        type: 'ready', cached: storage.downloadedBytes === 0, storage,
        configKey: [cfg.asr, cfg.src || '',
          cfg.tt ? cfg.tt.src + '>' + cfg.tt.tgt : ''].join('|'),
      });
    } catch (e) {
      post({ type: 'error', stage: 'load', kind: (e && e.kind) || 'load', message: String((e && e.message) || e) });
    } finally {
      loading = null;
      runQueuedLoad();
    }
  })();
  return loading;
}

self.onmessage = (event) => {
  const msg = event.data || {};
  try {
    if (msg.type === 'load') {
      loadEngines(msg);
    } else if (msg.type === 'detect') {
      startDetect(msg.ttTgt || null);
    } else if (msg.type === 'audio') {
      pushAudio(msg.x);
    } else if (msg.type === 'translate') {
      translate(msg.id, msg.text);
    } else if (msg.type === 'reset') {
      if (ready && asrModels && asrSessionLang) {
        startSession(asrSessionLang);
        post({ type: 'asr', committed: '', partial: '', ackSec: 0, reset: true });
      }
    } else if (msg.type === 'stop') {
      finishSession();
      detectState = null;
    }
  } catch (e) {
    post({ type: 'error', stage: 'inference', message: String((e && e.message) || e) });
  }
};

// Test hook (Node vm fakes drive the store + tables directly).
if (typeof globalThis !== 'undefined') {
  globalThis.__mahvarehTiny = {
    createModelStore, ASR_PACKS, TT_SIZES, CACHE_NAME, OPFS_DIR,
    asrPackFile, ttPackFile, VAD_FILE, LID_FILE, TT_CORE_FILE, WASM_FILES, pickWasm,
  };
}
