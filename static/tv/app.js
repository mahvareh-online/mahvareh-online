// ماهواره آنلاین — TV version (smart TVs, D-pad / remote only).
// Fully static, no backend, no Telegram. Same data as the phone app:
// data.js (FEEDS + parseM3u + buildFeedRows + filters) is shared, and
// the playlists are fetched directly in the browser (iptv-org,
// Persiana, darknama M3Us — all send CORS *). Playback is direct
// from the TV to the origin CDN via hls.js (or native HLS where the
// TV browser supports it). Favorites live in localStorage, same key
// as the phone app (msat_favs_v1), so favorites carry over on the
// same browser. The ONE analytics event is 'app_open' (same
// per-browser id, msat_user) — the only stat the app collects.
//
// Navigation is remote-only: Arrow keys move a visible focus ring,
// OK/Enter activates, Back/Escape exits the player. There is no
// mouse or touch assumption anywhere. The search field is part of
// the D-pad flow (chips -> search -> grid); focusing it opens the
// TV's on-screen keyboard, and typing searches ALL feeds.

// --- Anonymous usage analytics (Cloudflare only) ---
// Exactly ONE event: 'app_open', once per tab. Same as the phone app.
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

// I18N: same strings as the phone app for the shared keys, plus the
// TV-only keys (back, hint). Default language is Persian.
const I18N = {
  fa: {
    brandTitle: 'ماهواره آنلاین',
    brandSub: 'پخش زنده‌ی شبکه‌های ماهواره‌ای، بدون دیش',
    statusPick: 'یه شبکه رو انتخاب کن',
    favChip: '⭐ علاقه‌مندی‌ها',
    searching: 'در حال جستجو…',
    fasLabel: '🇮🇷 ایران',
    loading: 'در حال بارگذاری شبکه‌ها…',
    noChannels: 'شبکه‌ای پیدا نشد.',
    noFav: 'هنوز شبکه‌ای رو به علاقه‌مندی‌ها اضافه نکردی.',
    loadFail: 'خطا در بارگذاری شبکه‌ها — دوباره امتحان کن.',
    playing: 'در حال پخش…',
    nowPlaying: 'در حال پخش: ',
    playFail: 'پخش نشد — بعضی شبکه‌ها با فیلترشکن پخش می‌شن، بعضی‌ها بدون اون. یه بار با فیلترشکن روشن امتحان کن، اگه نشد یه شبکه‌ی دیگه رو امتحان کن.',
    playFailShort: 'پخش نشد — یه بار با فیلترشکن روشن امتحان کن.',
    empty: 'چیزی پیدا نشد.',
    favLabel: 'علاقه‌مندی',
    tryOther: 'منبع دیگه رو امتحان کن',
    altNone: 'منبع دیگه‌ای برای این شبکه پیدا نشد.',
    back: 'بازگشت',
    qualityAuto: 'خودکار',
    continueTitle: 'ادامه‌ی تماشا',
    sleepLabel: 'تایمر خواب',
    sleepOff: 'خاموش',
    sleepDone: 'تایمر خواب تموم شد — پخش متوقف شد.',
    radioLabel: '📻 رادیو',
    epgNow: 'الان',
    epgNext: 'بعدی',
    hint: 'جهت‌ها: حرکت · OK: پخش · راست: منو · بازگشت: خروج',
    searchPh: 'جستجوی شبکه…',
    searchNav: 'جستجو',
    searchResults: 'نتایج جستجو',
    searchClear: 'پاک کردن',
  },
  en: {
    brandTitle: 'Watch Satellite TV',
    brandSub: 'Live satellite TV channels, no dish',
    statusPick: 'Pick a channel',
    favChip: '⭐ Favorites',
    searching: 'Searching…',
    fasLabel: '🇮🇷 Iran',
    loading: 'Loading channels…',
    noChannels: 'No channels found.',
    noFav: 'You haven’t added any favorites yet.',
    loadFail: 'Failed to load channels — try again.',
    playing: 'Playing…',
    nowPlaying: 'Now playing: ',
    playFail: 'Couldn’t play — some channels need a VPN, others don’t. Try once with your VPN on; if it still doesn’t play, try another channel.',
    playFailShort: 'Couldn’t play — try once with your VPN on.',
    empty: 'Nothing found.',
    favLabel: 'Favorite',
    tryOther: 'Try another source',
    altNone: 'No other source found for this channel.',
    back: 'Back',
    qualityAuto: 'Auto',
    continueTitle: 'Continue watching',
    sleepLabel: 'Sleep timer',
    sleepOff: 'Off',
    sleepDone: 'Sleep timer finished — playback stopped.',
    radioLabel: '📻 Radio',
    epgNow: 'Now',
    epgNext: 'Next',
    hint: 'Arrows: move · OK: play · Left: menu · Back: exit',
    searchPh: 'Search channels…',
    searchNav: 'Search',
    searchResults: 'Search results',
    searchClear: 'Clear',
  },
  zh: {
    brandTitle: '卫星直播',
    brandSub: '卫星电视频道直播，无需卫星锅',
    statusPick: '选择一个频道',
    favChip: '⭐ 收藏',
    searching: '正在搜索…',
    fasLabel: '🇮🇷 伊朗',
    loading: '正在加载频道…',
    noChannels: '未找到频道。',
    noFav: '你还没有收藏任何频道。',
    loadFail: '加载频道失败——请重试。',
    playing: '正在播放…',
    nowPlaying: '正在播放：',
    playFail: '无法播放——有些频道需要 VPN，有些不需要。请开启 VPN 再试一次，如果还是不行，请试试其他频道。',
    playFailShort: '无法播放——请开启 VPN 再试一次。',
    empty: '未找到内容。',
    favLabel: '收藏',
    tryOther: '试试其他来源',
    altNone: '没有找到该频道的其他来源。',
    back: '返回',
    qualityAuto: '自动',
    continueTitle: '继续观看',
    sleepLabel: '睡眠定时',
    sleepOff: '关闭',
    sleepDone: '睡眠定时结束——已停止播放。',
    radioLabel: '📻 广播',
    epgNow: '正在播出',
    epgNext: '接下来',
    hint: '方向键：移动 · 确定：播放 · 左键：菜单 · 返回：退出',
    searchPh: '搜索频道…',
    searchNav: '搜索',
    searchResults: '搜索结果',
    searchClear: '清除',
  },
  ar: {
    brandTitle: 'البث الفضائي المباشر',
    brandSub: 'قنوات فضائية مباشرة، بدون طبق',
    statusPick: 'اختر قناة',
    favChip: '⭐ المفضلة',
    searching: 'جارٍ البحث…',
    fasLabel: '🇮🇷 إيران',
    loading: 'جارٍ تحميل القنوات…',
    noChannels: 'لم يتم العثور على قنوات.',
    noFav: 'لم تضف أي قناة إلى المفضلة بعد.',
    loadFail: 'تعذّر تحميل القنوات — حاول مجدداً.',
    playing: 'جارٍ التشغيل…',
    nowPlaying: 'يُعرض الآن: ',
    playFail: 'تعذّر التشغيل — بعض القنوات تحتاج VPN وبعضها لا. جرّب مرة مع تشغيل VPN، وإن لم يعمل جرّب قناة أخرى.',
    playFailShort: 'تعذّر التشغيل — جرّب مرة مع تشغيل VPN.',
    empty: 'لم يتم العثور على شيء.',
    favLabel: 'مفضلة',
    tryOther: 'جرّب مصدرًا آخر',
    altNone: 'لم يتم العثور على مصدر آخر لهذه القناة.',
    back: 'رجوع',
    qualityAuto: 'تلقائي',
    continueTitle: 'متابعة المشاهدة',
    sleepLabel: 'مؤقت النوم',
    sleepOff: 'إيقاف',
    sleepDone: 'انتهى مؤقت النوم — توقف التشغيل.',
    radioLabel: '📻 راديو',
    epgNow: 'الآن',
    epgNext: 'التالي',
    hint: 'الأسهم: للتنقل · موافق: للتشغيل · يمين: القائمة · رجوع: للخروج',
    searchPh: 'ابحث عن قناة…',
    searchNav: 'بحث',
    searchResults: 'نتائج البحث',
    searchClear: 'مسح',
  },
  ru: {
    brandTitle: 'Спутниковое ТВ',
    brandSub: 'Спутниковые каналы в прямом эфире, без антенны',
    statusPick: 'Выберите канал',
    favChip: '⭐ Избранное',
    searching: 'Поиск…',
    fasLabel: '🇮🇷 Иран',
    loading: 'Загрузка каналов…',
    noChannels: 'Каналы не найдены.',
    noFav: 'У вас пока нет избранного.',
    loadFail: 'Не удалось загрузить каналы — попробуйте ещё раз.',
    playing: 'Воспроизведение…',
    nowPlaying: 'Сейчас играет: ',
    playFail: 'Не удалось воспроизвести — некоторым каналам нужен VPN, а некоторым нет. Попробуйте один раз с включённым VPN, а если не получится — другой канал.',
    playFailShort: 'Не удалось воспроизвести — попробуйте один раз с включённым VPN.',
    empty: 'Ничего не найдено.',
    favLabel: 'В избранное',
    tryOther: 'Другой источник',
    altNone: 'Других источников для этого канала нет.',
    back: 'Назад',
    qualityAuto: 'Авто',
    continueTitle: 'Продолжить просмотр',
    sleepLabel: 'Таймер сна',
    sleepOff: 'Выкл',
    sleepDone: 'Таймер сна завершён — воспроизведение остановлено.',
    radioLabel: '📻 Радио',
    epgNow: 'Сейчас',
    epgNext: 'Далее',
    hint: 'Стрелки: навигация · OK: играть · Влево: меню · Назад: выход',
    searchPh: 'Поиск каналов…',
    searchNav: 'Поиск',
    searchResults: 'Результаты поиска',
    searchClear: 'Очистить',
  },
};

const RTL_LANGS = new Set(['fa', 'ar']);
const NUM_LOCALES = { fa: 'fa-IR', en: 'en-US', zh: 'zh-CN', ar: 'ar', ru: 'ru-RU' };
const LANG_KEY = 'msat_lang';
const FAV_LS_KEY = 'msat_favs_v1';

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

// --- DOM ---
const video = document.getElementById('video');
const gridEl = document.getElementById('grid');
const chipsEl = document.getElementById('chips');
const tvSidebarEl = document.getElementById('tvSidebar');
const stageTitleEl = document.getElementById('stageTitle');
const statusEl = document.getElementById('status');
const countEl = document.getElementById('count');
const emptyEl = document.getElementById('empty');
const hintEl = document.getElementById('hint');
const langSelect = document.getElementById('langSelect');
const langBtn = document.getElementById('langBtn');
const langBtnText = document.getElementById('langBtnText');
const langModal = document.getElementById('langModal');
const langModalTitle = document.getElementById('langModalTitle');
const langListEl = document.getElementById('langList');
const LANG_OPTIONS = [
  { code: 'fa', flag: '🇮🇷', label: 'فارسی', title: 'انتخاب زبان' },
  { code: 'en', flag: '🇬🇧', label: 'English', title: 'Select Language' },
  { code: 'zh', flag: '🇨🇳', label: '中文', title: '选择语言' },
  { code: 'ar', flag: '🇸🇦', label: 'العربية', title: 'اختر اللغة' },
  { code: 'ru', flag: '🇷🇺', label: 'Русский', title: 'Выберите язык' },
];
let langOptionEls = [];
let langModalOpen = false;
const searchInput = document.getElementById('searchInput');
const searchClearBtn = document.getElementById('searchClear');
const playerOverlay = document.getElementById('playerOverlay');
const npNameEl = document.getElementById('npName');
const npGroupEl = document.getElementById('npGroup');
const playerStatusEl = document.getElementById('playerStatus');
const altBtn = document.getElementById('altBtn');
const favBtn = document.getElementById('favBtn');
const qualityBtn = document.getElementById('qualityBtn');
const backBtn = document.getElementById('backBtn');
const exitBtn = document.getElementById('exitBtn');
const sleepBtn = document.getElementById('sleepBtn');
const npEpgEl = document.getElementById('npEpg');
const audioOverlay = document.getElementById('audioOverlay');
const audioLogo = document.getElementById('audioLogo');
const audioName = document.getElementById('audioName');

// Native HLS support decides the no-CORS filter: TV browsers that
// play HLS natively (like iOS) can play no-CORS hosts; the rest go
// through hls.js and cannot. Unlike the phone app (which keys this
// off the Android platform), the TV app keys it off the capability
// itself — TV browsers vary too much to guess from the UA.
let NATIVE_HLS = false;
try { NATIVE_HLS = !!video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl') !== ''; } catch (e) { NATIVE_HLS = false; }

function hasNativePlayer() {
  return !!(typeof window !== 'undefined' && window.NativeTv && typeof window.NativeTv.isNative === 'function' && window.NativeTv.isNative());
}
let nativePlaying = false;

// --- State ---
let hls = null;
let playSeq = 0;
let currentFeed = 'fas';
let channels = [];
const PAGE_SIZE = 60;
let renderedCount = 0;
let feedTotal = 0;
let hasMore = false;
let triedUrls = new Set();
let favorites = new Map();
let currentChannel = null;
let lastGridIndex = 0;
let playerOpen = false;
// Search state: when a query is active the grid shows search results
// across ALL feeds (searchAllClient); clearing restores the feed.
let searchQuery = '';
let searchTimer = null;
let searchSeq = 0;
// Grid phases ('loading' | 'ready' | 'error'), tracked separately
// for the feed and for search so renderGrid can tell "still
// fetching" (skeleton tiles) apart from "loaded but empty"
// («چیزی پیدا نشد») and from a load error (status line only).
// feedPhase starts 'loading': the first render happens before
// loadFeed() runs, and it must show the loader, not the empty text.
let feedPhase = 'loading';
let searchPhase = 'ready';

// --- Focus model (Android TV 10-foot D-pad with RTL Spatial Awareness & Focus Memory) ---
// Zones:
//  - 'chips': Vertical Navigation Drawer on the start edge (Right in RTL, Left in LTR)
//  - 'lang':  Language selector pinned at bottom of the sidebar
//  - 'search': Search input + clear button in top-end of main stage
//  - 'grid':  Large 16:9 channel cards grid
//  - 'player': Fullscreen cinematic player HUD controls
let focusZone = 'grid';
let focusIndex = 0;
let focusedEl = null;
let cols = 3;

function isRtl() {
  return RTL_LANGS.has(lang);
}

function computeCols() {
  const w = (typeof window !== 'undefined' && window.innerWidth) || 1280;
  if (w >= 1640) return 4;
  if (w > 1080) return 3;
  return 2;
}

let chipEls = [];
let tileEls = [];

function activeChipIndex() {
  const idx = chipEls.findIndex((b) => b && b._feedKey === currentFeed);
  return idx >= 0 ? idx : 0;
}

function playerBtns() {
  const out = [];
  if (!altBtn.hidden) out.push(altBtn);
  out.push(favBtn);
  if (qualityBtn && !qualityBtn.hidden) out.push(qualityBtn);
  if (sleepBtn) out.push(sleepBtn);
  out.push(backBtn);
  out.push(exitBtn);
  return out;
}

function searchEls() {
  const out = [searchInput];
  if (!searchClearBtn.hidden) out.push(searchClearBtn);
  return out;
}

function focusedElement() {
  if (focusZone === 'langModal') return langOptionEls[focusIndex] || null;
  if (focusZone === 'lang') return langBtn || langSelect;
  if (focusZone === 'chips') return chipEls[focusIndex] || null;
  if (focusZone === 'search') return searchEls()[focusIndex] || null;
  if (focusZone === 'grid') return tileEls[focusIndex] || null;
  if (focusZone === 'player') return playerBtns()[focusIndex] || null;
  return null;
}

function renderFocus() {
  if (focusedEl && focusedEl.classList) focusedEl.classList.remove('focused');
  // Clamp the index so a re-render (new feed, new page) never leaves
  // focus pointing at an element that no longer exists.
  if (focusZone === 'langModal') focusIndex = Math.max(0, Math.min(focusIndex, Math.max(0, langOptionEls.length - 1)));
  if (focusZone === 'chips') focusIndex = Math.max(0, Math.min(focusIndex, Math.max(0, chipEls.length - 1)));
  if (focusZone === 'search') focusIndex = Math.max(0, Math.min(focusIndex, Math.max(0, searchEls().length - 1)));
  if (focusZone === 'grid') {
    if (tileEls.length > 0) {
      focusIndex = Math.max(0, Math.min(focusIndex, tileEls.length - 1));
      lastGridIndex = focusIndex;
    } else {
      focusIndex = 0;
    }
  }
  if (focusZone === 'player') focusIndex = Math.max(0, Math.min(focusIndex, Math.max(0, playerBtns().length - 1)));
  if (focusZone === 'lang') focusIndex = 0;
  if (tvSidebarEl && tvSidebarEl.classList) {
    tvSidebarEl.classList.toggle('is-focused', focusZone === 'chips' || focusZone === 'lang');
  }
  const el = focusedElement();
  focusedEl = el;
  if (el) {
    if (el.classList) el.classList.add('focused');
    try {
      if (el.scrollIntoView) {
        el.scrollIntoView({
          block: focusZone === 'grid' ? 'center' : 'nearest',
          inline: 'nearest',
          behavior: 'smooth',
        });
      }
    } catch (e) {
      try { if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); } catch (e2) { /* stub */ }
    }
  }
}

function setFocus(zone, index) {
  focusZone = zone;
  focusIndex = index;
  renderFocus();
}

function renderLangModal() {
  if (!langListEl) return;
  langListEl.innerHTML = '';
  langOptionEls = [];
  const activeOpt = LANG_OPTIONS.find((o) => o.code === lang) || LANG_OPTIONS[0];
  if (langModalTitle) langModalTitle.textContent = activeOpt.title;
  for (let i = 0; i < LANG_OPTIONS.length; i++) {
    const opt = LANG_OPTIONS[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lang-option' + (opt.code === lang ? ' active' : '');
    btn.dataset.lang = opt.code;
    const main = document.createElement('span');
    main.className = 'lang-option-main';
    const flag = document.createElement('span');
    flag.className = 'lang-option-flag';
    flag.setAttribute('aria-hidden', 'true');
    flag.textContent = opt.flag;
    const lbl = document.createElement('span');
    lbl.textContent = opt.label;
    main.appendChild(flag);
    main.appendChild(lbl);
    const check = document.createElement('span');
    check.className = 'lang-option-check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = '✓';
    btn.appendChild(main);
    btn.appendChild(check);
    btn.addEventListener('click', () => {
      applyLang(opt.code);
      closeLangModal();
    });
    langListEl.appendChild(btn);
    langOptionEls.push(btn);
  }
}

function openLangModal() {
  if (!langModal) return;
  renderLangModal();
  langModalOpen = true;
  langModal.hidden = false;
  if (langBtn) langBtn.setAttribute('aria-expanded', 'true');
  const idx = Math.max(0, LANG_OPTIONS.findIndex((o) => o.code === lang));
  setFocus('langModal', idx);
}

function closeLangModal() {
  if (!langModal) return;
  langModalOpen = false;
  langModal.hidden = true;
  if (langBtn) langBtn.setAttribute('aria-expanded', 'false');
  setFocus('lang', 0);
}

function moveFocus(dir) {
  // Visual directions adapt cleanly to RTL (sidebar on RIGHT) vs LTR (sidebar on LEFT).
  const towardSidebar = isRtl() ? 'right' : 'left';
  const awayFromSidebar = isRtl() ? 'left' : 'right';

  if (focusZone === 'langModal') {
    if (dir === 'up') {
      setFocus('langModal', (focusIndex - 1 + langOptionEls.length) % Math.max(1, langOptionEls.length));
    } else if (dir === 'down') {
      setFocus('langModal', (focusIndex + 1) % Math.max(1, langOptionEls.length));
    } else if (dir === 'left' || dir === 'right') {
      closeLangModal();
    }
    return;
  }

  if (focusZone === 'chips') {
    if (dir === 'up') {
      setFocus('chips', Math.max(0, focusIndex - 1));
    } else if (dir === 'down') {
      if (focusIndex >= chipEls.length - 1) setFocus('lang', 0);
      else setFocus('chips', focusIndex + 1);
    } else if (dir === awayFromSidebar) {
      if (tileEls.length > 0) {
        setFocus('grid', Math.max(0, Math.min(lastGridIndex, tileEls.length - 1)));
      } else {
        setFocus('search', 0);
      }
    }
    return;
  }

  if (focusZone === 'lang') {
    if (dir === 'up') {
      setFocus('chips', Math.max(0, chipEls.length - 1));
    } else if (dir === awayFromSidebar) {
      if (tileEls.length > 0) {
        setFocus('grid', Math.max(0, Math.min(lastGridIndex, tileEls.length - 1)));
      } else {
        setFocus('search', 0);
      }
    }
    return;
  }

  if (focusZone === 'search') {
    const els = searchEls();
    if (dir === towardSidebar) {
      if (focusIndex > 0) setFocus('search', focusIndex - 1);
      else setFocus('chips', activeChipIndex());
    } else if (dir === awayFromSidebar) {
      setFocus('search', Math.min(els.length - 1, focusIndex + 1));
    } else if (dir === 'down') {
      if (tileEls.length > 0) {
        setFocus('grid', Math.max(0, Math.min(lastGridIndex, tileEls.length - 1)));
      }
    }
    return;
  }

  if (focusZone === 'grid') {
    if (tileEls.length === 0) {
      if (dir === towardSidebar) setFocus('chips', activeChipIndex());
      else if (dir === 'up') setFocus('search', 0);
      return;
    }
    const last = tileEls.length - 1;
    const colPos = focusIndex % cols;
    if (dir === towardSidebar) {
      if (colPos === 0) {
        setFocus('chips', activeChipIndex());
      } else {
        setFocus('grid', Math.max(0, focusIndex - 1));
      }
    } else if (dir === awayFromSidebar) {
      if (focusIndex === last && hasMore) loadMoreRows();
      if (colPos < cols - 1 && focusIndex < tileEls.length - 1) {
        setFocus('grid', focusIndex + 1);
      }
    } else if (dir === 'up') {
      if (focusIndex < cols) setFocus('search', 0);
      else setFocus('grid', focusIndex - cols);
    } else if (dir === 'down') {
      const next = focusIndex + cols;
      if (next > last) {
        if (hasMore) {
          loadMoreRows();
          setFocus('grid', Math.min(tileEls.length - 1, next));
        } else {
          setFocus('grid', last);
        }
      } else {
        setFocus('grid', next);
      }
    }
    return;
  }

  if (focusZone === 'player') {
    const btns = playerBtns();
    if (dir === 'up') {
      hidePlayerHud();
      return;
    }
    if (dir === towardSidebar) setFocus('player', Math.max(0, focusIndex - 1));
    else if (dir === awayFromSidebar) setFocus('player', Math.min(btns.length - 1, focusIndex + 1));
    showPlayerHud(true);
    return;
  }
}

function activateFocused() {
  const el = focusedElement();
  if (!el) return;
  if (focusZone === 'langModal') {
    const code = el.dataset && el.dataset.lang;
    if (code) applyLang(code);
    closeLangModal();
    return;
  }
  if (focusZone === 'lang') {
    openLangModal();
    return;
  }
  if (focusZone === 'chips') {
    const key = chipEls[focusIndex] && chipEls[focusIndex]._feedKey;
    if (key === '__search__') {
      setFocus('search', 0);
      try { if (searchInput && searchInput.focus) searchInput.focus(); } catch (e) { /* stub */ }
      return;
    }
    selectFeed(key);
    return;
  }
  if (focusZone === 'search') {
    if (el === searchInput) {
      try { if (searchInput.focus) searchInput.focus(); } catch (e) { /* stub */ }
    } else if (el === searchClearBtn) {
      clearSearch();
    }
    return;
  }
  if (focusZone === 'grid') {
    const c = channels[focusIndex];
    if (c) play(c);
    return;
  }
  if (focusZone === 'player') {
    if (el === altBtn) tryAlternate();
    else if (el === favBtn) { if (currentChannel) toggleFav(currentChannel); showPlayerHud(true); }
    else if (el === qualityBtn) { cycleQuality(); showPlayerHud(true); }
    else if (el === sleepBtn) { cycleSleep(); showPlayerHud(true); }
    else if (el === backBtn) exitPlayer();
    else if (el === exitBtn) exitPlayer();
    return;
  }
}

let lastKey = '';
let lastKeyAt = 0;
let lastKeyType = '';

function onKey(e) {
  // TV browsers are inconsistent: some send e.key ('Enter',
  // 'ArrowLeft'), some only set e.keyCode (13, 37-40), and some
  // fire keypress instead of keydown for the remote OK button.
  // Accept all of them so the remote always works.
  let k = e && e.key;
  const kc = e && typeof e.keyCode === 'number' ? e.keyCode : 0;
  if (!k && kc) {
    if (kc === 13) k = 'Enter';
    else if (kc === 37) k = 'ArrowLeft';
    else if (kc === 38) k = 'ArrowUp';
    else if (kc === 39) k = 'ArrowRight';
    else if (kc === 40) k = 'ArrowDown';
    else if (kc === 27) k = 'Escape';
    else if (kc === 8 || kc === 461) k = 'BrowserBack';
    else if (kc >= 49 && kc <= 57) k = String(kc - 48);
  }
  if (!k) return;
  // Dedup across event types only: keydown and keypress can both
  // fire for one remote press. Ignore a keypress for the same key
  // that arrives right after its keydown, so Enter does not
  // activate (play) twice. Two presses of the same type (the user
  // pressing twice) are always processed.
  const now = Date.now();
  const type = (e && e.type) || '';
  if (type !== lastKeyType && k === lastKey && now - lastKeyAt < 150) return;
  lastKey = k;
  lastKeyAt = now;
  lastKeyType = type;
  // While typing inside the TV search input, let text/digits/backspace pass through;
  // ArrowDown jumps into results and Escape exits the input cleanly.
  if (searchInput && document.activeElement === searchInput) {
    if (k === 'ArrowDown') {
      try { searchInput.blur(); } catch (err) { /* ignore */ }
      if (tileEls.length > 0) setFocus('grid', 0);
      if (e.preventDefault) e.preventDefault();
    } else if (k === 'Escape') {
      try { searchInput.blur(); } catch (err) { /* ignore */ }
      setFocus('search', 0);
      if (e.preventDefault) e.preventDefault();
    }
    return;
  }
  // Number keys 1-9 jump straight to a feed item (skipping the Search nav entry).
  if (playerOpen === false && /^[1-9]$/.test(k)) {
    const feedChips = chipEls.filter((b) => b && b._feedKey && b._feedKey !== '__search__');
    const idx = parseInt(k, 10) - 1;
    if (idx < feedChips.length) {
      selectFeed(feedChips[idx]._feedKey);
      if (e.preventDefault) e.preventDefault();
    }
    return;
  }
  // While in true fullscreen playback (HUD faded out), Back still exits immediately,
  // while any D-pad arrow or OK press wakes the bottom HUD cleanly without firing a button.
  if (playerOpen && hudHidden) {
    if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') {
      exitPlayer();
      if (e.preventDefault) e.preventDefault();
      return;
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'Enter' || k === 'NumpadEnter') {
      showPlayerHud(true);
      if (e.preventDefault) e.preventDefault();
      return;
    }
  }
  if (k === 'ArrowLeft') { moveFocus('left'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'ArrowRight') { moveFocus('right'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'ArrowUp') { moveFocus('up'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'ArrowDown') { moveFocus('down'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'Enter' || k === 'NumpadEnter') { activateFocused(); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') {
    if (langModalOpen) { closeLangModal(); if (e.preventDefault) e.preventDefault(); }
    else if (playerOpen) { exitPlayer(); if (e.preventDefault) e.preventDefault(); }
    else if (focusZone === 'grid') { setFocus('chips', activeChipIndex()); if (e.preventDefault) e.preventDefault(); }
  }
}

document.addEventListener('keydown', onKey);
// Fallback for TV browsers that fire keypress (not keydown) for the
// remote OK button. The dedup above keeps one press from acting twice.
document.addEventListener('keypress', onKey);
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('resize', () => { cols = computeCols(); });
}
cols = computeCols();

// --- Feed cache: feedKey -> { rows, fetchedAt } (in-memory, 12h TTL) ---
const feedCache = new Map();
let hiddenSet = new Set();

async function loadHidden() {
  try {
    // ../hidden.json in the source tree (static/tv/); the build
    // rewrites it to hidden.json in docs/tv/ (copied there).
    const res = await fetch('../hidden.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.hidden || []);
    hiddenSet = new Set(list.map((h) => (h.feed || '') + '|' + (h.url || '')));
  } catch (e) { hiddenSet = new Set(); }
}

// Rows the user may actually see: https only, hidden rows removed,
// and (unless the TV browser plays HLS natively) the no-CORS hosts
// removed — hls.js cannot play them. Favorites are NOT filtered.
function visibleRows(rows) {
  const native = hasNativePlayer();
  const allowHttp = native && window.NativeTv.supportsHttp();
  const allowNoCors = native && window.NativeTv.supportsNoCors();
  return rows.filter((c) => {
    if (!allowHttp && c.tier !== 'https') return false;
    if (hiddenSet.has(c.feed + '|' + c.url)) return false;
    if (!allowNoCors && !NATIVE_HLS && isNoCorsUrl(c.url)) return false;
    return true;
  });
}

async function fetchFeedRows(feedKey) {
  const def = FEEDS[feedKey];
  if (!def) return [];
  const sources = def.sources || [{ key: feedKey, url: def.url }];
  const texts = {};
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

// True when getFeedRows would answer from cache without a network
// fetch — loadFeed uses it to skip the skeleton on cached feeds.
function isFeedFresh(feedKey) {
  const cached = feedCache.get(feedKey);
  return !!cached && Date.now() - cached.fetchedAt < REFRESH_AFTER_S * 1000;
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
    if (cached) return cached.rows;
    throw e;
  }
}

// --- Favorites store: localStorage only (no Telegram on a TV) ---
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

function loadFavorites() {
  try { favorites = favsFromJson(localStorage.getItem(FAV_LS_KEY) || '[]'); }
  catch (e) { favorites = new Map(); }
}

function saveFavorites() {
  try { localStorage.setItem(FAV_LS_KEY, favsToJson()); } catch (e) { /* storage unavailable */ }
}

function toggleFav(c) {
  if (favorites.has(c.id)) favorites.delete(c.id);
  else favorites.set(c.id, { id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url });
  favBtn.textContent = favorites.has(c.id) ? '★' : '☆';
  favBtn.classList.toggle('fav', favorites.has(c.id));
  saveFavorites();
  renderGrid();
}

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', !!isError);
}

function setPlayerStatus(text, isError) {
  playerStatusEl.textContent = text;
  playerStatusEl.classList.toggle('error', !!isError);
}

function applyLang(l) {
  if (!I18N[l]) l = 'fa';
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = RTL_LANGS.has(l) ? 'rtl' : 'ltr';
  document.title = S('brandTitle') + ' — ' + (l === 'fa' ? 'تلویزیون' : 'TV');
  document.getElementById('brandTitle').textContent = S('brandTitle');
  document.getElementById('brandSub').textContent = S('brandSub');
  backBtn.textContent = S('back');
  updateSleepBtn();
  altBtn.textContent = S('tryOther');
  if (exitBtn) exitBtn.setAttribute('aria-label', S('back'));
  hintEl.textContent = S('hint');
  if (searchInput) searchInput.placeholder = S('searchPh');
  if (searchClearBtn) { searchClearBtn.textContent = '✕ ' + S('searchClear'); searchClearBtn.setAttribute('aria-label', S('searchClear')); }
  if (langSelect) langSelect.value = l;
  if (langBtnText) {
    const opt = LANG_OPTIONS.find((o) => o.code === l) || LANG_OPTIONS[0];
    langBtnText.textContent = opt.flag + ' ' + opt.label;
  }
  if (langModalOpen) renderLangModal();
  if (!currentChannel) setStatus(S('statusPick'));
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* storage unavailable */ }
  renderChips();
  renderGrid();
}

function feedList() {
  return fetchableFeeds().map((key) => ({
    key,
    label: key === 'fas' ? S('fasLabel') : (key === 'radio' ? S('radioLabel') : FEEDS[key].label),
  }));
}

const NAV_SVG = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.5"></circle><line x1="20" y1="20" x2="16.4" y2="16.4"></line></svg>',
  fav: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.9 5.88 6.49.94-4.7 4.58 1.11 6.46L12 17.4l-5.8 3.06 1.11-6.46-4.7-4.58 6.49-.94L12 2.6z"/></svg>',
  recent: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>',
  radio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"></path><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"></path><circle cx="12" cy="12" r="2" fill="currentColor"></circle><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"></path><path d="M19.1 4.9C23 8.8 23 15.2 19.1 19.1"></path></svg>',
  tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="13" rx="2.5"></rect><line x1="8" y1="21" x2="16" y2="21"></line></svg>',
};

function splitNavIconAndText(key, rawLabel) {
  const clean = String(rawLabel || '').trim();
  if (key === '__search__') return { svg: NAV_SVG.search, text: clean };
  if (key === 'fav') return { svg: NAV_SVG.fav, text: clean.replace(/^⭐\s*/, '') };
  if (key === 'recent') return { svg: NAV_SVG.recent, text: clean.replace(/^▶\s*/, '') };
  if (key === 'radio') return { svg: NAV_SVG.radio, text: clean.replace(/^📻\s*/, '') };
  // Extract leading flag / symbol prefix into the large 42x42 sidebar icon badge
  const spaceIdx = clean.indexOf(' ');
  if (spaceIdx > 0 && spaceIdx <= 6) {
    const head = clean.slice(0, spaceIdx);
    const tail = clean.slice(spaceIdx + 1).trim();
    if (/[^\w\u0600-\u06FF]/.test(head) && tail) {
      return { glyph: head, text: tail };
    }
  }
  return { svg: NAV_SVG.tv, text: clean };
}

function updateStageTitle() {
  if (!stageTitleEl) return;
  if (searchQuery.trim().length >= 2) {
    stageTitleEl.textContent = S('searchResults') + ' «' + searchQuery.trim() + '»';
    return;
  }
  if (currentFeed === 'fav') {
    stageTitleEl.textContent = splitNavIconAndText('fav', S('favChip')).text;
    return;
  }
  if (currentFeed === 'recent') {
    stageTitleEl.textContent = S('continueTitle');
    return;
  }
  const found = feedList().find((f) => f.key === currentFeed);
  if (found) {
    stageTitleEl.textContent = splitNavIconAndText(found.key, found.label).text;
  }
}

function makeNavItem(f) {
  const b = document.createElement('button');
  b.type = 'button';
  const isActive = f.key === '__search__'
    ? searchQuery.trim().length >= 2
    : (searchQuery.trim().length < 2 && currentFeed === f.key);
  b.className = 'chip' + (isActive ? ' active' : '');
  const parts = splitNavIconAndText(f.key, f.label);
  const inner = document.createElement('span');
  inner.className = 'chip-inner';
  const iconEl = document.createElement('span');
  iconEl.className = 'chip-icon';
  if (parts.svg) iconEl.innerHTML = parts.svg;
  else iconEl.textContent = parts.glyph || '';
  const textEl = document.createElement('span');
  textEl.className = 'chip-label';
  textEl.textContent = parts.text;
  inner.appendChild(iconEl);
  inner.appendChild(textEl);
  b.appendChild(inner);
  b._feedKey = f.key;
  b.addEventListener('click', () => {
    if (f.key === '__search__') {
      setFocus('search', 0);
      try { if (searchInput && searchInput.focus) searchInput.focus(); } catch (e) { /* stub */ }
      return;
    }
    selectFeed(f.key);
  });
  return b;
}

function renderChips() {
  chipsEl.innerHTML = '';
  chipEls = [];
  const primary = [
    { key: '__search__', label: S('searchNav') },
    { key: 'fav', label: S('favChip') },
  ];
  if (watchHistory.length) {
    primary.push({ key: 'recent', label: '▶ ' + S('continueTitle') });
  }
  primary.forEach((f) => {
    const b = makeNavItem(f);
    chipsEl.appendChild(b);
    chipEls.push(b);
  });

  const divider = document.createElement('div');
  divider.className = 'nav-divider';
  divider.setAttribute('aria-hidden', 'true');
  chipsEl.appendChild(divider);

  feedList().forEach((f) => {
    const b = makeNavItem(f);
    chipsEl.appendChild(b);
    chipEls.push(b);
  });
  updateStageTitle();
}

function playIcon() {
  const s = document.createElement('span');
  s.className = 'tile-play';
  s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  return s;
}

// Quality badge on the card artwork (same data.js helpers as the phone app).
function qualityBadge(c) {
  const q = channelQuality(c);
  if (!q) return null;
  const b = document.createElement('span');
  b.className = 'quality-badge' + (q.height >= 720 ? ' hd' : '');
  b.textContent = q.label;
  b.setAttribute('aria-label', q.label);
  return b;
}

async function loadQualityMap() {
  try {
    // ../quality.json in the source tree; build rewrites to
    // quality.json in docs/tv/ (copied there, like hidden.json).
    const res = await fetch('../quality.json');
    if (!res.ok) return;
    setQualityMap(await res.json());
  } catch (e) { /* badges fall back to name markers only */ }
}

function makeTile(c) {
  const li = document.createElement('li');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tile' + (currentChannel && currentChannel.id === c.id ? ' playing' : '');

  const media = document.createElement('div');
  media.className = 'tile-media';
  if (c.logo) {
    const wrap = document.createElement('div');
    wrap.className = 'tile-logo-wrap';
    const img = document.createElement('img');
    img.className = 'tile-logo';
    img.alt = displayChannelName(c);
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.src = c.logo;
    img.onerror = () => { wrap.replaceWith(playIcon()); };
    wrap.appendChild(img);
    media.appendChild(wrap);
  } else {
    media.appendChild(playIcon());
  }
  const badge = qualityBadge(c);
  if (badge) media.appendChild(badge);

  const body = document.createElement('div');
  body.className = 'tile-body';
  const nameRow = document.createElement('div');
  nameRow.className = 'tile-name-row';
  const name = document.createElement('div');
  name.className = 'tile-name';
  name.textContent = displayChannelName(c);
  nameRow.appendChild(name);
  const group = document.createElement('div');
  group.className = 'tile-group';
  group.textContent = c.group || '';
  body.appendChild(nameRow);
  body.appendChild(group);
  const epg = document.createElement('div');
  epg.className = 'tile-epg';
  epg.hidden = true;
  if (c.tvgId) epg.dataset.tvgid = c.tvgId;
  epg.dataset.name = c.name;
  body.appendChild(epg);

  const inner = document.createElement('div');
  inner.className = 'tile-inner';
  inner.appendChild(media);
  inner.appendChild(body);
  btn.appendChild(inner);
  btn.addEventListener('click', () => play(c));
  li.appendChild(btn);
  return { li, btn };
}

function appendRows(rows) {
  rows.forEach((c) => {
    const t = makeTile(c);
    gridEl.appendChild(t.li);
    tileEls.push(t.btn);
  });
}

// Skeleton placeholder tiles matching the 16:9 large TV card geometry.
function appendSkeletonTiles() {
  for (let i = 0; i < 12; i++) {
    const li = document.createElement('li');
    li.setAttribute('aria-hidden', 'true');
    const tile = document.createElement('div');
    tile.className = 'tile skel-tile';
    const inner = document.createElement('div');
    inner.className = 'tile-inner';
    const media = document.createElement('div');
    media.className = 'skel-media';
    const logo = document.createElement('div');
    logo.className = 'skel skel-logo';
    media.appendChild(logo);
    const body = document.createElement('div');
    body.className = 'tile-body';
    const line1 = document.createElement('div');
    line1.className = 'skel skel-line skel-w60';
    const line2 = document.createElement('div');
    line2.className = 'skel skel-line skel-w35';
    body.appendChild(line1);
    body.appendChild(line2);
    inner.appendChild(media);
    inner.appendChild(body);
    tile.appendChild(inner);
    li.appendChild(tile);
    gridEl.appendChild(li);
  }
}

function renderGrid() {
  const phase = searchQuery.trim().length >= 2 ? searchPhase : feedPhase;
  gridEl.innerHTML = '';
  tileEls = [];
  emptyEl.hidden = channels.length !== 0 || phase !== 'ready';
  gridEl.setAttribute('aria-busy', phase === 'loading' ? 'true' : 'false');
  countEl.textContent = channels.length ? countText(channels.length) : '';
  updateStageTitle();
  renderedCount = Math.min(PAGE_SIZE, channels.length);
  hasMore = renderedCount < channels.length;
  if (phase === 'loading' && channels.length === 0) appendSkeletonTiles();
  else appendRows(channels.slice(0, renderedCount));
  fillEpgLines();
  renderFocus();
}

function loadMoreRows() {
  if (renderedCount >= channels.length) { hasMore = false; return; }
  const next = channels.slice(renderedCount, renderedCount + PAGE_SIZE);
  renderedCount += next.length;
  hasMore = renderedCount < channels.length;
  appendRows(next);
  fillEpgLines();
}

function selectFeed(key) {
  if (!key) return;
  currentFeed = key;
  // Selecting a feed ends any active search (same as the phone
  // app's chip click), so the grid phase tracks the feed load.
  searchQuery = '';
  searchPhase = 'ready';
  searchSeq++;
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
  if (searchInput) searchInput.value = '';
  if (searchClearBtn) searchClearBtn.hidden = true;
  renderChips();
  loadFeed();
}

async function loadFeed() {
  setStatus(S('loading'));
  countEl.textContent = '';
  feedTotal = 0;
  renderedCount = 0;
  hasMore = false;
  try {
    if (currentFeed === 'recent') {
      channels = watchHistory.slice();
      feedTotal = channels.length;
      feedPhase = 'ready';
      setStatus(channels.length ? '' : S('noChannels'));
      renderGrid();
      setFocus('grid', 0);
      return;
    }
    if (currentFeed === 'fav') {
      channels = [...favorites.values()];
      feedTotal = channels.length;
      feedPhase = 'ready';
      setStatus(channels.length ? '' : S('noFav'));
      renderGrid();
      setFocus('grid', 0);
      return;
    }
    if (!isFeedFresh(currentFeed)) {
      // Uncached feed: clear the old tiles and show the skeleton
      // loader until the fetch lands. Cached feeds skip this so
      // switching back to them never flashes placeholders.
      feedPhase = 'loading';
      channels = [];
      renderGrid();
    }
    const rows = await getFeedRows(currentFeed);
    channels = visibleRows(rows);
    feedTotal = channels.length;
    feedPhase = 'ready';
    setStatus(channels.length ? '' : S('noChannels'));
    renderGrid();
    setFocus('grid', 0);
  } catch (e) {
    feedPhase = 'error';
    channels = [];
    setStatus(S('loadFail'), true);
    renderGrid();
  }
}


// --- Continue watching (history) ---
// Same localStorage key as the phone app. On TV it is a chip
// («ادامه‌ی تماشا») that shows the history in the grid — the D-pad
// flow stays identical to every other feed.
const HIST_KEY = 'msat_history_v1';
const HIST_CAP = 20;
let watchHistory = [];
try {
  const raw = JSON.parse(localStorage.getItem(HIST_KEY) || '[]');
  if (Array.isArray(raw)) watchHistory = raw.filter((c) => c && c.url && c.name);
} catch (e) { watchHistory = []; }

function pushHistory(c) {
  try {
    watchHistory = watchHistory.filter((x) => x.url !== c.url);
    watchHistory.unshift({ id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url, tvgId: c.tvgId || null, ts: Date.now() });
    if (watchHistory.length > HIST_CAP) watchHistory.length = HIST_CAP;
    try { localStorage.setItem(HIST_KEY, JSON.stringify(watchHistory)); } catch (e) { /* storage unavailable */ }
    renderChips();
  } catch (e) { /* history must never break playback */ }
}

// --- Wake lock: keep the screen on while playing (no-op where
// unsupported; most TV browsers simply ignore it). ---
let wakeLock = null;
async function acquireWakeLock() {
  try {
    if (!navigator.wakeLock || wakeLock) return;
    wakeLock = await navigator.wakeLock.request('screen');
    if (wakeLock && wakeLock.addEventListener) {
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { wakeLock = null; }
}
function releaseWakeLock() {
  try { if (wakeLock) wakeLock.release(); } catch (e) { /* already gone */ }
  wakeLock = null;
}
video.addEventListener('playing', () => { acquireWakeLock(); });
video.addEventListener('pause', () => { releaseWakeLock(); });
video.addEventListener('ended', () => { releaseWakeLock(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !video.paused && currentChannel) acquireWakeLock();
});

// --- Sleep timer: off -> 15 -> 30 -> 60 -> 90 -> off. The button
// shows remaining mm:ss; on fire, playback stops and the player
// closes back to the grid. ---
const SLEEP_STEPS = [0, 15, 30, 60, 90];
let sleepIdx = 0;
let sleepEndsAt = 0;
let sleepTimer = null;
let sleepTicker = null;

function fmtRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

function updateSleepBtn() {
  if (!sleepBtn) return;
  sleepBtn.setAttribute('aria-label', S('sleepLabel'));
  sleepBtn.textContent = sleepEndsAt
    ? '⏰ ' + fmtRemaining(sleepEndsAt - Date.now())
    : '⏰ ' + S('sleepOff');
}

function clearSleep() {
  sleepIdx = 0;
  sleepEndsAt = 0;
  if (sleepTimer) { clearTimeout(sleepTimer); sleepTimer = null; }
  if (sleepTicker) { clearInterval(sleepTicker); sleepTicker = null; }
  updateSleepBtn();
}

function cycleSleep() {
  sleepIdx = (sleepIdx + 1) % SLEEP_STEPS.length;
  const mins = SLEEP_STEPS[sleepIdx];
  if (sleepTimer) { clearTimeout(sleepTimer); sleepTimer = null; }
  if (sleepTicker) { clearInterval(sleepTicker); sleepTicker = null; }
  if (!mins) { sleepEndsAt = 0; updateSleepBtn(); return; }
  sleepEndsAt = Date.now() + mins * 60 * 1000;
  sleepTicker = setInterval(updateSleepBtn, 1000);
  sleepTimer = setTimeout(() => {
    clearSleep();
    exitPlayer();
    setStatus(S('sleepDone'));
  }, mins * 60 * 1000);
  updateSleepBtn();
}
if (sleepBtn) sleepBtn.addEventListener('click', cycleSleep);

// Radio stations have no picture: show logo + name over the video.
function updateAudioOverlay(c) {
  if (!audioOverlay) return;
  if (c && c.feed === 'radio') {
    if (audioName) audioName.textContent = displayChannelName(c);
    if (audioLogo) {
      if (c.logo) { audioLogo.src = c.logo; audioLogo.hidden = false; }
      else audioLogo.hidden = true;
    }
    audioOverlay.hidden = false;
  } else {
    audioOverlay.hidden = true;
  }
}


// --- EPG (program guide) ---
// Two free XMLTV guides, fetched LAZILY (never on app load — first
// list render of a guide-bearing feed, or first play) and parsed
// with a targeted regex scan (no DOMParser over 3.7 MB of XML on a
// phone). Only programmes within [now-1h, now+48h] are kept.
// Sources (verified 2026-12-11, CORS *):
//  - sepehr.xml: IRIB nationals + provincials (46 channels, ~80 KB
//    on the wire). ~2-day window, refreshed about daily.
//  - persiana.xml: Persiana mains + MBC/Shahid block (~300 KB
//    wire, 9-day window, daily). Also gives the sa feed a bonus.
// NOT used: persiana final.xml.gz / irib.xml.gz (June-stale) and
// iptv-org's hosted EPG (404). Matching: tvg-id (strip @SD), else
// normalized Persian name (display-names from the XML itself plus
// a small alias map for digit forms). Placeholder titles
// (میان برنامه, آگهی, time blocks) are filtered — showing nothing
// beats showing «18:00 - 20:00». No guide exists for GEM / Iran
// International / BBC Persian / satellite channels; those rows
// simply get no line. Any fetch/parse failure degrades to no EPG.
const EPG_SOURCES = [
  'https://raw.githubusercontent.com/Samhouston010/sepehr-irib-epg/main/sepehr.xml',
  'https://raw.githubusercontent.com/Samhouston010/persiana-tv-epg/main/persiana.xml',
];
const EPG_ALIASES = {
  '1': 'IRIB1.ir', '2': 'IRIB2.ir', '3': 'IRIB3.ir', '4': 'IRIB4.ir',
  'تهران': 'TehranTV.ir', 'ورزش': 'VarzeshTV.ir', 'خبر': 'IRINN.ir',
  'خبر 2': 'IRINN2.ir', 'نسیم': 'Nasim.ir', 'افق': 'OfoghTV.ir',
  'آموزش': 'AmouzeshTV.ir', 'نمایش': 'NamayeshTV.ir',
  'مستند': 'IRIBMostanad.ir', 'سلامت': 'SalamatTV.ir',
  'پویا': 'PooyaTV.ir', 'امید': 'IRIBOmid.ir', 'فراتر': 'IRIBUHD.ir',
  'آی فیلم': 'iFilmPersian.ir', 'پرشیانا چین': 'China',
  'پرشیانا پادکست': 'Podcast', 'پرشیانا وویاژ': 'Voyage',
};
const EPG_PLACEHOLDERS = new Set([
  'میان برنامه', 'آگهی بازرگانی', 'آرم استیشن', 'آگهی',
  'TV guide is not available',
]);
let epgById = new Map(); // epgId -> [{start, stop, title}] sorted
let epgNameToId = new Map(); // normalized display name -> epgId
let epgFetchStarted = false;

function normalizeEpgName(name) {
  let n = String(name || '').toLowerCase()
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  n = n.replace(/^شبکه\s+/, '');
  const words = { 'یک': '1', 'دو': '2', 'سه': '3', 'چهار': '4', 'پنج': '5' };
  n = n.split(' ').map((w) => words[w] || w).join(' ');
  return n.trim();
}

function xmltvTime(s, offset) {
  // "20261210210723" + "+0000" -> epoch ms
  const y = +s.slice(0, 4), mo = +s.slice(4, 6) - 1, d = +s.slice(6, 8);
  const h = +s.slice(8, 10), mi = +s.slice(10, 12), sec = +s.slice(12, 14);
  const sign = offset[0] === '-' ? -1 : 1;
  const offMin = sign * ((+offset.slice(1, 3)) * 60 + (+offset.slice(3, 5)));
  return Date.UTC(y, mo, d, h, mi, sec) - offMin * 60000;
}

function decodeXmlEntities(t) {
  return String(t || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&').trim();
}

function parseEpgXml(text) {
  const now = Date.now();
  const from = now - 3600 * 1000;
  const to = now + 48 * 3600 * 1000;
  // Channel display-names -> name matching (MBC Persia, provincials).
  const chRe = /<channel id="([^"]*)">([\s\S]*?)<\/channel>/g;
  let m;
  while ((m = chRe.exec(text)) !== null) {
    const id = m[1];
    if (!id) continue;
    const dn = /<display-name[^>]*>([^<]*)<\/display-name>/.exec(m[2]);
    if (!dn) continue;
    const key = normalizeEpgName(decodeXmlEntities(dn[1]));
    if (key && !epgNameToId.has(key)) epgNameToId.set(key, id);
  }
  const prRe = /<programme start="(\d{14}) ([+-]\d{4})" stop="(\d{14}) ([+-]\d{4})" channel="([^"]*)">\s*<title[^>]*>([^<]*)<\/title>/g;
  while ((m = prRe.exec(text)) !== null) {
    const id = m[5];
    if (!id) continue;
    const start = xmltvTime(m[1], m[2]);
    const stop = xmltvTime(m[3], m[4]);
    if (stop < from || start > to) continue;
    const title = decodeXmlEntities(m[6]);
    if (!title) continue;
    if (!epgById.has(id)) epgById.set(id, []);
    epgById.get(id).push({ start, stop, title });
  }
  for (const list of epgById.values()) list.sort((a, b) => a.start - b.start);
}

function isPlaceholderTitle(t) {
  return EPG_PLACEHOLDERS.has(t) || /^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}$/.test(t);
}

function epgIdFor(c) {
  if (!c) return null;
  if (c.tvgId) {
    const id = String(c.tvgId).split('@')[0];
    if (epgById.has(id)) return id;
  }
  const key = normalizeEpgName(c.name);
  const alias = EPG_ALIASES[key];
  if (alias && epgById.has(alias)) return alias;
  const byName = epgNameToId.get(key);
  if (byName && epgById.has(byName)) return byName;
  return null;
}

function epgNowNext(c) {
  const id = epgIdFor(c);
  if (!id) return null;
  const list = epgById.get(id) || [];
  const now = Date.now();
  let cur = null;
  let next = null;
  for (const p of list) {
    if (isPlaceholderTitle(p.title)) continue;
    if (p.start <= now && now < p.stop) cur = p;
    else if (p.start > now && !next) next = p;
    if (cur && next) break;
  }
  if (!cur && !next) return null;
  return { now: cur, next };
}

function fmtEpgTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString(NUM_LOCALES[lang] || 'fa-IR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) { return ''; }
}

function epgLineText(c) {
  const nn = epgNowNext(c);
  if (!nn) return '';
  const parts = [];
  if (nn.now) parts.push(S('epgNow') + ': ' + nn.now.title);
  if (nn.next) parts.push(S('epgNext') + ' ' + fmtEpgTime(nn.next.start) + ': ' + nn.next.title);
  return parts.join(' • ');
}

function updateNpEpg(c) {
  if (!npEpgEl) return;
  const text = c ? epgLineText(c) : '';
  npEpgEl.textContent = text;
  npEpgEl.hidden = !text;
  if (c) ensureEpg();
}

function ensureEpg() {
  if (epgFetchStarted) return;
  epgFetchStarted = true;
  (async () => {
    for (const url of EPG_SOURCES) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 20000);
        let res;
        try { res = await fetch(url, { signal: ctrl.signal }); }
        finally { clearTimeout(timer); }
        if (!res || !res.ok) continue;
        parseEpgXml(await res.text());
        fillEpgLines();
        if (currentChannel) updateNpEpg(currentChannel);
      } catch (e) { /* no guide from this source — degrade silently */ }
    }
  })();
}


function fillEpgLines() {
  if (typeof document.querySelectorAll !== 'function') return;
  if (['fas', 'sa', 'ae', 'ar', 'fav', 'recent'].includes(currentFeed) || searchQuery.trim().length >= 2) ensureEpg();
  document.querySelectorAll('.tile-epg').forEach((el) => {
    const text = epgLineText({ tvgId: el.dataset.tvgid || null, name: el.dataset.name || '' });
    el.textContent = text;
    el.hidden = !text;
  });
}

// --- Player ---
// Full reset before every channel switch (same reason as the phone
// app: a failed load leaves the <video> element in an error state
// and every later play() rejects until the element is reset).
function resetPlayer() {
  nativePlaying = false;
  try { document.documentElement.classList.remove('native-playing'); } catch (e) { /* ignore */ }
  if (hasNativePlayer()) {
    window.NativeTv.stop();
  }
  try { video.pause(); } catch (e) { /* already paused */ }
  if (hls) { try { hls.destroy(); } catch (e) { /* already dead */ } hls = null; }
  video.removeAttribute('src');
  video.load();
}

const HUD_HIDE_MS = 4000;
let hudHidden = false;
let hudTimer = null;
let playerErrorPinned = false;

function clearHudTimer() {
  if (hudTimer) {
    clearTimeout(hudTimer);
    hudTimer = null;
  }
}

function hidePlayerHud() {
  clearHudTimer();
  if (!playerOpen || playerErrorPinned) return;
  if (currentChannel && currentChannel.feed === 'radio') return;
  hudHidden = true;
  if (playerOverlay && playerOverlay.classList) playerOverlay.classList.add('hud-hidden');
}

function showPlayerHud(autoHide = true) {
  clearHudTimer();
  hudHidden = false;
  if (playerOverlay && playerOverlay.classList) playerOverlay.classList.remove('hud-hidden');
  if (playerOpen && autoHide && !playerErrorPinned && !(currentChannel && currentChannel.feed === 'radio')) {
    hudTimer = setTimeout(() => hidePlayerHud(), HUD_HIDE_MS);
  }
}

function openPlayer() {
  playerOpen = true;
  playerErrorPinned = false;
  playerOverlay.hidden = false;
  showPlayerHud(true);
}

function exitPlayer() {
  if (!playerOpen) return;
  clearHudTimer();
  hudHidden = false;
  playerErrorPinned = false;
  if (playerOverlay && playerOverlay.classList) playerOverlay.classList.remove('hud-hidden');
  playerOpen = false;
  resetPlayer();
  if (audioOverlay) audioOverlay.hidden = true;
  playerOverlay.hidden = true;
  altBtn.hidden = true;
  setPlayerStatus('');
  lastGridIndex = Math.max(0, Math.min(lastGridIndex, tileEls.length - 1));
  setFocus('grid', lastGridIndex);
}

// --- Playback quality (variant URLs — works on every player) ---
// Same approach as the phone app: fetch the master playlist, parse
// the variant URLs, and RELOAD the player with the chosen variant's
// direct URL (Auto = the master URL). Works on every player,
// including a TV browser with native HLS (which has no level API).
// Single-bitrate streams and failed playlist fetches hide the
// button — there is no server-side transcoding, the selector only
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
  if (qualityLevels.length <= 1) {
    qualityBtn.hidden = true;
  } else {
    qualityBtn.hidden = false;
    qualityBtn.textContent = qualityLabel();
  }
  // Re-anchor D-pad focus: showing/hiding this button shifts the
  // playerBtns() array, which would otherwise move the focus ring
  // to a different button without the user pressing anything. Keep
  // the ring on the same element; if it was the quality button
  // itself, fall back to Back.
  if (playerOpen && focusZone === 'player' && focusedEl) {
    const idx = playerBtns().indexOf(focusedEl);
    focusIndex = idx >= 0 ? idx : playerBtns().indexOf(backBtn);
    renderFocus();
  }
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

// Loads a stream URL into the <video> element — native HLS where
// the TV browser supports it, hls.js elsewhere, direct otherwise.
// Shared by play() (the master URL) and cycleQuality() (a variant
// URL, or the master URL for Auto).
function loadStream(url, seq) {
  if (hasNativePlayer()) {
    nativePlaying = true;
    try { document.documentElement.classList.add('native-playing'); } catch (e) { /* ignore */ }
    const isRadio = !!(currentChannel && currentChannel.feed === 'radio');
    window.NativeTv.play({
      url,
      title: currentChannel ? displayChannelName(currentChannel) : '',
      subtitle: (currentChannel && currentChannel.group) || '',
      logo: (currentChannel && currentChannel.logo) || '',
      audioOnly: isRadio,
      isTv: true,
      bounds: { x: 0, y: 0, width: 0, height: 0, visible: !isRadio, fullscreen: true, behindWebView: true },
    }).catch(() => {
      if (seq === playSeq && currentFail) currentFail(S('playFail'));
    });
    return;
  }
  const isHls = url.toLowerCase().includes('.m3u8');
  const failShort = () => { if (currentFail) currentFail(S('playFailShort')); };
  if (isHls && NATIVE_HLS) {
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
  if (hasNativePlayer() && nativePlaying) {
    const targetHeight = qualitySel === 0 ? 0 : qualityLevels[qualitySel - 1].height;
    window.NativeTv.setQuality(targetHeight);
    return;
  }
  // Reload the player with the chosen variant (or the master URL
  // for Auto). A variant playlist is single-bitrate, so it plays
  // fine on any player — native HLS included.
  const url = qualitySel === 0 ? currentChannel.url : qualityLevels[qualitySel - 1].url;
  setPlayerStatus(S('playing'));
  resetPlayer();
  loadStream(url, playSeq);
}

function play(c, keepTried) {
  const seq = ++playSeq;
  currentChannel = c;
  lastGridIndex = Math.max(0, channels.findIndex((x) => x.id === c.id));
  if (keepTried) triedUrls.add(c.url);
  else triedUrls = new Set([c.url]);
  altBtn.hidden = true;
  npNameEl.textContent = displayChannelName(c);
  npGroupEl.textContent = c.group || '';
  const sepEl = document.querySelector('.np-sep');
  if (sepEl) sepEl.hidden = !c.group;
  favBtn.textContent = favorites.has(c.id) ? '★' : '☆';
  favBtn.classList.toggle('fav', favorites.has(c.id));
  openPlayer();
  pushHistory(c);
  updateAudioOverlay(c);
  updateNpEpg(c);
  setPlayerStatus(S('playing'));
  // Reset quality BEFORE computing Back's index: hiding the quality
  // button shrinks playerBtns(), and an index taken before the reset
  // would land on the wrong button.
  resetQuality();
  setFocus('player', playerBtns().indexOf(backBtn)); // default focus: Back
  renderGrid();
  resetPlayer();
  const url = c.url;
  const isHls = url.toLowerCase().includes('.m3u8');
  const fail = (msg) => {
    if (seq !== playSeq) return;
    playerErrorPinned = true;
    showPlayerHud(false);
    setPlayerStatus(msg, true);
    // On failure only: show «منبع دیگه» and focus it, so OK tries
    // another source for the same channel.
    altBtn.hidden = false;
    setFocus('player', 0);
  };
  currentFail = fail;
  loadStream(url, seq);
  // Learn the stream's quality variants in the background (the
  // button appears once the master playlist answers, if it has 2+
  // variants). Non-HLS URLs have no master playlist to parse.
  if (isHls) fetchQualityLevels(url, seq);
  video.onplaying = () => {
    if (seq !== playSeq) return;
    playerErrorPinned = false;
    altBtn.hidden = true;
    setPlayerStatus(S('nowPlaying') + c.name);
    setFocus('player', playerBtns().indexOf(backBtn));
    showPlayerHud(true);
  };
  video.onerror = () => fail(S('playFail'));
}

// Client-side search across ALL feeds (same as the phone app).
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

// --- Search form ---
// Typing in the field (≥2 chars) searches ALL feeds via
// searchAllClient and shows the results in the grid. Clearing the
// field restores the current feed. Debounced 400ms so a slow
// on-screen keyboard does not fire a search per keystroke.
async function runSearch(q) {
  const seq = ++searchSeq;
  const query = (q || '').trim();
  searchQuery = query;
  if (searchClearBtn) searchClearBtn.hidden = query.length === 0;
  if (query.length < 2) {
    searchPhase = 'ready';
    if (searchQuery === '') loadFeed();
    return;
  }
  setStatus(S('searching'));
  searchPhase = 'loading';
  // Only re-render when the grid is empty (skeleton replaces the
  // empty text); with tiles on screen they stay until results land.
  if (channels.length === 0) renderGrid();
  const results = await searchAllClient(query);
  if (seq !== searchSeq) return; // a newer search superseded this one
  channels = results;
  feedTotal = results.length;
  searchPhase = 'ready';
  setStatus(results.length ? '' : S('noChannels'));
  renderGrid();
  setFocus('grid', 0);
}

function clearSearch() {
  searchQuery = '';
  searchPhase = 'ready';
  searchSeq++;
  if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
  if (searchInput) searchInput.value = '';
  if (searchClearBtn) searchClearBtn.hidden = true;
  loadFeed();
  setFocus('search', 0);
}

function onSearchInput() {
  const q = searchInput ? searchInput.value : '';
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runSearch(q), 400);
}

if (searchInput) {
  searchInput.addEventListener('input', onSearchInput);
  searchInput.addEventListener('change', onSearchInput);
  // When the user finishes typing and leaves the field (remote Back
  // or Done on the on-screen keyboard), move D-pad focus back to the
  // search zone so navigation continues from the field.
  searchInput.addEventListener('blur', () => {
    if (!playerOpen) setFocus('search', 0);
  });
}
if (searchClearBtn) searchClearBtn.addEventListener('click', clearSearch);

// «منبع دیگه»: search by channel name, play the first source whose
// URL hasn't already failed for this channel. Same as the phone app
// (including the entry.rows fix — feedCache values are {rows,
// fetchedAt} objects, and the whole body is wrapped in try/catch so
// an error shows «منبع دیگه‌ای پیدا نشد» instead of hanging).
async function tryAlternate() {
  if (!currentChannel) return;
  setPlayerStatus(S('searching'));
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
  else setPlayerStatus(S('altNone'), true);
}

altBtn.addEventListener('click', () => { tryAlternate(); });
favBtn.addEventListener('click', () => { if (currentChannel) toggleFav(currentChannel); });
qualityBtn.addEventListener('click', () => { cycleQuality(); });
backBtn.addEventListener('click', () => { exitPlayer(); });
exitBtn.addEventListener('click', () => { exitPlayer(); });
if (langSelect) {
  langSelect.addEventListener('change', () => {
    applyLang(langSelect.value);
  });
}
if (langBtn) {
  langBtn.addEventListener('click', () => {
    if (langModalOpen) closeLangModal();
    else openLangModal();
  });
}
if (langModal) {
  langModal.addEventListener('click', (ev) => {
    if (ev.target === langModal) closeLangModal();
  });
}

function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && I18N[saved]) return saved;
  } catch (e) { /* storage unavailable */ }
  return 'fa';
}

function zapChannel(delta) {
  if (!channels.length) return;
  const nextIdx = (lastGridIndex + delta + channels.length) % channels.length;
  const next = channels[nextIdx];
  if (next) play(next);
}

if (playerOverlay) {
  playerOverlay.addEventListener('pointerdown', () => {
    if (playerOpen) showPlayerHud(true);
  });
  playerOverlay.addEventListener('mousemove', () => {
    if (playerOpen && hudHidden) showPlayerHud(true);
  });
}

function bindNativeTvEvents() {
  if (!hasNativePlayer()) return;
  window.NativeTv.on('stateChange', (ev) => {
    if (!currentChannel || !nativePlaying) return;
    if (ev && ev.state === 'playing') {
      playerErrorPinned = false;
      altBtn.hidden = true;
      setPlayerStatus(S('nowPlaying') + currentChannel.name);
      setFocus('player', playerBtns().indexOf(backBtn));
      showPlayerHud(true);
    } else if (ev && ev.state === 'buffering') {
      setPlayerStatus(S('playing'));
      showPlayerHud(false);
    }
  });
  window.NativeTv.on('tracks', (ev) => {
    if (!currentChannel || !nativePlaying) return;
    const levels = (ev && Array.isArray(ev.levels)) ? ev.levels : [];
    if (levels.length > 1) {
      qualityLevels = levels
        .filter((l) => l && Number(l.height) > 0)
        .map((l) => ({ height: Number(l.height), url: currentChannel.url }))
        .sort((a, b) => b.height - a.height);
      qualitySel = 0;
      updateQualityBtn();
    }
  });
  window.NativeTv.on('error', () => {
    if (currentFail) currentFail(S('playFail'));
  });
  window.NativeTv.on('remoteKey', (ev) => {
    const domKey = window.NativeTv.mapRemoteKeyToDomKey(ev && ev.key);
    if (!domKey) return;
    if (domKey === 'ChannelUp') {
      if (playerOpen) zapChannel(1);
      return;
    }
    if (domKey === 'ChannelDown') {
      if (playerOpen) zapChannel(-1);
      return;
    }
    if (domKey === 'MediaPlayPause') {
      if (playerOpen) window.NativeTv.togglePlayPause();
      return;
    }
    if (domKey === 'MediaPlay') {
      if (playerOpen) window.NativeTv.resume();
      return;
    }
    if (domKey === 'MediaPause') {
      if (playerOpen) window.NativeTv.pause();
      return;
    }
    if (domKey === 'MediaStop') {
      if (playerOpen) exitPlayer();
      return;
    }
    onKey({ key: domKey, type: 'native', preventDefault() {} });
  });
}

(async function init() {
  if (typeof window !== 'undefined' && window.NativeTv && typeof window.NativeTv.init === 'function') {
    await window.NativeTv.init();
    bindNativeTvEvents();
  }
  applyLang(detectLang());
  sendEvent('app_open');
  if (searchClearBtn) searchClearBtn.hidden = true;
  await Promise.all([loadHidden(), loadQualityMap()]);
  loadFavorites();
  renderChips();
  await loadFeed();
})();
