// Mahvareh Online TV — old-TV compatibility polyfills (2026-12-31).
//
// Target: LG webOS 3-6 (Chromium 38 / 53 / 68 / 79) and other old
// smart-TV browsers. This file is plain ES5 and MUST load before
// data.js and app.js (which the build transpiles to ES5 for
// docs/tv/ — see scripts/build.mjs). Everything here is a no-op on
// a modern browser: each polyfill installs only when missing.
//
// What old webOS lacks that the TV app uses:
// - fetch (Chromium 42+): XHR-based stand-in below. Only the shape
//   the app uses: ok / status / text() / json(). AbortSignal is
//   accepted and ignored — the app's fetch timeouts become no-ops
//   on these TVs, which is acceptable (a hung playlist fetch just
//   leaves the loading state; Back still works).
// - AbortController (66+): inert stub so `new AbortController()`
//   and ctrl.abort() never throw.
// - String.includes/startsWith/endsWith (41+), padStart (57+),
//   Array.includes (47+), find/findIndex (45+), flat/flatMap (69+),
//   Array.from (45+), Object.values/entries (54+), Object.assign
//   (45+), Number.isFinite/isNaN (ES6), Promise.finally (63+).
// - NodeList.forEach (51+).
// - HTMLMediaElement.play() returning a Promise (50+): older
//   engines return undefined, and `video.play().catch(...)` would
//   throw TypeError and kill the play path. Wrap play() so it
//   always returns a Promise.
// - Element.classList.toggle(name, force) second argument is
//   ignored by very old engines; the app only toggles with an
//   explicit boolean that matches the desired state, and the
//   visual state is also driven by hidden/focus classes, so this
//   degrades gracefully — no polyfill attempted.
// - crypto.randomUUID is already feature-checked in app.js.
(function () {
  'use strict';

  function def(obj, name, fn) {
    if (obj && !obj[name]) {
      try {
        Object.defineProperty(obj, name, {
          value: fn, writable: true, configurable: true,
        });
      } catch (e) { obj[name] = fn; }
    }
  }

  // --- String ---
  def(String.prototype, 'includes', function (s, pos) {
    return this.indexOf(s, pos || 0) !== -1;
  });
  def(String.prototype, 'startsWith', function (s, pos) {
    return this.substr(pos || 0, s.length) === s;
  });
  def(String.prototype, 'endsWith', function (s, len) {
    var end = (len === undefined || len > this.length) ? this.length : len;
    return this.substring(end - s.length, end) === s;
  });
  def(String.prototype, 'padStart', function (len, pad) {
    var s = String(this);
    pad = pad === undefined ? ' ' : String(pad);
    if (s.length >= len || !pad) return s;
    var fill = '';
    while (fill.length < len - s.length) fill += pad;
    return fill.slice(0, len - s.length) + s;
  });
  def(String.prototype, 'repeat', function (n) {
    var out = '';
    for (var i = 0; i < n; i++) out += this;
    return out;
  });

  // --- Array ---
  def(Array.prototype, 'includes', function (v, from) {
    var i = from || 0;
    if (i < 0) i = Math.max(0, this.length + i);
    for (; i < this.length; i++) {
      if (this[i] === v || (this[i] !== this[i] && v !== v)) return true;
    }
    return false;
  });
  def(Array.prototype, 'find', function (fn, thisArg) {
    for (var i = 0; i < this.length; i++) {
      if (fn.call(thisArg, this[i], i, this)) return this[i];
    }
    return undefined;
  });
  def(Array.prototype, 'findIndex', function (fn, thisArg) {
    for (var i = 0; i < this.length; i++) {
      if (fn.call(thisArg, this[i], i, this)) return i;
    }
    return -1;
  });
  def(Array.prototype, 'flat', function (depth) {
    var d = depth === undefined ? 1 : depth;
    var out = [];
    for (var i = 0; i < this.length; i++) {
      var v = this[i];
      if (Array.isArray(v) && d > 0) {
        var inner = v.flat(d - 1);
        for (var j = 0; j < inner.length; j++) out.push(inner[j]);
      } else if (i in this) {
        out.push(v);
      }
    }
    return out;
  });
  def(Array.prototype, 'flatMap', function (fn, thisArg) {
    var out = [];
    for (var i = 0; i < this.length; i++) {
      var v = fn.call(thisArg, this[i], i, this);
      if (Array.isArray(v)) {
        for (var j = 0; j < v.length; j++) out.push(v[j]);
      } else {
        out.push(v);
      }
    }
    return out;
  });
  def(Array, 'from', function (src, mapFn, thisArg) {
    var out = [];
    if (!src) return out;
    var len = src.length >>> 0;
    for (var i = 0; i < len; i++) {
      out.push(mapFn ? mapFn.call(thisArg, src[i], i) : src[i]);
    }
    return out;
  });

  // --- Object / Number ---
  def(Object, 'assign', function (target) {
    for (var i = 1; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src) continue;
      for (var k in src) {
        if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
      }
    }
    return target;
  });
  def(Object, 'values', function (o) {
    return Object.keys(o).map(function (k) { return o[k]; });
  });
  def(Object, 'entries', function (o) {
    return Object.keys(o).map(function (k) { return [k, o[k]]; });
  });
  def(Number, 'isFinite', function (v) {
    return typeof v === 'number' && isFinite(v);
  });
  def(Number, 'isNaN', function (v) { return v !== v; });

  // --- Promise.finally ---
  if (typeof Promise !== 'undefined' && Promise.prototype) {
    def(Promise.prototype, 'finally', function (fn) {
      var P = this.constructor || Promise;
      return this.then(
        function (v) { return P.resolve(fn()).then(function () { return v; }); },
        function (e) { return P.resolve(fn()).then(function () { throw e; }); }
      );
    });
  }

  // --- NodeList.forEach ---
  if (typeof NodeList !== 'undefined' && NodeList.prototype) {
    def(NodeList.prototype, 'forEach', function (fn, thisArg) {
      for (var i = 0; i < this.length; i++) fn.call(thisArg, this[i], i, this);
    });
  }

  // --- AbortController stub ---
  if (typeof window !== 'undefined' && !window.AbortController) {
    window.AbortController = function () {
      this.signal = { aborted: false };
    };
    window.AbortController.prototype.abort = function () {
      this.signal.aborted = true;
    };
  }

  // --- fetch via XHR (only when native fetch is missing) ---
  if (typeof window !== 'undefined' && !window.fetch
      && typeof XMLHttpRequest !== 'undefined'
      && typeof Promise !== 'undefined') {
    window.fetch = function (url, opts) {
      opts = opts || {};
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhr.open(opts.method || 'GET', url, true);
        if (opts.headers) {
          for (var k in opts.headers) {
            if (Object.prototype.hasOwnProperty.call(opts.headers, k)) {
              try { xhr.setRequestHeader(k, opts.headers[k]); } catch (e) { /* ignore */ }
            }
          }
        }
        xhr.onreadystatechange = function () {
          if (xhr.readyState !== 4) return;
          var status = xhr.status;
          var text = '';
          try { text = xhr.responseText || ''; } catch (e) { text = ''; }
          // status 0 with a body = file:// or opaque success.
          if (status === 0 && !text) {
            reject(new TypeError('Network request failed'));
            return;
          }
          resolve({
            ok: status >= 200 && status < 300,
            status: status,
            text: function () { return Promise.resolve(text); },
            json: function () {
              return Promise.resolve().then(function () { return JSON.parse(text); });
            },
          });
        };
        xhr.onerror = function () { reject(new TypeError('Network request failed')); };
        xhr.send(opts.body || null);
      });
    };
  }

  // --- video.play() always returns a Promise ---
  try {
    if (typeof HTMLMediaElement !== 'undefined'
        && HTMLMediaElement.prototype
        && HTMLMediaElement.prototype.play
        && typeof Promise !== 'undefined') {
      var origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        var r;
        try { r = origPlay.apply(this, arguments); }
        catch (e) { return Promise.reject(e); }
        return (r && typeof r.then === 'function') ? r : Promise.resolve();
      };
    }
  } catch (e) { /* leave native play() alone */ }
})();
