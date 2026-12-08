// Watch Satellite TV — FULLY STATIC front-end (2026-12-01).
// No backend, no /api/*, no Telegram Serverless, no initData, no auth.
// The app fetches the public playlists DIRECTLY in the browser and
// parses them client-side (data.js: FEEDS + parseM3u + filters). Both
// playlist hosts (iptv-org.github.io, raw.githubusercontent.com) send
// Access-Control-Allow-Origin: *, so no proxy is needed. Playback is
// direct from the phone to the origin CDN via hls.js (or native HLS
// on iOS Safari) — exactly as before.
// Favorites live in localStorage (web) or Telegram CloudStorage
// (Mini App, syncs across the user's devices). Language lives in
// localStorage. Works identically inside Telegram and in a plain
// browser — open the URL and it just works.
// The ONE exception to "no backend calls": a fire-and-forget
// anonymous analytics beacon (sendEvent, below) POSTs to the
// same-origin /event endpoint. It carries no identity, no query
// text and no auth — and if /event is missing (e.g. the app opened
// directly from GitHub Pages, where it 404s) the app works
// identically, just without analytics. See static/README.md.

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
// Inside Telegram only when initData is present: in a plain browser
// the SDK object exists but initData is '' (and CloudStorage is dead).
// NOTE: initData is used here ONLY as a boolean "are we inside
// Telegram" flag, to decide whether to try CloudStorage for favorites.
// It is never read, sent, or used for auth — the app makes no backend
// calls and sends no auth headers anywhere.
const IN_TELEGRAM = !!(tg && tg.initData);
if (tg) { try { tg.ready(); tg.expand(); } catch (e) { /* plain browser */ } }
// Device platform for the no-CORS filter ('android', 'ios', ...):
// Android hides the no-CORS hosts (hls.js can't play them) while iOS
// native HLS can. Outside Telegram, fall back to a UA test.
const PLATFORM = (tg && typeof tg.platform === 'string' && tg.platform)
  ? tg.platform.toLowerCase()
  : (/android/i.test(navigator.userAgent || '') ? 'android' : '');

// --- Anonymous usage analytics (Cloudflare only) ---
// The app reports exactly ONE event: 'app_open', once per tab. That
// is the only stat the app collects — how many users it has. No
// play, search, favorite, report, or feed events are sent, and the
// Worker only counts distinct users (total users) from app_open.
// sendEvent(name) reports one aggregate event to the Worker
// /event endpoint (ABSOLUTE URL, not same-origin) so stats are
// recorded no matter where the app is opened from — the Worker URL,
// GitHub Pages, or a local file. The Worker allows cross-origin
// posts to /event (CORS *). ANONYMOUS by design: no IP, no Telegram
// id, no persistent user id, no search query text, no free text of
// any kind. The only identity is a random per-BROWSER id
// (generated once, stored in localStorage — the same browser keeps
// the same id across tabs and days, so the Worker counts real users,
// not sessions; a new tab does NOT create a new user). Clearing
// browser data resets it. Fire-and-forget: fetch({keepalive: true}),
// no await, no retry, never throws. The payload is exactly
// {event, session}.
const EVENT_ALLOWLIST = new Set(['app_open']);
const SESSION_KEY = 'msat_user';
let sessionId = '';
try { sessionId = localStorage.getItem(SESSION_KEY) || ''; } catch (e) { sessionId = ''; }
if (!sessionId) {
  try {
    sessionId = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : ('s' + Math.random().toString(36).slice(2) + Date.now().toString(36));
  } catch (e) {
    sessionId = 's' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  try { localStorage.setItem(SESSION_KEY, sessionId); } catch (e) { /* in-memory only */ }
}

function sendEvent(name) {
  try {
    if (!EVENT_ALLOWLIST.has(name)) return;
    const body = { event: name, session: sessionId };
    fetch('https://mahvareh-online.reza-shakeri.workers.dev/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch (e) { /* analytics must never break the app */ }
}

const I18N = {
  fa: {
    brandTitle: 'ماهواره آنلاین',
    brandSub: 'پخش زنده‌ی شبکه‌های ماهواره‌ای، بدون دیش',
    idleText: 'برای تماشا، یه شبکه رو انتخاب کن',
    reportBtn: 'پخش نمی‌شه؟ گزارش بده',
    statusPick: 'یه شبکه رو از لیست پایین انتخاب کن 👇',
    searchPh: 'جستجوی شبکه…',
    favChip: '⭐ علاقه‌مندی‌ها',
    searching: 'در حال جستجو…',
    fasLabel: '🇮🇷 ایران',
    loading: 'در حال بارگذاری شبکه‌ها…',
    noChannels: 'شبکه‌ای پیدا نشد.',
    noFav: 'هنوز شبکه‌ای رو به علاقه‌مندی‌ها اضافه نکردی — روی ستاره‌ی کنار هر شبکه بزن.',
    favSaveFail: 'نتونستم علاقه‌مندی رو ذخیره کنم.',
    reportHint: 'چت پشتیبانی باز شد — نام شبکه رو بفرست تا بررسی کنیم.',
    loadFail: 'خطا در بارگذاری شبکه‌ها — دوباره امتحان کن.',
    playing: 'در حال پخش…',
    nowPlaying: 'در حال پخش: ',
    playFail: 'پخش نشد — بعضی شبکه‌ها با فیلترشکن پخش می‌شن، بعضی‌ها بدون اون. یه بار با فیلترشکن روشن امتحان کن، اگه نشد یه شبکه‌ی دیگه رو امتحان کن.',
    playFailShort: 'پخش نشد — یه بار با فیلترشکن روشن امتحان کن.',
    empty: 'چیزی پیدا نشد.',
    note: 'فقط شبکه‌هایی نشون داده می‌شن که مستقیم توی گوشی پخش می‌شن. اگه شبکه‌ای پخش نشد، دکمه‌ی «گزارش بده» رو بزن تا چت پشتیبانی باز بشه.',
    favLabel: 'علاقه‌مندی',
    tryOther: 'منبع دیگه رو امتحان کن',
    altNone: 'منبع دیگه‌ای برای این شبکه پیدا نشد.',
    fsEnter: 'تمام صفحه',
    fsExit: 'خروج از تمام صفحه',
    qualityAuto: 'خودکار',
    installIosTitle: 'نصب روی آیفون',
    installIosStep1: 'دکمه‌ی Share (مربع با فلش به بالا) رو بزن',
    installIosStep2: 'گزینه‌ی «Add to Home Screen» رو انتخاب کن',
    installIosStep3: 'دکمه‌ی Add رو بزن — آیکون ماهواره آنلاین میاد روی هوم‌اسکرین',
    installAndroidHint: 'برای نصب، از منوی مرورگر گزینه‌ی «Install app» رو بزن',
    installClose: 'باشه',
  },
  en: {
    brandTitle: 'Watch Satellite TV',
    brandSub: 'Live satellite TV channels, no dish',
    idleText: 'Pick a channel to watch',
    reportBtn: 'Not playing? Report it',
    statusPick: 'Pick a channel from the list below 👇',
    searchPh: 'Search channels…',
    favChip: '⭐ Favorites',
    searching: 'Searching…',
    fasLabel: '🇮🇷 Iran',
    loading: 'Loading channels…',
    noChannels: 'No channels found.',
    noFav: 'You haven’t added any favorites yet — tap the star next to a channel.',
    favSaveFail: 'Couldn’t save the favorite.',
    reportHint: 'Support chat opened — send the channel name so we can check it.',
    loadFail: 'Failed to load channels — try again.',
    playing: 'Playing…',
    nowPlaying: 'Now playing: ',
    playFail: 'Couldn’t play — some channels need a VPN, others don’t. Try once with your VPN on; if it still doesn’t play, try another channel.',
    playFailShort: 'Couldn’t play — try once with your VPN on.',
    empty: 'Nothing found.',
    note: 'Only channels that play directly on your phone are shown. If a channel doesn’t play, tap “Report it” to open the support chat.',
    favLabel: 'Favorite',
    tryOther: 'Try another source',
    altNone: 'No other source found for this channel.',
    fsEnter: 'Fullscreen',
    fsExit: 'Exit fullscreen',
    qualityAuto: 'Auto',
    installIosTitle: 'Install on iPhone',
    installIosStep1: 'Tap the Share button (square with an arrow pointing up)',
    installIosStep2: 'Choose “Add to Home Screen”',
    installIosStep3: 'Tap Add — the Satellite Online icon appears on your home screen',
    installAndroidHint: 'To install, open the browser menu and choose “Install app”',
    installClose: 'Got it',
  },
  zh: {
    brandTitle: '卫星直播',
    brandSub: '卫星电视频道直播，无需卫星锅',
    idleText: '选择一个频道开始观看',
    reportBtn: '无法播放？请报告',
    statusPick: '从下方列表中选择一个频道 👇',
    searchPh: '搜索频道…',
    favChip: '⭐ 收藏',
    searching: '正在搜索…',
    fasLabel: '🇮🇷 伊朗',
    loading: '正在加载频道…',
    noChannels: '未找到频道。',
    noFav: '你还没有收藏任何频道——点击频道旁的星标即可收藏。',
    favSaveFail: '无法保存收藏。',
    reportHint: '客服聊天已打开——请发送频道名称以便我们核查。',
    loadFail: '加载频道失败——请重试。',
    playing: '正在播放…',
    nowPlaying: '正在播放：',
    playFail: '无法播放——有些频道需要 VPN，有些不需要。请开启 VPN 再试一次，如果还是不行，请试试其他频道。',
    playFailShort: '无法播放——请开启 VPN 再试一次。',
    empty: '未找到内容。',
    note: '仅显示可在手机上直接播放的频道。如果某个频道无法播放，请点击“报告”打开客服聊天。',
    favLabel: '收藏',
    tryOther: '试试其他来源',
    altNone: '没有找到该频道的其他来源。',
    fsEnter: '全屏',
    fsExit: '退出全屏',
    qualityAuto: '自动',
    installIosTitle: '在 iPhone 上安装',
    installIosStep1: '点击分享按钮（带向上箭头的方框）',
    installIosStep2: '选择“添加到主屏幕”',
    installIosStep3: '点击“添加”——“卫星在线”图标会出现在主屏幕上',
    installAndroidHint: '要安装，请打开浏览器菜单并选择“安装应用”',
    installClose: '知道了',
  },
  ar: {
    brandTitle: 'البث الفضائي المباشر',
    brandSub: 'قنوات فضائية مباشرة، بدون طبق',
    idleText: 'اختر قناة للمشاهدة',
    reportBtn: 'لا يعمل؟ أبلغ عنه',
    statusPick: 'اختر قناة من القائمة أدناه 👇',
    searchPh: 'ابحث عن قناة…',
    favChip: '⭐ المفضلة',
    searching: 'جارٍ البحث…',
    fasLabel: '🇮🇷 إيران',
    loading: 'جارٍ تحميل القنوات…',
    noChannels: 'لم يتم العثور على قنوات.',
    noFav: 'لم تضف أي قناة إلى المفضلة بعد — اضغط على النجمة بجانب أي قناة.',
    favSaveFail: 'تعذّر حفظ القناة في المفضلة.',
    reportHint: 'تم فتح محادثة الدعم — أرسل اسم القناة لنراجعها.',
    loadFail: 'تعذّر تحميل القنوات — حاول مجدداً.',
    playing: 'جارٍ التشغيل…',
    nowPlaying: 'يُعرض الآن: ',
    playFail: 'تعذّر التشغيل — بعض القنوات تحتاج VPN وبعضها لا. جرّب مرة مع تشغيل VPN، وإن لم يعمل جرّب قناة أخرى.',
    playFailShort: 'تعذّر التشغيل — جرّب مرة مع تشغيل VPN.',
    empty: 'لم يتم العثور على شيء.',
    note: 'تُعرض فقط القنوات التي تعمل مباشرة على هاتفك. إذا لم تعمل قناة، اضغط «أبلغ عنه» لفتح محادثة الدعم.',
    favLabel: 'مفضلة',
    tryOther: 'جرّب مصدرًا آخر',
    altNone: 'لم يتم العثور على مصدر آخر لهذه القناة.',
    fsEnter: 'ملء الشاشة',
    fsExit: 'الخروج من ملء الشاشة',
    qualityAuto: 'تلقائي',
    installIosTitle: 'التثبيت على آيفون',
    installIosStep1: 'اضغط على زر المشاركة (مربع بسهم لأعلى)',
    installIosStep2: 'اختر «إضافة إلى الشاشة الرئيسية»',
    installIosStep3: 'اضغط «إضافة» — ستظهر أيقونة «الأقمار الصناعية أونلاين» على شاشتك الرئيسية',
    installAndroidHint: 'للتثبيت، افتح قائمة المتصفح واختر «تثبيت التطبيق»',
    installClose: 'حسنًا',
  },
  ru: {
    brandTitle: 'Спутниковое ТВ',
    brandSub: 'Спутниковые каналы в прямом эфире, без антенны',
    idleText: 'Выберите канал для просмотра',
    reportBtn: 'Не работает? Сообщить',
    statusPick: 'Выберите канал из списка ниже 👇',
    searchPh: 'Поиск каналов…',
    favChip: '⭐ Избранное',
    searching: 'Поиск…',
    fasLabel: '🇮🇷 Иран',
    loading: 'Загрузка каналов…',
    noChannels: 'Каналы не найдены.',
    noFav: 'У вас пока нет избранного — нажмите на звезду рядом с каналом.',
    favSaveFail: 'Не удалось сохранить в избранное.',
    reportHint: 'Чат поддержки открыт — пришлите название канала, мы проверим.',
    loadFail: 'Не удалось загрузить каналы — попробуйте ещё раз.',
    playing: 'Воспроизведение…',
    nowPlaying: 'Сейчас играет: ',
    playFail: 'Не удалось воспроизвести — некоторым каналам нужен VPN, а некоторым нет. Попробуйте один раз с включённым VPN, а если не получится — другой канал.',
    playFailShort: 'Не удалось воспроизвести — попробуйте один раз с включённым VPN.',
    empty: 'Ничего не найдено.',
    note: 'Показаны только каналы, которые играют прямо на телефоне. Если канал не работает, нажмите «Сообщить», чтобы открыть чат поддержки.',
    favLabel: 'В избранное',
    tryOther: 'Другой источник',
    altNone: 'Других источников для этого канала нет.',
    fsEnter: 'На весь экран',
    fsExit: 'Выйти из полноэкранного режима',
    qualityAuto: 'Авто',
    installIosTitle: 'Установка на iPhone',
    installIosStep1: 'Нажмите кнопку «Поделиться» (квадрат со стрелкой вверх)',
    installIosStep2: 'Выберите «На экран „Домой“»',
    installIosStep3: 'Нажмите «Добавить» — значок «Спутник онлайн» появится на главном экране',
    installAndroidHint: 'Чтобы установить, откройте меню браузера и выберите «Установить приложение»',
    installClose: 'Понятно',
  },
};

const RTL_LANGS = new Set(['fa', 'ar']);
const NUM_LOCALES = { fa: 'fa-IR', en: 'en-US', zh: 'zh-CN', ar: 'ar', ru: 'ru-RU' };
const LANG_KEY = 'msat_lang';
const FAV_LS_KEY = 'msat_favs_v1';
// CloudStorage keys (Mini App only): the favorites JSON is chunked
// because a CloudStorage value holds ~4 KB; 3,000 chars per chunk.
const FAV_CS_KEY = 'msat_favs_v1';
const CS_CHUNK = 3000;
const CS_TIMEOUT_MS = 3000;

let lang = 'fa';

function S(key) {
  return (I18N[lang] && I18N[lang][key]) || I18N.fa[key] || '';
}

function num(n) {
  return Number(n || 0).toLocaleString(NUM_LOCALES[lang] || 'fa-IR');
}

function countText(n) {
  const s = num(n);
  if (lang === 'en') return n === 1 ? '1 channel' : s + ' channels';
  if (lang === 'zh') return s + ' 个频道';
  if (lang === 'ar') {
    if (n === 1) return 'قناة واحدة';
    if (n === 2) return 'قناتان';
    if (n >= 3 && n <= 10) return s + ' قنوات';
    return s + ' قناة';
  }
  if (lang === 'ru') {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return s + ' канал';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return s + ' канала';
    return s + ' каналов';
  }
  return s + ' شبکه';
}

const video = document.getElementById('video');
const listEl = document.getElementById('list');
const chipsEl = document.getElementById('chips');
const searchEl = document.getElementById('search');
const statusEl = document.getElementById('status');
const countEl = document.getElementById('count');
const emptyEl = document.getElementById('empty');
const nowPlayingEl = document.getElementById('nowPlaying');
const npNameEl = document.getElementById('npName');
const npGroupEl = document.getElementById('npGroup');
const favBtn = document.getElementById('favBtn');
const qualityBtn = document.getElementById('qualityBtn');
const reportBtn = document.getElementById('reportBtn');
const idleOverlay = document.getElementById('idleOverlay');
const videoWrap = document.querySelector('.video-wrap');
const fsBtn = document.getElementById('fsBtn');

// Fullscreen: the native fullscreen button is dead inside Telegram's
// Android WebView (the WebView never implements the fullscreen API, so
// Chromium greys the button out). This custom button tries real
// fullscreen first (desktop Chrome, iOS webkitEnterFullscreen) and
// falls back to a CSS "pseudo-fullscreen" that fills the viewport,
// plus WebApp.requestFullscreen() to hide Telegram's own chrome, and
// the Telegram Back button to exit (Android system back fires it).
let pseudoFs = false;

function syncFsBtn() {
  const active = pseudoFs || !!document.fullscreenElement;
  fsBtn.textContent = active ? '✕' : '⛶';
  fsBtn.setAttribute('aria-label', active ? S('fsExit') : S('fsEnter'));
}

async function enterRealFullscreen() {
  try {
    if (video.requestFullscreen) {
      const p = video.requestFullscreen();
      if (p && p.catch) await p;
      return !!document.fullscreenElement;
    }
  } catch (e) { /* no fullscreen support in this WebView */ }
  try {
    if (video.webkitEnterFullscreen) { video.webkitEnterFullscreen(); return true; }
  } catch (e) { /* iOS only */ }
  return false;
}

function enterPseudoFullscreen() {
  pseudoFs = true;
  videoWrap.classList.add('fs-fallback');
  try { if (tg && tg.requestFullscreen) tg.requestFullscreen(); } catch (e) { /* optional */ }
  try { if (tg && tg.BackButton) tg.BackButton.show(); } catch (e) { /* optional */ }
  syncFsBtn();
}

function exitPseudoFullscreen() {
  pseudoFs = false;
  videoWrap.classList.remove('fs-fallback');
  try { if (tg && tg.exitFullscreen) tg.exitFullscreen(); } catch (e) { /* optional */ }
  try { if (tg && tg.BackButton) tg.BackButton.hide(); } catch (e) { /* optional */ }
  syncFsBtn();
}

async function toggleFullscreen() {
  if (pseudoFs) { exitPseudoFullscreen(); return; }
  if (document.fullscreenElement) {
    try { await document.exitFullscreen(); } catch (e) { /* already out */ }
    return;
  }
  if (!(await enterRealFullscreen())) enterPseudoFullscreen();
  syncFsBtn();
}

fsBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
document.addEventListener('fullscreenchange', syncFsBtn);
try { if (tg && tg.onEvent) tg.onEvent('backButtonClicked', () => { if (pseudoFs) exitPseudoFullscreen(); }); } catch (e) { /* optional */ }
syncFsBtn();
const langSelect = document.getElementById('langSelect');
const failActionsEl = document.getElementById('failActions');
const altBtn = document.getElementById('altBtn');

let hls = null;
let currentFeed = 'fas';
let channels = [];
// Pagination (client-side now): the feed's full row list lives in
// memory; the list renders PAGE_SIZE at a time, more on scroll.
const PAGE_SIZE = 100;
let renderedCount = 0;
let feedTotal = 0;
let hasMore = false;
// URLs already tried (and failed) for the current channel, so «منبع
// دیگه» never replays the same dead stream twice.
let triedUrls = new Set();
// Favorites: Map id -> channel snapshot (name/logo/group/url), so the
// favorites chip renders even when its feed was never loaded.
let favorites = new Map();
let currentChannel = null;
let query = '';
let allResults = [];
let searchTimer = null;
let searchSeq = 0;

// --- Feed cache: feedKey -> { rows, fetchedAt } (in-memory, 12h TTL) ---
const feedCache = new Map();
// Hidden list: Set of 'feed|url' from hidden.json (currently empty —
// the 151 old hidden flags live only in the tgcloud DB; see README).
let hiddenSet = new Set();
let hiddenLoaded = false;

async function loadHidden() {
  try {
    const res = await fetch('hidden.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.hidden || []);
    hiddenSet = new Set(list.map((h) => (h.feed || '') + '|' + (h.url || '')));
  } catch (e) { hiddenSet = new Set(); }
  hiddenLoaded = true;
}

// Rows the user may actually see: https only (an http stream cannot
// play inside the https page — mixed content), hidden rows removed,
// and on Android the no-CORS hosts removed (hls.js can't play them;
// iOS native HLS can). Favorites are NOT filtered here — the server
// didn't filter them either, and the user chose them explicitly.
function visibleRows(rows) {
  const android = PLATFORM === 'android';
  return rows.filter((c) => {
    if (c.tier !== 'https') return false;
    if (hiddenSet.has(c.feed + '|' + c.url)) return false;
    if (android && isNoCorsUrl(c.url)) return false;
    return true;
  });
}

async function fetchFeedRows(feedKey) {
  const def = FEEDS[feedKey];
  if (!def) return [];
  const sources = def.sources || [{ key: feedKey, url: def.url }];
  const texts = {};
  // Sources are fetched in parallel; one failing source must not kill
  // the feed (fas has two sources — persiana alone still yields rows).
  // Each fetch has a 12s timeout: a plain fetch() never times out, and
  // on a stalled VPN connection it can hang forever, which used to
  // leave «منبع دیگه» stuck on «در حال جستجو» (the full search awaits
  // every feed). A timed-out source just contributes nothing.
  await Promise.all(sources.map(async (src) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(src.url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('playlist fetch failed: ' + res.status);
      texts[src.key] = await res.text();
    } catch (e) {
      console.warn('feed source failed', feedKey, src.key, e);
    } finally {
      clearTimeout(timer);
    }
  }));
  if (Object.keys(texts).length === 0) throw new Error('playlist fetch failed');
  return buildFeedRows(feedKey, texts);
}

async function getFeedRows(feedKey, { force = false } = {}) {
  const now = Date.now();
  const cached = feedCache.get(feedKey);
  if (cached && !force && now - cached.fetchedAt < REFRESH_AFTER_S * 1000) return cached.rows;
  try {
    const rows = await fetchFeedRows(feedKey);
    feedCache.set(feedKey, { rows, fetchedAt: now });
    return rows;
  } catch (e) {
    // A failed refresh still serves the stale cache, if any.
    if (cached) return cached.rows;
    throw e;
  }
}

// --- Favorites store: localStorage (web) or Telegram CloudStorage ---
// CloudStorage is the Telegram WebView's per-user key-value store —
// client-side SDK only, no bot token, syncs across the user's
// devices. Values hold ~4 KB, so the favorites JSON is chunked.
// Any CloudStorage error/timeout falls back to localStorage for the
// rest of the session (flag below). NOTE: the CloudStorage path could
// not be verified from this VM (no Telegram WebView here) — the
// fallback is automatic, but Reza's phone test is the real proof.
const hasCloudStorage = IN_TELEGRAM && tg && tg.CloudStorage
  && typeof tg.CloudStorage.getItem === 'function'
  && typeof tg.CloudStorage.setItem === 'function';
let favBackend = hasCloudStorage ? 'cloud' : 'local';

function csCall(method, key, value) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('cloudstorage timeout')); } }, CS_TIMEOUT_MS);
    try {
      const cb = (err, res) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) reject(new Error(String(err)));
        else resolve(res);
      };
      if (method === 'get') tg.CloudStorage.getItem(key, cb);
      else if (method === 'set') tg.CloudStorage.setItem(key, value, cb);
      else if (method === 'remove') tg.CloudStorage.removeItem(key, cb);
    } catch (e) {
      if (!done) { done = true; clearTimeout(timer); reject(e); }
    }
  });
}

function favsToJson() {
  return JSON.stringify([...favorites.values()]);
}

function favsFromJson(text) {
  try {
    const arr = JSON.parse(text || '[]');
    if (!Array.isArray(arr)) return new Map();
    return new Map(arr.filter((c) => c && c.id && c.url).map((c) => [c.id, c]));
  } catch (e) { return new Map(); }
}

async function loadFavsCloud() {
  const countRaw = await csCall('get', FAV_CS_KEY);
  const count = parseInt(countRaw || '0', 10);
  if (!count || count < 0) return new Map();
  const parts = [];
  for (let i = 0; i < count; i++) {
    parts.push(await csCall('get', FAV_CS_KEY + ':' + i));
  }
  return favsFromJson(parts.join(''));
}

async function saveFavsCloud() {
  const json = favsToJson();
  const chunks = [];
  for (let i = 0; i < json.length; i += CS_CHUNK) chunks.push(json.slice(i, i + CS_CHUNK));
  const prevRaw = await csCall('get', FAV_CS_KEY).catch(() => '0');
  const prev = parseInt(prevRaw || '0', 10) || 0;
  await csCall('set', FAV_CS_KEY, String(chunks.length));
  for (let i = 0; i < chunks.length; i++) {
    await csCall('set', FAV_CS_KEY + ':' + i, chunks[i]);
  }
  for (let i = chunks.length; i < prev; i++) {
    await csCall('remove', FAV_CS_KEY + ':' + i).catch(() => {});
  }
}

function loadFavsLocal() {
  try {
    return favsFromJson(localStorage.getItem(FAV_LS_KEY) || '[]');
  } catch (e) { return new Map(); }
}

function saveFavsLocal() {
  try { localStorage.setItem(FAV_LS_KEY, favsToJson()); } catch (e) { /* storage unavailable */ }
}

async function loadFavorites() {
  if (favBackend === 'cloud') {
    try {
      favorites = await loadFavsCloud();
      // One-time adoption: favorites made in the web version move
      // into CloudStorage the first time the Mini App opens.
      if (favorites.size === 0) {
        const local = loadFavsLocal();
        if (local.size > 0) {
          favorites = local;
          await saveFavsCloud().catch(() => {});
        }
      }
      return;
    } catch (e) {
      console.warn('CloudStorage failed, falling back to localStorage', e);
      favBackend = 'local';
    }
  }
  favorites = loadFavsLocal();
}

async function saveFavorites() {
  try {
    if (favBackend === 'cloud') await saveFavsCloud();
    else saveFavsLocal();
  } catch (e) {
    if (favBackend === 'cloud') {
      console.warn('CloudStorage save failed, falling back to localStorage', e);
      favBackend = 'local';
      saveFavsLocal();
    } else {
      setStatus(S('favSaveFail'), true);
    }
  }
}

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', !!isError);
}

function applyLang(l) {
  if (!I18N[l]) l = 'fa';
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = RTL_LANGS.has(l) ? 'rtl' : 'ltr';
  document.title = S('brandTitle');
  document.getElementById('brandTitle').textContent = S('brandTitle');
  document.getElementById('brandSub').textContent = S('brandSub');
  document.getElementById('idleText').textContent = S('idleText');
  reportBtn.textContent = S('reportBtn');
  altBtn.textContent = S('tryOther');
  searchEl.placeholder = S('searchPh');
  searchEl.setAttribute('aria-label', S('searchPh'));
  emptyEl.textContent = S('empty');
  document.getElementById('noteText').textContent = S('note');
  if (langSelect) langSelect.value = l;
  if (!currentChannel) setStatus(S('statusPick'));
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* storage unavailable */ }
  renderChips();
  renderList();
}

function feedList() {
  return fetchableFeeds().map((key) => ({
    key,
    label: key === 'fas' ? S('fasLabel') : FEEDS[key].label,
  }));
}

function renderChips() {
  chipsEl.innerHTML = '';
  const all = [{ key: 'fav', label: S('favChip') }].concat(feedList());
  all.forEach((f) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (currentFeed === f.key ? ' active' : '');
    b.textContent = f.label;
    b.addEventListener('click', () => {
      currentFeed = f.key;
      searchEl.value = '';
      query = '';
      clearTimeout(searchTimer);
      searchSeq++;
      allResults = [];
      renderChips();
      loadFeed();
    });
    chipsEl.appendChild(b);
  });
}

function filtered() {
  // Any search query (2+ chars) searches ALL feeds (client-side);
  // with no query, the current feed's own list is shown.
  if (query.trim().length >= 2) return allResults;
  return channels;
}

function playIcon() {
  const s = document.createElement('span');
  s.className = 'item-play';
  s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  return s;
}

function appendRows(rows) {
  rows.forEach((c) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'item' + (currentChannel && currentChannel.id === c.id ? ' playing' : '');
    // Logo missing or broken -> red play tile (no app-logo fallback).
    const logoEl = c.logo ? document.createElement('img') : playIcon();
    if (c.logo) {
      logoEl.className = 'item-logo';
      logoEl.alt = '';
      logoEl.loading = 'lazy';
      logoEl.src = c.logo;
      logoEl.onerror = () => { logoEl.replaceWith(playIcon()); };
    }
    const body = document.createElement('div');
    body.className = 'item-body';
    const name = document.createElement('div');
    name.className = 'item-name';
    name.textContent = c.name;
    const group = document.createElement('div');
    group.className = 'item-group';
    group.textContent = c.group || '';
    body.appendChild(name);
    body.appendChild(group);
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'item-star' + (favorites.has(c.id) ? '' : ' off');
    star.textContent = favorites.has(c.id) ? '★' : '☆';
    star.setAttribute('aria-label', S('favLabel'));
    star.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFav(c);
    });
    btn.appendChild(logoEl);
    btn.appendChild(body);
    btn.appendChild(star);
    btn.addEventListener('click', () => play(c));
    li.appendChild(btn);
    listEl.appendChild(li);
  });
}

function renderList() {
  const rows = filtered();
  listEl.innerHTML = '';
  emptyEl.hidden = rows.length !== 0;
  const n = rows.length;
  countEl.textContent = rows.length ? countText(n) : '';
  renderedCount = Math.min(PAGE_SIZE, rows.length);
  hasMore = renderedCount < rows.length;
  appendRows(rows.slice(0, renderedCount));
}

function loadMoreRows() {
  const rows = filtered();
  if (renderedCount >= rows.length) { hasMore = false; return; }
  const next = rows.slice(renderedCount, renderedCount + PAGE_SIZE);
  renderedCount += next.length;
  hasMore = renderedCount < rows.length;
  appendRows(next);
}

let playSeq = 0;

// Full player reset before every channel switch. Just assigning a new
// video.src does NOT reliably recover a <video> element whose previous
// load failed: on iOS (native HLS) the element stays in its error state
// (video.error set, NETWORK_NO_SOURCE) and every later play() rejects
// immediately — so after ONE dead channel, NO channel played until the
// Mini App was closed and reopened. pause + remove src + load() forces
// the element back to NETWORK_EMPTY and clears the error.
function resetPlayer() {
  try { video.pause(); } catch (e) { /* already paused */ }
  if (hls) { try { hls.destroy(); } catch (e) { /* already dead */ } hls = null; }
  video.removeAttribute('src');
  video.load();
}

// --- Playback quality (variant URLs — works on every player) ---
// Some streams are multi-bitrate: their master playlist lists several
// renditions (e.g. 1080p / 720p / 480p). For those, the user can pick
// a quality — lower saves data and eases the VPN load. This works on
// EVERY player, including iOS native HLS (which has no level API):
// we fetch the master playlist, parse the variant URLs, and RELOAD
// the player with the chosen variant's direct URL. Picking Auto
// reloads with the original master URL. Most streams are
// single-bitrate (one variant only) — then the button stays hidden.
// If the playlist fetch fails (CORS blocked, network error, not a
// master playlist), the button stays hidden and playback is
// unaffected. There is no server-side transcoding: the selector only
// picks among the variants the stream itself offers.
// qualityLevels: [{height, url}] deduplicated by height, high→low.
// qualitySel: 0 = Auto (the master URL), 1..n = qualityLevels[sel-1].
let qualityLevels = [];
let qualitySel = 0;

function qualityLabel() {
  if (qualitySel === 0) return S('qualityAuto');
  return qualityLevels[qualitySel - 1].height + 'p';
}

function updateQualityBtn() {
  if (!qualityBtn) return;
  // Show only when the stream offers more than one distinct height
  // to choose from — regardless of which player is driving playback.
  if (qualityLevels.length <= 1) {
    qualityBtn.hidden = true;
    return;
  }
  qualityBtn.hidden = false;
  qualityBtn.textContent = qualityLabel();
}

function resetQuality() {
  qualityLevels = [];
  qualitySel = 0;
  if (qualityBtn) qualityBtn.hidden = true;
}

// Parse a master playlist into [{height, url}]. Each
// #EXT-X-STREAM-INF line carries a RESOLUTION; the variant playlist
// URI is the next non-comment line after it (often relative —
// resolved against the master playlist URL).
function parseMasterPlaylist(text, masterUrl) {
  const byHeight = new Map();
  try {
    const lines = String(text).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
      const m = /RESOLUTION=\d+x(\d+)/.exec(line);
      if (!m) continue;
      const height = parseInt(m[1], 10);
      if (!height || height <= 0 || byHeight.has(height)) continue;
      let uri = null;
      for (let j = i + 1; j < lines.length; j++) {
        const t = lines[j].trim();
        if (!t) continue;
        if (t.startsWith('#')) continue;
        uri = t;
        break;
      }
      if (!uri) continue;
      let abs;
      try { abs = new URL(uri, masterUrl).href; } catch (e) { continue; }
      byHeight.set(height, abs);
    }
  } catch (e) { return []; }
  return [...byHeight.entries()]
    .map(([height, url]) => ({ height, url }))
    .sort((a, b) => b.height - a.height);
}

// Fetch the master playlist and learn its variants. Runs in the
// background after play() starts; a failure (CORS, network,
// timeout, not a master playlist) just means no quality choice.
async function fetchQualityLevels(masterUrl, seq) {
  qualityLevels = [];
  qualitySel = 0;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    let res;
    try {
      res = await fetch(masterUrl, { signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!res || !res.ok) return;
    const text = await res.text();
    if (seq !== playSeq) return; // stale: the user already switched channel
    qualityLevels = parseMasterPlaylist(text, masterUrl);
  } catch (e) {
    qualityLevels = [];
  }
  if (seq === playSeq) updateQualityBtn();
}

// The fail handler of the current play() — loadStream routes its
// errors through it, so a variant reload fails exactly like the
// original play (same message, same «منبع دیگه» button).
let currentFail = null;

// Loads a stream URL into the <video> element — native HLS on iOS,
// hls.js elsewhere, direct otherwise. Shared by play() (the master
// URL) and cycleQuality() (a variant URL, or the master URL for
// Auto), so there is ONE code path for both players.
function loadStream(url, seq) {
  const isHls = url.toLowerCase().includes('.m3u8');
  const failShort = () => { if (currentFail) currentFail(S('playFailShort')); };
  if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
    // iOS Safari / WKWebView: native HLS needs NO CORS header, so
    // streams without Access-Control-Allow-Origin (e.g. GEM on
    // abntv.live) play here while hls.js would refuse them. Native
    // first on iOS; hls.js only where native HLS is unavailable.
    video.src = url;
    video.load();
    video.play().catch(failShort);
  } else if (isHls && window.Hls && window.Hls.isSupported()) {
    hls = new window.Hls({ maxBufferLength: 30 });
    const inst = hls;
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      if (seq !== playSeq) return;
      video.play().catch(() => {});
    });
    hls.on(window.Hls.Events.ERROR, (_e, data) => {
      if (data.fatal && seq === playSeq) {
        if (currentFail) currentFail(S('playFail'));
        // Don't leave a dead instance attached to the video element.
        try { inst.destroy(); } catch (e) { /* already dead */ }
        if (hls === inst) hls = null;
      }
    });
  } else {
    video.src = url;
    video.load();
    video.play().catch(failShort);
  }
}

function cycleQuality() {
  if (qualityLevels.length <= 1 || !currentChannel) return;
  qualitySel = (qualitySel + 1) % (qualityLevels.length + 1);
  updateQualityBtn();
  // Reload the player with the chosen variant (or the master URL
  // for Auto). A variant playlist is single-bitrate, so it plays
  // fine on any player — native HLS included.
  const url = qualitySel === 0 ? currentChannel.url : qualityLevels[qualitySel - 1].url;
  setStatus(S('playing'));
  resetPlayer();
  loadStream(url, playSeq);
}

function play(c, keepTried) {
  const seq = ++playSeq;
  currentChannel = c;
  // Fresh tap on a channel starts a new attempt set; «منبع دیگه»
  // keeps the tried list so it never replays a dead stream.
  if (keepTried) triedUrls.add(c.url);
  else triedUrls = new Set([c.url]);
  failActionsEl.hidden = true;
  nowPlayingEl.hidden = false;
  npNameEl.textContent = c.name;
  npGroupEl.textContent = c.group || '';
  favBtn.textContent = favorites.has(c.id) ? '★' : '☆';
  favBtn.classList.toggle('fav', favorites.has(c.id));
  idleOverlay.hidden = true;
  fsBtn.hidden = false;
  setStatus(S('playing'));
  renderList();
  resetQuality();
  resetPlayer();
  const url = c.url;
  const isHls = url.toLowerCase().includes('.m3u8');
  // Only the newest play may show a failure: a stale error from the
  // previous stream must not blank the current one.
  const fail = (msg) => {
    if (seq !== playSeq) return;
    if (pseudoFs) exitPseudoFullscreen();
    idleOverlay.hidden = false;
    fsBtn.hidden = true;
    setStatus(msg, true);
    // On failure only: show the «منبع دیگه» button — another source
    // for the same channel, if the client-side search finds one.
    failActionsEl.hidden = false;
  };
  currentFail = fail;
  loadStream(url, seq);
  // Learn the stream's quality variants in the background (the
  // button appears once the master playlist answers, if it has 2+
  // variants). Non-HLS URLs have no master playlist to parse.
  if (isHls) fetchQualityLevels(url, seq);
  video.onplaying = () => {
    if (seq !== playSeq) return;
    failActionsEl.hidden = true;
    setStatus(S('nowPlaying') + c.name);
  };
  video.onerror = () => fail(S('playFail'));
  document.getElementById('playerBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Client-side search across ALL feeds (substring on the channel name,
// case-insensitive — better than the D1 build's prefix-only FTS5).
// Feeds already in memory answer instantly; the rest are fetched in
// the background (bounded concurrency) and results update as they
// arrive. Deduped by URL, capped at 200, sorted by name.
const SEARCH_CAP = 200;
const SEARCH_CONCURRENCY = 6;

function searchRows(rows, q) {
  const needle = q.toLowerCase();
  const out = [];
  for (const c of rows) {
    if (c.name.toLowerCase().includes(needle)) out.push(c);
  }
  return out;
}

async function searchAllClient(q, { onProgress } = {}) {
  const needle = q.trim().toLowerCase();
  if (needle.length < 2) return [];
  const keys = fetchableFeeds();
  const seen = new Set();
  const matches = [];
  const addRows = (rows) => {
    for (const c of visibleRows(rows)) {
      if (seen.has(c.url)) continue;
      if (!c.name.toLowerCase().includes(needle)) continue;
      seen.add(c.url);
      matches.push(c);
    }
    matches.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    if (matches.length > SEARCH_CAP) matches.length = SEARCH_CAP;
    if (onProgress) onProgress(matches.slice());
  };
  // Loaded feeds first (instant), then the rest in the background.
  for (const k of keys) {
    const cached = feedCache.get(k);
    if (cached) addRows(cached.rows);
  }
  if (onProgress) onProgress(matches.slice());
  const pending = keys.filter((k) => !feedCache.has(k));
  let idx = 0;
  const workers = Array.from({ length: Math.min(SEARCH_CONCURRENCY, pending.length) }, async () => {
    while (idx < pending.length) {
      const key = pending[idx++];
      try {
        const rows = await getFeedRows(key);
        addRows(rows);
      } catch (e) { /* a failed feed just contributes nothing */ }
    }
  });
  await Promise.all(workers);
  return matches;
}

// «منبع دیگه»: search by channel name, play the first source whose
// URL hasn't already failed for this channel. Loaded feeds answer
// fast; if nothing is found there, the full background search runs.
// NOTE: feedCache values are {rows, fetchedAt} objects (not row
// arrays) — the loop must read entry.rows. A missing .rows here
// used to throw inside visibleRows (objects have no .filter), which
// left the status stuck on «در حال جستجو» forever (found 2026-12-01,
// Reza's report). The whole body is also wrapped in try/catch so a
// future error shows «منبع دیگه‌ای پیدا نشد» instead of hanging.
async function tryAlternate() {
  if (!currentChannel) return;
  setStatus(S('searching'));
  const name = currentChannel.name;
  const pick = (list) => (list || []).find((x) => x.url !== currentChannel.url && !triedUrls.has(x.url));
  let alt = null;
  try {
    for (const entry of feedCache.values()) {
      alt = pick(searchRows(visibleRows(entry.rows), name));
      if (alt) break;
    }
    if (!alt) {
      const all = await searchAllClient(name);
      alt = pick(all);
    }
  } catch (e) { /* fall through to altNone */ }
  if (alt) play(alt, true);
  else setStatus(S('altNone'), true);
}

function toggleFav(c) {
  if (favorites.has(c.id)) favorites.delete(c.id);
  else favorites.set(c.id, { id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url });
  if (currentChannel && currentChannel.id === c.id) {
    favBtn.textContent = favorites.has(c.id) ? '★' : '☆';
  }
  saveFavorites();
  renderList();
}

async function loadFeed() {
  setStatus(S('loading'));
  listEl.innerHTML = '';
  countEl.textContent = '';
  feedTotal = 0;
  renderedCount = 0;
  hasMore = false;
  try {
    if (currentFeed === 'fav') {
      channels = [...favorites.values()];
      feedTotal = channels.length;
      setStatus(channels.length ? '' : S('noFav'));
      renderList();
      return;
    }
    const rows = await getFeedRows(currentFeed);
    channels = visibleRows(rows);
    feedTotal = channels.length;
    setStatus(channels.length ? '' : S('noChannels'));
    renderList();
  } catch (e) {
    setStatus(S('loadFail'), true);
  }
}

window.addEventListener('scroll', () => {
  if (!hasMore || query.trim().length >= 2) return;
  if (window.innerHeight + window.scrollY > document.body.scrollHeight - 600) loadMoreRows();
});

favBtn.addEventListener('click', () => { if (currentChannel) toggleFav(currentChannel); });
qualityBtn.addEventListener('click', () => { cycleQuality(); });
altBtn.addEventListener('click', () => { tryAlternate(); });
// No backend to receive reports: the button opens the bot's support
// chat (still running on tgcloud, unaffected) so the user can send
// the channel name there.
reportBtn.addEventListener('click', () => {
  if (!currentChannel) return;
  const url = 'https://t.me/watch_satellite_tv_bot';
  try {
    if (IN_TELEGRAM && tg && tg.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank');
  } catch (e) { window.open(url, '_blank'); }
  setStatus(S('reportHint'));
});
searchEl.addEventListener('input', () => {
  query = searchEl.value;
  // Search always runs across ALL feeds (debounced, client-side);
  // clearing the box returns to the current feed's own list.
  clearTimeout(searchTimer);
  const q = query.trim();
  if (q.length < 2) {
    allResults = [];
    setStatus('');
    renderList();
    return;
  }
  setStatus(S('searching'));
  const seq = ++searchSeq;
  searchTimer = setTimeout(async () => {
    try {
      const res = await searchAllClient(q, {
        onProgress: (partial) => {
          if (seq !== searchSeq) return;
          allResults = partial;
          renderList();
        },
      });
      if (seq !== searchSeq) return;
      allResults = res;
      setStatus(allResults.length ? '' : S('empty'));
      renderList();
    } catch (e) {
      if (seq !== searchSeq) return;
      setStatus(S('loadFail'), true);
    }
  }, 300);
});
if (langSelect) {
  langSelect.addEventListener('change', () => {
    applyLang(langSelect.value);
  });
}

function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && I18N[saved]) return saved;
  } catch (e) { /* storage unavailable */ }
  // Default language is Persian for every new user, whatever the
  // device language is. A language the user picks is saved and kept.
  return 'fa';
}

// PWA install deep-link (?install=android | ?install=ios).
// The landing page sends users here so the installed page is the app
// itself, not the landing page.
let deferredInstallPrompt = null;
let installMode = null;
try {
  installMode = new URLSearchParams(location.search).get('install');
} catch (e) { /* ignore */ }
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installMode === 'android') triggerAndroidInstall();
});
function triggerAndroidInstall() {
  if (!deferredInstallPrompt) return false;
  deferredInstallPrompt.prompt();
  deferredInstallPrompt.userChoice.then(() => { deferredInstallPrompt = null; });
  return true;
}
const installModal = document.getElementById('installModal');
const installModalTitle = document.getElementById('installModalTitle');
const installModalSteps = document.getElementById('installModalSteps');
const installModalNote = document.getElementById('installModalNote');
const installModalClose = document.getElementById('installModalClose');
function showInstallModal(title, steps, note) {
  if (!installModal) return;
  installModalTitle.textContent = title;
  installModalSteps.innerHTML = '';
  (steps || []).forEach((s) => {
    const li = document.createElement('li');
    li.textContent = s;
    installModalSteps.appendChild(li);
  });
  installModalSteps.hidden = !(steps && steps.length);
  installModalNote.textContent = note || '';
  installModalNote.hidden = !note;
  installModalClose.textContent = S('installClose');
  installModal.hidden = false;
}
function hideInstallModal() { if (installModal) installModal.hidden = true; }
if (installModalClose) installModalClose.addEventListener('click', hideInstallModal);
if (installModal) installModal.addEventListener('click', (e) => { if (e.target === installModal) hideInstallModal(); });
function handleInstallDeepLink() {
  if (!installMode) return;
  // Clean the URL so a refresh doesn't re-trigger the install flow.
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  if (installMode === 'ios') {
    showInstallModal(S('installIosTitle'), [S('installIosStep1'), S('installIosStep2'), S('installIosStep3')], null);
  } else if (installMode === 'android') {
    if (!triggerAndroidInstall()) {
      setTimeout(() => {
        if (!deferredInstallPrompt) showInstallModal(S('brandTitle'), null, S('installAndroidHint'));
      }, 2500);
    }
  }
}

(async function init() {
  applyLang(detectLang());
  handleInstallDeepLink();
  sendEvent('app_open');
  await loadHidden();
  await loadFavorites();
  await loadFeed();
})();
