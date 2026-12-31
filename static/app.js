// Mahvareh Online — FULLY STATIC front-end (2026-12-01).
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
// Device platform ('android', 'ios', ...), used for the VLC deep
// link format. The no-CORS visibility filter no longer keys off the
// platform — it keys off native-HLS capability (NATIVE_HLS_CAPABLE
// below), like the TV app always did. Outside Telegram, fall back
// to a UA test.
const PLATFORM = (tg && typeof tg.platform === 'string' && tg.platform)
  ? tg.platform.toLowerCase()
  : (/android/i.test(navigator.userAgent || '') ? 'android' : '');

// CORS proxy Worker (proxy-worker/, separate from the stats/fonts
// Worker) — last-resort playback for no-CORS channels, offered ONLY
// as a manual «پخش با پروکسی» button in the failure panel, never
// automatically: the free tier holds ~55 viewing-hours/day across
// all users (~1,800 requests/viewer-hour, 100k/day). Empty string =
// disabled (zero UI/behavior change). After deploying the Worker,
// set this to its origin, e.g.
// 'https://mahvareh-proxy.reza-shakeri.workers.dev', sync
// static/ -> web/, rebuild, and GitHub-sync.
const PROXY_BASE = '';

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
const EVENT_ALLOWLIST = new Set(['app_open', 'sponsor_impression', 'sponsor_click']);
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

function sendEvent(name, detail) {
  try {
    if (!EVENT_ALLOWLIST.has(name)) return;
    const body = { event: name, session: sessionId };
    if (detail) body.detail = String(detail).slice(0, 64);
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
    fsSubtitleHint: 'برای دیدن زیرنویس، تمام‌صفحه‌ی داخلی فعال شد',
    qualityAuto: 'خودکار',
    catchupLabel: 'بازپخش',
    catchupLive: 'زنده',
    catchupAgo: '{t} پیش',
    catchupMin: 'دقیقه',
    catchupHour: 'ساعت',
    castLabel: 'ارسال به تلویزیون',
    castSearching: 'در حال جستجوی تلویزیون…',
    castNone: 'تلویزیونی پیدا نشد — مطمئن شو گوشی و تلویزیون روی یک وای‌فای‌ان و تلویزیون روشنه.',
    castNote: 'زیرنویس روی تلویزیون نمیاد؛ فقط خود شبکه پخش می‌شه.',
    castStop: 'قطع ارسال',
    castPlaying: 'در حال پخش روی تلویزیون: ',
    castFail: 'ارسال نشد — تلویزیون جواب نداد. دوباره امتحان کن.',
    continueTitle: 'ادامه‌ی تماشا',
    audioOnly: 'فقط صدا',
    pipLabel: 'تصویر در تصویر',
    sleepLabel: 'تایمر خواب',
    sleepOff: 'خاموش',
    sleepDone: 'تایمر خواب تموم شد — پخش متوقف شد.',
    shareLabel: 'اشتراک‌گذاری',
    linkCopied: 'لینک کانال کپی شد.',
    recLabel: 'ضبط',
    recStop: 'توقف ضبط',
    recRecording: 'در حال ضبط',
    recSaved: 'ضبط ذخیره شد.',
    recSaving: 'در حال ذخیره‌ی ضبط…',
    recSaveFail: 'ذخیره‌ی ضبط نشد — دوباره امتحان کن.',
    sourceOnline: 'آنلاین',
    sourceLocal: 'نسخه داخلی',
    sponsorLabel: 'اسپانسر',
    sponsorHouseTitle: 'جای اسپانسر شما اینجاست',
    sponsorHouseText: 'برندت رو به ده‌ها هزار بیننده‌ی ماهواره آنلاین نشون بده - برای رزرو پیام بده',
    recFail: 'ضبط ممکن نشد — این مرورگر یا این شبکه ضبط رو پشتیبانی نمی‌کنه.',
    recNotSupported: 'ضبط تو این مرورگر پشتیبانی نمی‌شه.',
    recNoChannel: 'اول یه شبکه رو پخش کن، بعد ضبط رو بزن.',
    recStoppedNewChannel: 'ضبط متوقف شد چون کانال عوض شد — بخش ضبط‌شده دانلود شد.',
    recSegmentMode: 'در حال ضبط تکه‌ای (TS)…',
    recSegOffset: 'ضبط تکه‌ای ممکنه چند ثانیه با چیزی که می‌بینی اختلاف داشته باشه',
    subtitleLabel: 'زیرنویس زنده',
    subtitleNoChannel: 'اول یه شبکه رو پخش کن، بعد زیرنویس زنده رو بزن.',
    subtitleUnsupported: 'زیرنویس زنده تو این مرورگر پشتیبانی نمی‌شه.',
    subtitleNoAudio: 'صدای این شبکه برای زیرنویس در دسترس نیست — یه شبکه‌ی دیگه رو امتحان کن.',
    subtitleIosUnsupported: 'زیرنویس زنده روی این آیفون پشتیبانی نمی‌شه — روی اندروید یا دسکتاپ امتحان کن.',
    subtitleLoadFail: 'دانلود مدل زیرنویس نشد — اینترنت رو چک کن و دوباره بزن.',
    subtitleLoadFailGeneric: 'دانلود مدل زیرنویس نشد — دوباره بزن.',
    subtitleFail: 'زیرنویس زنده متوقف شد — دوباره بزن تا از نو شروع بشه.',
    subStageLoading: 'در حال دانلود مدل زیرنویس…',
    subStageAudio: 'در حال دریافت صدا…',
    subStageProcessing: 'در حال پردازش زیرنویس…',
    subStageEmpty: 'صدا رسید ولی متنی درنیامد؛ ادامه می‌دم…',
    subStageError: 'خطا: ',
    subStageRetry: 'دریافت صدا نشد؛ دوباره تلاش می‌کنم… ',
    subtitleSettings: 'تنظیمات زیرنویس',
    subLangLabel: 'زبان شبکه',
    subLangAuto: 'خودکار',
    subOutputLabel: 'خروجی زیرنویس',
    subOutputSame: 'همان زبان شبکه',
    subOutputEn: 'ترجمه به انگلیسی',
    subSizeLabel: 'اندازه‌ی زیرنویس',
    subSizeSmall: 'کوچک',
    subSizeMedium: 'متوسط',
    subSizeLarge: 'بزرگ',
    subShowLabel: 'نمایش زیرنویس',
    subShowOnly: 'فقط زبان زیرنویس',
    subShowBoth: 'هر دو زبان',
    subEngineLabel: 'مدل تشخیص صدا',
    subEngineWhisper: 'Whisper',
    subEngineTelegram: 'مدل تلگرام',
    subTargetLabel: 'زبان زیرنویس',
    subPreload: 'دانلود مدل‌ها',
    subPreloadReady: 'مدل‌ها آماده‌ان ✓',
    subDetecting: 'در حال تشخیص زبان شبکه…',
    subStorageCached: 'مدل از حافظه اومد',
    subStorageSaved: 'مدل دانلود و ذخیره شد',
    subStorageNotSaved: 'مدل ذخیره نشد؛ دفعه‌ی بعد دوباره دانلود می‌شه',
    subDetectFail: 'زبان شبکه تشخیص داده نشد — زبان شبکه رو دستی از تنظیمات زیرنویس انتخاب کن.',
    vlcLabel: 'پخش در VLC',
    proxyLabel: 'پخش با پروکسی',
    nativeFail: 'پخش مستقیم این شبکه نشد — می‌تونی با VLC امتحان کنی یا منبع دیگه رو بزنی.',
    reportShort: 'گزارش',
    radioLabel: '📻 رادیو',
    epgNow: 'الان',
    epgNext: 'بعدی',
    installIosTitle: 'نصب روی آیفون',
    installIosStep1: 'دکمه‌ی Share (مربع با فلش به بالا) رو بزن',
    installIosStep2: 'گزینه‌ی «Add to Home Screen» رو انتخاب کن',
    installIosStep3: 'دکمه‌ی Add رو بزن — آیکون Mahvareh Online میاد روی هوم‌اسکرین',
    installAndroidHint: 'برای نصب، از منوی مرورگر گزینه‌ی «Install app» رو بزن',
    installClose: 'باشه',
    adultTitle: '🔞 هشدار ۱۸+',
    adultText: 'این شبکه مخصوص بزرگسالانه و محتوای +۱۸ داره. فقط اگه ۱۸ سالت تموم شده ادامه بده.',
    adultYes: '۱۸ سالمه، پخش کن',
    adultNo: 'انصراف',
  },
  en: {
    brandTitle: 'Mahvareh Online',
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
    fsSubtitleHint: 'In-app fullscreen on, so captions stay visible',
    qualityAuto: 'Auto',
    catchupLabel: 'Catch-up',
    catchupLive: 'Live',
    catchupAgo: '{t} ago',
    catchupMin: 'min',
    catchupHour: 'h',
    castLabel: 'Send to TV',
    castSearching: 'Searching for TVs…',
    castNone: 'No TV found — make sure phone and TV are on the same Wi-Fi and the TV is on.',
    castNote: 'Subtitles do not go to the TV; only the channel itself plays.',
    castStop: 'Stop casting',
    castPlaying: 'Playing on TV: ',
    castFail: 'Cast failed — the TV did not answer. Try again.',
    continueTitle: 'Continue watching',
    audioOnly: 'Audio only',
    pipLabel: 'Picture in picture',
    sleepLabel: 'Sleep timer',
    sleepOff: 'Off',
    sleepDone: 'Sleep timer finished — playback stopped.',
    shareLabel: 'Share',
    linkCopied: 'Channel link copied.',
    recLabel: 'Record',
    recStop: 'Stop recording',
    recRecording: 'Recording',
    recSaved: 'Recording saved.',
    recSaving: 'Saving recording…',
    recSaveFail: 'Couldn’t save the recording — try again.',
    sourceOnline: 'Online',
    sourceLocal: 'Built-in version',
    sponsorLabel: 'Sponsor',
    sponsorHouseTitle: 'Your sponsor spot is here',
    sponsorHouseText: 'Show your brand to tens of thousands of viewers, message us to book',
    recFail: 'Recording failed — this browser or channel does not support recording.',
    recNotSupported: 'Recording is not supported in this browser.',
    recNoChannel: 'Play a channel first, then tap Record.',
    recStoppedNewChannel: 'Recording stopped because the channel changed — the recorded part was downloaded.',
    recSegmentMode: 'Recording segments (TS)…',
    recSegOffset: 'Segment recording may be a few seconds ahead of what you see',
    subtitleLabel: 'Live captions',
    subtitleNoChannel: 'Play a channel first, then tap Live captions.',
    subtitleUnsupported: 'Live captions are not supported in this browser.',
    subtitleNoAudio: 'This channel’s audio is not available for captions — try another channel.',
    subtitleIosUnsupported: 'Live captions are not supported on this iPhone — try Android or desktop.',
    subtitleLoadFail: 'Couldn’t download the caption model — check your connection and tap again.',
    subtitleLoadFailGeneric: 'Couldn’t download the caption model — tap again.',
    subtitleFail: 'Live captions stopped — tap again to restart.',
    subStageLoading: 'Downloading caption model…',
    subStageAudio: 'Receiving audio…',
    subStageProcessing: 'Processing captions…',
    subStageEmpty: 'Audio received but no text yet; continuing…',
    subStageError: 'Error: ',
    subStageRetry: 'Audio fetch failed; retrying… ',
    subtitleSettings: 'Caption settings',
    subLangLabel: 'Channel language',
    subLangAuto: 'Auto',
    subOutputLabel: 'Caption output',
    subOutputSame: 'Same as channel',
    subOutputEn: 'Translate to English',
    subSizeLabel: 'Caption size',
    subSizeSmall: 'Small',
    subSizeMedium: 'Medium',
    subSizeLarge: 'Large',
    subShowLabel: 'Caption display',
    subShowOnly: 'Subtitle language only',
    subShowBoth: 'Both languages',
    subEngineLabel: 'Speech model',
    subEngineWhisper: 'Whisper',
    subEngineTelegram: 'Telegram model',
    subTargetLabel: 'Caption language',
    subPreload: 'Download models',
    subPreloadReady: 'Models ready ✓',
    subDetecting: 'Detecting channel language…',
    subStorageCached: 'model loaded from storage',
    subStorageSaved: 'model downloaded & saved',
    subStorageNotSaved: 'model could not be saved; it will re-download next time',
    subDetectFail: 'Could not detect the channel language — pick it manually in caption settings.',
    vlcLabel: 'Play in VLC',
    proxyLabel: 'Play via proxy',
    nativeFail: 'Direct playback failed — try VLC or another source.',
    reportShort: 'Report',
    radioLabel: '📻 Radio',
    epgNow: 'Now',
    epgNext: 'Next',
    installIosTitle: 'Install on iPhone',
    installIosStep1: 'Tap the Share button (square with an arrow pointing up)',
    installIosStep2: 'Choose “Add to Home Screen”',
    installIosStep3: 'Tap Add — the Mahvareh Online icon appears on your home screen',
    installAndroidHint: 'To install, open the browser menu and choose “Install app”',
    installClose: 'Got it',
    adultTitle: '🔞 18+ warning',
    adultText: 'This channel is for adults only and contains 18+ content. Continue only if you are 18 or older.',
    adultYes: 'I am 18+, play',
    adultNo: 'Cancel',
  },
  zh: {
    brandTitle: '卫星在线',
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
    fsSubtitleHint: '已开启应用内全屏，字幕保持可见',
    qualityAuto: '自动',
    catchupLabel: '回看',
    catchupLive: '直播',
    catchupAgo: '{t}前',
    catchupMin: '分钟',
    catchupHour: '小时',
    castLabel: '投屏到电视',
    castSearching: '正在搜索电视…',
    castNone: '未找到电视——请确认手机和电视在同一 Wi-Fi 且电视已开机。',
    castNote: '字幕不会投到电视，只播放频道本身。',
    castStop: '停止投屏',
    castPlaying: '正在电视上播放：',
    castFail: '投屏失败——电视无响应，请重试。',
    continueTitle: '继续观看',
    audioOnly: '仅音频',
    pipLabel: '画中画',
    sleepLabel: '睡眠定时',
    sleepOff: '关闭',
    sleepDone: '睡眠定时结束——已停止播放。',
    shareLabel: '分享',
    linkCopied: '频道链接已复制。',
    recLabel: '录制',
    recStop: '停止录制',
    recRecording: '正在录制',
    recSaved: '录制已保存。',
    recSaving: '正在保存录制…',
    recSaveFail: '录制保存失败，请重试。',
    sourceOnline: '在线版',
    sourceLocal: '内置版',
    sponsorLabel: '赞助商',
    sponsorHouseTitle: '这里是您的赞助位',
    sponsorHouseText: '让数万名观众看到您的品牌，私信预订',
    recFail: '无法录制——此浏览器或频道不支持录制。',
    recNotSupported: '此浏览器不支持录制。',
    recNoChannel: '请先播放一个频道，再点击录制。',
    recStoppedNewChannel: '频道已切换，录制停止——已录制的部分已下载。',
    recSegmentMode: '正在分段录制 (TS)…',
    recSegOffset: '分段录制可能比您看到的画面快几秒',
    subtitleLabel: '实时字幕',
    subtitleNoChannel: '请先播放一个频道，再点击实时字幕。',
    subtitleUnsupported: '此浏览器不支持实时字幕。',
    subtitleNoAudio: '此频道的音频无法用于字幕——请试试其他频道。',
    subtitleIosUnsupported: '此 iPhone 不支持实时字幕——请在 Android 或桌面端试试。',
    subtitleLoadFail: '字幕模型下载失败——请检查网络后重试。',
    subtitleLoadFailGeneric: '字幕模型下载失败——请重试。',
    subtitleFail: '实时字幕已停止——再次点击重新开始。',
    subStageLoading: '正在下载字幕模型…',
    subStageAudio: '正在接收音频…',
    subStageProcessing: '正在处理字幕…',
    subStageEmpty: '已收到音频但暂无文本；继续中…',
    subStageError: '错误：',
    subStageRetry: '音频获取失败；重试中… ',
    subtitleSettings: '字幕设置',
    subLangLabel: '频道语言',
    subLangAuto: '自动',
    subOutputLabel: '字幕输出',
    subOutputSame: '与频道相同',
    subOutputEn: '翻译成英语',
    subSizeLabel: '字幕大小',
    subSizeSmall: '小',
    subSizeMedium: '中',
    subSizeLarge: '大',
    subShowLabel: '字幕显示',
    subShowOnly: '仅字幕语言',
    subShowBoth: '两种语言',
    subEngineLabel: '语音模型',
    subEngineWhisper: 'Whisper',
    subEngineTelegram: 'Telegram 模型',
    subTargetLabel: '字幕语言',
    subPreload: '下载模型',
    subPreloadReady: '模型已就绪 ✓',
    subDetecting: '正在检测频道语言…',
    subStorageCached: '模型已从存储加载',
    subStorageSaved: '模型已下载并保存',
    subStorageNotSaved: '模型无法保存；下次将重新下载',
    subDetectFail: '无法检测频道语言——请在字幕设置中手动选择。',
    vlcLabel: '用 VLC 播放',
    proxyLabel: '通过代理播放',
    nativeFail: '直接播放失败——可以试试 VLC 或其他来源。',
    reportShort: '报告',
    radioLabel: '📻 广播',
    epgNow: '正在播出',
    epgNext: '接下来',
    installIosTitle: '在 iPhone 上安装',
    installIosStep1: '点击分享按钮（带向上箭头的方框）',
    installIosStep2: '选择“添加到主屏幕”',
    installIosStep3: '点击“添加”——“Mahvareh Online”图标会出现在主屏幕上',
    installAndroidHint: '要安装，请打开浏览器菜单并选择“安装应用”',
    installClose: '知道了',
    adultTitle: '🔞 18+ 警告',
    adultText: '此频道仅限成人，包含 18+ 内容。仅当您已满 18 岁时继续。',
    adultYes: '我已满 18 岁，播放',
    adultNo: '取消',
  },
  ar: {
    brandTitle: 'البث الفضائي عبر الإنترنت',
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
    fsSubtitleHint: 'تم تفعيل ملء الشاشة داخل التطبيق لتبقى الترجمة ظاهرة',
    qualityAuto: 'تلقائي',
    catchupLabel: 'إعادة',
    catchupLive: 'مباشر',
    catchupAgo: 'قبل {t}',
    catchupMin: 'دقيقة',
    catchupHour: 'ساعة',
    castLabel: 'إرسال إلى التلفاز',
    castSearching: 'جارٍ البحث عن تلفاز…',
    castNone: 'لم يتم العثور على تلفاز — تأكد أن الهاتف والتلفاز على نفس الواي فاي وأن التلفاز يعمل.',
    castNote: 'الترجمة لا تصل إلى التلفاز؛ تُعرض القناة فقط.',
    castStop: 'إيقاف الإرسال',
    castPlaying: 'يُعرض على التلفاز: ',
    castFail: 'فشل الإرسال — التلفاز لم يرد. حاول مجدداً.',
    continueTitle: 'متابعة المشاهدة',
    audioOnly: 'الصوت فقط',
    pipLabel: 'صورة داخل صورة',
    sleepLabel: 'مؤقت النوم',
    sleepOff: 'إيقاف',
    sleepDone: 'انتهى مؤقت النوم — توقف التشغيل.',
    shareLabel: 'مشاركة',
    linkCopied: 'تم نسخ رابط القناة.',
    recLabel: 'تسجيل',
    recStop: 'إيقاف التسجيل',
    recRecording: 'جارٍ التسجيل',
    recSaved: 'تم حفظ التسجيل.',
    recSaving: 'جارٍ حفظ التسجيل…',
    recSaveFail: 'تعذّر حفظ التسجيل — حاول مرة أخرى.',
    sourceOnline: 'متصل',
    sourceLocal: 'النسخة المدمجة',
    sponsorLabel: 'راعٍ',
    sponsorHouseTitle: 'مكان الراعي الخاص بك هنا',
    sponsorHouseText: 'اعرض علامتك لعشرات الآلاف من المشاهدين، راسلنا للحجز',
    recFail: 'تعذّر التسجيل — هذا المتصفح أو هذه القناة لا يدعم التسجيل.',
    recNotSupported: 'التسجيل غير مدعوم في هذا المتصفح.',
    recNoChannel: 'شغّل قناة أولاً، ثم اضغط «تسجيل».',
    recStoppedNewChannel: 'توقف التسجيل لأن القناة تغيّرت — تم تنزيل الجزء المسجّل.',
    recSegmentMode: 'جارٍ تسجيل المقاطع (TS)…',
    recSegOffset: 'قد يكون تسجيل المقاطع متقدماً بضع ثوانٍ عما تشاهده',
    subtitleLabel: 'ترجمة مباشرة',
    subtitleNoChannel: 'شغّل قناة أولاً، ثم اضغط «ترجمة مباشرة».',
    subtitleUnsupported: 'الترجمة المباشرة غير مدعومة في هذا المتصفح.',
    subtitleNoAudio: 'صوت هذه القناة غير متاح للترجمة — جرّب قناة أخرى.',
    subtitleIosUnsupported: 'الترجمة المباشرة غير مدعومة على هذا الآيفون — جرّب أندرويد أو سطح المكتب.',
    subtitleLoadFail: 'تعذّر تنزيل نموذج الترجمة — تحقق من الاتصال واضغط مجدداً.',
    subtitleLoadFailGeneric: 'تعذّر تنزيل نموذج الترجمة — حاول مجدداً.',
    subtitleFail: 'توقفت الترجمة المباشرة — اضغط مجدداً لإعادة البدء.',
    subStageLoading: 'جارٍ تنزيل نموذج الترجمة…',
    subStageAudio: 'جارٍ استقبال الصوت…',
    subStageProcessing: 'جارٍ معالجة الترجمة…',
    subStageEmpty: 'وصل الصوت لكن لا نص بعد؛ أتابع…',
    subStageError: 'خطأ: ',
    subStageRetry: 'فشل جلب الصوت؛ أعيد المحاولة… ',
    subtitleSettings: 'إعدادات الترجمة',
    subLangLabel: 'لغة القناة',
    subLangAuto: 'تلقائي',
    subOutputLabel: 'إخراج الترجمة',
    subOutputSame: 'نفس لغة القناة',
    subOutputEn: 'ترجمة إلى الإنجليزية',
    subSizeLabel: 'حجم الترجمة',
    subSizeSmall: 'صغير',
    subSizeMedium: 'متوسط',
    subSizeLarge: 'كبير',
    subShowLabel: 'عرض الترجمة',
    subShowOnly: 'لغة الترجمة فقط',
    subShowBoth: 'اللغتان',
    subEngineLabel: 'نموذج التعرف على الصوت',
    subEngineWhisper: 'Whisper',
    subEngineTelegram: 'نموذج تيليجرام',
    subTargetLabel: 'لغة الترجمة',
    subPreload: 'تنزيل النماذج',
    subPreloadReady: 'النماذج جاهزة ✓',
    subDetecting: 'جارٍ اكتشاف لغة القناة…',
    subStorageCached: 'حُمّل النموذج من التخزين',
    subStorageSaved: 'نُزّل النموذج وحُفظ',
    subStorageNotSaved: 'تعذّر حفظ النموذج؛ سيُعاد تنزيله في المرة القادمة',
    subDetectFail: 'تعذّر اكتشاف لغة القناة — اخترها يدويًا من إعدادات الترجمة.',
    vlcLabel: 'تشغيل في VLC',
    proxyLabel: 'التشغيل عبر البروكسي',
    nativeFail: 'فشل التشغيل المباشر — جرّب VLC أو مصدرًا آخر.',
    reportShort: 'إبلاغ',
    radioLabel: '📻 راديو',
    epgNow: 'الآن',
    epgNext: 'التالي',
    installIosTitle: 'التثبيت على آيفون',
    installIosStep1: 'اضغط على زر المشاركة (مربع بسهم لأعلى)',
    installIosStep2: 'اختر «إضافة إلى الشاشة الرئيسية»',
    installIosStep3: 'اضغط «إضافة» — ستظهر أيقونة «Mahvareh Online» على شاشتك الرئيسية',
    installAndroidHint: 'للتثبيت، افتح قائمة المتصفح واختر «تثبيت التطبيق»',
    installClose: 'حسنًا',
    adultTitle: '🔞 تحذير +18',
    adultText: 'هذه القناة للبالغين فقط وتحتوي على محتوى +18. تابع فقط إذا كان عمرك 18 عامًا أو أكثر.',
    adultYes: 'عمري 18+، شغّل',
    adultNo: 'إلغاء',
  },
  ru: {
    brandTitle: 'Спутник онлайн',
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
    fsSubtitleHint: 'Включён полноэкранный режим в приложении, субтитры видны',
    qualityAuto: 'Авто',
    catchupLabel: 'Архив',
    catchupLive: 'Прямой эфир',
    catchupAgo: '{t} назад',
    catchupMin: 'мин',
    catchupHour: 'ч',
    castLabel: 'Отправить на ТВ',
    castSearching: 'Поиск телевизоров…',
    castNone: 'ТВ не найден — проверьте, что телефон и ТВ в одной Wi-Fi сети и ТВ включён.',
    castNote: 'Субтитры на ТВ не передаются; играет только сам канал.',
    castStop: 'Остановить',
    castPlaying: 'Играет на ТВ: ',
    castFail: 'Не удалось — ТВ не ответил. Попробуйте ещё раз.',
    continueTitle: 'Продолжить просмотр',
    audioOnly: 'Только звук',
    pipLabel: 'Картинка в картинке',
    sleepLabel: 'Таймер сна',
    sleepOff: 'Выкл',
    sleepDone: 'Таймер сна завершён — воспроизведение остановлено.',
    shareLabel: 'Поделиться',
    linkCopied: 'Ссылка на канал скопирована.',
    recLabel: 'Запись',
    recStop: 'Остановить запись',
    recRecording: 'Идёт запись',
    recSaved: 'Запись сохранена.',
    recSaving: 'Сохранение записи…',
    recSaveFail: 'Не удалось сохранить запись — попробуйте ещё раз.',
    sourceOnline: 'Онлайн',
    sourceLocal: 'Встроенная версия',
    sponsorLabel: 'Спонсор',
    sponsorHouseTitle: 'Здесь место вашего спонсора',
    sponsorHouseText: 'Покажите бренд десяткам тысяч зрителей, напишите нам',
    recFail: 'Запись не удалась — этот браузер или канал не поддерживает запись.',
    recNotSupported: 'Запись не поддерживается в этом браузере.',
    recNoChannel: 'Сначала запустите канал, затем нажмите «Запись».',
    recStoppedNewChannel: 'Запись остановлена: канал сменился — записанная часть скачана.',
    recSegmentMode: 'Запись сегментов (TS)…',
    recSegOffset: 'Запись сегментов может на несколько секунд опережать то, что вы видите',
    subtitleLabel: 'Живые субтитры',
    subtitleNoChannel: 'Сначала запустите канал, затем нажмите «Живые субтитры».',
    subtitleUnsupported: 'Живые субтитры не поддерживаются в этом браузере.',
    subtitleNoAudio: 'Звук этого канала недоступен для субтитров — попробуйте другой канал.',
    subtitleIosUnsupported: 'Живые субтитры не поддерживаются на этом iPhone — попробуйте Android или компьютер.',
    subtitleLoadFail: 'Не удалось загрузить модель субтитров — проверьте соединение и нажмите ещё раз.',
    subtitleLoadFailGeneric: 'Не удалось загрузить модель субтитров — попробуйте ещё раз.',
    subtitleFail: 'Живые субтитры остановлены — нажмите ещё раз, чтобы начать заново.',
    subStageLoading: 'Загрузка модели субтитров…',
    subStageAudio: 'Получение звука…',
    subStageProcessing: 'Обработка субтитров…',
    subStageEmpty: 'Звук получен, но текста пока нет; продолжаю…',
    subStageError: 'Ошибка: ',
    subStageRetry: 'Не удалось получить звук; повторяю… ',
    subtitleSettings: 'Настройки субтитров',
    subLangLabel: 'Язык канала',
    subLangAuto: 'Авто',
    subOutputLabel: 'Вывод субтитров',
    subOutputSame: 'Как на канале',
    subOutputEn: 'Перевод на английский',
    subSizeLabel: 'Размер субтитров',
    subSizeSmall: 'Мелкий',
    subSizeMedium: 'Средний',
    subSizeLarge: 'Крупный',
    subShowLabel: 'Показ субтитров',
    subShowOnly: 'Только язык субтитров',
    subShowBoth: 'Оба языка',
    subEngineLabel: 'Модель распознавания',
    subEngineWhisper: 'Whisper',
    subEngineTelegram: 'Модель Telegram',
    subTargetLabel: 'Язык субтитров',
    subPreload: 'Скачать модели',
    subPreloadReady: 'Модели готовы ✓',
    subDetecting: 'Определение языка канала…',
    subStorageCached: 'модель загружена из хранилища',
    subStorageSaved: 'модель скачана и сохранена',
    subStorageNotSaved: 'модель не удалось сохранить; в следующий раз скачается снова',
    subDetectFail: 'Не удалось определить язык канала — выберите его вручную в настройках субтитров.',
    vlcLabel: 'Открыть в VLC',
    proxyLabel: 'Воспроизвести через прокси',
    nativeFail: 'Прямое воспроизведение не удалось — попробуйте VLC или другой источник.',
    reportShort: 'Сообщить',
    radioLabel: '📻 Радио',
    epgNow: 'Сейчас',
    epgNext: 'Далее',
    installIosTitle: 'Установка на iPhone',
    installIosStep1: 'Нажмите кнопку «Поделиться» (квадрат со стрелкой вверх)',
    installIosStep2: 'Выберите «На экран „Домой“»',
    installIosStep3: 'Нажмите «Добавить» — значок «Mahvareh Online» появится на главном экране',
    installAndroidHint: 'Чтобы установить, откройте меню браузера и выберите «Установить приложение»',
    installClose: 'Понятно',
    adultTitle: '🔞 Предупреждение 18+',
    adultText: 'Этот канал только для взрослых и содержит контент 18+. Продолжайте, только если вам исполнилось 18 лет.',
    adultYes: 'Мне есть 18, играть',
    adultNo: 'Отмена',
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
const audioBtn = document.getElementById('audioBtn');
const pipBtn = document.getElementById('pipBtn');
const sleepBtn = document.getElementById('sleepBtn');
const shareBtn = document.getElementById('shareBtn');
const recBtn = document.getElementById('recBtn');
const subtitleBtn = document.getElementById('subtitleBtn');
const subSettingsBtn = document.getElementById('subSettingsBtn');
const subSettingsPanel = document.getElementById('subSettings');
const subLangSelect = document.getElementById('subLangSelect');
const subEngineSelect = document.getElementById('subEngineSelect');
const subTargetSelect = document.getElementById('subTargetSelect');
const subPreloadBtn = document.getElementById('subPreloadBtn');
const vlcBtn = document.getElementById('vlcBtn');
const catchupBtn = document.getElementById('catchupBtn');
const catchupRow = document.getElementById('catchupRow');
const castBtn = document.getElementById('castBtn');
const castPanel = document.getElementById('castPanel');
const castTitleEl = document.getElementById('castTitle');
const castListEl = document.getElementById('castList');
const castNoteEl = document.getElementById('castNote');
const castStopBtn = document.getElementById('castStopBtn');
const embedFrame = document.getElementById('embedFrame');
const subtitleOverlay = document.getElementById('subtitleOverlay');
const subtitleTextEl = document.getElementById('subtitleText');
const subtitleProgressEl = document.getElementById('subtitleProgress');
const subtitleProgressBar = document.getElementById('subtitleProgressBar');
const subStatusEl = document.getElementById('subStatus');
const audioOverlay = document.getElementById('audioOverlay');
const audioLogo = document.getElementById('audioLogo');
const audioName = document.getElementById('audioName');
const continueSection = document.getElementById('continueSection');
const continueTitleEl = document.getElementById('continueTitle');
const continueRow = document.getElementById('continueRow');
const npEpgEl = document.getElementById('npEpg');

// Player tool buttons are icon-only (2026-12-14): no visible text
// labels. Names live in aria-label/title; functional values ride
// as tiny .btn-badge pills (sleep countdown, subtitle download %).
// Only the record button keeps a .btn-label, for its live timer
// while recording (empty — and hidden — when idle).
function setBtnLabel(btn, text) {
  if (!btn) return;
  const label = btn.querySelector('.btn-label');
  if (label) label.textContent = text;
}
function setBtnBadge(btn, text) {
  if (!btn) return;
  const badge = btn.querySelector('.btn-badge');
  if (!badge) return;
  badge.textContent = text || '';
  badge.hidden = !text;
}
function setBtnName(btn, text) {
  if (!btn) return;
  btn.setAttribute('aria-label', text);
  btn.setAttribute('title', text);
}

// Fullscreen: the native fullscreen button is dead inside Telegram's
// Android WebView (the WebView never implements the fullscreen API, so
// Chromium greys the button out). This custom button tries real
// fullscreen first (desktop Chrome, iOS webkitEnterFullscreen) and
// falls back to a CSS "pseudo-fullscreen" that fills the viewport,
// plus WebApp.requestFullscreen() to hide Telegram's own chrome, and
// the Telegram Back button to exit (Android system back fires it).
//
// Desktop report 2026-12-31 («fullscreen icon doesn't work on the
// computer»): real fullscreen used to target the <video> alone, so
// the button itself (and the subtitle overlay) stayed OUTSIDE the
// fullscreen element — no visible icon to exit with, no captions.
// Some embedders (Telegram Desktop's WebEngine, WebViews without a
// fullscreen permission handler) also leave the requestFullscreen
// promise pending forever, so the pseudo fallback never engaged and
// the tap did literally nothing. Now: fullscreen targets the player
// box (.video-wrap, button + overlays included), each attempt is
// raced against a timeout, webkit-prefixed APIs are covered, and the
// pseudo fallback lifts the whole .player stacking context above
// the desktop two-column layout's pinned search (z-index 6), which
// otherwise painted over the pseudo-fullscreen video.
let pseudoFs = false;
const playerBox = document.getElementById('playerBox');

function fsElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function syncFsBtn() {
  const active = pseudoFs || !!fsElement();
  fsBtn.classList.toggle('is-fullscreen', active);
  fsBtn.setAttribute('aria-label', active ? S('fsExit') : S('fsEnter'));
}

// One real-fullscreen attempt on `el`. Resolves true only when a
// fullscreen element actually exists afterwards; a rejected, missing
// or never-settling request (embedder without a fullscreen handler)
// resolves false so the caller can fall through to the next target
// or the pseudo fallback instead of hanging on the tap.
async function requestFsOn(el) {
  const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  if (!req) return false;
  try {
    const p = req.call(el);
    if (p && p.then) {
      p.catch(() => { /* handled by the fsElement check below */ });
      await Promise.race([p.catch(() => {}),
        new Promise((r) => setTimeout(r, 900))]);
    }
  } catch (e) { return false; }
  return !!fsElement();
}

// Live captions live in an overlay INSIDE .video-wrap, so any
// fullscreen whose element is the bare <video> (video-only
// requestFullscreen, Android WebView custom view for the media
// element, iOS webkitEnterFullscreen's native player) hides the
// captions entirely (user report 2026-12-31: «subtitles not
// displayed in fullscreen»). While captions are loading/on, the
// ONLY real fullscreen allowed is the player box itself; if the
// engine refuses that, the caller falls back to CSS
// pseudo-fullscreen, which keeps the overlay (and exit button)
// on screen. With captions off, the video-only / iOS-native
// paths stay — true fullscreen is nicer there and nothing is
// lost outside the element.
function subtitlesActiveForFs() {
  try { return subState === 'loading' || subState === 'on'; }
  catch (e) { return false; }
}

async function enterRealFullscreen() {
  // Player box first: keeps the exit button and live-subtitle
  // overlay inside fullscreen. Video alone next (some WebViews only
  // allow media-element fullscreen), then iOS's native player —
  // but never those two while captions are on (see above).
  if (await requestFsOn(videoWrap)) return true;
  if (subtitlesActiveForFs()) return false;
  if (await requestFsOn(video)) return true;
  try {
    if (video.webkitEnterFullscreen) { video.webkitEnterFullscreen(); return true; }
  } catch (e) { /* iOS only */ }
  return false;
}

// Honest hint when we swap a native video fullscreen (which
// cannot show the caption overlay) for the in-app CSS one.
let fsHintTimer = null;
function showFsSubtitleHint() {
  const toast = document.getElementById('qualityToast');
  if (!toast) return;
  toast.textContent = S('fsSubtitleHint');
  toast.hidden = false;
  if (fsHintTimer) clearTimeout(fsHintTimer);
  fsHintTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function enterPseudoFullscreen() {
  pseudoFs = true;
  videoWrap.classList.add('fs-fallback');
  if (playerBox) playerBox.classList.add('fs-on');
  try { if (tg && tg.requestFullscreen) tg.requestFullscreen(); } catch (e) { /* optional */ }
  try { if (tg && tg.BackButton) tg.BackButton.show(); } catch (e) { /* optional */ }
  syncFsBtn();
}

function exitPseudoFullscreen() {
  pseudoFs = false;
  videoWrap.classList.remove('fs-fallback');
  if (playerBox) playerBox.classList.remove('fs-on');
  try { if (tg && tg.exitFullscreen) tg.exitFullscreen(); } catch (e) { /* optional */ }
  try { if (tg && tg.BackButton) tg.BackButton.hide(); } catch (e) { /* optional */ }
  syncFsBtn();
}

async function exitRealFullscreen() {
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  } catch (e) { /* already out */ }
}

async function toggleFullscreen() {
  if (pseudoFs) { exitPseudoFullscreen(); return; }
  if (fsElement()) { await exitRealFullscreen(); syncFsBtn(); return; }
  if (!(await enterRealFullscreen())) enterPseudoFullscreen();
  syncFsBtn();
}

fsBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
function onFsChange() {
  // Native-controls fullscreen on the bare <video> (Safari
  // ignores controlslist=nofullscreen; some WebViews only ever
  // fullscreen the media element) while captions are on: the
  // overlay is outside that element and invisible. Swap it for
  // CSS pseudo-fullscreen so captions stay on screen, and say
  // why. Guarded so our own exit does not re-enter the swap.
  if (fsElement() === video && subtitlesActiveForFs() && !pseudoFs) {
    exitRealFullscreen().then(() => {
      if (!fsElement() && subtitlesActiveForFs()) {
        enterPseudoFullscreen();
        showFsSubtitleHint();
      }
    });
    syncFsBtn();
    return;
  }
  // A slow embedder may grant real fullscreen after the timeout
  // already engaged the pseudo fallback — real wins, drop the CSS.
  // (Only the player box counts: a late video-only grant while
  // captions are on is handled by the swap above.)
  if (fsElement() && pseudoFs) {
    pseudoFs = false;
    videoWrap.classList.remove('fs-fallback');
    if (playerBox) playerBox.classList.remove('fs-on');
  }
  syncFsBtn();
}
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);
// iOS native player (webkitEnterFullscreen, incl. the native
// controls' own fullscreen button): no DOM overlay can render
// inside it. While captions are on, leave it immediately and
// use CSS pseudo-fullscreen instead; if the engine will not
// leave on request, swap as soon as the user exits it.
let fsNativeSwapPending = false;
if (video.addEventListener) {
  video.addEventListener('webkitbeginfullscreen', () => {
    if (!subtitlesActiveForFs() || pseudoFs) return;
    fsNativeSwapPending = true;
    try { if (video.webkitExitFullscreen) video.webkitExitFullscreen(); } catch (e) { /* swap on end */ }
    setTimeout(() => {
      if (fsNativeSwapPending && !video.webkitDisplayingFullscreen
          && subtitlesActiveForFs() && !pseudoFs) {
        fsNativeSwapPending = false;
        enterPseudoFullscreen();
        showFsSubtitleHint();
      }
    }, 400);
  });
  video.addEventListener('webkitendfullscreen', () => {
    if (!fsNativeSwapPending) return;
    fsNativeSwapPending = false;
    if (subtitlesActiveForFs() && !pseudoFs) {
      enterPseudoFullscreen();
      showFsSubtitleHint();
    }
    syncFsBtn();
  });
}
try { if (tg && tg.onEvent) tg.onEvent('backButtonClicked', () => { if (pseudoFs) exitPseudoFullscreen(); }); } catch (e) { /* optional */ }
syncFsBtn();
const langSelect = document.getElementById('langSelect');
const failActionsEl = document.getElementById('failActions');
const altBtn = document.getElementById('altBtn');
const vlcFailBtn = document.getElementById('vlcFailBtn');
const proxyFailBtn = document.getElementById('proxyFailBtn');
const reportFailBtn = document.getElementById('reportFailBtn');

// Native-HLS capability decides the no-CORS filter (same rule as the
// TV app): a browser whose own media stack plays HLS (iOS Safari,
// Android Chrome/WebView, recent desktop Chrome, desktop Safari)
// can attempt no-CORS streams directly — the native player is not
// bound by CORS, only JavaScript reads are. A browser without it
// (Firefox, older desktop Chrome) can only use hls.js, which can
// never read a no-CORS stream, so those rows stay hidden there
// instead of erroring on every tap. Capability, not UA sniffing:
// canPlayType is the browser's own answer.
const NATIVE_HLS_CAPABLE = (() => {
  try { return !!video.canPlayType('application/vnd.apple.mpegurl'); } catch (e) { return false; }
})();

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
// List phases ('loading' | 'ready' | 'error'), tracked separately
// for the feed and for search so renderList can tell "still
// fetching" (skeleton loader) apart from "loaded but empty"
// («چیزی پیدا نشد») and from a load error (status line only).
// feedPhase starts 'loading': the first render happens before
// loadFeed() runs, and it must show the loader, not the empty
// text (Reza's screenshot, 2026-12-12).
let feedPhase = 'loading';
let searchPhase = 'ready';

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
// and — only where the browser has no native HLS — the no-CORS hosts
// removed (hls.js can never read them; a native-HLS browser attempts
// them directly and falls back to the VLC panel on failure, so
// Android now shows them like iOS always did). Favorites are NOT
// filtered here — the server didn't filter them either, and the user
// chose them explicitly.
function visibleRows(rows) {
  return rows.filter((c) => {
    if (c.tier !== 'https') return false;
    if (hiddenSet.has(c.feed + '|' + c.url)) return false;
    if (!NATIVE_HLS_CAPABLE && isNoCorsUrl(c.url)) return false;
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

// Online vs built-in indicator (Android app only): the live-load
// shell injects window.__mahvarehSource ('online' | 'local') and
// fires 'mahvareh-source'; hostname is the fallback (live site vs
// bundled https://localhost). Hidden on plain web/iOS.
function renderSourcePill() {
  const el = document.getElementById('sourcePill');
  if (!el) return;
  const native = typeof window !== 'undefined' && !!window.MahvarehNative;
  if (!native) { el.hidden = true; return; }
  const src = window.__mahvarehSource
    || ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') ? 'local' : 'online');
  el.hidden = false;
  // Tell the Android shell the live UI rendered, so its fallback
  // watchdog stands down even if the page load event is still
  // pending (slow TV subresources — Reza, 2026-12-25).
  if (src !== 'local') {
    try {
      if (typeof window.MahvarehNative.pageReady === 'function') window.MahvarehNative.pageReady();
    } catch (e) { /* older shell without pageReady */ }
  }
  el.textContent = (src === 'local' ? '○ ' : '● ') + S(src === 'local' ? 'sourceLocal' : 'sourceOnline');
  el.classList.toggle('is-local', src === 'local');
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('mahvareh-source', renderSourcePill);
}

function applyLang(l) {
  if (!I18N[l]) l = 'fa';
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = RTL_LANGS.has(l) ? 'rtl' : 'ltr';
  document.title = S('brandTitle');
  document.getElementById('brandTitle').textContent = S('brandTitle');
  document.getElementById('brandSub').textContent = S('brandSub');
  renderSourcePill();
  document.getElementById('idleText').textContent = S('idleText');
  reportBtn.textContent = S('reportBtn');
  altBtn.textContent = S('tryOther');
  if (vlcBtn) setBtnName(vlcBtn, S('vlcLabel'));
  if (vlcFailBtn) { vlcFailBtn.textContent = '▶ ' + S('vlcLabel'); vlcFailBtn.setAttribute('aria-label', S('vlcLabel')); }
  if (proxyFailBtn) { proxyFailBtn.textContent = '▶ ' + S('proxyLabel'); proxyFailBtn.setAttribute('aria-label', S('proxyLabel')); }
  if (reportFailBtn) reportFailBtn.textContent = S('reportShort');
  if (audioBtn) setBtnName(audioBtn, S('audioOnly'));
  if (pipBtn) setBtnName(pipBtn, S('pipLabel'));
  if (favBtn) setBtnName(favBtn, S('favLabel'));
  if (shareBtn) setBtnName(shareBtn, S('shareLabel'));
  if (recBtn) updateRecBtn();
  updateSubtitleBtn();
  renderSubtitleSettings();
  if (continueTitleEl) continueTitleEl.textContent = S('continueTitle');
  updateSleepBtn();
  updateCatchupBtn();
  updateCastBtn();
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
    label: key === 'fas' ? S('fasLabel') : (key === 'radio' ? S('radioLabel') : FEEDS[key].label),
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

// Quality badge (1080p / 720p / SD …) beside the channel name.
// Probed fas heights come from quality.json (merged in data.js via
// setQualityMap); other feeds use the quality marker in the name.
// Unknown quality -> null (no badge, never a guess).
function adultBadge() {
  const b = document.createElement('span');
  b.className = 'adult-badge';
  b.textContent = '18+';
  b.setAttribute('aria-label', '18+');
  return b;
}

// --- Adult (18+) gate (2026-12-31) ---
// First adult playback of a session asks for an 18+ confirmation;
// the answer is remembered for the session only (sessionStorage,
// so closing the app asks again — a shared family phone/TV never
// stays unlocked). Cancel plays nothing.
let adultConfirmed = false;
try { adultConfirmed = sessionStorage.getItem('msat_adult_ok') === '1'; } catch (e) { /* private mode */ }
let adultPending = null;
function showAdultWarning(c, keepTried) {
  adultPending = { c, keepTried };
  const modal = document.getElementById('adultModal');
  if (!modal) { // no dialog in the shell: never play ungated
    adultPending = null;
    return;
  }
  document.getElementById('adultModalTitle').textContent = S('adultTitle');
  document.getElementById('adultModalText').textContent = S('adultText');
  document.getElementById('adultModalYes').textContent = S('adultYes');
  document.getElementById('adultModalNo').textContent = S('adultNo');
  modal.hidden = false;
  const no = document.getElementById('adultModalNo');
  if (no && no.focus) no.focus(); // safe default: Cancel focused
}
function hideAdultWarning() {
  const modal = document.getElementById('adultModal');
  if (modal) modal.hidden = true;
  adultPending = null;
}
function confirmAdult() {
  const pending = adultPending;
  hideAdultWarning();
  adultConfirmed = true;
  try { sessionStorage.setItem('msat_adult_ok', '1'); } catch (e) { /* private mode */ }
  if (pending) play(pending.c, pending.keepTried);
}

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
    const res = await fetch('quality.json');
    if (!res.ok) return;
    setQualityMap(await res.json());
  } catch (e) { /* badges fall back to name markers only */ }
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
    const nameRow = document.createElement('div');
    nameRow.className = 'item-name-row';
    const name = document.createElement('div');
    name.className = 'item-name';
    name.textContent = displayChannelName(c);
    nameRow.appendChild(name);
    const badge = qualityBadge(c);
    if (badge) nameRow.appendChild(badge);
    if (isAdultChannel(c)) nameRow.appendChild(adultBadge());
    const group = document.createElement('div');
    group.className = 'item-group';
    group.textContent = c.group || '';
    body.appendChild(nameRow);
    body.appendChild(group);
    const epg = document.createElement('div');
    epg.className = 'item-epg';
    epg.hidden = true;
    if (c.tvgId) epg.dataset.tvgid = c.tvgId;
    epg.dataset.name = c.name;
    body.appendChild(epg);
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

// Skeleton placeholder rows shown while a feed/search is loading:
// same height and logo shape as a real .item row, so the list does
// not jump when the channels arrive. Purely decorative
// (aria-hidden); the status line carries the loading text.
function appendSkeletonRows() {
  for (let i = 0; i < 6; i++) {
    const li = document.createElement('li');
    li.className = 'skel-row';
    li.setAttribute('aria-hidden', 'true');
    const logo = document.createElement('div');
    logo.className = 'skel skel-logo';
    const body = document.createElement('div');
    body.className = 'skel-body';
    const line1 = document.createElement('div');
    line1.className = 'skel skel-line skel-w60';
    const line2 = document.createElement('div');
    line2.className = 'skel skel-line skel-w35';
    body.appendChild(line1);
    body.appendChild(line2);
    li.appendChild(logo);
    li.appendChild(body);
    listEl.appendChild(li);
  }
}


// --- Sponsor card (2026-12-25, Reza approved prices: trial month
// 30 USDT, 6 months 150, 1 year 300, max 3 rotating) ---
// Data lives in sponsors.json ON THE SITE, so adding/replacing a
// sponsor is a JSON edit — no app update (live-load shell). Shape:
// {"sponsors":[{"id":"acme","name":"...","text":"...",
//   "logo":"https://...","url":"https://...","until":"2027-01-25"}]}
// Empty list -> house card selling the spot. ONE card per list,
// random position 3-8 (never first), never in favorites/search.
let sponsors = [];
let sponsorPick = null; // { sponsor, pos } chosen once per session
const sponsorSeen = new Set();
async function loadSponsors() {
  try {
    const res = await fetch('sponsors.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const today = new Date().toISOString().slice(0, 10);
    sponsors = (Array.isArray(data.sponsors) ? data.sponsors : [])
      .filter((s) => s && s.name && s.url && (!s.until || s.until >= today))
      .slice(0, 3);
  } catch (e) { sponsors = []; }
  sponsorPick = null;
  renderList();
}
function currentSponsor() {
  if (!sponsorPick) {
    const pool = sponsors.length ? sponsors : [null]; // null = house card
    sponsorPick = {
      sponsor: pool[Math.floor(Math.random() * pool.length)],
      pos: 2 + Math.floor(Math.random() * 6), // insert after 2-7 rows -> position 3-8
    };
  }
  return sponsorPick;
}
function sponsorCardEl() {
  const { sponsor } = currentSponsor();
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.className = 'item sponsor-card';
  a.href = sponsor ? sponsor.url : 'https://t.me/ai_ba_reza_tg';
  a.target = '_blank';
  a.rel = 'sponsored noopener';
  const logoEl = sponsor && sponsor.logo ? document.createElement('img') : document.createElement('span');
  if (sponsor && sponsor.logo) {
    logoEl.className = 'item-logo'; logoEl.alt = ''; logoEl.loading = 'lazy';
    logoEl.src = sponsor.logo;
    logoEl.onerror = () => { logoEl.className = 'item-play sponsor-icon'; logoEl.removeAttribute('src'); };
  } else {
    logoEl.className = 'item-play sponsor-icon';
    logoEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>';
  }
  const body = document.createElement('div'); body.className = 'item-body';
  const nameRow = document.createElement('div'); nameRow.className = 'item-name-row';
  const name = document.createElement('div'); name.className = 'item-name';
  name.textContent = sponsor ? sponsor.name : S('sponsorHouseTitle');
  const pill = document.createElement('span'); pill.className = 'sponsor-pill';
  pill.textContent = S('sponsorLabel');
  nameRow.appendChild(name); nameRow.appendChild(pill);
  const text = document.createElement('div'); text.className = 'item-group sponsor-text';
  text.textContent = sponsor ? (sponsor.text || '') : S('sponsorHouseText');
  body.appendChild(nameRow); body.appendChild(text);
  a.appendChild(logoEl); a.appendChild(body);
  const sid = sponsor ? (sponsor.id || sponsor.name) : 'house';
  a.addEventListener('click', () => sendEvent('sponsor_click', sid));
  li.appendChild(a);
  // Impression: once per sponsor per session, when actually seen.
  if (!sponsorSeen.has(sid) && typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((en) => {
      if (en[0].isIntersecting) {
        io.disconnect();
        if (!sponsorSeen.has(sid)) { sponsorSeen.add(sid); sendEvent('sponsor_impression', sid); }
      }
    });
    io.observe(li);
  }
  return li;
}
function insertSponsorCard(rowCount) {
  if (currentFeed === 'fav' || query.trim().length >= 2) return;
  if (rowCount < 3) return;
  const { pos } = currentSponsor();
  const at = Math.min(pos, listEl.children.length);
  listEl.insertBefore(sponsorCardEl(), listEl.children[at] || null);
}

function renderList() {
  renderContinue();
  const rows = filtered();
  const phase = query.trim().length >= 2 ? searchPhase : feedPhase;
  listEl.innerHTML = '';
  // «چیزی پیدا نشد» is only for a finished, genuinely empty list —
  // never while loading (skeleton instead) or after a load error
  // (the status line already explains).
  emptyEl.hidden = rows.length !== 0 || phase !== 'ready';
  listEl.setAttribute('aria-busy', phase === 'loading' ? 'true' : 'false');
  const n = rows.length;
  countEl.textContent = rows.length ? countText(n) : '';
  renderedCount = Math.min(PAGE_SIZE, rows.length);
  hasMore = renderedCount < rows.length;
  if (phase === 'loading' && rows.length === 0) appendSkeletonRows();
  else { appendRows(rows.slice(0, renderedCount)); if (phase === 'ready') insertSponsorCard(renderedCount); }
  fillEpgLines();
}

function loadMoreRows() {
  const rows = filtered();
  if (renderedCount >= rows.length) { hasMore = false; return; }
  const next = rows.slice(renderedCount, renderedCount + PAGE_SIZE);
  renderedCount += next.length;
  hasMore = renderedCount < rows.length;
  appendRows(next);
  fillEpgLines();
}

let playSeq = 0;
// Generation token for the stream currently being loaded into the
// <video> element. playSeq alone is not enough to attribute media
// events: an error queued by the PREVIOUS channel (or by resetPlayer
// removing its src) can be dispatched after the next channel has
// already installed its handlers, and the property handler has no
// idea which load the event belongs to. That made one dead channel
// poison every later selection with the same failure panel until
// the user tapped the native big-play button (Reza, 2026-12-12).
// Every loadStream() therefore gets its own token; handlers and
// play() rejections only act while their token is still active.
let loadSeq = 0;
let activeLoad = null;
function invalidateActiveLoad() {
  if (activeLoad && activeLoad.onLoadStart && video.removeEventListener) {
    video.removeEventListener('loadstart', activeLoad.onLoadStart);
  }
  loadSeq++;
  activeLoad = null;
  video.onerror = null;
  video.onplaying = null;
}

// Native-playback attempt watchdog (no-CORS channels on Android /
// desktop): success is the 'playing' event (or enough buffered data
// by the deadline); failure is an error event, a play() rejection,
// or NATIVE_ATTEMPT_TIMEOUT_MS with no progress — some native stacks
// hang silently instead of erroring. `let`, not const, so tests can
// shrink the window.
let NATIVE_ATTEMPT_TIMEOUT_MS = 8000;
let nativeAttempt = null; // { timer } of the in-flight attempt
function clearNativeAttempt() {
  if (nativeAttempt) { clearTimeout(nativeAttempt.timer); nativeAttempt = null; }
}

// Full player reset before every channel switch. Just assigning a new
// video.src does NOT reliably recover a <video> element whose previous
// load failed: on iOS (native HLS) the element stays in its error state
// (video.error set, NETWORK_NO_SOURCE) and every later play() rejects
// immediately — so after ONE dead channel, NO channel played until the
// Mini App was closed and reopened. pause + remove src + load() forces
// the element back to NETWORK_EMPTY and clears the error.
function resetPlayer() {
  clearNativeAttempt();
  // Detach the previous load's handlers BEFORE touching the element:
  // pause/remove-src/load can queue an error event, and it must not
  // be delivered to the next channel's handler as if that channel
  // had failed. beginLoad() installs fresh, token-guarded handlers.
  invalidateActiveLoad();
  hideEmbedPlayer();
  try { video.pause(); } catch (e) { /* already paused */ }
  if (hls) { try { hls.destroy(); } catch (e) { /* already dead */ } hls = null; }
  video.removeAttribute('src');
  video.load();
}


// --- Continue watching (history) ---
// Recently played channels in localStorage (same key family as
// favorites; the TV app shares the key). Cap 20, deduped by URL,
// newest first. Rendered as a horizontal row above the controls
// whenever it is non-empty and no search is active.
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
    watchHistory.unshift({ id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url, tvgId: c.tvgId || null, embed: c.embed || null, adult: isAdultChannel(c), ts: Date.now() });
    if (watchHistory.length > HIST_CAP) watchHistory.length = HIST_CAP;
    try { localStorage.setItem(HIST_KEY, JSON.stringify(watchHistory)); } catch (e) { /* storage unavailable */ }
    renderContinue();
  } catch (e) { /* history must never break playback */ }
}

function renderContinue() {
  if (!continueSection || !continueRow) return;
  const searching = query.trim().length >= 2;
  if (!watchHistory.length || searching) { continueSection.hidden = true; return; }
  continueSection.hidden = false;
  continueRow.innerHTML = '';
  watchHistory.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'continue-card';
    if (c.logo) {
      const img = document.createElement('img');
      img.className = 'continue-logo';
      img.alt = '';
      img.loading = 'lazy';
      img.src = c.logo;
      img.onerror = () => { img.replaceWith(playIcon()); };
      b.appendChild(img);
    } else {
      b.appendChild(playIcon());
    }
    const n = document.createElement('span');
    n.className = 'continue-name';
    n.textContent = displayChannelName(c);
    b.appendChild(n);
    const badge = qualityBadge(c);
    if (badge) b.appendChild(badge);
    b.addEventListener('click', () => play(c));
    continueRow.appendChild(b);
  });
}

// --- Wake lock: keep the screen on while playing ---
// Silent no-op where unsupported (older WebViews). Released on
// pause/end; re-acquired when the tab becomes visible again while
// still playing (the browser drops the lock when hidden).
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

// --- Sleep timer ---
// Cycles off -> 15 -> 30 -> 60 -> 90 -> off. The button shows the
// remaining time (mm:ss) while armed; when it fires, playback stops
// and the idle overlay returns.
const SLEEP_STEPS = [0, 15, 30, 60, 90];
let sleepIdx = 0;
let sleepEndsAt = 0;
let sleepTimer = null;
let sleepTicker = null;

function fmtRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return m + ':' + String(sec).padStart(2, '0');
}

function updateSleepBtn() {
  if (!sleepBtn) return;
  if (!sleepEndsAt) {
    setBtnBadge(sleepBtn, '');
    setBtnName(sleepBtn, S('sleepLabel') + ': ' + S('sleepOff'));
    sleepBtn.classList.remove('on');
  } else {
    const left = fmtRemaining(sleepEndsAt - Date.now());
    setBtnBadge(sleepBtn, left);
    setBtnName(sleepBtn, S('sleepLabel') + ': ' + left);
    sleepBtn.classList.add('on');
  }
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
    if (recIsActive()) stopRecording('change');
    // No restore reload: resetPlayer() stops the element next.
    if (subState === 'loading' || subState === 'on') stopSubtitles(false);
    resetPlayer();
    idleOverlay.hidden = false;
    fsBtn.hidden = true;
    setStatus(S('sleepDone'));
  }, mins * 60 * 1000);
  updateSleepBtn();
}
if (sleepBtn) sleepBtn.addEventListener('click', cycleSleep);

// --- Picture in picture ---
// Standard API (Android Chrome/desktop) or iOS Safari's
// webkitSetPresentationMode. The button stays hidden where neither
// exists (e.g. Telegram's Android WebView).
const PIP_SUPPORTED = !!((document.pictureInPictureEnabled && video.requestPictureInPicture)
  || (video.webkitSupportsPresentationMode && typeof video.webkitSetPresentationMode === 'function'));
if (pipBtn) {
  pipBtn.hidden = !PIP_SUPPORTED;
  pipBtn.addEventListener('click', async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (video.requestPictureInPicture) {
        await video.requestPictureInPicture();
      } else if (video.webkitSetPresentationMode) {
        const mode = video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
        video.webkitSetPresentationMode(mode);
      }
    } catch (e) { /* PiP refused (no video track yet, etc.) */ }
  });
}

// --- Share channel link (deep link) ---
// ?ch=<base64url(JSON {f,n,u,l,g,t})> — feed, name, stream URL,
// logo, group, tvg-id. The URL makes the link self-contained (it
// plays even before the feed list loads); the param is cleaned from
// the address bar after handling, like the install param.
function encodeChannelLink(c) {
  const payload = JSON.stringify({ f: c.feed, n: c.name, u: c.url, l: c.logo || '', g: c.group || '', t: c.tvgId || null, e: c.embed || null });
  const b64 = btoa(unescape(encodeURIComponent(payload)));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeChannelLink(param) {
  try {
    let b64 = String(param || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const o = JSON.parse(decodeURIComponent(escape(atob(b64))));
    if (!o || !o.u || !o.n) return null;
    const feed = o.f || 'fas';
    return { id: feed + '|' + o.u, feed, name: o.n, logo: o.l || '', group: o.g || '', url: o.u, tvgId: o.t || null, embed: o.e || null };
  } catch (e) { return null; }
}

async function shareCurrentChannel() {
  if (!currentChannel) return;
  const url = location.origin + location.pathname + '?ch=' + encodeChannelLink(currentChannel);
  try {
    if (navigator.share) {
      await navigator.share({ title: S('brandTitle'), text: currentChannel.name, url });
      return;
    }
    throw new Error('no web share');
  } catch (e) {
    if (e && e.name === 'AbortError') return; // user dismissed the sheet
    try {
      await navigator.clipboard.writeText(url);
      setStatus(S('linkCopied'));
    } catch (e2) {
      setStatus(url);
    }
  }
}
if (shareBtn) shareBtn.addEventListener('click', shareCurrentChannel);

// --- External player (VLC) for no-CORS channels ---
// A native app is not a browser: CORS does not exist there, so VLC
// plays streams hls.js can never read. Offered as a player tool on
// no-CORS channels and in their failure panel. Deep-link formats:
// Android intent (package-pinned, Play Store fallback when VLC is
// not installed), iOS vlc-x-callback, desktop vlc:// handler.
function vlcUrlFor(url, platform) {
  if (platform === 'android') {
    const rest = String(url).replace(/^https?:\/\//i, '');
    return 'intent://' + rest
      + '#Intent;scheme=https;package=org.videolan.vlc;type=video/*'
      + ';S.browser_fallback_url='
      + encodeURIComponent('https://play.google.com/store/apps/details?id=org.videolan.vlc')
      + ';end';
  }
  if (platform === 'ios') {
    return 'vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(url);
  }
  return 'vlc://' + url;
}
function vlcPlatform() {
  const ua = navigator.userAgent || '';
  if (PLATFORM === 'android' || /android/i.test(ua)) return 'android';
  if (PLATFORM === 'ios' || /iPad|iPhone|iPod/.test(ua)
    || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
}
function openInVlc() {
  if (!currentChannel) return;
  // Stop in-app playback first so the two players never overlap.
  try { video.pause(); } catch (e) { /* already paused */ }
  window.location.href = vlcUrlFor(currentChannel.url, vlcPlatform());
}
if (vlcBtn) vlcBtn.addEventListener('click', openInVlc);
if (vlcFailBtn) vlcFailBtn.addEventListener('click', openInVlc);

// --- CORS proxy (last resort, manual only) ---
// When PROXY_BASE is set (proxy Worker deployed), the failure panel
// of a no-CORS channel gains «پخش با پروکسی»: the stream is loaded
// through the Worker, which re-serves it with CORS *, so hls.js
// plays it in-app with full features (quality / recording / live
// subtitles). Never automatic — the Worker's free tier holds only
// ~55 viewing-hours/day across all users. While PROXY_BASE is ''
// this whole section is inert: no button, no behavior change.
let proxyMode = false; // current play() goes through the proxy
let proxyForUrl = ''; // channel URL the user chose proxy for
function proxiedUrl(url) {
  return PROXY_BASE + '/p?u=' + encodeURIComponent(url);
}
function playViaProxy() {
  if (!PROXY_BASE || !currentChannel) return;
  proxyForUrl = currentChannel.url;
  // keepTried: this is the same channel, second attempt — «منبع
  // دیگه» must still not replay streams already tried.
  play(currentChannel, true);
}
if (proxyFailBtn) proxyFailBtn.addEventListener('click', playViaProxy);

// --- Dormant iframe-embed player ---
// If a channel row ever carries an embed URL (the network's official
// player page), play() renders it in an iframe instead of the video
// element. No current channel has one — mechanism + data plumbing
// only (parseM3u embed-url attribute -> row.embed -> favorites /
// history / share snapshots). https only: an http embed would be
// mixed content inside the https page.
function channelEmbedUrl(c) {
  return (c && typeof c.embed === 'string' && /^https:\/\//i.test(c.embed)) ? c.embed : null;
}
function showEmbedPlayer(c) {
  if (!embedFrame) return;
  video.hidden = true;
  videoWrap.classList.add('embed-on');
  embedFrame.src = channelEmbedUrl(c);
  embedFrame.hidden = false;
  idleOverlay.hidden = true;
  fsBtn.hidden = true;
}
function hideEmbedPlayer() {
  if (!embedFrame || embedFrame.hidden) return;
  embedFrame.hidden = true;
  embedFrame.removeAttribute('src');
  videoWrap.classList.remove('embed-on');
  video.hidden = false;
}


// --- Live subtitles (prototype, 2026-12-12) ---
// In-browser Whisper (transformers.js) transcribes the playing
// channel's audio to Persian captions, entirely on the user's
// device. LAZY BY DESIGN: nothing for this feature loads until
// the button is tapped — no worker, no transformers.js CDN
// import, no ~79 MB model download, no Web Audio graph. The
// worker (subtitles-worker.js) is created on first tap; it pulls
// transformers.js from jsDelivr and whisper-base (q8) from
// Hugging Face, both cached by the browser afterwards. Neither
// is in the service-worker precache.
//
// Audio path: createMediaElementSource(video) permanently
// reroutes the element's audio through the AudioContext, so once
// created, source -> destination stays connected FOREVER (that is
// what the user hears). Toggling subtitles off disconnects only
// the capture tap; disconnecting the source itself would mute
// the channel. Re-enabling reconnects the same capture node —
// createMediaElementSource may only be called once per element.
//
// Capture: AudioWorklet where available, ScriptProcessor
// fallback. PCM is mixed to mono, accumulated into ~8 s windows
// (1 s overlap), downsampled to 16 kHz, and sent to the worker.
// While inference is busy only the LATEST window is kept, so a
// slow phone drops stale audio instead of lagging further and
// further behind. Exact-zero PCM for 4 s while the video is
// demonstrably playing means the tap is silent — a no-CORS
// stream (native HLS / direct file) or a channel with no audio
// track — and the user gets an honest message instead of a
// hanging "listening" state.
//
// Apple devices (2026-12-14, after two failed iPhone retests):
// WebKit feeds exact-zero PCM to createMediaElementSource —
// native HLS AND hls.js/ManagedMediaSource both (TV Afghanistan
// 1 and 24 Hour Free Movies, CORS *, still silent; video itself
// kept playing). So on Apple the tap is not used at all: the
// app fetches the channel's own HLS segments directly (lowest
// variant, CORS-known channels only), demuxes the AAC audio out
// of the TS, decodes it with decodeAudioData (ADTS first, MP4
// wrap fallback), and feeds the same Whisper pipeline. The
// <video> element is never touched — no reload, no audio graph,
// no pause/blacken risk. Android/desktop keep the tap path.
// Non-CORS channels get the honest message; segment/decode
// failure does too, overlay only, video untouched.
const SUB_WINDOW_S = 8;
const SUB_OVERLAP_S = 1;
const SUB_TARGET_RATE = 16000;
const SUB_SILENCE_S = 4;
const SUB_RMS_MIN = 0.0015;
const SUB_LOAD_IDLE_MS = 90000;
let subState = 'off'; // 'off' | 'loading' | 'on' | 'error'
let subSession = 0;
let subJobId = 0;
let subBusy = false;
let subPendingAudio = null;
let subAudioCtx = null;
let subSourceNode = null;
let subCaptureNode = null;
let subMuteGain = null;
let subCaptureConnected = false;
let subPcmChunks = [];
let subPcmLength = 0;
let subSilenceSamples = 0;
let subHeardAudio = false;
let subLastVideoTime = null;
let subLastAdvanceAt = 0;
let subCaptionTimer = null;
let subLoadTimer = null;
let subProgressFiles = new Map();
let subProgressPct = 0;
let subForceHls = false; // legacy Apple hls.js force (unused since segment path)
let subSegTimer = null;
let subSegGen = 0; // bumped to cancel the segment loop
let subSegMediaUrl = '';
let subSegInitBytes = null;
let subSegSeen = new Set();
let subSegFailures = 0;
// Playback-sync pacing (2026-12-30, Reza: «صدا و زیرنویس با هم
// نمی خونه حتی با تاخیر»): segment audio comes from the live
// edge, but the player hears it seconds later (Safari native
// HLS sits ~3 segment durations behind), so captions ran
// AHEAD of the heard audio. Decoded PCM is queued and
// released on the playback clock: each chunk is fed
// SUB_SYNC_LEAD_S before the moment the player reaches it,
// giving the ASR time to commit so text lands with speech.
const SUB_SYNC_LEAD_S = 4;
let subSegQueue = []; // {pcm, rate, releaseAt} wall-clock ms
let subSegQueueTimer = null;
let subSegDelaySec = null; // measured player live delay
let subSegQueueLastCt = null;
let subSegQueueLastAt = 0;
let subDecodeCtx = null;
let subStageTimer = null;
let subJobStartedAt = 0;
let subLastStageText = '';

// --- Subtitle v2: engine + target language (2026-12-30) ---
// Reza tested the hidden ?tinytest=1 en->fa build on his iPhone
// («ببین میاد») and ordered: (1) settings choice of ASR engine
// — Whisper vs Telegram model (TinyASR); (2) target language
// from ALL TinyTranslate languages; (3) faster; (4) fix the
// model re-downloading after leaving the app (storage layer
// in tiny-subtitles-worker.js: OPFS + Cache fallback).
// The tinytest flag now only seeds defaults for its users
// (engine Telegram, target Persian); everyone else keeps
// Whisper + their saved output. ?tinytest=0 still clears it.
function tinyFlagDecision(search, stored) {
  const m = /(?:^|[?&])tinytest=([01])(?:&|$)/.exec(String(search || ''));
  if (m) return m[1] === '1' ? 'on-store' : 'off-clear';
  return stored === '1' ? 'on' : 'off';
}
const TINY_TEST = (() => {
  try {
    const decision = tinyFlagDecision(
      (typeof location !== 'undefined' && location.search) || '',
      localStorage.getItem('msat_tinytest'));
    if (decision === 'on-store') localStorage.setItem('msat_tinytest', '1');
    if (decision === 'off-clear') localStorage.removeItem('msat_tinytest');
    return decision === 'on' || decision === 'on-store';
  } catch (e) { return false; }
})();

// All 82 TinyTranslate languages — authoritative list from
// upstream models/models.json (fetched + counted 2026-12-30:
// 83 entries = core + 82 language packs, uniform
// <lang>.ttpack.gz / <lang>_in / <lang>_out naming).
const TT_LANGS = ['en', 'ru', 'zh', 'uk', 'uz', 'es', 'ar', 'fa', 'tr', 'de',
  'fr', 'vi', 'id', 'ko', 'pt', 'it', 'pl', 'he', 'ja', 'sr', 'my', 'ro',
  'nl', 'cs', 'th', 'el', 'sk', 'bg', 'be', 'hu', 'bn', 'km', 'ms', 'hi',
  'kk', 'hr', 'az', 'tg', 'am', 'no', 'sv', 'fi', 'da', 'ky', 'hy', 'ca',
  'bs', 'lt', 'ur', 'mt', 'ka', 'sl', 'mn', 'lv', 'mk', 'af', 'et', 'sq',
  'ku', 'mr', 'ta', 'te', 'ml', 'si', 'tk', 'kn', 'pa', 'gu', 'or', 'as',
  'lo', 'is', 'tt', 'ba', 'yue', 'tl', 'gl', 'so', 'cy', 'jv', 'ps', 'ne'];
// Source languages with a TinyASR pack (HEAD-verified
// 2026-12-30). Pashto has none upstream (ps.tzf.gz = 404), so
// ps always routes through Whisper ASR (+ TinyTranslate).
const TINY_ASR_LANGS = ['fa', 'en', 'ar', 'tr', 'ur'];
const SUB_LANGS = ['auto', 'fa', 'en', 'ar', 'tr', 'ur', 'ps'];
const SUB_LANG_NAMES = { fa: 'فارسی', en: 'English', ar: 'العربية', tr: 'Türkçe', ur: 'اردو', ps: 'پښتو / دری' };
const SUB_SIZES = { small: 14, medium: 17, large: 22 };
const SUB_RTL_LANGS = new Set(['fa', 'ar', 'ur', 'ps', 'he']);
const TINY_MAX_QUEUE = 3; // stale sentences are dropped, never lag
const TINY_MAX_LAG_S = 25; // unacked audio beyond this is skipped
const TINY_FLUSH_MS = 7000; // untranslated tail with no new commit
const SUB_RING_MAX_SAMPLES = 12 * 16000; // detection replay buffer

// Settings migration (pure, unit-tested): v1 {lang, output,
// size} -> v2 {lang, engine, target, targetExplicit, size}.
// Existing users keep Whisper and their output (same ->
// 'same', en -> 'en'); tinytest users with no saved output
// land on Telegram + Persian, exactly what they tested.
// Nobody's engine changes silently.
//
// Target-default rule (2026-12-30, Reza's iPhone: Telegram
// engine + target 'same' in a context without the tinytest
// flag — PWA storage is separate — so CNN captions would
// have stayed English): the Telegram engine exists to
// translate into the user's language, so when it is in use
// and the target is still 'same' WITHOUT an explicit user
// choice, the target defaults to the UI language (fa for
// the Persian UI). An explicit target choice
// (targetExplicit, set by the target select) is never
// overridden. Legacy saved 'same' counts as NOT explicit:
// before this fix it was also the untouched default written
// on any settings save, so it cannot be told apart from a
// deliberate pick; a deliberate 'same' from now on is
// recorded and respected.
function migrateSubSettings(saved, tinyFlag, uiLang) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const out = {
    lang: 'auto', engine: 'whisper', target: 'same',
    targetExplicit: false, size: 'medium', showSource: false,
  };
  // Default: only the subtitle language on screen; the
  // source line is opt-in (Reza, 2026-12-30).
  if (s.showSource === true) out.showSource = true;
  if (SUB_LANGS.includes(s.lang)) out.lang = s.lang;
  if (SUB_SIZES[s.size]) out.size = s.size;
  if (s.engine === 'tiny' || s.engine === 'whisper') out.engine = s.engine;
  else if (tinyFlag) out.engine = 'tiny';
  if (s.target === 'same' || TT_LANGS.includes(s.target)) out.target = s.target;
  else if (s.output === 'en') out.target = 'en';
  else if (s.output === 'same') out.target = 'same';
  else if (tinyFlag) out.target = 'fa';
  // A saved language target was a real choice (or the
  // tinytest seed); 'same' only counts when recorded.
  out.targetExplicit = s.targetExplicit === true || out.target !== 'same';
  if (out.engine === 'tiny' && out.target === 'same'
      && !out.targetExplicit && TT_LANGS.includes(uiLang)) {
    out.target = uiLang;
  }
  return out;
}

// Engine select (pure, unit-tested): switching to the
// Telegram engine applies the same target-default rule;
// switching to Whisper never touches the target.
function applyEngineChoice(settings, engine, uiLang) {
  const out = { ...settings, engine };
  if (engine === 'tiny' && out.target === 'same'
      && !out.targetExplicit && TT_LANGS.includes(uiLang)) {
    out.target = uiLang;
  }
  return out;
}

// Pipeline plan (pure, unit-tested). detectedSrc is the
// tinylid verdict when channel language is 'auto'.
// - target == source (or 'same'): no translation model at all.
// - Whisper + target English: Whisper's own translate task
//   (fast path, no extra download — the pre-v2 behavior).
// - Any other target: TinyTranslate src->tgt, whichever ASR.
// - Telegram engine + ps (or a detected language with no
//   TinyASR pack): Whisper ASR feeds TinyTranslate; plan.note
//   says so in the status line instead of failing.
// - 'auto' + translation/TinyASR needs the source language
//   first: plan.detect (tinylid in the tiny worker). Whisper
//   same/English keeps Whisper's own auto-detect, no lid.
function planSubtitles(settings, detectedSrc) {
  const tgt = settings.target;
  const src = settings.lang !== 'auto' ? settings.lang : (detectedSrc || null);
  const plan = {
    engine: settings.engine, src, target: tgt, detect: false,
    asr: 'whisper', translate: 'none', ttSrc: null, ttTgt: null, note: null,
  };
  if (!src) {
    if (settings.engine === 'whisper' && (tgt === 'same' || tgt === 'en')) {
      plan.translate = tgt === 'en' ? 'whisper-en' : 'none';
      return plan;
    }
    plan.detect = true;
    plan.asr = settings.engine === 'tiny' ? 'tiny' : 'whisper';
    if (tgt !== 'same') { plan.translate = 'tiny'; plan.ttTgt = tgt; }
    return plan;
  }
  if (tgt !== 'same' && tgt !== src) {
    if (settings.engine === 'whisper' && tgt === 'en') {
      plan.translate = 'whisper-en';
    } else {
      plan.translate = 'tiny';
      plan.ttSrc = src;
      plan.ttTgt = tgt;
    }
  }
  if (settings.engine === 'tiny') {
    if (TINY_ASR_LANGS.includes(src)) plan.asr = 'tiny';
    else plan.note = 'asr-whisper'; // ps / detected lang without a pack
  }
  return plan;
}

// Rough first-download size (MB, wire bytes) for the preload
// button and the loading status. Exact bytes are reported by
// the workers during the actual download; cached files
// download 0. phase 'preload' counts only what the preload
// button actually fetches: for an 'auto' (detect) plan that
// is tinylid + TinyTranslate core/target packs — the ASR
// pack and source packs wait for the detected language, so
// the old label (~40 MB for a ~4 MB preload) lied.
function estimatePlanMB(plan, whisperTiny, phase) {
  let mb = 0;
  const preload = phase === 'preload';
  if (plan.asr === 'whisper') mb += whisperTiny ? 40 : 79;
  if (plan.detect) {
    mb += 4.2; // tinylid 3.9 + ASR wasm ~0.3 (gzip wire)
    if (plan.translate === 'tiny') {
      mb += preload
        ? 0.2 + 25.4 + 3.4 + 7.5 // TT wasm+core+target base/out
        : 0.2 + 25.4 + 3.4 + 7 + 3.4 + 7.5; // + source base/in
    }
    if (!preload && plan.asr === 'tiny') mb += 34 + 1.9; // ASR pack + VAD, post-detect
    return Math.round(mb);
  }
  if (plan.asr === 'tiny') mb += 0.3 + 1.9 + 34; // wasm + VAD + ASR pack
  if (plan.translate === 'tiny') mb += 0.2 + 25.4 + 3.4 + 7 + 3.4 + 7.5;
  return Math.round(mb);
}

function subLangName(code) {
  if (SUB_LANG_NAMES[code]) return SUB_LANG_NAMES[code];
  try {
    const name = new Intl.DisplayNames([lang], { type: 'language' }).of(code);
    if (name && name !== code) return name;
  } catch (e) { /* fallback below */ }
  return code;
}

let subPlan = null;
let subDetectedSrc = null;
let subDetecting = false;
let subWhisperWorker = null;
let subWhisperReady = false;
let subTinyWorker = null;
let subTinyReady = false;
let subTinyConfigKey = null;
let subPendingReady = new Set();
let subPreloading = false;
let subAudioPathOn = false;
let subRingChunks = [];
let subRingSamples = 0;
let subStorageNote = '';

let tinySrcEl = null;
let tinyPendingText = ''; // committed source not yet translated
let tinyPartialText = '';
let tinyQueue = [];
let tinyTranslating = false;
let tinyTranslateSeq = 0;
let tinyCurrentSrc = '';
let tinyLastMain = ''; // translated caption (or committed, no-translate)
let tinyFlushTimer = null;
let tinyPcmChunks = [];
let tinyPcmLength = 0;
let tinySentSec = 0;
let tinyAckSec = 0;
let tinyLastAckAt = 0;
let tinyDroppedSec = 0;
let tinyLastRenderAt = 0;
// Line pager (Reza, 2026-12-30): rolling word-by-word text
// made him lose the words. A complete line appears whole,
// stays for its reading time, then the next complete line
// replaces it. No reflow, no partials once lines flow.
let tinyPagerWords = [];
let tinyPagerCurrent = '';
let tinyPagerShownAt = 0;
let tinyPagerPendingSince = 0;
let tinyPagerTimer = null;
let tinyPagerStarted = false;
// No-translate stream feeding: TinyASR text lives in the
// partial (open utterance) and committed deltas are rare,
// so a pager fed only by commits never starts (Reza's
// iPhone, 2026-12-30: still rolling). Feed it from
// committed words plus the stable partial prefix (all but
// the last 3 words, which may still revise).
let tinyCommittedWords = [];
let tinyStreamConsumed = 0;

function streamNewWords(committedWords, partialText, consumed) {
  const partialWords = String(partialText || '').trim().split(/\s+/).filter(Boolean);
  const stable = partialWords.slice(0, Math.max(0, partialWords.length - 3));
  const stream = committedWords.concat(stable);
  const from = Math.min(consumed, stream.length);
  return [stream.slice(from), stream.length];
}

function tinyFeedPagerFromStream() {
  if (!subPlan || subPlan.translate === 'tiny') return;
  const [fresh, total] = streamNewWords(
    tinyCommittedWords, tinyPartialText, tinyStreamConsumed);
  tinyStreamConsumed = total;
  if (fresh.length) tinyPagerPush(fresh.join(' '));
  if (tinyCommittedWords.length > 500
      && tinyStreamConsumed <= tinyCommittedWords.length) {
    const drop = Math.min(300, Math.max(0, tinyStreamConsumed - 50));
    if (drop > 0) {
      tinyCommittedWords.splice(0, drop);
      tinyStreamConsumed -= drop;
    }
  }
}

function captionLineLimit() {
  return Math.max(28, Math.min(90, Math.floor(captionMaxChars() / 2)));
}

function takeCaptionLine(words, limit) {
  const line = [];
  let len = 0;
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    const next = len ? len + 1 + w.length : w.length;
    if (line.length && next > limit) break;
    line.push(w);
    len = next;
    i += 1;
    if (len >= 20 && /[.!?…؟۔]["'”’)]*$/.test(w)) break;
  }
  return [line.join(' '), words.slice(i)];
}

function captionReadMs(len, backlogLines) {
  const base = Math.max(1800, Math.min(3600, 1400 + len * 40));
  return backlogLines > 2 ? Math.round(base / 2) : base;
}

function tinyPagerReset() {
  tinyCommittedWords = [];
  tinyStreamConsumed = 0;
  tinyPagerWords = [];
  tinyPagerCurrent = '';
  tinyPagerShownAt = 0;
  tinyPagerPendingSince = 0;
  tinyPagerStarted = false;
  if (tinyPagerTimer) { clearInterval(tinyPagerTimer); tinyPagerTimer = null; }
}

function tinyPagerPush(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return;
  if (!tinyPagerWords.length) tinyPagerPendingSince = Date.now();
  tinyPagerWords.push(...words);
  if (!tinyPagerTimer) {
    tinyPagerTimer = setInterval(tinyPagerPump, 200);
  }
  tinyPagerPump();
}

function tinyPagerPump() {
  if (subState !== 'on' || !subPlan) return;
  const now = Date.now();
  const limit = captionLineLimit();
  // Backlog guard: drop oldest pending lines so captions
  // stay near the speech instead of drifting minutes behind.
  let pendingChars = tinyPagerWords.join(' ').length;
  while (pendingChars > limit * 5 && tinyPagerWords.length) {
    const [, rest] = takeCaptionLine(tinyPagerWords, limit);
    if (rest.length === tinyPagerWords.length) break;
    tinyPagerWords = rest;
    pendingChars = tinyPagerWords.join(' ').length;
  }
  const backlogLines = Math.ceil(pendingChars / limit);
  const canTake = tinyPagerWords.length && (
    pendingChars >= limit
    || /[.!?…؟۔]/.test(tinyPagerWords.join(' '))
    || now - tinyPagerPendingSince > 1500);
  if (!tinyPagerCurrent && canTake) {
    const [line, rest] = takeCaptionLine(tinyPagerWords, limit);
    tinyPagerWords = rest;
    tinyPagerCurrent = line;
    tinyPagerShownAt = now;
    tinyPagerStarted = true;
    if (tinyPagerWords.length) tinyPagerPendingSince = now;
    tinyRenderCaption(true);
    return;
  }
  if (tinyPagerCurrent && canTake
      && now - tinyPagerShownAt >= captionReadMs(tinyPagerCurrent.length, backlogLines)) {
    const [line, rest] = takeCaptionLine(tinyPagerWords, limit);
    tinyPagerWords = rest;
    tinyPagerCurrent = line;
    tinyPagerShownAt = now;
    if (tinyPagerWords.length) tinyPagerPendingSince = now;
    tinyRenderCaption(true);
  }
}

// Split committed text into sentence-final pieces. A sentence
// ends at . ! ? … ؟ ۔ । followed by space/end (abbreviations
// like "U.S." may split early — acceptable). A rest longer
// than 220 chars is cut at the last space so a run-on
// sentence cannot stall captions forever.
function tinySplitSentences(text) {
  const sentences = [];
  let rest = String(text || '');
  const re = /^\s*([^.!?…؟۔।]+[.!?…؟۔।]+["'”’)]*)(?=\s|$)\s*/;
  let m;
  while ((m = re.exec(rest))) {
    if (m[1].trim()) sentences.push(m[1].trim());
    rest = rest.slice(m[0].length);
    if (!rest) break;
  }
  rest = rest.trim();
  while (rest.length > 220) {
    let cut = rest.lastIndexOf(' ', 220);
    if (cut < 80) cut = 220;
    sentences.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return { sentences, rest };
}

// Bounded FIFO: when translation falls behind speech, the oldest
// queued sentence is dropped so captions stay near-live.
function tinyEnqueue(queue, sentence, max) {
  const clean = String(sentence || '').trim();
  if (!clean) return queue;
  queue.push(clean);
  while (queue.length > (max || TINY_MAX_QUEUE)) queue.shift();
  return queue;
}

function tinyShouldDropAudio(sentSec, ackSec) {
  return sentSec - ackSec > TINY_MAX_LAG_S;
}

function planLabel() {
  if (!subPlan) return '';
  const engine = subPlan.asr === 'tiny' || subPlan.engine === 'tiny'
    ? S('subEngineTelegram') : S('subEngineWhisper');
  const src = subPlan.src || subSettings.lang;
  const tgt = subPlan.target === 'same' ? src : subPlan.target;
  return engine + ' · ' + src + '→' + tgt
    + (subPlan.note === 'asr-whisper' ? ' (ASR: Whisper)' : '');
}

function tinyEnsureSrcEl() {
  if (tinySrcEl || !subtitleOverlay || !subtitleTextEl
      || typeof document === 'undefined' || !document.createElement) return tinySrcEl;
  tinySrcEl = document.createElement('span');
  tinySrcEl.className = 'subtitle-text';
  tinySrcEl.style.fontSize = '13px';
  tinySrcEl.style.fontWeight = '400';
  tinySrcEl.style.opacity = '0.88';
  if (typeof subtitleOverlay.insertBefore === 'function') {
    subtitleOverlay.insertBefore(tinySrcEl, subtitleTextEl);
  } else if (typeof subtitleOverlay.appendChild === 'function') {
    subtitleOverlay.appendChild(tinySrcEl);
  }
  return tinySrcEl;
}

// Main caption = translated text (or committed source when no
// translation); the source sentence rides smaller above it
// while translating. Partial updates are throttled to ~7/s so
// streaming ASR cannot thrash the DOM on a phone; committed /
// translated text renders immediately (force).
function tinyRenderCaption(force) {
  if (subState !== 'on' || !subPlan) return;
  const now = Date.now();
  if (!force && now - tinyLastRenderAt < 150) return;
  tinyLastRenderAt = now;
  const translating = subPlan.translate === 'tiny';
  // Source line is sentence-level only; partials made both
  // lines reflow word by word (Reza, 2026-12-30).
  const srcText = translating ? tinyCurrentSrc : '';
  // Main line comes from the pager: one complete line at a
  // time. Before the first line lands, show the partial so
  // the user sees captions are alive; after that, partials
  // never touch the screen.
  const main = tinyPagerCurrent
    || (tinyPagerStarted ? ''
      : (translating ? '' : captionTail(tinyPartialText, captionLineLimit())));
  if (!main && !srcText) return;
  const mainLang = subPlan.target === 'same' ? (subPlan.src || '') : subPlan.target;
  if (subtitleOverlay) {
    subtitleOverlay.dir = SUB_RTL_LANGS.has(mainLang) ? 'rtl' : 'ltr';
    subtitleOverlay.lang = mainLang || lang;
  }
  const srcEl = tinyEnsureSrcEl();
  if (srcEl) {
    const show = translating && !!srcText && subSettings.showSource === true;
    srcEl.textContent = show ? srcText : '';
    srcEl.hidden = !show;
    if (show) {
      srcEl.dir = SUB_RTL_LANGS.has(subPlan.src || '') ? 'rtl' : 'ltr';
      srcEl.lang = subPlan.src || '';
    }
  }
  if (main) {
    setSubtitleOverlay(main);
  } else if (subtitleOverlay && subtitleTextEl) {
    subtitleOverlay.hidden = false;
    subtitleTextEl.textContent = '';
  }
}

function tinyClearState() {
  tinyPendingText = '';
  tinyPartialText = '';
  tinyQueue = [];
  tinyTranslating = false;
  tinyCurrentSrc = '';
  tinyLastMain = '';
  tinyPcmChunks = [];
  tinyPcmLength = 0;
  tinySentSec = 0;
  tinyAckSec = 0;
  tinyDroppedSec = 0;
  if (tinyFlushTimer) { clearTimeout(tinyFlushTimer); tinyFlushTimer = null; }
  tinyPagerReset();
  if (tinySrcEl) { tinySrcEl.textContent = ''; tinySrcEl.hidden = true; }
}

function tinyDispatchTranslation() {
  if (!subPlan || subPlan.translate !== 'tiny' || tinyTranslating
      || !tinyQueue.length || !subTinyWorker) return;
  const sentence = tinyQueue.shift();
  tinyTranslating = true;
  tinyCurrentSrc = sentence;
  const id = ++tinyTranslateSeq;
  setSubStatus(S('subStageProcessing') + ' · ' + planLabel());
  tinyRenderCaption(true);
  try {
    subTinyWorker.postMessage({ type: 'translate', id, text: sentence });
  } catch (e) {
    tinyTranslating = false;
    failSubtitles('subtitleFail', true, true, e && e.message);
  }
}

function tinyArmFlushTimer(session) {
  if (tinyFlushTimer) clearTimeout(tinyFlushTimer);
  tinyFlushTimer = setTimeout(() => {
    tinyFlushTimer = null;
    if (session !== subSession || subState !== 'on') return;
    // No sentence-final punctuation for a while: translate the
    // committed tail as-is instead of holding captions hostage.
    if (tinyPendingText.trim().length >= 12) {
      tinyEnqueue(tinyQueue, tinyPendingText, TINY_MAX_QUEUE);
      tinyPendingText = '';
      tinyDispatchTranslation();
    }
  }, TINY_FLUSH_MS);
}

// Committed source text from either ASR (TinyASR stream or a
// Whisper window): queue sentences for translation, or show
// directly when no translation is needed.
function tinyHandleCommitted(delta, session) {
  if (!subPlan) return;
  if (subPlan.translate !== 'tiny') {
    const text = String(delta || '').trim();
    if (!text) return;
    tinyLastMain = text;
    tinyCommittedWords.push(...text.split(/\s+/).filter(Boolean));
    tinyFeedPagerFromStream();
    return;
  }
  tinyPendingText += (tinyPendingText && !/^\s/.test(delta)
    && !/^[.!?…,;:؟۔]/.test(delta) ? ' ' : '') + delta;
  const split = tinySplitSentences(tinyPendingText);
  tinyPendingText = split.rest;
  for (const sentence of split.sentences) {
    tinyEnqueue(tinyQueue, sentence, TINY_MAX_QUEUE);
  }
  if (split.sentences.length) tinyDispatchTranslation();
  tinyArmFlushTimer(session);
}

function handleTinyAsr(msg, session) {
  if (session !== subSession || subState !== 'on') return;
  if (typeof msg.ackSec === 'number' && msg.ackSec >= tinyAckSec) {
    if (msg.ackSec > tinyAckSec) tinyLastAckAt = Date.now();
    tinyAckSec = msg.ackSec;
  }
  if (msg.reset) {
    tinyPendingText = '';
    tinyPartialText = '';
    tinyQueue = [];
    tinyCurrentSrc = '';
    tinyLastMain = '';
    tinyPagerReset();
    tinySentSec = 0;
    tinyAckSec = 0;
    return;
  }
  // Partial snapshot first: it already reflects this
  // message's commits, so the stream feed must not count
  // the old partial on top of the new committed words.
  if (typeof msg.partial === 'string') tinyPartialText = msg.partial;
  if (msg.committed) tinyHandleCommitted(String(msg.committed), session);
  if (typeof msg.partial === 'string') {
    tinyFeedPagerFromStream();
    if (!tinyTranslating) {
      const lag = Math.max(0, Math.round(tinySentSec - tinyAckSec));
      setSubStatus(S('subStageAudio') + ' · ' + planLabel()
        + (lag > 3 ? ' (lag ' + num(lag) + 's)'
          : (subSegDelaySec ? ' (sync ' + num(Math.round(subSegDelaySec)) + 's)' : '')));
    }
    tinyRenderCaption(false);
  }
}

function handleTinyTranslation(msg, session, isPartial) {
  if (session !== subSession || subState !== 'on') return;
  if (msg.id !== tinyTranslateSeq) return; // stale sentence
  if (msg.text) {
    tinyLastMain = String(msg.text);
    // Only the finished sentence reaches the screen, as
    // complete lines; partial translations reflowed the
    // text word by word (Reza, 2026-12-30).
    if (!isPartial) tinyPagerPush(tinyLastMain);
    else tinyRenderCaption(false);
  }
  if (isPartial) return;
  tinyTranslating = false;
  if (typeof msg.ms === 'number') {
    setSubStatus(S('subStageAudio') + ' · ' + planLabel() + ' · '
      + num(msg.ms) + 'ms');
  }
  tinyDispatchTranslation();
}

function handleTinyTranslationError(msg, session) {
  if (session !== subSession || subState !== 'on') return;
  if (msg.id !== tinyTranslateSeq) return;
  tinyTranslating = false;
  // One failed sentence must not kill captions; say so, move on.
  setSubStatus(S('subStageError') + 'translate: '
    + String(msg.message || 'failed').slice(0, 120), true);
  tinyDispatchTranslation();
}

// Streaming audio for the tiny worker: accumulate ~0.5 s, send
// 16 kHz PCM immediately (no Whisper windows/overlap; chunk
// size bench 2026-12-30: 0.25-2 s all ~same throughput, 0.5 s
// keeps latency low). While detecting the channel language,
// audio goes to tinylid AND a 12 s ring buffer that is
// replayed into the ASR session once it loads, so the first
// sentences are not lost. If the worker falls more than
// TINY_MAX_LAG_S behind (slow phone), incoming audio is
// skipped until it catches up. A worker that stops acking
// entirely for 60 s is declared hung, with reason.
function tinyHandlePcm(chunk, rate) {
  if (!subTinyWorker) return;
  if (subState !== 'on' && !subDetecting) return;
  tinyPcmChunks.push(chunk);
  tinyPcmLength += chunk.length;
  if (tinyPcmLength < rate / 2) return;
  const joined = new Float32Array(tinyPcmLength);
  let offset = 0;
  for (const c of tinyPcmChunks) { joined.set(c, offset); offset += c.length; }
  tinyPcmChunks = [];
  tinyPcmLength = 0;
  const audio = subtitleDownsample(joined, rate, false);
  const durSec = audio.length / SUB_TARGET_RATE;
  if (subDetecting) {
    subRingChunks.push(audio.slice());
    subRingSamples += audio.length;
    while (subRingSamples > SUB_RING_MAX_SAMPLES && subRingChunks.length > 1) {
      subRingSamples -= subRingChunks.shift().length;
    }
    try {
      subTinyWorker.postMessage({ type: 'audio', x: audio }, [audio.buffer]);
    } catch (e) {
      failSubtitles('subtitleFail', true, true, e && e.message);
    }
    return;
  }
  if (!subTinyReady) return;
  if (tinyShouldDropAudio(tinySentSec, tinyAckSec)) {
    tinyDroppedSec += durSec;
    if (tinyLastAckAt && Date.now() - tinyLastAckAt > 60000) {
      failSubtitles('subtitleFail', true, true,
        'tiny worker hung (no ack for 60s, lag '
        + Math.round(tinySentSec - tinyAckSec) + 's)');
      return;
    }
    setSubStatus(S('subStageProcessing') + ' · lag '
      + num(Math.round(tinySentSec - tinyAckSec)) + 's, skipping audio…', true);
    return;
  }
  try {
    subTinyWorker.postMessage({ type: 'audio', x: audio }, [audio.buffer]);
    tinySentSec += durSec;
  } catch (e) {
    failSubtitles('subtitleFail', true, true, e && e.message);
  }
}

function replayRingBuffer() {
  if (!subRingChunks.length || !subTinyWorker || !subPlan || subPlan.asr !== 'tiny') {
    subRingChunks = [];
    subRingSamples = 0;
    return;
  }
  for (const audio of subRingChunks) {
    try {
      subTinyWorker.postMessage({ type: 'audio', x: audio }, [audio.buffer]);
      tinySentSec += audio.length / SUB_TARGET_RATE;
    } catch (e) { break; }
  }
  subRingChunks = [];
  subRingSamples = 0;
}

// Visible stage line under the player (2026-12-24 round 2):
// model download / receiving audio / processing / error+reason,
// so a screenshot pinpoints where captions stall. No silent fail.
function setSubStatus(text, isError) {
  if (!subStatusEl) return;
  if (!text) { subStatusEl.hidden = true; subStatusEl.textContent = ''; subLastStageText = ''; return; }
  if (text === subLastStageText && !subStatusEl.hidden) return;
  subLastStageText = text;
  subStatusEl.hidden = false;
  subStatusEl.textContent = text;
  subStatusEl.classList.toggle('error', !!isError);
}
function clearSubStageTimer() { if (subStageTimer) { clearInterval(subStageTimer); subStageTimer = null; } }
// Whisper-base q8 WASM inference can take minutes (or OOM-hang
// silently) on old Android phones (Reza's Nokia, 2026-12-24:
// model downloaded, no caption, no error). Android / low-end
// devices get whisper-tiny (~3x faster, weaker Persian but it
// actually returns); iPhone/desktop keep base quality.
function subtitleModelId() {
  try {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'onnx-community/whisper-tiny';
    if (navigator.deviceMemory && navigator.deviceMemory <= 2) return 'onnx-community/whisper-tiny';
    if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 && !preferNativeHls()) return 'onnx-community/whisper-tiny';
  } catch (e) { /* default below */ }
  return 'onnx-community/whisper-base';
}
function subtitleWindowS() { return subtitleModelId().endsWith('tiny') ? 6 : SUB_WINDOW_S; }

// Subtitle settings (2026-12-14 gear; v2 2026-12-30): channel
// language (auto-detect default), ASR engine (Whisper /
// Telegram model), target caption language (same as channel,
// or any of the 82 TinyTranslate languages), caption size.
// Persisted under the v1 key; migrateSubSettings upgrades the
// shape without changing existing users' engine/output. The
// legacy `output` field is still written for downgrade compat.
const SUB_SETTINGS_KEY = 'msat_sub_settings_v1';
let subSettings = { lang: 'auto', engine: 'whisper', target: 'same', targetExplicit: false, size: 'medium', showSource: false };
try {
  subSettings = migrateSubSettings(
    JSON.parse(localStorage.getItem(SUB_SETTINGS_KEY) || '{}'), TINY_TEST,
    typeof detectLang === 'function' ? detectLang() : lang);
} catch (e) { /* defaults */ }

function saveSubtitleSettings() {
  try {
    localStorage.setItem(SUB_SETTINGS_KEY, JSON.stringify({
      ...subSettings,
      output: subSettings.target === 'en' ? 'en' : 'same',
    }));
  } catch (e) { /* in-memory */ }
}

function applySubtitleSettings() {
  if (subtitleTextEl) subtitleTextEl.style.fontSize = SUB_SIZES[subSettings.size] + 'px';
  if (subtitleOverlay && subState !== 'on') {
    const mainLang = subSettings.target === 'same'
      ? subSettings.lang : subSettings.target;
    subtitleOverlay.dir = SUB_RTL_LANGS.has(mainLang) ? 'rtl' : 'ltr';
  }
}

function renderSubtitleSettings() {
  if (subSettingsBtn) setBtnName(subSettingsBtn, S('subtitleSettings'));
  if (!subSettingsPanel) return;
  const labels = ['subEngineLabel', 'subLangLabel', 'subTargetLabel', 'subSizeLabel', 'subShowLabel'];
  for (const id of labels) {
    const key = id;
    const el = document.getElementById(id);
    if (el) el.textContent = S(key);
  }
  if (subEngineSelect) {
    subEngineSelect.innerHTML = '';
    [['whisper', S('subEngineWhisper')], ['tiny', S('subEngineTelegram')]]
      .forEach(([value, text]) => {
        const opt = document.createElement('option');
        opt.value = value;
        opt.textContent = text;
        subEngineSelect.appendChild(opt);
      });
    subEngineSelect.value = subSettings.engine;
  }
  if (subLangSelect) {
    subLangSelect.innerHTML = '';
    SUB_LANGS.forEach((code) => {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = code === 'auto' ? S('subLangAuto') : SUB_LANG_NAMES[code];
      subLangSelect.appendChild(opt);
    });
    subLangSelect.value = subSettings.lang;
  }
  if (subTargetSelect) {
    subTargetSelect.innerHTML = '';
    const same = document.createElement('option');
    same.value = 'same';
    same.textContent = S('subOutputSame');
    subTargetSelect.appendChild(same);
    // Common targets pinned first, the rest sorted by their
    // name in the UI language (Intl.DisplayNames, code
    // fallback). Native select: usable on mobile + TV D-pad.
    const pinned = ['fa', 'en', 'ar', 'tr', 'ur', 'ps'];
    const rest = TT_LANGS.filter((c) => !pinned.includes(c))
      .sort((a, b) => subLangName(a).localeCompare(subLangName(b), lang));
    for (const code of [...pinned, ...rest]) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = subLangName(code);
      subTargetSelect.appendChild(opt);
    }
    subTargetSelect.value = subSettings.target;
  }
  subSettingsPanel.querySelectorAll('[data-sub-size]').forEach((btn) => {
    btn.textContent = S('subSize' + btn.dataset.subSize[0].toUpperCase() + btn.dataset.subSize.slice(1));
    btn.classList.toggle('on', btn.dataset.subSize === subSettings.size);
    btn.setAttribute('aria-pressed', btn.dataset.subSize === subSettings.size ? 'true' : 'false');
  });
  subSettingsPanel.querySelectorAll('[data-sub-show]').forEach((btn) => {
    const both = btn.dataset.subShow === 'both';
    btn.textContent = S(both ? 'subShowBoth' : 'subShowOnly');
    btn.classList.toggle('on', both === (subSettings.showSource === true));
    btn.setAttribute('aria-pressed', both === (subSettings.showSource === true) ? 'true' : 'false');
  });
  if (subPreloadBtn) {
    const plan = planSubtitles(subSettings, subDetectedSrc);
    const ready = planWorkersReady(plan);
    subPreloadBtn.disabled = subPreloading || subState === 'loading';
    subPreloadBtn.textContent = ready
      ? S('subPreloadReady')
      : S('subPreload') + ' (~' + num(estimatePlanMB(plan, subtitleModelId().endsWith('tiny'), 'preload'))
        + ' MB)';
  }
  applySubtitleSettings();
}

// Are the workers this plan needs already loaded (same
// session)? Drives the preload button + instant restart.
function planWorkersReady(plan) {
  if (plan.detect) return false;
  if (plan.asr === 'whisper' && !subWhisperReady) return false;
  const needsTiny = plan.asr === 'tiny' || plan.translate === 'tiny';
  if (needsTiny && (!subTinyReady || subTinyConfigKey !== tinyConfigKey(plan))) return false;
  return true;
}

function tinyConfigKey(plan) {
  return [plan.asr, plan.src || '', plan.translate === 'tiny'
    ? plan.ttSrc + '>' + plan.ttTgt : ''].join('|');
}

function subtitleSupported() {
  const AC = window.AudioContext || window.webkitAudioContext;
  return !!(subtitleBtn && typeof Worker !== 'undefined' && AC);
}

function updateSubtitleBtn() {
  if (!subtitleBtn) return;
  const active = subState === 'loading' || subState === 'on';
  setBtnBadge(subtitleBtn, subState === 'loading'
    ? num(subProgressPct) + (RTL_LANGS.has(lang) ? '٪' : '%')
    : '');
  setBtnName(subtitleBtn, S('subtitleLabel'));
  subtitleBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  subtitleBtn.classList.toggle('on', active);
}

// Rolling captions accumulate past two lines, and the CSS
// line-clamp clips the END — the newest words (Reza,
// 2026-12-30: two synced lines show, the continuation does
// not). Tail-anchor the text instead: show only the last
// ~two lines' worth, cut at a word boundary.
function captionTail(text, maxChars) {
  const t = String(text || '');
  if (!maxChars || t.length <= maxChars) return t;
  let cut = t.slice(t.length - maxChars);
  const sp = cut.indexOf(' ');
  if (sp > 0 && sp < 24) cut = cut.slice(sp + 1);
  return '… ' + cut.trim();
}

function captionMaxChars() {
  try {
    const width = (subtitleOverlay && subtitleOverlay.clientWidth) || 360;
    const fontPx = parseFloat(subtitleTextEl && subtitleTextEl.style.fontSize) || 17;
    const perLine = Math.floor((width - 24) / (fontPx * 0.5));
    return Math.max(56, Math.min(180, perLine * 2));
  } catch (e) { return 84; }
}

function setSubtitleOverlay(text, pct) {
  if (!subtitleOverlay || !subtitleTextEl) return;
  if (text == null) {
    subtitleOverlay.hidden = true;
    subtitleTextEl.textContent = '';
    if (subtitleProgressEl) subtitleProgressEl.hidden = true;
    return;
  }
  subtitleOverlay.hidden = false;
  subtitleTextEl.textContent = captionTail(text, captionMaxChars());
  if (subtitleProgressEl && subtitleProgressBar) {
    if (typeof pct === 'number') {
      subtitleProgressEl.hidden = false;
      subtitleProgressBar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    } else {
      subtitleProgressEl.hidden = true;
    }
  }
}

function clearSubtitleTimers() {
  if (subCaptionTimer) { clearTimeout(subCaptionTimer); subCaptionTimer = null; }
  if (subLoadTimer) { clearTimeout(subLoadTimer); subLoadTimer = null; }
}

function resetSubtitleBuffer() {
  subPcmChunks = [];
  subPcmLength = 0;
  subPendingAudio = null;
}

// CORS-known = not a known no-CORS host (or proxied, which
// re-serves with CORS *). Only those channels can be read by
// hls.js / the audio tap at all.
function subtitleCorsKnown() {
  return !!currentChannel && (!isNoCorsUrl(currentChannel.url) || proxyMode);
}

// Native path = the element itself holds the stream (iOS native
// HLS, Android native attempt, direct file). With an hls.js
// instance attached (Android/desktop CORS playback) the tap
// already gets audio and nothing must change.
function subtitleNativePath() {
  return !hls && !!(currentStreamUrl || video.src);
}

function subtitleHlsJsAvailable() {
  try { return !!(window.Hls && window.Hls.isSupported()); } catch (e) { return false; }
}

// Apple + Android = segment-fetch audio. The tap is silent on
// Apple (proven on Reza's iPhone twice) and unreliable in
// Android WebViews: on Reza's Nokia (2026-12-24) the model
// downloaded but no caption ever appeared — the capture tap
// delivered nothing usable, so no window ever reached Whisper
// and no silence verdict fired either. Segment-fetch is the
// path proven on iPhone and needs only CORS (already required
// for the CC button to show). Desktop keeps the tap.
function subtitleSegmentMode() {
  if (preferNativeHls()) return true;
  try { return /Android/i.test(navigator.userAgent || ''); } catch (e) { return false; }
}

// Reload the current stream through loadStream (which honours
// subForceHls), preserving the playing state. Used when
// subtitles switch Apple playback native<->hls.js. If it was
// playing, loadStream re-plays; if paused, stay paused.
function reloadSubtitleStream() {
  const url = currentStreamUrl || (currentChannel && currentChannel.url);
  if (!url || channelEmbedUrl(currentChannel)) return;
  const wasPlaying = !video.paused && !video.ended;
  resetPlayer();
  loadStream(url, playSeq);
  if (!wasPlaying) { try { video.pause(); } catch (e) { /* stub */ } }
}

// Apple native path: force hls.js so the tap gets MSE audio.
// Returns false when hls.js cannot run here (old iOS) — caller
// shows the honest message WITHOUT touching playback.
function applySubtitleHlsForce() {
  if (subForceHls || !subtitleNativePath() || !preferNativeHls()) return true;
  if (!subtitleHlsJsAvailable()) return false;
  subForceHls = true;
  reloadSubtitleStream();
  return true;
}

// Back to native Apple playback. reload=false when the caller is
// about to load/reset the element itself (channel switch, sleep
// timer, playback failure) — clearing the flag is enough there,
// and reloading would resurrect a stream that should stay stopped.
function restoreSubtitleHlsForce(reload) {
  if (!subForceHls) return;
  subForceHls = false;
  if (reload) reloadSubtitleStream();
}

function stopSubtitleCapture() {
  if (subCaptureConnected && subSourceNode && subCaptureNode) {
    try { subSourceNode.disconnect(subCaptureNode); } catch (e) { /* already disconnected */ }
    try { subCaptureNode.disconnect(); } catch (e) { /* already disconnected */ }
  }
  subCaptureConnected = false;
  resetSubtitleBuffer();
  // NOTE: subSourceNode -> destination is intentionally left
  // connected; it carries the audible channel audio.
}

function stopSubtitleAudioPath() {
  stopSubtitleCapture();
  stopSubtitleSegments();
  subAudioPathOn = false;
}

function startSubtitleAudioPath() {
  if (subAudioPathOn) return;
  subAudioPathOn = true;
  if (subtitleSegmentMode()) startSubtitleSegments();
  else connectSubtitleCapture();
}

function terminateSubtitleWorkers() {
  for (const w of [subWhisperWorker, subTinyWorker]) {
    if (w) { try { w.terminate(); } catch (e) { /* already gone */ } }
  }
  subWhisperWorker = null;
  subWhisperReady = false;
  subTinyWorker = null;
  subTinyReady = false;
  subTinyConfigKey = null;
}

function failSubtitles(messageKey, terminateWorker, restoreReload = true, detail = '') {
  subSession++;
  subState = 'error';
  subBusy = false;
  subDetecting = false;
  subPreloading = false;
  subPendingReady = new Set();
  tinyClearState();
  subRingChunks = [];
  subRingSamples = 0;
  clearSubtitleTimers();
  stopSubtitleAudioPath();
  // Subtitles are not running: the element goes back to plain
  // (non-CORS-mode) loading, exactly as before the tap.
  restoreSubtitleHlsForce(restoreReload);
  if (terminateWorker) terminateSubtitleWorkers();
  // Overlay only — the same text under the player too was the
  // duplicated error in Reza's screenshot. Status goes back to
  // the playing channel; the video itself keeps playing.
  setSubtitleOverlay(S(messageKey));
  clearSubStageTimer();
  setSubStatus(S('subStageError') + S(messageKey) + (detail ? ' (' + String(detail).slice(0, 160) + ')' : ''), true);
  if (currentChannel) setStatus(S('nowPlaying') + currentChannel.name);
  updateSubtitleBtn();
  renderSubtitleSettings();
}

function stopSubtitles(restoreReload = true) {
  const wasLoading = subState === 'loading';
  subSession++;
  subState = 'off';
  subBusy = false;
  subDetecting = false;
  subPreloading = false;
  subPendingReady = new Set();
  if (subTinyWorker && subTinyReady) {
    try { subTinyWorker.postMessage({ type: 'stop' }); } catch (e) { /* gone */ }
  }
  tinyClearState();
  subRingChunks = [];
  subRingSamples = 0;
  clearSubtitleTimers();
  stopSubtitleAudioPath();
  restoreSubtitleHlsForce(restoreReload);
  if (wasLoading) {
    // Tapping again during the model download cancels it; a
    // later tap starts fresh workers (stored models survive).
    terminateSubtitleWorkers();
  }
  setSubtitleOverlay(null);
  clearSubStageTimer();
  setSubStatus(null);
  if (currentChannel) setStatus(S('nowPlaying') + currentChannel.name);
  updateSubtitleBtn();
  renderSubtitleSettings();
}

// Called from play() / cycleQuality() BEFORE the new stream
// loads: captions keep running across channel changes (the
// audio graph is per-element, not per-channel), but buffered
// audio and the silence verdict belong to the old channel and
// must not leak into the new one. With channel language
// 'auto' + a detect plan, the new channel gets a fresh
// tinylid verdict via a clean pipeline restart.
function onSubtitleChannelChange() {
  resetSubtitleBuffer();
  subSilenceSamples = 0;
  subHeardAudio = false;
  subLastVideoTime = null;
  subLastAdvanceAt = Date.now();
  if (subState === 'loading' || subState === 'on') {
    if (!subtitleCorsKnown() || channelEmbedUrl(currentChannel)) {
      subForceHls = false;
      failSubtitles('subtitleNoAudio', false, false);
      return;
    }
    subForceHls = false;
    if (subSettings.lang === 'auto' && subPlan && (subPlan.detect || subDetectedSrc)) {
      restartSubtitles();
      return;
    }
    tinyClearState();
    if (subTinyWorker && subTinyReady && subPlan && subPlan.asr === 'tiny') {
      try { subTinyWorker.postMessage({ type: 'reset' }); } catch (e) { /* gone */ }
    }
    if (subAudioPathOn && subtitleSegmentMode()) startSubtitleSegments();
  }
  if (subState === 'on') setSubtitleOverlay(null);
  else if (subState === 'error') {
    subState = 'off';
    setSubtitleOverlay(null);
    updateSubtitleBtn();
  }
}

// 'Check your internet' is only honest for a real network
// failure; integrity/HTTP/compile failures get the generic
// retry text and the detail line names file+attempts+reason.
function subLoadFailKey(kind) {
  return kind === 'network' ? 'subtitleLoadFail' : 'subtitleLoadFailGeneric';
}

function armSubtitleLoadTimer(session) {
  if (subLoadTimer) clearTimeout(subLoadTimer);
  subLoadTimer = setTimeout(() => {
    if (session === subSession && (subState === 'loading' || subPreloading)) {
      failSubtitles('subtitleLoadFailGeneric', true, true,
        'no progress for ' + Math.round(SUB_LOAD_IDLE_MS / 1000) + 's');
    }
  }, SUB_LOAD_IDLE_MS);
}

function handleSubtitleProgress(msg, session) {
  if (session !== subSession || (subState !== 'loading' && !subPreloading)) return;
  if (msg.file && typeof msg.loaded === 'number' && typeof msg.total === 'number' && msg.total > 0) {
    subProgressFiles.set(msg.file, { loaded: msg.loaded, total: msg.total });
    let loaded = 0;
    let total = 0;
    subProgressFiles.forEach((f) => { loaded += f.loaded; total += f.total; });
    if (total > 0) subProgressPct = Math.max(subProgressPct, Math.floor((loaded / total) * 100));
  } else if (typeof msg.progress === 'number') {
    subProgressPct = Math.max(subProgressPct, Math.floor(msg.progress));
  }
  subProgressPct = Math.min(99, subProgressPct);
  // Download progress lives on the CC button only — no text
  // over the video (Reza, 2026-12-14).
  updateSubtitleBtn();
  setSubStatus(S('subStageLoading') + ' ' + num(subProgressPct)
    + (RTL_LANGS.has(lang) ? '٪' : '%') + ' · ' + planLabel());
  armSubtitleLoadTimer(session);
}

function dispatchSubtitleAudio(audio) {
  if (!subWhisperWorker || !subWhisperReady || !subPlan) return;
  subBusy = true;
  subJobStartedAt = Date.now();
  setSubStatus(S('subStageProcessing') + ' · ' + planLabel());
  clearSubStageTimer();
  subStageTimer = setInterval(() => {
    if (subState !== 'on' || !subBusy) { clearSubStageTimer(); return; }
    const s = Math.round((Date.now() - subJobStartedAt) / 1000);
    setSubStatus(S('subStageProcessing') + ' (' + num(s) + 's)');
    if (s >= 180) {
      // Inference hung (WASM OOM on old phones can hang with no
      // error event): surface it instead of spinning forever.
      failSubtitles('subtitleFail', true, true, 'inference timeout ' + s + 's');
    }
  }, 5000);
  const id = ++subJobId;
  try {
    subWhisperWorker.postMessage({
      type: 'transcribe', id, audio,
      language: subPlan.src || subSettings.lang,
      task: subPlan.translate === 'whisper-en' ? 'translate' : 'transcribe',
    }, [audio.buffer]);
  } catch (e) {
    subBusy = false;
    failSubtitles('subtitleFail', true, true, e && e.message);
  }
}

function handleSubtitleResult(msg, session) {
  subBusy = false;
  clearSubStageTimer();
  if (session !== subSession || subState !== 'on' || !subPlan) return;
  const text = String(msg.text || '').trim();
  if (text && subPlan.translate === 'tiny') {
    // Whisper ASR + TinyTranslate: source sentence small
    // above, translation as the main caption.
    tinyPartialText = '';
    tinyHandleCommitted(text, session);
  } else if (text) {
    if (tinySrcEl) { tinySrcEl.textContent = ''; tinySrcEl.hidden = true; }
    if (subtitleOverlay) {
      const mainLang = subPlan.target === 'same'
        ? (subPlan.src || subSettings.lang) : subPlan.target;
      subtitleOverlay.dir = SUB_RTL_LANGS.has(mainLang) ? 'rtl' : 'ltr';
      subtitleOverlay.lang = mainLang === 'auto' ? lang : mainLang;
    }
    setSubtitleOverlay(text);
    if (subCaptionTimer) clearTimeout(subCaptionTimer);
    subCaptionTimer = setTimeout(() => {
      if (subState === 'on') setSubtitleOverlay(null);
    }, 12000);
    setSubStatus(S('subStageAudio') + ' · ' + planLabel());
  } else {
    setSubStatus(S('subStageEmpty'));
  }
  if (subPendingAudio) {
    const next = subPendingAudio;
    subPendingAudio = null;
    dispatchSubtitleAudio(next);
  }
}

// Storage verdict from the tiny worker, in the status line:
// no silent re-downloads, no silent save failures.
function storageNoteText(storage) {
  if (!storage) return '';
  const mb = (b) => num(Math.max(1, Math.round(b / 1048576))) + ' MB';
  if (storage.errors && storage.errors.some((e) => e.startsWith('not-stored'))) {
    return S('subStorageNotSaved');
  }
  if (storage.downloadedBytes > 0) {
    return S('subStorageSaved') + ' (' + mb(storage.downloadedBytes) + ')';
  }
  if (storage.cachedBytes > 0) {
    return S('subStorageCached') + ' (' + mb(storage.cachedBytes) + ')';
  }
  return '';
}

function maybeFinishSubtitleLoad(session) {
  if (session !== subSession || subPendingReady.size > 0) return;
  if (subLoadTimer) { clearTimeout(subLoadTimer); subLoadTimer = null; }
  subProgressPct = 100;
  if (subPreloading) {
    subPreloading = false;
    setSubStatus(S('subPreloadReady') + ' · ' + planLabel()
      + (subStorageNote ? ' · ' + subStorageNote : ''));
    renderSubtitleSettings();
    return;
  }
  if (subState !== 'loading') return;
  subState = 'on';
  tinyLastAckAt = Date.now();
  startSubtitleAudioPath();
  replayRingBuffer();
  setSubStatus(S('subStageAudio') + ' · ' + planLabel()
    + (subStorageNote ? ' · ' + subStorageNote : ''));
  setSubtitleOverlay(null);
  updateSubtitleBtn();
  renderSubtitleSettings();
}

function ensureWhisperWorker() {
  if (subWhisperWorker) return subWhisperWorker;
  const worker = new Worker('subtitles-worker.js?v=64', { type: 'module' });
  subWhisperWorker = worker;
  worker.onmessage = (event) => {
    const msg = event.data || {};
    const session = subSession;
    if (msg.type === 'progress') {
      handleSubtitleProgress(msg, session);
    } else if (msg.type === 'ready') {
      subWhisperReady = true;
      subPendingReady.delete('whisper');
      maybeFinishSubtitleLoad(session);
    } else if (msg.type === 'result') {
      handleSubtitleResult(msg, session);
    } else if (msg.type === 'error') {
      if (subState !== 'loading' && subState !== 'on' && !subPreloading) return;
      failSubtitles(msg.stage === 'load' ? 'subtitleLoadFail' : 'subtitleFail',
        true, true, msg.message || msg.stage);
    }
  };
  worker.onerror = (ev) => {
    if (subState !== 'loading' && subState !== 'on' && !subPreloading) return;
    failSubtitles(subWhisperReady ? 'subtitleFail' : 'subtitleLoadFailGeneric',
      true, true, (ev && ev.message) || 'worker error');
  };
  return worker;
}

function ensureTinyWorker() {
  if (subTinyWorker) return subTinyWorker;
  const worker = new Worker('tiny-subtitles-worker.js?v=64', { type: 'module' });
  subTinyWorker = worker;
  worker.onmessage = (event) => {
    const msg = event.data || {};
    const session = subSession;
    if (msg.type === 'progress') {
      handleSubtitleProgress(msg, session);
    } else if (msg.type === 'detecting') {
      if (session !== subSession) return;
      subStorageNote = storageNoteText(msg.storage);
      setSubStatus(S('subDetecting') + ' · ' + planLabel());
      armSubtitleLoadTimer(session);
    } else if (msg.type === 'detected') {
      if (session !== subSession || !subDetecting) return;
      subDetecting = false;
      subDetectedSrc = msg.lang;
      const plan = planSubtitles(subSettings, subDetectedSrc);
      if (plan.translate === 'tiny' && !TT_LANGS.includes(plan.ttSrc)) {
        failSubtitles('subDetectFail', false, true,
          'detected ' + msg.lang + ' (' + msg.prob + '), no translation pack');
        return;
      }
      subPlan = plan;
      setSubStatus(S('subStageLoading') + ' · ' + planLabel()
        + ' (' + msg.lang + ' ' + num(Math.round(msg.prob * 100)) + '%)');
      loadPlanWorkers(session);
    } else if (msg.type === 'ready') {
      // A ready for a superseded config (settings changed
      // mid-download; worker queues the new load) must not
      // finish this pipeline.
      if (subPlan && !subPlan.detect && msg.configKey
          && msg.configKey !== tinyConfigKey(subPlan)) return;
      subTinyReady = true;
      if (subPlan && !subPlan.detect) subTinyConfigKey = tinyConfigKey(subPlan);
      subStorageNote = storageNoteText(msg.storage) || subStorageNote;
      subPendingReady.delete('tiny');
      maybeFinishSubtitleLoad(session);
    } else if (msg.type === 'asr') {
      handleTinyAsr(msg, session);
    } else if (msg.type === 'translation') {
      handleTinyTranslation(msg, session, false);
    } else if (msg.type === 'translation-partial') {
      handleTinyTranslation(msg, session, true);
    } else if (msg.type === 'translation-error') {
      handleTinyTranslationError(msg, session);
    } else if (msg.type === 'error') {
      if (subState !== 'loading' && subState !== 'on' && !subPreloading) return;
      if (msg.stage === 'detect') {
        failSubtitles('subDetectFail', false, true, msg.message || 'detect');
      } else {
        failSubtitles(msg.stage === 'load' ? subLoadFailKey(msg.kind) : 'subtitleFail',
          true, true, msg.message || msg.stage);
      }
    }
  };
  worker.onerror = (ev) => {
    if (subState !== 'loading' && subState !== 'on' && !subPreloading) return;
    failSubtitles(subTinyReady ? 'subtitleFail' : 'subtitleLoadFailGeneric',
      true, true, (ev && ev.message) || 'worker error');
  };
  return worker;
}

// Create (but do not load) the workers a plan needs — gear
// open / CC hover warm-up; no model download happens here.
function warmSubtitleWorkers() {
  try {
    const plan = planSubtitles(subSettings, subDetectedSrc);
    if (plan.asr === 'whisper') ensureWhisperWorker();
    if (plan.detect || plan.asr === 'tiny' || plan.translate === 'tiny') {
      ensureTinyWorker();
    }
  } catch (e) { /* warm-up only */ }
}

function loadPlanWorkers(session) {
  const plan = subPlan;
  subPendingReady = new Set();
  if (plan.asr === 'whisper' && !subWhisperReady) {
    subPendingReady.add('whisper');
    ensureWhisperWorker().postMessage({ type: 'load', model: subtitleModelId() });
  }
  const needsTiny = plan.asr === 'tiny' || plan.translate === 'tiny';
  if (needsTiny && (!subTinyReady || subTinyConfigKey !== tinyConfigKey(plan))) {
    subPendingReady.add('tiny');
    subTinyReady = false;
    ensureTinyWorker().postMessage({
      type: 'load',
      asr: plan.asr === 'tiny' ? 'tiny' : 'none',
      src: plan.src,
      tt: plan.translate === 'tiny' ? { src: plan.ttSrc, tgt: plan.ttTgt } : null,
    });
  }
  armSubtitleLoadTimer(session);
  maybeFinishSubtitleLoad(session);
}

// Start (or restart) the pipeline for the current settings.
// Models already loaded in-session are reused; only missing
// packs download. Detection plans start the audio path early
// so tinylid hears the channel while models download.
function startSubtitlePipeline(session) {
  subPlan = planSubtitles(subSettings, subDetectedSrc);
  subProgressPct = planWorkersReady(subPlan) ? 100 : 0;
  subProgressFiles = new Map();
  subStorageNote = '';
  tinyClearState();
  if (subPlan.detect) {
    subDetecting = true;
    subPendingReady = new Set(['tiny']);
    setSubStatus(S('subDetecting') + ' · ' + planLabel());
    // Whisper ASR can download in parallel with detection.
    if (subPlan.asr === 'whisper' && !subWhisperReady) {
      subPendingReady.add('whisper');
      ensureWhisperWorker().postMessage({ type: 'load', model: subtitleModelId() });
    }
    ensureTinyWorker().postMessage({
      type: 'detect',
      ttTgt: subPlan.translate === 'tiny' ? subPlan.ttTgt : null,
    });
    startSubtitleAudioPath();
    armSubtitleLoadTimer(session);
    return;
  }
  subDetecting = false;
  setSubStatus(S('subStageLoading') + ' · ' + planLabel()
    + (planWorkersReady(subPlan) ? ''
      : ' (~' + num(estimatePlanMB(subPlan, subtitleModelId().endsWith('tiny'))) + ' MB)'));
  loadPlanWorkers(session);
}

// Engine/target/language changed mid-captions (or channel
// changed under 'auto'): clean restart, workers/models kept.
function restartSubtitles() {
  if (subState !== 'on' && subState !== 'loading') return;
  const session = ++subSession;
  subState = 'loading';
  subBusy = false;
  subDetectedSrc = null;
  subRingChunks = [];
  subRingSamples = 0;
  clearSubtitleTimers();
  stopSubtitleAudioPath();
  setSubtitleOverlay(null);
  updateSubtitleBtn();
  startSubtitlePipeline(session);
}

const SUB_WORKLET_CODE = `
class MahvarehSubtitleCapture extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input.length && input[0] && input[0].length) {
      const frames = input[0].length;
      const mono = new Float32Array(frames);
      for (let ch = 0; ch < input.length; ch++) {
        const data = input[ch];
        for (let i = 0; i < frames; i++) mono[i] += data[i] / input.length;
      }
      this.port.postMessage(mono, [mono.buffer]);
    }
    return true;
  }
}
registerProcessor('mahvareh-subtitle-capture', MahvarehSubtitleCapture);
`;

async function ensureSubtitleAudio() {
  if (subAudioCtx && subSourceNode && subCaptureNode) {
    try { await subAudioCtx.resume(); } catch (e) { /* resume retried on tap */ }
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) throw new Error('Web Audio unavailable');
  if (!subAudioCtx) subAudioCtx = new AC({ latencyHint: 'interactive' });
  if (!subSourceNode) {
    subSourceNode = subAudioCtx.createMediaElementSource(video);
    // The audible path. Never disconnected after this point.
    subSourceNode.connect(subAudioCtx.destination);
  }
  if (!subMuteGain) {
    subMuteGain = subAudioCtx.createGain();
    subMuteGain.gain.value = 0;
    subMuteGain.connect(subAudioCtx.destination);
  }
  if (!subCaptureNode) {
    let node = null;
    if (subAudioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined'
        && typeof URL !== 'undefined' && URL.createObjectURL) {
      try {
        const blobUrl = URL.createObjectURL(new Blob([SUB_WORKLET_CODE], { type: 'application/javascript' }));
        try {
          await subAudioCtx.audioWorklet.addModule(blobUrl);
        } finally {
          URL.revokeObjectURL(blobUrl);
        }
        node = new AudioWorkletNode(subAudioCtx, 'mahvareh-subtitle-capture', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
        });
        node.port.onmessage = (event) => handleSubtitlePcm(event.data);
      } catch (e) {
        node = null; // fall through to ScriptProcessor
      }
    }
    if (!node) {
      if (typeof subAudioCtx.createScriptProcessor !== 'function') {
        throw new Error('audio capture unavailable');
      }
      node = subAudioCtx.createScriptProcessor(8192, 2, 1);
      node.onaudioprocess = (event) => {
        const input = event.inputBuffer;
        const frames = input.length;
        const channels = input.numberOfChannels || 1;
        const mono = new Float32Array(frames);
        for (let ch = 0; ch < channels; ch++) {
          const data = input.getChannelData(ch);
          for (let i = 0; i < frames; i++) mono[i] += data[i] / channels;
        }
        handleSubtitlePcm(mono);
      };
    }
    subCaptureNode = node;
  }
  try { await subAudioCtx.resume(); } catch (e) { /* checked by caller via state */ }
}

function connectSubtitleCapture() {
  if (!subSourceNode || !subCaptureNode || !subMuteGain || subCaptureConnected) return;
  resetSubtitleBuffer();
  subSilenceSamples = 0;
  subHeardAudio = false;
  subLastVideoTime = null;
  subLastAdvanceAt = Date.now();
  subSourceNode.connect(subCaptureNode);
  subCaptureNode.connect(subMuteGain);
  subCaptureConnected = true;
}

// Box-average resample mono PCM to 16 kHz and gently normalize
// quiet streams (gain capped so noise is not blown up).
function subtitleDownsample(input, inputRate, normalize = true) {
  if (!input || !input.length || !inputRate) return new Float32Array(0);
  const ratio = inputRate / SUB_TARGET_RATE;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);
  let peak = 0;
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const v = sum / (end - start);
    out[i] = v;
    const a = Math.abs(v);
    if (a > peak) peak = a;
  }
  if (normalize && peak > 0 && peak < 0.8) {
    const gain = Math.min(4, 0.8 / peak);
    for (let i = 0; i < out.length; i++) out[i] *= gain;
  }
  return out;
}

function subtitleTakeWindow(windowSamples, dropSamples) {
  const win = new Float32Array(windowSamples);
  let written = 0;
  let toDrop = dropSamples;
  const kept = [];
  let keptLength = 0;
  for (const chunk of subPcmChunks) {
    if (written < windowSamples) {
      const take = Math.min(chunk.length, windowSamples - written);
      win.set(chunk.subarray(0, take), written);
      written += take;
    }
    // Everything past the drop point (the overlap tail plus any
    // overshoot) stays buffered for the next window.
    if (toDrop > 0) {
      const skipped = Math.min(chunk.length, toDrop);
      toDrop -= skipped;
      if (skipped < chunk.length) {
        const rest = chunk.slice(skipped);
        kept.push(rest);
        keptLength += rest.length;
      }
    } else {
      kept.push(chunk);
      keptLength += chunk.length;
    }
  }
  subPcmChunks = kept;
  subPcmLength = keptLength;
  return win;
}

function handleSubtitlePcm(chunk, rateOverride, fromSegments) {
  if ((subState !== 'on' && !subDetecting) || !chunk || !chunk.length) return;
  if (!fromSegments && !subAudioCtx) return;
  const rate = rateOverride || (subAudioCtx && subAudioCtx.sampleRate) || 48000;
  let peak = 0;
  for (let i = 0; i < chunk.length; i++) {
    const a = Math.abs(chunk[i]);
    if (a > peak) peak = a;
  }
  const now = Date.now();
  if (typeof video.currentTime === 'number') {
    if (subLastVideoTime === null || video.currentTime > subLastVideoTime + 0.05) {
      subLastVideoTime = video.currentTime;
      subLastAdvanceAt = now;
    }
  }
  const playing = !!currentChannel && !video.paused && !video.ended
    && (typeof video.readyState !== 'number' || video.readyState >= 2)
    && now - subLastAdvanceAt < 1500;
  if (peak > 1e-7) {
    subHeardAudio = true;
    subSilenceSamples = 0;
  } else if (!fromSegments && playing && !subHeardAudio) {
    subSilenceSamples += chunk.length;
    if (subSilenceSamples >= SUB_SILENCE_S * rate) {
      failSubtitles('subtitleNoAudio', false);
      return;
    }
  }
  if (subDetecting || (subPlan && subPlan.asr === 'tiny')) { tinyHandlePcm(chunk, rate); return; }
  subPcmChunks.push(chunk);
  subPcmLength += chunk.length;
  if (!subBusy) setSubStatus(S('subStageAudio') + ' (' + num(Math.min(subtitleWindowS(), Math.floor(subPcmLength / rate))) + '/' + num(subtitleWindowS()) + 's)');
  const windowSamples = Math.floor(subtitleWindowS() * rate);
  const dropSamples = Math.floor((subtitleWindowS() - SUB_OVERLAP_S) * rate);
  while (subPcmLength >= windowSamples && subState === 'on') {
    const win = subtitleTakeWindow(windowSamples, dropSamples);
    let sumSq = 0;
    for (let i = 0; i < win.length; i++) sumSq += win[i] * win[i];
    const rms = Math.sqrt(sumSq / win.length);
    if (rms < SUB_RMS_MIN) { setSubStatus(S('subStageEmpty')); continue; } // silence/music bed: don't burn inference
    const audio = subtitleDownsample(win, rate);
    if (subBusy) subPendingAudio = audio; // latest only
    else dispatchSubtitleAudio(audio);
  }
}

// --- Segment-fetch audio (Apple) ---
// Pure parsers first (unit-tested in dom-smoke): master -> lowest
// variant; media playlist -> segment list with sequence numbers.
function subtitleResolveUrl(url, base) {
  try { return new URL(url, base).href; } catch (e) { return url; }
}

function parseSubtitleMaster(text, baseUrl) {
  const lines = String(text || '').split(/\r?\n/);
  let best = null;
  let bestBw = Infinity;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-STREAM-INF')) continue;
    const m = /BANDWIDTH=(\d+)/.exec(line);
    const bw = m ? parseInt(m[1], 10) : 0;
    for (let j = i + 1; j < lines.length; j++) {
      const uri = lines[j].trim();
      if (!uri || uri.startsWith('#')) continue;
      if (bw < bestBw) { bestBw = bw; best = subtitleResolveUrl(uri, baseUrl); }
      break;
    }
  }
  return best; // null = already a media playlist
}

function parseSubtitleMedia(text, baseUrl) {
  const lines = String(text || '').split(/\r?\n/);
  let seq = 0;
  let target = 6;
  let mapUrl = null;
  let dur = 0;
  const segments = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      seq = parseInt(line.slice(22), 10) || 0;
    } else if (line.startsWith('#EXT-X-TARGETDURATION:')) {
      target = parseFloat(line.slice(22)) || target;
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const m = /URI="([^"]+)"/.exec(line);
      if (m) mapUrl = subtitleResolveUrl(m[1], baseUrl);
    } else if (line.startsWith('#EXTINF:')) {
      dur = parseFloat(line.slice(8)) || 0;
    } else if (line && !line.startsWith('#')) {
      segments.push({ seq: seq++, url: subtitleResolveUrl(line, baseUrl), dur });
      dur = 0;
    }
  }
  return { segments, target, mapUrl };
}

// Minimal TS audio demux (adapted from rec-mp4.js): returns the
// concatenated audio PES payloads (ADTS AAC for type 0x0f, MP3
// frames for 0x03/0x04) or null when there is no usable audio.
function subtitleDemuxTsAudio(data) {
  let pmtPid = -1;
  let audioPid = -1;
  let audioType = 0;
  const chunks = [];
  let cur = null;
  const flush = () => {
    if (!cur || !cur.length) { cur = null; return; }
    let total = 0;
    for (const c of cur) total += c.length;
    const body = new Uint8Array(total);
    let o = 0;
    for (const c of cur) { body.set(c, o); o += c.length; }
    cur = null;
    if (body.length < 9 || body[0] !== 0 || body[1] !== 0 || body[2] !== 1) return;
    chunks.push(body.subarray(9 + body[8]));
  };
  let start = 0;
  while (start < data.length - 188 && !(data[start] === 0x47 && data[start + 188] === 0x47)) start++;
  for (let p = start; p + 188 <= data.length; p += 188) {
    if (data[p] !== 0x47) {
      let q = p + 1;
      while (q + 188 <= data.length && !(data[q] === 0x47 && (q + 188 === data.length || data[q + 188] === 0x47))) q++;
      p = q - 188;
      continue;
    }
    const pusi = (data[p + 1] & 0x40) !== 0;
    const pid = ((data[p + 1] & 0x1f) << 8) | data[p + 2];
    const afc = (data[p + 3] >> 4) & 3;
    if ((data[p + 3] & 0xc0) !== 0) return null; // scrambled
    let off = p + 4;
    if (afc === 2) continue;
    if (afc === 3) off += 1 + data[p + 4];
    if (off >= p + 188) continue;
    if (pid === 0) {
      if (pusi) off += 1 + data[off];
      const secLen = ((data[off + 1] & 0x0f) << 8) | data[off + 2];
      const end = Math.min(off + 3 + secLen - 4, p + 188);
      for (let i = off + 8; i + 4 <= end; i += 4) {
        const prog = (data[i] << 8) | data[i + 1];
        if (prog !== 0) { pmtPid = ((data[i + 2] & 0x1f) << 8) | data[i + 3]; break; }
      }
      continue;
    }
    if (pid === pmtPid) {
      if (pusi) off += 1 + data[off];
      const secLen = ((data[off + 1] & 0x0f) << 8) | data[off + 2];
      const end = Math.min(off + 3 + secLen - 4, p + 188);
      const progInfoLen = ((data[off + 10] & 0x0f) << 8) | data[off + 11];
      for (let i = off + 12 + progInfoLen; i + 5 <= end;) {
        const type = data[i];
        const epid = ((data[i + 1] & 0x1f) << 8) | data[i + 2];
        const esLen = ((data[i + 3] & 0x0f) << 8) | data[i + 4];
        if (audioPid < 0 && (type === 0x0f || type === 0x03 || type === 0x04)) {
          audioPid = epid; audioType = type;
        }
        i += 5 + esLen;
      }
      continue;
    }
    if (pid !== audioPid) continue;
    if (pusi) { flush(); cur = []; }
    if (cur) cur.push(data.subarray(off, p + 188));
  }
  flush();
  if (audioPid < 0 || !chunks.length) return null;
  let total = 0;
  for (const c of chunks) total += c.length;
  if (!total) return null;
  const bytes = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { bytes.set(c, o); o += c.length; }
  return { audioType, bytes };
}

const SUB_AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// Wrap raw ADTS AAC frames into an audio-only MP4 (vendored
// mp4-muxer) — Safari's decodeAudioData definitely accepts MP4
// AAC even where raw ADTS is refused.
function subtitleWrapAacMp4(adts) {
  try {
    if (!window.Mp4Muxer) return null;
    const frames = [];
    let rate = 0;
    let ch = 2;
    let obj = 2;
    let i = 0;
    while (i + 7 <= adts.length) {
      if (adts[i] !== 0xff || (adts[i + 1] & 0xf6) !== 0xf0) { i++; continue; }
      const prot = adts[i + 1] & 1;
      const o = ((adts[i + 2] >> 6) & 3) + 1;
      const fi = (adts[i + 2] >> 2) & 0x0f;
      const c = ((adts[i + 2] & 1) << 2) | (adts[i + 3] >> 6);
      const len = ((adts[i + 3] & 3) << 11) | (adts[i + 4] << 3) | (adts[i + 5] >> 5);
      const hl = prot ? 7 : 9;
      if (len < hl || fi >= SUB_AAC_RATES.length || i + len > adts.length) { i++; continue; }
      if (!rate) { rate = SUB_AAC_RATES[fi]; ch = c || 2; obj = o; }
      frames.push(adts.slice(i + hl, i + len));
      i += len;
    }
    if (!frames.length || !rate) return null;
    const target = new window.Mp4Muxer.ArrayBufferTarget();
    const muxer = new window.Mp4Muxer.Muxer({
      target,
      audio: { codec: 'aac', numberOfChannels: ch, sampleRate: rate },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    const ri = SUB_AAC_RATES.indexOf(rate);
    const asc = new Uint8Array([(obj << 3) | (ri >> 1), ((ri & 1) << 7) | (ch << 3)]);
    const meta = { decoderConfig: { codec: 'mp4a.40.' + obj, numberOfChannels: ch, sampleRate: rate, description: asc } };
    const durUs = Math.round(1024 * 1e6 / rate);
    frames.forEach((f, idx) => {
      muxer.addAudioChunkRaw(f, 'key', idx * durUs, durUs, idx === 0 ? meta : undefined);
    });
    muxer.finalize();
    return new Uint8Array(target.buffer);
  } catch (e) {
    return null;
  }
}

function subtitleDecodeAudio(bytes) {
  // Promise + legacy callback forms (old Safari).
  return new Promise((resolve, reject) => {
    if (!subDecodeCtx || typeof subDecodeCtx.decodeAudioData !== 'function') {
      reject(new Error('decodeAudioData unavailable'));
      return;
    }
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    let settled = false;
    const ok = (b) => { if (!settled) { settled = true; resolve(b); } };
    const bad = (e) => { if (!settled) { settled = true; reject(e || new Error('decode failed')); } };
    setTimeout(() => bad(new Error('decode timeout')), 15000);
    try {
      const r = subDecodeCtx.decodeAudioData(buf, ok, bad);
      if (r && typeof r.then === 'function') r.then(ok, bad);
    } catch (e) { bad(e); }
  });
}

async function subtitleSegmentToPcm(segBytes, isFmp4) {
  let audioBuf = null;
  if (isFmp4) {
    const parts = subSegInitBytes ? [subSegInitBytes, segBytes] : [segBytes];
    let total = 0;
    for (const p of parts) total += p.length;
    const joined = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { joined.set(p, o); o += p.length; }
    audioBuf = await subtitleDecodeAudio(joined);
  } else {
    const demuxed = subtitleDemuxTsAudio(segBytes);
    if (!demuxed) throw new Error('no usable audio in segment');
    try {
      audioBuf = await subtitleDecodeAudio(demuxed.bytes);
    } catch (e) {
      const mp4 = demuxed.audioType === 0x0f ? subtitleWrapAacMp4(demuxed.bytes) : null;
      if (!mp4) throw e;
      audioBuf = await subtitleDecodeAudio(mp4);
    }
  }
  const channels = audioBuf.numberOfChannels || 1;
  const frames = audioBuf.length;
  const mono = new Float32Array(frames);
  for (let ch = 0; ch < channels; ch++) {
    const data = audioBuf.getChannelData(ch);
    for (let i = 0; i < frames; i++) mono[i] += data[i] / channels;
  }
  return { pcm: mono, rate: audioBuf.sampleRate || 48000 };
}

function stopSubtitleSegments() {
  subSegGen++;
  if (subSegTimer) { clearTimeout(subSegTimer); subSegTimer = null; }
  if (subSegQueueTimer) { clearInterval(subSegQueueTimer); subSegQueueTimer = null; }
  subSegQueue = [];
  subSegDelaySec = null;
  subSegQueueLastCt = null;
  subSegMediaUrl = '';
  subSegInitBytes = null;
  subSegSeen = new Set();
  subSegFailures = 0;
}

// Player live delay in seconds (live edge minus picture
// position), or null when unknowable. Same measurement the
// segment recorder uses (recFragLiveDelayMs).
function subtitleLiveDelaySec() {
  try {
    const t = video.currentTime;
    if (typeof t !== 'number' || isNaN(t)) return null;
    let edge = null;
    try {
      if (typeof hls !== 'undefined' && hls
          && typeof hls.liveSyncPosition === 'number'
          && !isNaN(hls.liveSyncPosition)) edge = hls.liveSyncPosition;
    } catch (e) { edge = null; }
    if (edge === null && video.seekable && video.seekable.length) {
      const e2 = video.seekable.end(video.seekable.length - 1);
      if (typeof e2 === 'number' && isFinite(e2)) edge = e2;
    }
    if (edge === null) return null;
    const d = edge - t;
    return (d > 0 && d < 120) ? d : null;
  } catch (e) { return null; }
}

// Pure: first segment to feed so audio starts at the player
// position minus the ASR lead. Segments carry dur (s); the
// last segment ends at the live edge. Unknown delay keeps
// the old behaviour (last two segments).
function subtitleSegStartIndex(segments, delaySec, leadSec) {
  if (!segments.length) return 0;
  if (delaySec === null || delaySec === undefined) {
    return Math.max(0, segments.length - 2);
  }
  let acc = 0;
  for (let i = segments.length - 1; i >= 0; i--) {
    acc += segments[i].dur || 0;
    if (acc >= delaySec + leadSec) return i;
  }
  return 0;
}

// Pure: wall-clock release time for a segment's first sample.
// pollAt = when the playlist was read (its last segment ends
// ~at the live edge then); afterSec = summed durations of the
// segments after this one; the player hears this segment's
// start delaySec-afterSec-dur seconds after pollAt, and we
// feed it leadSec before that moment.
function subtitleSegReleaseAt(pollAt, delaySec, afterSec, durSec, leadSec) {
  if (delaySec === null || delaySec === undefined) return pollAt;
  return pollAt + (delaySec - afterSec - durSec - leadSec) * 1000;
}

function subtitleQueueSegmentPcm(pcm, rate, releaseAt) {
  const step = Math.max(1, Math.floor(rate / 2)); // 0.5 s chunks
  for (let off = 0; off < pcm.length; off += step) {
    subSegQueue.push({
      pcm: pcm.slice(off, off + step), rate,
      releaseAt: releaseAt + (off / rate) * 1000,
    });
  }
  // Bound the queue (~2 min of audio): a player jump or a
  // long stall must not pile up stale speech.
  const maxChunks = 240;
  if (subSegQueue.length > maxChunks) {
    subSegQueue.splice(0, subSegQueue.length - maxChunks);
  }
  if (!subSegQueueTimer) {
    subSegQueueLastCt = null;
    subSegQueueLastAt = Date.now();
    subSegQueueTimer = setInterval(subtitleReleaseQueuedPcm, 200);
  }
}

function subtitleReleaseQueuedPcm() {
  const now = Date.now();
  // Playback stall/pause: hold the queue with the picture,
  // so captions never run ahead while nothing is heard.
  try {
    const ct = video.currentTime;
    if (typeof ct === 'number' && subSegQueueLastCt !== null
        && (video.paused || ct - subSegQueueLastCt < 0.05)) {
      const shift = now - subSegQueueLastAt;
      for (const item of subSegQueue) item.releaseAt += shift;
    }
    if (typeof ct === 'number') subSegQueueLastCt = ct;
  } catch (e) { /* release on wall clock */ }
  subSegQueueLastAt = now;
  while (subSegQueue.length && subSegQueue[0].releaseAt <= now) {
    const item = subSegQueue.shift();
    handleSubtitlePcm(item.pcm, item.rate, true);
  }
  if (!subSegQueue.length && subSegQueueTimer) {
    clearInterval(subSegQueueTimer);
    subSegQueueTimer = null;
  }
}

async function subtitleFetchBytes(url) {
  const res = await subtitleFetchWithTimeout(url);
  if (!res || !res.ok) throw new Error('fetch failed ' + (res && res.status));
  return new Uint8Array(await res.arrayBuffer());
}

async function subtitleFetchWithTimeout(url) {
  let ctrl = null; let timer = null;
  try {
    if (typeof AbortController !== 'undefined') {
      ctrl = new AbortController();
      timer = setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 20000);
    }
    return await fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
  } finally { if (timer) clearTimeout(timer); }
}
async function subtitleFetchText(url) {
  const res = await subtitleFetchWithTimeout(url);
  if (!res || !res.ok) throw new Error('fetch failed ' + (res && res.status));
  return res.text();
}

// Poll the media playlist, download each new segment once,
// decode its audio, feed the shared window pipeline. Any
// repeated failure = honest message, video untouched.
async function subtitleSegmentLoop(gen) {
  const alive = () => gen === subSegGen && subAudioPathOn
    && (subState === 'on' || subState === 'loading');
  try {
    if (!subSegMediaUrl) {
      const masterUrl = proxyMode ? proxiedUrl(currentChannel.url) : currentChannel.url;
      const text = await subtitleFetchText(masterUrl);
      if (!alive()) return;
      subSegMediaUrl = parseSubtitleMaster(text, masterUrl) || masterUrl;
    }
    const mediaText = await subtitleFetchText(subSegMediaUrl);
    if (!alive()) return;
    const media = parseSubtitleMedia(mediaText, subSegMediaUrl);
    if (!media.segments.length) throw new Error('empty media playlist');
    if (media.mapUrl && !subSegInitBytes) {
      subSegInitBytes = await subtitleFetchBytes(media.mapUrl);
      if (!alive()) return;
    }
    const pollAt = Date.now();
    subSegDelaySec = subtitleLiveDelaySec();
    // First poll: start at the player position minus the ASR
    // lead (not the live edge — captions there run ahead of
    // the heard audio by the player's live delay).
    if (!subSegSeen.size && media.segments.length > 2) {
      const startIdx = subtitleSegStartIndex(
        media.segments, subSegDelaySec, SUB_SYNC_LEAD_S);
      for (const s of media.segments.slice(0, startIdx)) subSegSeen.add(s.seq);
    }
    // Durations after each segment, for release timing.
    const afterSec = new Array(media.segments.length).fill(0);
    for (let i = media.segments.length - 2; i >= 0; i--) {
      afterSec[i] = afterSec[i + 1] + (media.segments[i + 1].dur || 0);
    }
    for (let i = 0; i < media.segments.length; i++) {
      const seg = media.segments[i];
      if (!alive()) return;
      if (subSegSeen.has(seg.seq)) continue;
      subSegSeen.add(seg.seq);
      const bytes = await subtitleFetchBytes(seg.url);
      if (!alive()) return;
      const { pcm, rate } = await subtitleSegmentToPcm(bytes, !!media.mapUrl);
      if (!alive()) return;
      subSegFailures = 0;
      subtitleQueueSegmentPcm(pcm, rate, subtitleSegReleaseAt(
        pollAt, subSegDelaySec, afterSec[i], seg.dur || 0, SUB_SYNC_LEAD_S));
    }
    // Keep the seen-set bounded on long sessions.
    if (subSegSeen.size > 200) {
      const keep = media.segments.map((s) => s.seq);
      subSegSeen = new Set(keep);
    }
    const delay = Math.max(2000, Math.min(5000, (media.target || 6) * 500));
    subSegTimer = setTimeout(() => { subtitleSegmentLoop(gen); }, delay);
  } catch (e) {
    if (!alive()) return;
    subSegFailures++;
    subSegMediaUrl = ''; // re-resolve variant next try
    if (subSegFailures >= 3) {
      failSubtitles('subtitleNoAudio', false, false, e && e.message);
      return;
    }
    setSubStatus(S('subStageRetry') + '(' + String((e && e.message) || e).slice(0, 100) + ')', true);
    subSegTimer = setTimeout(() => { subtitleSegmentLoop(gen); }, 3000);
  }
}

function startSubtitleSegments() {
  if (subDecodeCtx && subDecodeCtx.state && subDecodeCtx.state !== 'running') {
    try { subDecodeCtx.resume().catch(() => {}); } catch (e) { /* decode may still work */ }
  }
  stopSubtitleSegments();
  resetSubtitleBuffer();
  const gen = subSegGen;
  subtitleSegmentLoop(gen);
}

async function toggleSubtitles() {
  if (subState === 'loading' || subState === 'on') {
    stopSubtitles();
    return;
  }
  if (!currentChannel || video.paused) {
    setStatus(S('subtitleNoChannel'), true);
    return;
  }
  if (!subtitleSupported()) {
    failSubtitles('subtitleUnsupported', false);
    return;
  }
  // Known no-CORS channel: the tap can never get audio —
  // honest message immediately, no model download, no
  // silence wait. (The button is hidden for these channels;
  // this is the guard for every other path that lands here.)
  if (!subtitleCorsKnown()) {
    failSubtitles('subtitleNoAudio', false, false);
    return;
  }
  const session = ++subSession;
  subState = 'loading';
  subDetectedSrc = null;
  subRingChunks = [];
  subRingSamples = 0;
  setSubtitleOverlay(null);
  updateSubtitleBtn();
  // Ask the browser to keep model storage (OPFS/Cache) across
  // sessions; result surfaces via the worker storage report.
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
  } catch (e) { /* best effort */ }
  try {
    if (subtitleSegmentMode()) {
      // Apple: segment-fetch path. Only a decode context is
      // created inside the gesture; the video element and its
      // playback are never touched.
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!subDecodeCtx) subDecodeCtx = new AC();
      try { await subDecodeCtx.resume(); } catch (e) { /* decode may still work */ }
    } else {
      // Create/resume the audio graph inside the tap gesture so
      // the context is allowed to run; the capture tap itself
      // connects only once the model is ready (or detection
      // starts).
      await ensureSubtitleAudio();
    }
    if (session !== subSession || subState !== 'loading') return;
    if (!subtitleSegmentMode() && subAudioCtx && subAudioCtx.state && subAudioCtx.state !== 'running') {
      try { await subAudioCtx.resume(); } catch (e) { /* fall through */ }
    }
    if (session !== subSession || subState !== 'loading') return;
    startSubtitlePipeline(session);
  } catch (e) {
    if (session === subSession) failSubtitles('subtitleUnsupported', false);
  }
}

// Explicit preload from settings: downloads exactly the
// models the current plan needs (size shown on the button),
// without starting captions. 'auto' plans preload tinylid +
// TinyTranslate core/target packs; the ASR pack still waits
// for the detected language.
function preloadSubtitleModels() {
  if (subPreloading || subState === 'loading' || subState === 'on') return;
  const session = ++subSession;
  subPreloading = true;
  subPlan = planSubtitles(subSettings, subDetectedSrc);
  subProgressPct = 0;
  subProgressFiles = new Map();
  subStorageNote = '';
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
  } catch (e) { /* best effort */ }
  setSubStatus(S('subStageLoading') + ' · ' + planLabel()
    + ' (~' + num(estimatePlanMB(subPlan, subtitleModelId().endsWith('tiny'), 'preload')) + ' MB)');
  renderSubtitleSettings();
  if (subPlan.detect) {
    subPendingReady = new Set(['tiny']);
    if (subPlan.asr === 'whisper' && !subWhisperReady) {
      subPendingReady.add('whisper');
      ensureWhisperWorker().postMessage({ type: 'load', model: subtitleModelId() });
    }
    ensureTinyWorker().postMessage({
      type: 'load', asr: 'none', src: null, tt: null, lid: true,
      prefetchTtTgt: subPlan.translate === 'tiny' ? subPlan.ttTgt : null,
    });
    armSubtitleLoadTimer(session);
    return;
  }
  loadPlanWorkers(session);
}

if (subtitleBtn) {
  subtitleBtn.addEventListener('click', () => { toggleSubtitles(); });
  // Warm the worker scripts on hover/focus only — models
  // still download solely on tap or explicit preload.
  subtitleBtn.addEventListener('pointerenter', warmSubtitleWorkers);
  subtitleBtn.addEventListener('focus', warmSubtitleWorkers);
}
if (subSettingsBtn && subSettingsPanel) {
  subSettingsBtn.addEventListener('click', () => {
    subSettingsPanel.hidden = !subSettingsPanel.hidden;
    subSettingsBtn.setAttribute('aria-expanded', subSettingsPanel.hidden ? 'false' : 'true');
    if (!subSettingsPanel.hidden) {
      renderSubtitleSettings();
      warmSubtitleWorkers();
    }
  });
}
function onSubtitleSettingChanged() {
  saveSubtitleSettings();
  renderSubtitleSettings();
  // Live captions follow the new settings immediately via a
  // clean restart (loaded models are reused in-session).
  if (subState === 'on' || subState === 'loading') restartSubtitles();
}
if (subEngineSelect) subEngineSelect.addEventListener('change', () => {
  if (subEngineSelect.value === 'tiny' || subEngineSelect.value === 'whisper') {
    // Telegram engine + untouched 'same' target -> UI language
    // (never overrides an explicit target choice).
    subSettings = applyEngineChoice(subSettings, subEngineSelect.value, lang);
    onSubtitleSettingChanged();
  }
});
if (subLangSelect) subLangSelect.addEventListener('change', () => {
  if (SUB_LANGS.includes(subLangSelect.value)) {
    subSettings.lang = subLangSelect.value;
    onSubtitleSettingChanged();
  }
});
if (subTargetSelect) subTargetSelect.addEventListener('change', () => {
  if (subTargetSelect.value === 'same' || TT_LANGS.includes(subTargetSelect.value)) {
    subSettings.target = subTargetSelect.value;
    subSettings.targetExplicit = true; // deliberate pick, never auto-changed
    onSubtitleSettingChanged();
  }
});
if (subPreloadBtn) subPreloadBtn.addEventListener('click', preloadSubtitleModels);
if (subSettingsPanel) {
  subSettingsPanel.querySelectorAll('[data-sub-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (SUB_SIZES[btn.dataset.subSize]) {
        subSettings.size = btn.dataset.subSize;
        saveSubtitleSettings();
        renderSubtitleSettings();
      }
    });
  });
  subSettingsPanel.querySelectorAll('[data-sub-show]').forEach((btn) => {
    btn.addEventListener('click', () => {
      subSettings.showSource = btn.dataset.subShow === 'both';
      saveSubtitleSettings();
      renderSubtitleSettings();
      tinyRenderCaption(true);
    });
  });
}
renderSubtitleSettings();
// Once the media-element source exists, the audible channel audio
// flows through this context even with subtitles off. If the OS
// suspends it (call, backgrounding), resume on playback so the
// channel never stays muted because of the subtitle graph.
video.addEventListener('playing', () => {
  if (subAudioCtx && subAudioCtx.state && subAudioCtx.state !== 'running') {
    subAudioCtx.resume().catch(() => {});
  }
});

// --- Recording the playing channel ---
// Records whatever is playing in <video> via video.captureStream()
// + MediaRecorder — so it works for HLS (hls.js) and direct streams
// alike, with no server and no new dependency. The file is .webm
// (or .mp4 where the browser only offers that) and is downloaded
// when recording stops. Long recordings are split into parts
// (~250 MB or 15 min per part) so a long session does not grow one
// huge in-memory blob. Recording stops automatically when the
// channel changes, the quality changes, the sleep timer fires, the
// video errors, or a capture track ends. The tab must stay open and
// the channel must keep playing — closing the tab ends the recording.
// Known limits: iOS Safari / native-HLS streams and some no-CORS
// channels may record silence/black or refuse to start; in that case
// the user gets a clear status message and playback is untouched.
// v2 fallback: when v1 fails to start (no tracks, MediaRecorder
// constructor/start throws, or it errors immediately with no data),
// HLS channels fall back to segment recording — the .m3u8 playlist
// is polled and each new .ts segment is fetched (CORS * required)
// and concatenated into a .ts file (plays in VLC). Encrypted
// (EXT-X-KEY) or non-.ts streams cannot use the fallback.
// v3: the fallback first captures the fragments hls.js actually
// loads (FRAG_LOADED, in playback order, from the fragment playing
// at record start) so the .ts matches what the user sees. Only if
// no fragment arrives in 10s, or there is no hls.js instance, does
// it poll the live-edge playlist — with an explicit offset warning
// (recSegOffset), because that file can run ahead of the picture.
// v4: v3 still shifted, because hls.js downloads fragments up to
// ~30s (maxBufferLength) BEFORE they are shown, and the fragment
// playing at record start was already buffered, so FRAG_LOADED never
// fires for it at all. So v4 (a) backfills the already-buffered
// fragments from hls.levels[].details.fragments at record start
// (fetched by URL, same CORS requirement as polling), and (b) holds
// every fragment in a pending queue and commits it to the file ONLY
// when video.currentTime reaches its start — i.e. when the user
// actually starts seeing it. On stop, only released fragments are
// kept (plus the fragment playing at stop, so a very short recording
// is not empty); buffered-ahead fragments the user never saw are
// discarded. If timeline mapping is unavailable for a fragment, it
// is released after the live delay measured at record start
// (liveSyncPosition / seekable end minus currentTime).
const REC_MIME_CANDIDATES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const REC_PART_MAX_BYTES = 250 * 1024 * 1024;
const REC_PART_MAX_MS = 15 * 60 * 1000;
const REC_TIMESLICE_MS = 5000;
let recRecorder = null;
let recStream = null;
let recChunks = [];
let recBytes = 0;
let recPart = 0;
let recStartedAt = 0;
let recPartStartedAt = 0;
let recTimer = null;
let recChannel = null;
let recMime = '';
let recExt = 'webm';
let recStopReason = '';
// v2 segment-recording state. recSegActive is true while the
// fallback is running (or starting); recSegSeq invalidates in-flight
// fetches when recording stops or a new attempt starts.
let recSegActive = false;
let recSegSeq = 0;
let recSegTimer = null;
let recSegSeen = null; // Set of absolute segment URLs already fetched
let recSegFailCount = 0;
let recV1GotData = false;
let recSegTried = false;
let recSuppressFinish = false;
// v3: FRAG_LOADED capture state. When hls.js is the player, the
// fallback first tries to collect exactly the fragments hls.js
// loads for playback (in playback order, from the fragment playing
// at record start onward) instead of polling the live-edge playlist,
// which lags/leads what the user sees by ~30-60s. recFragMode is
// true only while that capture is the active source; recSegPolling
// is true once the polling path has started, so the two never run
// together and no segment is counted twice.
let recFragHls = null;
let recFragHandler = null;
let recFragTimer = null;
let recFragMode = false;
let recFragGotData = false;
let recFragLastSn = -1;
let recSegPolling = false;
let recSegUrl = '';
// v4: time-gated release. recFragPending holds fragments that have
// been loaded (via FRAG_LOADED or the start-of-recording backfill)
// but not yet shown to the user, in playback order. A fragment is
// committed to recChunks only when the player starts playing it
// (video.currentTime >= frag.start). recFragReleaseTimer ticks every
// 500ms to release due fragments. recLiveDelayMs is the live delay
// (live edge minus currentTime) measured at record start, used as
// the fallback release delay when a fragment has no usable start.
let recFragPending = [];
let recFragReleaseTimer = null;
let recLiveDelayMs = null;
// v7: precise window. recFragT0 is the picture position when Record
// was pressed. A boundary fragment is kept only if at least half of
// it lies inside [Record, Stop], so the file starts/ends within half
// a segment (~2s on 4s segments) of what the user actually watched,
// instead of up to a whole extra segment on each side.
let recFragT0 = null;
let recFragLastCommit = null; // { chunk, start, duration } of the newest committed fragment
function recFragCommit(p) {
  try {
    if (recFragT0 !== null && typeof p.start === 'number' && typeof p.duration === 'number' && p.duration > 0) {
      const inside = (p.start + p.duration) - recFragT0;
      if (inside < p.duration / 2) return; // mostly before Record was pressed
    }
  } catch (e) { /* timing unknown: keep it */ }
  recSegAddChunk(p.chunk);
  recFragLastCommit = { chunk: p.chunk, start: p.start, duration: p.duration };
}
// v4: v1 retry state. recV1Retried is set once a recording attempt
// has used its single captureStream retry (see startRecording).
let recV1RetryTimer = null;
let recV1Retried = false;
// The URL most recently handed to loadStream (master URL, or the
// chosen quality variant) — the fallback records this exact stream.
let currentStreamUrl = '';

function recSupported() {
  return typeof MediaRecorder !== 'undefined'
    && (typeof video.captureStream === 'function' || typeof video.mozCaptureStream === 'function');
}
function recFmtSize(bytes) { return (bytes / 1048576).toFixed(1) + ' MB'; }
function recFmtTime(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function recFileBase() {
  const raw = (recChannel && recChannel.name ? recChannel.name : 'channel');
  const name = raw.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'channel';
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return name + '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
}
function recIsActive() { return !!recRecorder || recSegActive; }
function updateRecBtn() {
  if (!recBtn) return;
  if (recIsActive()) {
    setBtnLabel(recBtn, recFmtTime(Date.now() - recStartedAt) + ' · ' + recFmtSize(recBytes));
    setBtnName(recBtn, S('recStop'));
    recBtn.classList.add('on');
    recBtn.classList.add('rec-on');
  } else {
    setBtnLabel(recBtn, '');
    setBtnName(recBtn, S('recLabel'));
    recBtn.classList.remove('on');
    recBtn.classList.remove('rec-on');
  }
}
// v8: MediaRecorder writes WebM with no Duration in its header
// (it streams, so it can't know the length up front). Phone galleries
// read that as 00:00 and close the video at once. Before saving, add
// the real duration to the WebM Info element. Any parse problem
// returns null and the original file is saved unchanged.
function recWebmReadVint(u8, pos, keepMarker) {
  const b = u8[pos];
  if (b === undefined) return null;
  let len = 1, mask = 0x80;
  while (len <= 8 && !(b & mask)) { len++; mask >>= 1; }
  if (len > 8 || pos + len > u8.length) return null;
  let val = keepMarker ? b : (b & (mask - 1));
  let allOnes = (b & (mask - 1)) === (mask - 1);
  for (let i = 1; i < len; i++) {
    val = val * 256 + u8[pos + i];
    if (u8[pos + i] !== 0xff) allOnes = false;
  }
  return { len, val, unknown: !keepMarker && allOnes };
}
function recWebmFixDuration(buf, durationMs) {
  try {
    const u8 = new Uint8Array(buf);
    let p = 0;
    const ebml = recWebmReadVint(u8, p, true);
    if (!ebml || ebml.val !== 0x1A45DFA3) return null;
    p += ebml.len;
    const ebmlSize = recWebmReadVint(u8, p, false);
    if (!ebmlSize) return null;
    p += ebmlSize.len + ebmlSize.val;
    const seg = recWebmReadVint(u8, p, true);
    if (!seg || seg.val !== 0x18538067) return null;
    p += seg.len;
    const segSize = recWebmReadVint(u8, p, false);
    if (!segSize) return null;
    p += segSize.len;
    // Walk the Segment's children until Info.
    for (let guard = 0; guard < 16 && p < u8.length; guard++) {
      const idStart = p;
      const id = recWebmReadVint(u8, p, true);
      if (!id) return null;
      p += id.len;
      const sz = recWebmReadVint(u8, p, false);
      if (!sz || sz.unknown) return null;
      p += sz.len;
      const bodyStart = p, bodyEnd = p + sz.val;
      if (bodyEnd > u8.length) return null;
      if (id.val === 0x1F43B675) return null; // reached a Cluster: no Info
      if (id.val !== 0x1549A966) { p = bodyEnd; continue; }
      // Inside Info: find TimecodeScale and Duration.
      let scale = 1000000, q = bodyStart, durPos = -1, durLen = 0;
      while (q < bodyEnd) {
        const cid = recWebmReadVint(u8, q, true); if (!cid) return null;
        const csz = recWebmReadVint(u8, q + cid.len, false); if (!csz) return null;
        const cb = q + cid.len + csz.len;
        if (cid.val === 0x2AD7B1) { let v = 0; for (let i = 0; i < csz.val; i++) v = v * 256 + u8[cb + i]; if (v > 0) scale = v; }
        if (cid.val === 0x4489) { durPos = cb; durLen = csz.val; }
        q = cb + csz.val;
      }
      const dur = durationMs * 1e6 / scale;
      if (durPos >= 0 && (durLen === 8 || durLen === 4)) {
        const out = u8.slice(0);
        const dv = new DataView(out.buffer);
        if (durLen === 8) dv.setFloat64(durPos, dur); else dv.setFloat32(durPos, dur);
        return out;
      }
      // No Duration: rebuild Info with an 8-byte float Duration added.
      const newBodyLen = sz.val + 11;
      const head = new Uint8Array(4 + 8);
      head.set([0x15, 0x49, 0xA9, 0x66], 0);
      head[4] = 0x01; // 8-byte size vint
      let n = newBodyLen;
      for (let i = 11; i >= 5; i--) { head[i] = n % 256; n = Math.floor(n / 256); }
      const durEl = new Uint8Array(11);
      durEl.set([0x44, 0x89, 0x88], 0);
      new DataView(durEl.buffer).setFloat64(3, dur);
      const out = new Uint8Array(idStart + head.length + sz.val + durEl.length + (u8.length - bodyEnd));
      out.set(u8.subarray(0, idStart), 0);
      let o = idStart;
      out.set(head, o); o += head.length;
      out.set(u8.subarray(bodyStart, bodyEnd), o); o += sz.val;
      out.set(durEl, o); o += durEl.length;
      out.set(u8.subarray(bodyEnd), o);
      return out;
    }
    return null;
  } catch (e) { return null; }
}
// Android WebView has no download handling for blob: URLs — an
// a[download] click silently does nothing (Reza, 2026-12-24:
// recording ran but never saved). Inside the Android shell, stream
// the blob to the native bridge in 512 KB base64 chunks; native
// writes it to Downloads/Mahvareh Online and toasts. Web/iOS keep
// the plain anchor download below, unchanged.
let recNativeSaving = false;
async function recSaveBlobNative(blob, name) {
  const bridge = window.MahvarehNative;
  const id = bridge.saveRecordingStart(name, blob.type || 'video/mp4');
  if (!id) throw new Error('native save unavailable');
  try {
    const CHUNK = 512 * 1024;
    for (let off = 0; off < blob.size; off += CHUNK) {
      const buf = await blob.slice(off, off + CHUNK).arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 32768) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      }
      if (!bridge.saveRecordingChunk(id, btoa(bin))) throw new Error('native chunk failed');
      // Yield so the UI (and playback) stays responsive on big parts.
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!bridge.saveRecordingFinish(id)) throw new Error('native finish failed');
  } catch (e) {
    try { bridge.saveRecordingAbort(id); } catch (e2) { /* already gone */ }
    throw e;
  }
}
function recSaveBlob(blob, name) {
  if (typeof window !== 'undefined' && window.MahvarehNative
      && typeof window.MahvarehNative.saveRecordingStart === 'function') {
    recNativeSaving = true;
    setStatus(S('recSaving'));
    recSaveBlobNative(blob, name).then(() => {
      recNativeSaving = false;
      setStatus(S('recSaved'));
    }).catch(() => {
      recNativeSaving = false;
      setStatus(S('recSaveFail'), true);
    });
    return;
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* already revoked */ } }, 60000);
  } catch (e) { /* download failed — recording itself already ended */ }
}
function recDownloadPart() {
  if (!recChunks.length) return;
  const part = recPart;
  const name = recFileBase() + '-part' + part + '.' + recExt;
  const mime = recMime || 'video/webm';
  const durationMs = Math.max(0, Date.now() - (recPartStartedAt || Date.now()));
  try {
    if (recExt === 'ts' && typeof window.recTsToMp4 === 'function') {
      const parts = recChunks;
      const tsName = name;
      const mp4Name = name.replace(/\.ts$/, '.mp4');
      setTimeout(() => {
        let mp4 = null;
        try { mp4 = window.recTsToMp4(parts); } catch (e) { mp4 = null; }
        if (mp4 && mp4.length) recSaveBlob(new Blob([mp4], { type: 'video/mp4' }), mp4Name);
        else recSaveBlob(new Blob(parts, { type: mime }), tsName);
      }, 30);
      recChunks = [];
      recBytes = 0;
      return;
    }
    const blob = new Blob(recChunks, { type: mime });
    if (recExt === 'webm' && durationMs > 0 && typeof blob.arrayBuffer === 'function') {
      blob.arrayBuffer().then((buf) => {
        const fixed = recWebmFixDuration(buf, durationMs);
        recSaveBlob(fixed ? new Blob([fixed], { type: mime }) : blob, name);
      }).catch(() => recSaveBlob(blob, name));
    } else {
      recSaveBlob(blob, name);
    }
  } catch (e) { /* download failed — recording itself already ended */ }
  recChunks = [];
  recBytes = 0;
}
function recFinishStop() {
  // Runs from MediaRecorder.onstop (after the final chunk arrives).
  recDownloadPart();
  recStream = null;
  recChannel = null;
  const reason = recStopReason;
  recStopReason = '';
  updateRecBtn();
  if (reason === 'change') setStatus(S('recStoppedNewChannel'));
  else if (reason === 'stop' && !recNativeSaving) setStatus(S('recSaved'));
  else if (reason === 'error') setStatus(S('recFail'), true);
}
function recSegAddChunk(chunk) {
  // Shared by the v3 FRAG_LOADED path and the polling path: append
  // one segment, update size, and split into a new part at the
  // same ~250 MB / 15 min limits as v1.
  try {
    const size = (chunk && typeof chunk.byteLength === 'number') ? chunk.byteLength
      : (chunk && typeof chunk.size === 'number') ? chunk.size : 0;
    recChunks.push(chunk);
    recBytes += size;
    if (recBytes >= REC_PART_MAX_BYTES || Date.now() - recPartStartedAt >= REC_PART_MAX_MS) {
      recDownloadPart();
      recPart += 1;
      recPartStartedAt = Date.now();
    }
    updateRecBtn();
  } catch (e) { /* a bad chunk must never break playback */ }
}
function recDetachFrag() {
  // Detach the FRAG_LOADED listener (if any) so later playback is
  // unaffected. Also stops the v4 release ticker and discards the
  // pending queue: unreleased fragments were never shown to the user,
  // so they must not leak into a later recording. Never throws into
  // playback or recording teardown.
  if (recFragReleaseTimer) { try { clearInterval(recFragReleaseTimer); } catch (e) { /* already cleared */ } recFragReleaseTimer = null; }
  recFragPending = [];
  if (recFragTimer) { try { clearTimeout(recFragTimer); } catch (e) { /* already fired */ } recFragTimer = null; }
  if (recFragHls && recFragHandler) {
    try {
      if (typeof recFragHls.off === 'function') {
        const ev = (window.Hls && window.Hls.Events && window.Hls.Events.FRAG_LOADED) || 'hlsFragLoaded';
        recFragHls.off(ev, recFragHandler);
      }
    } catch (e) { /* instance already destroyed */ }
  }
  recFragHls = null;
  recFragHandler = null;
  recFragMode = false;
}
function recStopSegment(reason) {
  // Synchronous stop for v2/v3/v4 segment recording: cancel the poll
  // loop, detach the FRAG_LOADED listener, download whatever was
  // collected, and report like v1.
  if (!recSegActive) return;
  // v4: flush first, while the listener/queue still exist — only
  // fragments already released (i.e. actually seen) are kept, plus
  // the fragment playing at stop time so a very short recording is
  // not empty. Buffered-ahead fragments are discarded by detach.
  if (recFragMode) recFragFlushOnStop();
  recDetachFrag();
  recSegActive = false;
  recSegPolling = false;
  recSegSeq++;
  if (recSegTimer) { clearTimeout(recSegTimer); recSegTimer = null; }
  recDownloadPart();
  recChannel = null;
  updateRecBtn();
  if (reason === 'change') setStatus(S('recStoppedNewChannel'));
  else if (reason === 'stop') setStatus(S('recSaved'));
  else if (reason === 'error') setStatus(S('recFail'), true);
}
function stopRecording(reason) {
  if (recSegActive) { recStopSegment(reason || 'stop'); return; }
  // v4: cancel a pending v1 captureStream retry so it cannot start
  // a recording after the user stopped / changed channel.
  if (recV1RetryTimer) { try { clearTimeout(recV1RetryTimer); } catch (e) { /* already fired */ } recV1RetryTimer = null; }
  recV1Retried = false;
  if (!recRecorder) return;
  const r = recRecorder;
  recRecorder = null;
  recStopReason = reason || 'stop';
  if (recTimer) { clearInterval(recTimer); recTimer = null; }
  try {
    if (r.state === 'inactive') { recFinishStop(); return; }
    r.stop();
  } catch (e) { recFinishStop(); }
}
function recFailOrSegmentFallback() {
  // v1 could not start. For HLS, try the v2 segment fallback; for
  // anything else (or a browser with no MediaRecorder at all on a
  // non-HLS stream) keep the original message.
  const url = currentStreamUrl || (currentChannel && currentChannel.url) || '';
  if (url.toLowerCase().includes('.m3u8')) { startSegmentRecording(url); return; }
  if (!recSupported()) setStatus(S('recNotSupported'), true);
  else setStatus(S('recFail'), true);
}
// v9: on Android/Chrome (hls.js playing an MPEG-TS stream) record the
// broadcast's own fragments and save them as a standard MP4 (see
// rec-mp4.js): original quality, plays and seeks in the phone gallery.
// Browser WebM from MediaRecorder shows 00:00 / won't play in MIUI's
// gallery. If the stream turns out to be fMP4 or encrypted, fall back
// to MediaRecorder before anything was collected.
let recSegFirst = false;
function recMp4Capable() {
  try {
    return typeof window.recTsToMp4 === 'function' && !!window.Mp4Muxer
      && typeof hls !== 'undefined' && !!hls && !preferNativeHls();
  } catch (e) { return false; }
}
function recSegAbortToV1() {
  recDetachFrag();
  recSegActive = false;
  recSegPolling = false;
  recSegSeq++;
  if (recSegTimer) { clearTimeout(recSegTimer); recSegTimer = null; }
  recChunks = [];
  recBytes = 0;
  recChannel = null;
  recSegFirst = false;
  setTimeout(() => { if (!recIsActive()) startRecordingV1(); }, 0);
}
function startRecording() {
  if (recIsActive()) { stopRecording('stop'); return; }
  if (!currentChannel || video.paused) { setStatus(S('recNoChannel'), true); return; }
  const url = currentStreamUrl || (currentChannel && currentChannel.url) || '';
  recSegFirst = false;
  if (url.toLowerCase().includes('.m3u8') && recMp4Capable()) {
    recSegFirst = true;
    recSegTried = false;
    recSuppressFinish = false;
    startSegmentRecording(url);
    return;
  }
  startRecordingV1();
}
function startRecordingV1() {
  if (recIsActive()) return;
  if (!currentChannel || video.paused) { setStatus(S('recNoChannel'), true); return; }
  recV1GotData = false;
  recSegTried = false;
  recSuppressFinish = false;
  if (!recSupported()) { recFailOrSegmentFallback(); return; }
  let stream = null;
  try { stream = video.captureStream ? video.captureStream() : video.mozCaptureStream(); } catch (e) { stream = null; }
  if (!stream || !stream.getTracks || stream.getTracks().length === 0) {
    // v4: on Chrome/Android the capture tracks sometimes appear only
    // once the first frame has rendered — retry once after 1.5s
    // before giving up to the segment fallback. The retry is bound
    // to the same channel and only fires while nothing is recording.
    if (!recV1Retried) {
      recV1Retried = true;
      const ch = currentChannel;
      recV1RetryTimer = setTimeout(() => {
        recV1RetryTimer = null;
        if (recIsActive() || currentChannel !== ch || !currentChannel || video.paused) return;
        startRecordingV1();
      }, 1500);
      return;
    }
    recFailOrSegmentFallback(); return;
  }
  let mime = '';
  try {
    for (const m of REC_MIME_CANDIDATES) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { mime = m; break; }
    }
  } catch (e) { mime = ''; }
  let recorder = null;
  try { recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); } catch (e) { recFailOrSegmentFallback(); return; }
  recMime = recorder.mimeType || mime || 'video/webm';
  recExt = recMime.indexOf('video/mp4') === 0 ? 'mp4' : 'webm';
  recStream = stream;
  recChannel = currentChannel;
  recChunks = [];
  recBytes = 0;
  recPart = 1;
  recStartedAt = Date.now();
  recPartStartedAt = recStartedAt;
  recorder.ondataavailable = (e) => {
    if (e && e.data && e.data.size) {
      recV1GotData = true;
      recChunks.push(e.data);
      recBytes += e.data.size;
      if (recBytes >= REC_PART_MAX_BYTES || Date.now() - recPartStartedAt >= REC_PART_MAX_MS) {
        recDownloadPart();
        recPart += 1;
        recPartStartedAt = Date.now();
      }
    }
    updateRecBtn();
  };
  // If v1 dies immediately with no data at all, it never really
  // recorded — switch to the segment fallback instead of failing.
  // Once real data arrived, an error is a genuine failure.
  // v4: the same applies if the recorder runs but silently delivers
  // no data at all (black/silent capture on some Android builds) —
  // the 1s watchdog below calls this after 10s with no data.
  const recV1EarlyFail = () => {
    if (!recRecorder || recV1GotData || recSegTried) return false;
    if (Date.now() - recStartedAt > 15000) return false;
    recSegTried = true;
    recSuppressFinish = true;
    const r = recRecorder;
    recRecorder = null;
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    try { r.stop(); } catch (e) { /* already stopped */ }
    recFailOrSegmentFallback();
    return true;
  };
  recorder.onerror = () => { if (recRecorder && !recV1EarlyFail()) stopRecording('error'); };
  recorder.onstop = () => {
    if (recSuppressFinish) { recSuppressFinish = false; return; }
    recFinishStop();
  };
  stream.getTracks().forEach((t) => {
    try { t.onended = () => { if (recRecorder && !recV1EarlyFail()) stopRecording('error'); }; } catch (e) { /* track has no onended */ }
  });
  try { recorder.start(REC_TIMESLICE_MS); } catch (e) { recFailOrSegmentFallback(); return; }
  recRecorder = recorder;
  recV1Retried = false; // a fresh attempt may use its retry again
  // v4 watchdog: a recorder that runs but never delivers a chunk
  // (silent black capture) must fall back to segments, not sit
  // forever producing an empty file.
  recTimer = setInterval(() => {
    updateRecBtn();
    if (!recV1GotData && Date.now() - recStartedAt > 10000) recV1EarlyFail();
  }, 1000);
  updateRecBtn();
  setStatus(S('recRecording') + ' — ' + (recChannel ? recChannel.name : ''));
}
// --- v2: HLS segment recording (fallback) ---
// Fetches the .m3u8 playlist directly and downloads each new .ts
// segment in order. This needs no captureStream/MediaRecorder, so it
// works where v1 refuses to start — as long as the playlist and its
// segments allow cross-origin fetch (CORS *). Encrypted streams
// (EXT-X-KEY) and fMP4/.m4s streams cannot be recorded this way.
function recResolveUrl(uri, base) {
  try { return new URL(uri, base).href; } catch (e) { return uri; }
}
async function recFetchText(url) {
  const res = await fetch(url);
  if (!res || !res.ok) throw new Error('playlist fetch failed: ' + (res && res.status));
  return await res.text();
}
function recPickVariant(masterText, masterUrl) {
  const lines = masterText.split(/\r?\n/);
  let best = null;
  let bestBw = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] || '').trim();
    if (line.indexOf('#EXT-X-STREAM-INF') !== 0) continue;
    const bwMatch = line.match(/BANDWIDTH=(\d+)/);
    const bw = bwMatch ? parseInt(bwMatch[1], 10) : 0;
    let j = i + 1;
    while (j < lines.length && ((lines[j] || '').trim() === '' || (lines[j] || '').trim().charAt(0) === '#')) j++;
    const uri = j < lines.length ? (lines[j] || '').trim() : '';
    if (!uri) continue;
    if (bw >= bestBw) { bestBw = bw; best = recResolveUrl(uri, masterUrl); }
  }
  return best;
}
function recParseMedia(text, baseUrl) {
  if (text.indexOf('#EXT-X-KEY') !== -1) return { encrypted: true, segments: [], target: 6 };
  if (text.indexOf('#EXT-X-MAP') !== -1) return { fmp4: true, segments: [], target: 6 };
  const targetMatch = text.match(/#EXT-X-TARGETDURATION:\s*(\d+)/);
  const target = targetMatch ? parseInt(targetMatch[1], 10) : 6;
  const segments = [];
  text.split(/\r?\n/).forEach((raw) => {
    const line = (raw || '').trim();
    if (!line || line.charAt(0) === '#') return;
    segments.push(recResolveUrl(line, baseUrl));
  });
  return { encrypted: false, fmp4: false, segments, target: target || 6 };
}
async function recSegFetchNew(mediaUrl, seq) {
  // One poll: re-fetch the media playlist and download every .ts
  // segment we have not seen yet, in playlist order.
  const text = await recFetchText(mediaUrl);
  if (seq !== recSegSeq || !recSegActive) return;
  const parsed = recParseMedia(text, mediaUrl);
  if (parsed.encrypted || parsed.fmp4) throw new Error('segment recording unsupported for this stream');
  // v4 DVR safety: only ever take segments from the playlist tail
  // (~30s of video). A DVR playlist (e.g. Russia Today: ~10,800
  // segments / 12 hours) lists hours of old segments — taking
  // "everything unseen" would download the whole window and the
  // file would contain content from hours before the user pressed
  // Record. The tail slides forward with the playlist, so polling
  // still catches every new segment.
  const tail = parsed.segments.filter((u) => u.toLowerCase().indexOf('.ts') !== -1).slice(-recSegTailCount(parsed.target));
  const fresh = tail.filter((u) => !recSegSeen.has(u));
  for (const u of fresh) {
    if (seq !== recSegSeq || !recSegActive) return;
    const res = await fetch(u);
    if (!res || !res.ok) continue; // skip one bad segment, keep the rest
    const buf = await res.arrayBuffer();
    if (seq !== recSegSeq || !recSegActive) return;
    if (!buf || !buf.byteLength) continue;
    recSegSeen.add(u);
    recChunks.push(buf);
    recBytes += buf.byteLength;
    if (recBytes >= REC_PART_MAX_BYTES || Date.now() - recPartStartedAt >= REC_PART_MAX_MS) {
      recDownloadPart();
      recPart += 1;
      recPartStartedAt = Date.now();
    }
    updateRecBtn();
  }
  return parsed.target;
}
function recSegSchedule(mediaUrl, seq, delayMs) {
  if (seq !== recSegSeq || !recSegActive) return;
  if (recSegTimer) clearTimeout(recSegTimer);
  recSegTimer = setTimeout(async () => {
    if (seq !== recSegSeq || !recSegActive) return;
    try {
      recSegFailCount = 0;
      const target = await recSegFetchNew(mediaUrl, seq);
      if (seq !== recSegSeq || !recSegActive) return;
      recSegSchedule(mediaUrl, seq, Math.max(2000, (target || 6) * 1000));
    } catch (e) {
      // A few bad polls (flaky network) are tolerated; persistent
      // failure means the stream is gone — stop with an error.
      recSegFailCount++;
      if (recSegFailCount >= 3) { if (recSegActive) recStopSegment('error'); return; }
      recSegSchedule(mediaUrl, seq, 3000);
    }
  }, delayMs);
}
// --- v4: time-gated fragment release + backfill ---
// hls.js downloads fragments up to ~30s (maxBufferLength) BEFORE
// they are shown, so committing a fragment when it loads puts the
// file ~a buffer ahead of the picture. These helpers hold fragments
// in recFragPending and release each one only when the player
// actually starts playing it (video.currentTime >= frag.start).
function recFragNow() {
  try {
    return (video && typeof video.currentTime === 'number' && !isNaN(video.currentTime)) ? video.currentTime : null;
  } catch (e) { return null; }
}
function recFragLiveDelayMs() {
  // Live edge minus picture position, in ms, or null if unknowable.
  // Guarded: hls.liveSyncPosition and video.seekable may not exist.
  try {
    const t = recFragNow();
    if (t === null) return null;
    let edge = null;
    try { if (typeof hls !== 'undefined' && hls && typeof hls.liveSyncPosition === 'number' && !isNaN(hls.liveSyncPosition)) edge = hls.liveSyncPosition; } catch (e) { edge = null; }
    if (edge === null) {
      try {
        if (video && video.seekable && video.seekable.length) {
          const e2 = video.seekable.end(video.seekable.length - 1);
          if (typeof e2 === 'number' && !isNaN(e2)) edge = e2;
        }
      } catch (e) { edge = null; }
    }
    if (edge === null) return null;
    const d = (edge - t) * 1000;
    return (d > 0 && d < 120000) ? d : null;
  } catch (e) { return null; }
}
function recFragQueue(chunk, sn, start, duration) {
  // Insert one loaded fragment into the pending queue, kept sorted
  // by playback start (then sn) so release is always in order even
  // when the backfill and FRAG_LOADED interleave.
  const releaseAt = (start === null && recLiveDelayMs !== null) ? Date.now() + recLiveDelayMs : null;
  recFragPending.push({ chunk, sn, start, duration, releaseAt });
  recFragPending.sort((a, b) => {
    const sa = (typeof a.start === 'number') ? a.start : 1e9;
    const sb = (typeof b.start === 'number') ? b.start : 1e9;
    if (sa !== sb) return sa - sb;
    const na = (typeof a.sn === 'number') ? a.sn : 1e9;
    const nb = (typeof b.sn === 'number') ? b.sn : 1e9;
    return na - nb;
  });
}
function recFragReleaseDue() {
  // Commit every pending fragment whose playback time has arrived.
  // The queue is sorted, so stop at the first one not yet due.
  try {
    if (!recSegActive || !recFragMode || !recFragPending.length) return;
    const t = recFragNow();
    const now = Date.now();
    let i = 0;
    while (i < recFragPending.length) {
      const p = recFragPending[i];
      let due = false;
      if (t !== null && typeof p.start === 'number') due = t >= p.start - 0.25;
      else if (typeof p.releaseAt === 'number') due = now >= p.releaseAt;
      else due = true; // no timing info at all: release, don't stall forever
      if (!due) break;
      recFragCommit(p);
      i++;
    }
    if (i) recFragPending.splice(0, i);
  } catch (e) { /* release must never break playback */ }
}
function recFragFlushOnStop() {
  // On stop, keep only what was actually seen. If nothing was
  // released yet (very short recording), commit the fragment playing
  // at stop time — or, if its start is unknown, the earliest queued
  // one — so the file is not empty. Buffered-ahead fragments stay
  // in the queue and are discarded by recDetachFrag.
  try {
    if (!recFragMode || !recFragPending.length) return;
    recFragReleaseDue();
    // Keep every queued fragment that had started playing by the
    // moment Stop was pressed (start < now). The release ticker runs
    // every 500ms, so the fragment on screen at stop is often still
    // queued — dropping it cut the last few seconds off the file.
    const tStop = recFragNow();
    if (tStop !== null) {
      let k = 0;
      while (k < recFragPending.length) {
        const p = recFragPending[k];
        if (typeof p.start === 'number' && p.start < tStop) {
          // the on-screen fragment at Stop: keep it only if at least
          // half of it was actually watched
          const half = (typeof p.duration === 'number' && p.duration > 0) ? p.duration / 2 : 0;
          if (tStop - p.start >= half) recFragCommit(p);
          recFragPending.splice(k, 1);
          continue;
        }
        k++;
      }
      // The ticker may already have committed the fragment on screen
      // at Stop; drop it again if less than half of it was watched
      // (never leave the file empty).
      const lc = recFragLastCommit;
      if (lc && recChunks.length > 1 && recChunks[recChunks.length - 1] === lc.chunk
        && typeof lc.start === 'number' && typeof lc.duration === 'number' && lc.duration > 0
        && tStop - lc.start < lc.duration / 2) {
        recChunks.pop();
        try { recBytes -= lc.chunk.byteLength || 0; } catch (e) { /* size unknown */ }
      }
    }
    if (recChunks.length) return;
    const t = recFragNow();
    let idx = -1;
    if (t !== null) {
      for (let i = 0; i < recFragPending.length; i++) {
        const p = recFragPending[i];
        if (typeof p.start === 'number' && typeof p.duration === 'number' && t >= p.start && t < p.start + p.duration) { idx = i; break; }
      }
    }
    if (idx < 0) idx = 0;
    recSegAddChunk(recFragPending[idx].chunk);
    recFragPending.splice(idx, 1);
  } catch (e) { /* stop must never fail */ }
}
async function recFragBackfill(seq) {
  // v4: the fragment playing at record start was already buffered
  // BEFORE Record was pressed, so FRAG_LOADED never fires for it —
  // without this, the file would start ~a buffer (~30s) into the
  // recording. Enumerate the fragments hls.js currently holds
  // (hls.levels[].details.fragments, guarded — this is internal
  // hls.js state and may be absent) and fetch the ones not yet
  // fully played, by URL (same CORS requirement as polling).
  // Best-effort: any failure just means those fragments are missed.
  try {
    if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
    let frags = null;
    try {
      const lv = (typeof hls !== 'undefined' && hls && hls.levels) ? hls.levels : null;
      if (!lv || !lv.length) return;
      let idx = -1;
      try { if (typeof hls.currentLevel === 'number' && hls.currentLevel >= 0 && hls.currentLevel < lv.length) idx = hls.currentLevel; } catch (e) { idx = -1; }
      const order = idx >= 0 ? [idx].concat(lv.map((_, i) => i).filter((i) => i !== idx)) : lv.map((_, i) => i);
      for (const i of order) {
        const det = lv[i] && lv[i].details;
        if (det && det.fragments && det.fragments.length) { frags = det.fragments; break; }
      }
    } catch (e) { return; }
    if (!frags) return;
    const t = recFragNow();
    for (const f of frags) {
      if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
      try {
        if (!f || (f.type && f.type !== 'main')) continue;
        const u = f.url || '';
        if (!u || u.toLowerCase().indexOf('.m4s') !== -1) continue;
        if (f.decryptdata && f.decryptdata.uri) continue;
        const start = (typeof f.start === 'number') ? f.start : null;
        const dur = (typeof f.duration === 'number') ? f.duration : null;
        if (t !== null && start !== null && dur !== null && start + dur <= t) continue;
        const sn = (typeof f.sn === 'number') ? f.sn : null;
        const key = u || ('sn:' + sn + ':' + start);
        if (recSegSeen.has(key)) continue;
        const res = await fetch(u);
        if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
        if (!res || !res.ok) continue;
        const buf = await res.arrayBuffer();
        if (!buf || !buf.byteLength) continue;
        if (recSegSeen.has(key)) continue;
        recSegSeen.add(key);
        if (sn !== null && sn > recFragLastSn) recFragLastSn = sn;
        recFragQueue(buf, sn, start, dur);
        recFragGotData = true;
        if (recFragTimer) { try { clearTimeout(recFragTimer); } catch (e) { /* already fired */ } recFragTimer = null; }
      } catch (e) { /* one bad backfill segment must not stop the rest */ }
    }
  } catch (e) { /* backfill is best-effort */ }
}
// How many playlist-tail segments the polling fallback may take at
// once — enough for ~30s of video, never the whole playlist. DVR
// playlists (e.g. Russia Today's, ~10,800 segments / 12 hours)
// would otherwise be downloaded in full and the file would contain
// hours of content the user never saw.
function recSegTailCount(target) {
  const n = Math.round(30 / (target || 6));
  return Math.min(10, Math.max(3, n));
}

async function startSegmentRecording(url) {
  // Entry point for the v2/v3 fallback. Non-HLS callers must not
  // reach here (recFailOrSegmentFallback guards that).
  // v3: prefer FRAG_LOADED capture when hls.js is the player, so
  // the file contains the fragments the player actually plays, in
  // playback order, from the fragment playing at record start
  // onward — not the live-edge playlist, which is ~30-60s ahead of
  // what the user sees. Only if no fragment arrives within 10s
  // (or there is no hls.js instance) do we fall back to polling,
  // with an explicit offset warning (recSegOffset).
  // v4: hold loaded fragments in a pending queue and commit each
  // only when the player starts playing it (time-gated release),
  // backfill the fragments already buffered at record start, and
  // cap polling to the playlist tail — a DVR playlist (Russia
  // Today: ~10,800 segments / 12h) must never be downloaded whole.
  if (recIsActive()) return;
  recSegSeq++;
  const seq = recSegSeq;
  recSegActive = true;
  recSegTried = true;
  recSegSeen = new Set();
  recSegFailCount = 0;
  recSegPolling = false;
  recSegUrl = url;
  recFragGotData = false;
  recFragLastSn = -1;
  recFragMode = false;
  recFragHls = null;
  recFragHandler = null;
  recFragPending = [];
  recLiveDelayMs = null;
  recMime = 'video/mp2t';
  recExt = 'ts';
  recChannel = currentChannel;
  recChunks = [];
  recBytes = 0;
  recPart = 1;
  recStartedAt = Date.now();
  recPartStartedAt = recStartedAt;
  updateRecBtn();
  setStatus(S('recSegmentMode') + ' — ' + (recChannel ? recChannel.name : ''));
  let fragHls = null;
  try {
    fragHls = (typeof hls !== 'undefined' && hls && typeof hls.on === 'function'
      && window.Hls && window.Hls.Events && window.Hls.Events.FRAG_LOADED) ? hls : null;
  } catch (e) { fragHls = null; }
  if (fragHls) {
    recFragHls = fragHls;
    recFragMode = true;
    recFragHandler = (_event, data) => {
      try {
        if (!recSegActive || !recFragMode || seq !== recSegSeq) return;
        const d = data || {};
        const frag = d.frag || {};
        // Only main video fragments: audio/subtitle fragments would
        // corrupt the concatenated .ts.
        if (frag.type && frag.type !== 'main') return;
        const fragUrl = frag.url || '';
        // fMP4 (.m4s) and encrypted fragments cannot go in a .ts.
        if ((fragUrl && fragUrl.toLowerCase().indexOf('.m4s') !== -1) || (frag.decryptdata && frag.decryptdata.uri)) {
          if (recSegFirst && !recChunks.length) { recSegAbortToV1(); return; }
          recStopSegment('error'); return;
        }
        const sn = (typeof frag.sn === 'number') ? frag.sn : null;
        if (sn !== null && sn <= recFragLastSn) return; // already collected / played
        // Skip fragments that finished playing before record start.
        // Keep the fragment playing now (start <= now < end) and
        // every fragment the player loads after it.
        let t = null;
        try { t = (video && typeof video.currentTime === 'number' && !isNaN(video.currentTime)) ? video.currentTime : null; } catch (e) { t = null; }
        if (t !== null && typeof frag.start === 'number' && typeof frag.duration === 'number') {
          if (frag.start + frag.duration <= t) return;
        }
        const payload = d.payload;
        // Duck-typed, not instanceof: hls.js may hand over a buffer
        // from another realm (worker/transmuxer), where instanceof
        // ArrayBuffer/Blob fails even though the payload is usable.
        // Blob accepts any ArrayBuffer / ArrayBufferView / Blob part.
        let chunk = null;
        if (payload && typeof payload === 'object') {
          if (typeof payload.byteLength === 'number' && payload.byteLength > 0) chunk = payload;
          else if (typeof payload.size === 'number' && payload.size > 0 && typeof payload.arrayBuffer === 'function') chunk = payload;
        }
        // v7: copy the bytes NOW. hls.js hands this same ArrayBuffer
        // to its transmux worker as a transferable right after this
        // event, which detaches it (byteLength becomes 0) — every
        // fragment loaded after Record was pressed used to end up as
        // an empty chunk, so files were seconds short. If the copy
        // fails or comes back empty, re-fetch the fragment by URL
        // (normally served from the browser cache).
        if (chunk && typeof chunk.byteLength === 'number') {
          try { chunk = chunk.slice(0); } catch (e) { chunk = null; }
          if (chunk && !chunk.byteLength) chunk = null;
        }
        const key = fragUrl || ('sn:' + sn + ':' + frag.start);
        if (recSegSeen.has(key)) return;
        recSegSeen.add(key);
        if (sn !== null && sn > recFragLastSn) recFragLastSn = sn;
        recFragGotData = true;
        if (recFragTimer) { try { clearTimeout(recFragTimer); } catch (e) { /* already fired */ } recFragTimer = null; }
        const fStart = (typeof frag.start === 'number') ? frag.start : null;
        const fDur = (typeof frag.duration === 'number') ? frag.duration : null;
        if (chunk) {
          // v4: do NOT commit yet — hold until the player actually
          // starts playing this fragment (recFragReleaseDue, 500ms).
          recFragQueue(chunk, sn, fStart, fDur);
        } else if (fragUrl) {
          fetch(fragUrl).then((res) => (res && res.ok) ? res.arrayBuffer() : null).then((buf) => {
            if (!buf || !buf.byteLength || !recSegActive || !recFragMode || seq !== recSegSeq) return;
            recFragQueue(buf, sn, fStart, fDur);
          }).catch(() => { /* one missed fragment must not stop recording */ });
        }
      } catch (e) { /* a bad fragment must never break playback */ }
    };
    try {
      fragHls.on(window.Hls.Events.FRAG_LOADED, recFragHandler);
    } catch (e) {
      recDetachFrag();
      startSegmentPolling(url, seq);
      return;
    }
    // v4: measure the live delay once, start the release ticker,
    // and backfill the fragments hls.js already buffered before
    // Record was pressed (FRAG_LOADED never fires for those).
    recLiveDelayMs = recFragLiveDelayMs();
    recFragT0 = recFragNow();
    recFragLastCommit = null;
    recFragReleaseTimer = setInterval(() => { try { recFragReleaseDue(); } catch (e) { /* never break playback */ } }, 500);
    recFragBackfill(seq);
    // No fragment within ~10s (player stalled, or hls.js already
    // buffered everything it needs): do NOT blindly fall back to
    // polling — on DVR playlists (e.g. Russia Today, ~12h of
    // segments) polling used to dump the whole window into the
    // file. If the player is actually playing with buffered data,
    // the buffer is simply full and the next fragment loads only
    // when playback advances — stay in frag mode and wait longer
    // (up to ~30s). Only when the player is NOT playing do we try
    // polling (now capped to the playlist tail), and if even that
    // wait produces nothing, fail cleanly instead of guessing.
    let recFragWaits = 0;
    const recFragWait = () => {
      if (!recSegActive || seq !== recSegSeq || !recFragMode) return;
      if (recFragGotData) return;
      let playing = false;
      try {
        playing = !!video && !video.paused && video.readyState >= 2
          && video.buffered && video.buffered.length > 0;
      } catch (e) { playing = false; }
      if (playing && recFragWaits < 2) {
        recFragWaits++;
        recFragTimer = setTimeout(recFragWait, 10000);
        return;
      }
      if (playing) {
        // Player is fine but hls.js gave us nothing to record in
        // ~30s — fail cleanly rather than record the wrong content.
        recStopSegment('error');
        return;
      }
      recDetachFrag();
      startSegmentPolling(url, seq);
    };
    recFragTimer = setTimeout(recFragWait, 10000);
    return;
  }
  // No hls.js instance (native HLS / direct): polling is the only
  // segment source available.
  startSegmentPolling(url, seq);
}
async function startSegmentPolling(url, seq) {
  // v2 polling path, used only when FRAG_LOADED capture is not
  // available or produced nothing in 10s. Downloads the live-edge
  // playlist segments, so the file can be a few seconds ahead of
  // what the user sees — the status says so (recSegOffset).
  if (!recSegActive || seq !== recSegSeq) return;
  recSegPolling = true;
  recSegSeen = new Set();
  recSegFailCount = 0;
  setStatus(S('recSegmentMode') + ' — ' + (recChannel ? recChannel.name : '') + ' · ' + S('recSegOffset'));
  try {
    let playlistUrl = url;
    let text = await recFetchText(url);
    if (seq !== recSegSeq || !recSegActive) return;
    if (text.indexOf('#EXT-X-STREAM-INF') !== -1) {
      const variant = recPickVariant(text, url);
      if (!variant) throw new Error('no variant in master playlist');
      playlistUrl = variant;
      text = await recFetchText(variant);
      if (seq !== recSegSeq || !recSegActive) return;
    }
    const parsed = recParseMedia(text, playlistUrl);
    if (parsed.encrypted || parsed.fmp4) throw new Error('segment recording unsupported for this stream');
    const mediaSegs = parsed.segments.filter((u) => u.toLowerCase().indexOf('.ts') !== -1);
    if (!mediaSegs.length) throw new Error('no .ts segments in playlist');
    // v4 DVR safety: download ONLY the tail of the playlist (~30s),
    // never the whole list. Russia Today's media playlist holds
    // ~10,800 segments (12 hours of DVR); downloading all of them
    // used to produce a file of completely different content.
    for (const u of mediaSegs.slice(-recSegTailCount(parsed.target))) {
      if (seq !== recSegSeq || !recSegActive) return;
      const res = await fetch(u);
      if (!res || !res.ok) continue;
      const buf = await res.arrayBuffer();
      if (seq !== recSegSeq || !recSegActive) return;
      if (!buf || !buf.byteLength) continue;
      recSegSeen.add(u);
      recChunks.push(buf);
      recBytes += buf.byteLength;
      updateRecBtn();
    }
    if (!recChunks.length) throw new Error('no segments downloaded');
    recSegSchedule(playlistUrl, seq, Math.max(2000, (parsed.target || 6) * 1000));
  } catch (e) {
    if (seq !== recSegSeq) return; // stopped meanwhile — stay quiet
    recDetachFrag();
    recSegActive = false;
    recSegPolling = false;
    recSegSeq++;
    if (recSegTimer) { clearTimeout(recSegTimer); recSegTimer = null; }
    recChunks = [];
    recBytes = 0;
    recChannel = null;
    updateRecBtn();
    setStatus(S('recFail'), true);
  }
}
if (recBtn) recBtn.addEventListener('click', () => {
  if (recIsActive()) stopRecording('stop');
  else startRecording();
});
window.addEventListener('beforeunload', (e) => {
  if (recIsActive()) { e.preventDefault(); e.returnValue = ''; }
});

let deepLinkChannel = null;
try {
  const chParam = new URLSearchParams(location.search).get('ch');
  if (chParam) deepLinkChannel = decodeChannelLink(chParam);
} catch (e) { deepLinkChannel = null; }

// --- Audio-only mode ---
// Hides the video surface (logo + name overlay) and, where the
// stream allows it, actually saves bandwidth: an audio-only
// rendition (EXT-X-MEDIA TYPE=AUDIO with its own URI) is preferred,
// else the lowest video variant. Single-rendition streams keep
// downloading video data — the overlay still helps battery/screen,
// but the bandwidth saving there is limited (stated in the report).
// Cycling the quality selector exits audio-only mode.
let audioOnly = false;
let audioRenditions = [];
let audioSwitchedStream = false;

function showAudioOverlay(c) {
  if (!audioOverlay) return;
  if (audioName) audioName.textContent = c ? displayChannelName(c) : '';
  if (audioLogo) {
    if (c && c.logo) { audioLogo.src = c.logo; audioLogo.hidden = false; }
    else audioLogo.hidden = true;
  }
  audioOverlay.hidden = false;
}

function hideAudioOverlay() {
  if (audioOverlay) audioOverlay.hidden = true;
}

function setAudioOnly(on) {
  if (!currentChannel) return;
  audioOnly = !!on;
  if (audioBtn) audioBtn.classList.toggle('on', audioOnly);
  if (audioOnly) {
    showAudioOverlay(currentChannel);
    let target = null;
    if (audioRenditions.length) target = audioRenditions[0];
    else if (qualityLevels.length > 1) {
      qualitySel = qualityLevels.length; // lowest variant
      updateQualityBtn();
      target = qualityLevels[qualityLevels.length - 1].url;
    }
    if (target) {
      audioSwitchedStream = true;
      setStatus(S('playing'));
      resetPlayer();
      loadStream(target, playSeq);
    }
  } else {
    hideAudioOverlay();
    if (audioSwitchedStream) {
      audioSwitchedStream = false;
      qualitySel = 0;
      updateQualityBtn();
      setStatus(S('playing'));
      resetPlayer();
      // Restore the master — through the proxy if this play is proxied
      // (rendition/variant URLs parsed from the proxied playlist are
      // already proxied; the master URL is not).
      loadStream(proxyMode ? proxiedUrl(currentChannel.url) : currentChannel.url, playSeq);
    }
  }
}
if (audioBtn) audioBtn.addEventListener('click', () => setAudioOnly(!audioOnly));

// Parse audio-only renditions (EXT-X-MEDIA TYPE=AUDIO ... URI="...")
// from a master playlist. Returns absolute URIs.
function parseAudioRenditions(text, masterUrl) {
  const out = [];
  try {
    for (const raw of String(text).split('\n')) {
      const line = raw.trim();
      if (!line.startsWith('#EXT-X-MEDIA')) continue;
      if (!/TYPE=AUDIO/.test(line)) continue;
      const m = /URI="([^"]+)"/.exec(line);
      if (!m) continue;
      try { out.push(new URL(m[1], masterUrl).href); } catch (e) { /* bad URI */ }
    }
  } catch (e) { return []; }
  return out;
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
  // Only guide-bearing views trigger the lazy fetch.
  if (['fas', 'sa', 'ae', 'ar', 'fav'].includes(currentFeed) || query.trim().length >= 2) ensureEpg();
  document.querySelectorAll('.item-epg').forEach((el) => {
    const text = epgLineText({ tvgId: el.dataset.tvgid || null, name: el.dataset.name || '' });
    el.textContent = text;
    el.hidden = !text;
  });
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
  setBtnName(qualityBtn, qualityLabel());
}

// Icon-only quality button: the chosen value flashes as a small
// toast over the video instead of sitting as text in the button.
let qualityToastTimer = null;
function showQualityToast() {
  const toast = document.getElementById('qualityToast');
  if (!toast) return;
  toast.textContent = qualityLabel();
  toast.hidden = false;
  if (qualityToastTimer) clearTimeout(qualityToastTimer);
  qualityToastTimer = setTimeout(() => { toast.hidden = true; }, 1600);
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
  resetCatchup();
  audioRenditions = [];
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
    probeCatchup(masterUrl, seq, text);
    qualityLevels = parseMasterPlaylist(text, masterUrl);
    audioRenditions = parseAudioRenditions(text, masterUrl);
  } catch (e) {
    qualityLevels = [];
    audioRenditions = [];
  }
  if (seq === playSeq) updateQualityBtn();
}

// --- Catchup / بازپخش (2026-12-31) ---
// Some channels' HLS playlists carry a long DVR window (the
// playlist lists hours of segments — EXT-X-PLAYLIST-TYPE:EVENT or
// just a big sliding window), so the viewer can seek back hours
// with no server help. Others mark catchup in the m3u row
// (catchup-source URL template). We probe the real playlist after
// play() starts and only show the catchup control when the
// window is at least 30 minutes — most channels have a 1-3
// minute window and honestly get no button. Seeking uses the
// media element's seekable range (works on hls.js AND native
// HLS: LG webOS / iOS included); template channels reload with
// the constructed catchup URL instead.
const CATCHUP_MIN_WINDOW = 1800; // 30 min
const CATCHUP_OFFSETS = [1800, 3600, 7200, 14400, 21600];
let catchupWindow = 0;   // seconds we can go back (0 = unsupported)
let catchupOffset = 0;   // current offset from live (0 = live)
let catchupBaseUrl = ''; // stream URL probed for this channel
let catchupTemplate = ''; // catchup-source template, if the row had one

function parsePlaylistWindow(text) {
  // Sum of EXTINF durations = how far back the playlist reaches.
  let total = 0;
  let segments = 0;
  let playlistType = '';
  const lines = String(text || '').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF:')) {
      const d = parseFloat(line.slice(8));
      if (d > 0) { total += d; segments++; }
    } else if (line.startsWith('#EXT-X-PLAYLIST-TYPE:')) {
      playlistType = line.slice(21).trim();
    }
  }
  return { windowSec: Math.floor(total), segments, playlistType };
}

function catchupOffsets() {
  // Offsets that fit inside the probed window (keep 2 min of
  // headroom so the target is never exactly at the window edge,
  // which slides forward while the user decides).
  return CATCHUP_OFFSETS.filter((o) => o <= catchupWindow - 120);
}

function catchupOffsetLabel(offset) {
  if (!offset) return S('catchupLive');
  if (offset < 3600) return num(Math.round(offset / 60)) + ' ' + S('catchupMin');
  const h = offset / 3600;
  return num(Number.isInteger(h) ? h : h.toFixed(1)) + ' ' + S('catchupHour');
}

function resetCatchup() {
  catchupWindow = 0;
  catchupOffset = 0;
  catchupBaseUrl = '';
  catchupTemplate = '';
  updateCatchupBtn();
}

// Probe the channel's playlist for a DVR window. Called from
// fetchQualityLevels with the master text already in hand: a
// media playlist is parsed directly; a master playlist's lowest
// variant is fetched (window is the same across variants, the
// lowest is the cheapest to ask). A catchup-source template on
// the channel row counts as support without a probe.
async function probeCatchup(masterUrl, seq, masterText) {
  catchupBaseUrl = masterUrl;
  const ch = currentChannel;
  if (ch && ch.catchupSource && /\{(utc|start|end|offset|timestamp)\}|\$\{(start|end|offset)\}/.test(ch.catchupSource)) {
    catchupTemplate = ch.catchupSource;
    const days = parseFloat(ch.catchupDays);
    catchupWindow = days > 0 ? Math.floor(days * 86400) : 21600;
    if (seq === playSeq) updateCatchupBtn();
    return;
  }
  try {
    let info = parsePlaylistWindow(masterText);
    if (!info.segments) {
      const variants = parseMasterPlaylist(masterText, masterUrl);
      if (!variants.length) return;
      const variantUrl = variants[variants.length - 1].url;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      let res;
      try {
        res = await fetch(variantUrl, { signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
      }
      if (!res || !res.ok || seq !== playSeq) return;
      info = parsePlaylistWindow(await res.text());
    }
    if (seq !== playSeq) return;
    catchupWindow = info.windowSec >= CATCHUP_MIN_WINDOW ? info.windowSec : 0;
  } catch (e) {
    catchupWindow = 0;
  }
  if (seq === playSeq) updateCatchupBtn();
}

function buildCatchupUrl(template, offset) {
  const now = Math.floor(Date.now() / 1000);
  const start = now - offset;
  return template
    .replace(/\$\{start\}|\{start\}|\{utc\}|\{timestamp\}/g, String(start))
    .replace(/\$\{end\}|\{end\}/g, String(now))
    .replace(/\$\{offset\}|\{offset\}/g, String(offset))
    .replace(/\{duration\}/g, String(offset));
}

// Seek inside the DVR window. Returns true when the seek was
// applied. The live edge is seekable.end; hls.js and native HLS
// both expose the full playlist window there once the manifest
// is parsed. If the element does not know its seekable range
// yet, say so honestly instead of pretending.
function seekToOffset(offset) {
  if (!currentChannel) return false;
  if (catchupTemplate) {
    catchupOffset = offset;
    updateCatchupBtn();
    if (!offset) { reloadCatchupLive(); return true; }
    setCatchupStatus(S('catchupLabel') + ': '
      + S('catchupAgo').replace('{t}', catchupOffsetLabel(offset)));
    resetPlayer();
    loadStream(buildCatchupUrl(catchupTemplate, offset), playSeq);
    return true;
  }
  let start = null;
  let end = null;
  try {
    if (video.seekable && video.seekable.length) {
      start = video.seekable.start(0);
      end = video.seekable.end(video.seekable.length - 1);
    }
  } catch (e) { /* seekable unavailable */ }
  if (end === null || !isFinite(end)) {
    setCatchupStatus(S('playing'));
    return false;
  }
  const target = offset === 0 ? end - 2 : Math.max(start + 1, end - offset);
  try { video.currentTime = target; } catch (e) { return false; }
  catchupOffset = offset;
  updateCatchupBtn();
  try { video.play().catch(() => {}); } catch (e) { /* stub */ }
  setCatchupStatus(offset === 0
    ? S('catchupLive')
    : S('catchupLabel') + ': '
      + S('catchupAgo').replace('{t}', catchupOffsetLabel(offset)));
  return true;
}

// Remote rewind/fast-forward and ± jumps: move relative to the
// current position, clamped to the seekable window. Keeps
// catchupOffset roughly in sync for the badge.
function seekBy(deltaSec) {
  let start = null;
  let end = null;
  try {
    if (video.seekable && video.seekable.length) {
      start = video.seekable.start(0);
      end = video.seekable.end(video.seekable.length - 1);
    }
  } catch (e) { /* seekable unavailable */ }
  if (end === null || !isFinite(end)) return false;
  const target = Math.max(start + 1, Math.min(end - 1, (video.currentTime || end) + deltaSec));
  try { video.currentTime = target; } catch (e) { return false; }
  catchupOffset = Math.max(0, Math.round(end - target));
  if (catchupOffset < 60) catchupOffset = 0;
  updateCatchupBtn();
  return true;
}




// Phone catchup UI: icon button (badge = current offset) toggling
// a chip row [زنده] [-۳۰ دقیقه] [-۱ ساعت] … filtered to the
// probed window. Hidden entirely when the channel has no DVR
// window — no dead button, no fake promise.
function setCatchupStatus(msg) { setStatus(msg); }
function reloadCatchupLive() {
  setStatus(S('catchupLive'));
  resetPlayer();
  loadStream(catchupBaseUrl || (currentChannel && currentChannel.url), playSeq);
}
function updateCatchupBtn() {
  if (!catchupBtn) return;
  const offsets = catchupOffsets();
  catchupBtn.hidden = offsets.length === 0;
  if (!offsets.length && catchupRow) catchupRow.hidden = true;
  setBtnBadge(catchupBtn, catchupOffset ? catchupOffsetLabel(catchupOffset) : '');
  setBtnName(catchupBtn, S('catchupLabel')
    + (catchupOffset ? ': ' + S('catchupAgo').replace('{t}', catchupOffsetLabel(catchupOffset)) : ''));
  if (catchupRow && !catchupRow.hidden) renderCatchupRow();
}
function renderCatchupRow() {
  if (!catchupRow) return;
  catchupRow.innerHTML = '';
  const mk = (offset) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'catchup-chip' + (catchupOffset === offset ? ' active' : '');
    b.textContent = offset === 0
      ? S('catchupLive')
      : S('catchupAgo').replace('{t}', catchupOffsetLabel(offset));
    b.addEventListener('click', () => { seekToOffset(offset); });
    catchupRow.appendChild(b);
  };
  mk(0);
  for (const o of catchupOffsets()) mk(o);
}
if (catchupBtn) {
  catchupBtn.addEventListener('click', () => {
    if (!catchupRow) return;
    catchupRow.hidden = !catchupRow.hidden;
    if (!catchupRow.hidden) renderCatchupRow();
  });
}

// --- DLNA cast (Android app only, 2026-12-31) ---
// The native bridge (MahvarehNative.dlnaDiscover/dlnaCast/
// dlnaStop, in the Android patch) discovers DLNA renderers on
// the LAN via SSDP and sends the stream URL with
// SetAVTransportURI+Play. On web/iOS the bridge does not exist
// and the button stays hidden — browsers cannot do SSDP.
// Results come back through window.__mahvarehDlnaResult(json).
// Subtitles do NOT go to the TV (the TV fetches the raw stream
// itself); the panel says so plainly.
let castDevices = [];
let castActiveId = null;
function castSupported() {
  return typeof window !== 'undefined' && !!window.MahvarehNative
    && typeof window.MahvarehNative.dlnaDiscover === 'function';
}
function updateCastBtn() {
  if (!castBtn) return;
  castBtn.hidden = !castSupported() || !currentChannel
    || !!channelEmbedUrl(currentChannel);
  setBtnName(castBtn, S('castLabel'));
}
function renderCastPanel(state) {
  if (!castPanel) return;
  castPanel.hidden = false;
  if (castTitleEl) castTitleEl.textContent = S('castLabel');
  if (castNoteEl) castNoteEl.textContent = S('castNote');
  if (castStopBtn) {
    castStopBtn.hidden = castActiveId === null;
    castStopBtn.textContent = S('castStop');
  }
  if (!castListEl) return;
  castListEl.innerHTML = '';
  if (state === 'searching') {
    const p = document.createElement('p');
    p.className = 'cast-empty';
    p.textContent = S('castSearching');
    castListEl.appendChild(p);
    return;
  }
  if (!castDevices.length) {
    const p = document.createElement('p');
    p.className = 'cast-empty';
    p.textContent = S('castNone');
    castListEl.appendChild(p);
    return;
  }
  for (const d of castDevices) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cast-device' + (castActiveId === d.id ? ' active' : '');
    b.textContent = d.name || ('TV ' + (d.id + 1));
    b.addEventListener('click', () => startCast(d));
    castListEl.appendChild(b);
  }
}
function startCast(device) {
  if (!currentChannel || !castSupported()) return;
  // The TV fetches the stream itself: send the channel's real
  // URL (never the proxy wrapper, never a blob). A chosen quality
  // variant is fine to send as-is.
  let url = currentChannel.url;
  if (!proxyMode && currentStreamUrl && currentStreamUrl !== url
      && currentStreamUrl.toLowerCase().includes('.m3u8')) {
    url = currentStreamUrl;
  }
  try {
    window.MahvarehNative.dlnaCast(device.id, url, currentChannel.name || '');
  } catch (e) { setStatus(S('castFail'), true); }
}
if (typeof window !== 'undefined') {
  window.__mahvarehDlnaResult = function (json) {
    let msg = null;
    try { msg = JSON.parse(json); } catch (e) { return; }
    if (!msg) return;
    if (msg.type === 'devices') {
      castDevices = Array.isArray(msg.devices) ? msg.devices : [];
      renderCastPanel('done');
    } else if (msg.type === 'cast') {
      if (msg.ok) {
        castActiveId = msg.id;
        const d = castDevices.find((x) => x.id === msg.id);
        setStatus(S('castPlaying') + (d ? d.name : 'TV'));
        try { video.pause(); } catch (e) { /* already paused */ }
        renderCastPanel('done');
      } else {
        setStatus(S('castFail'), true);
      }
    } else if (msg.type === 'stopped') {
      castActiveId = null;
      renderCastPanel('done');
    }
  };
}
if (castBtn) {
  castBtn.addEventListener('click', () => {
    if (!castSupported()) return;
    if (castPanel && !castPanel.hidden) { castPanel.hidden = true; return; }
    castDevices = [];
    renderCastPanel('searching');
    try { window.MahvarehNative.dlnaDiscover(); }
    catch (e) { renderCastPanel('done'); }
  });
}
if (castStopBtn) {
  castStopBtn.addEventListener('click', () => {
    if (castActiveId === null || !castSupported()) return;
    try { window.MahvarehNative.dlnaStop(castActiveId); } catch (e) { /* ignore */ }
    castActiveId = null;
    renderCastPanel('done');
  });
}

// The fail/playing handlers of the current play() — loadStream
// routes its errors through them, so a variant reload fails (and
// recovers) exactly like the original play (same message, same
// «منبع دیگه» button).
let currentFail = null;
let currentPlaying = null;

// Loads a stream URL into the <video> element — native HLS on iOS,
// hls.js elsewhere, direct otherwise. Shared by play() (the master
// URL) and cycleQuality() (a variant URL, or the master URL for
// Auto), so there is ONE code path for both players.
function preferNativeHls() {
  // iPhone / iPad (incl. iPadOS desktop UA) and desktop Safari:
  // native HLS needs no CORS, so keep it first there.
  try {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;
    if (/Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android/.test(ua)) return true;
  } catch (e) { /* no navigator */ }
  return false;
}
// --- Per-load event attribution ---
// beginLoad() installs the element's error/playing handlers BEFORE
// the new resource is assigned, tagged with this load's token. An
// error event is only accepted once THIS load has actually begun
// (its loadstart fired — media events dispatch in queue order, so a
// stale error queued by the previous channel/reset arrives first
// and is ignored), or when the element is already in the terminal
// no-source state for exactly this URL (a genuine failure that
// somehow beat loadstart). Without this, one dead channel's queued
// error landed on every channel selected afterwards.
function normalizedMediaUrl(url) {
  try { return new URL(url, location.href).href; } catch (e) { return String(url || ''); }
}
function isActiveLoad(load) {
  return !!load && activeLoad === load && load.seq === playSeq;
}
function failLoad(load, msg) {
  if (isActiveLoad(load) && currentFail) currentFail(msg);
}
function armLoadOnLoadStart(load) {
  if (load.onLoadStart && video.removeEventListener) {
    video.removeEventListener('loadstart', load.onLoadStart);
  }
  load.onLoadStart = () => {
    if (video.removeEventListener) video.removeEventListener('loadstart', load.onLoadStart);
    if (activeLoad === load) load.armed = true;
  };
  if (video.addEventListener) video.addEventListener('loadstart', load.onLoadStart);
}
function beginLoad(url, seq, nativeSrc, failMsg) {
  if (activeLoad && activeLoad.onLoadStart && video.removeEventListener) {
    video.removeEventListener('loadstart', activeLoad.onLoadStart);
  }
  const load = {
    id: ++loadSeq,
    seq,
    url: normalizedMediaUrl(url),
    nativeSrc: !!nativeSrc,
    failMsg,
    armed: false,
    onLoadStart: null,
  };
  activeLoad = load;
  armLoadOnLoadStart(load);
  video.onplaying = () => {
    if (!isActiveLoad(load)) return;
    // A stale 'playing' from the previous channel must not clear
    // this channel's state before it has even started loading.
    if (!load.armed && video.readyState < 3) return;
    load.armed = true;
    if (currentPlaying) currentPlaying();
  };
  video.onerror = () => {
    if (!isActiveLoad(load)) return;
    if (!load.armed) {
      const terminalForThisUrl = !!video.error && video.networkState === 3
        && (!load.nativeSrc
          || normalizedMediaUrl(video.currentSrc || video.src) === load.url);
      if (!terminalForThisUrl) return; // stale error from the previous load
    }
    failLoad(load, load.failMsg);
  };
  return load;
}

// Native playback attempt with a watchdog: set video.src directly
// (the browser's own HLS stack is not bound by CORS) and judge the
// outcome — 'playing' (or buffered data by the deadline) is success;
// an error event (play()'s onerror), a play() rejection, or
// NATIVE_ATTEMPT_TIMEOUT_MS without progress is failure, routed to
// the fail panel ([VLC] [منبع دیگه] [گزارش] for no-CORS channels).
// Used for known no-CORS streams on Android/desktop and as the
// one-shot fallback when hls.js dies on a network error.
function startNativeAttempt(url, seq, failMsg, load) {
  clearNativeAttempt();
  const attempt = { timer: null };
  nativeAttempt = attempt;
  const onPlaying = () => {
    if (video.removeEventListener) video.removeEventListener('playing', onPlaying);
    if (nativeAttempt === attempt && isActiveLoad(load)) clearNativeAttempt();
  };
  if (video.addEventListener) video.addEventListener('playing', onPlaying);
  attempt.timer = setTimeout(() => {
    if (video.removeEventListener) video.removeEventListener('playing', onPlaying);
    if (nativeAttempt === attempt) nativeAttempt = null;
    if (!isActiveLoad(load)) return;
    // Enough data buffered = the stream works, even if the user
    // paused before 'playing' fired.
    if (video.readyState >= 3) return;
    failLoad(load, failMsg);
  }, NATIVE_ATTEMPT_TIMEOUT_MS);
  video.src = url;
  video.load();
  video.play().catch(() => {
    if (!isActiveLoad(load)) return;
    clearNativeAttempt();
    failLoad(load, failMsg);
  });
}

function loadStream(url, seq) {
  currentStreamUrl = url;
  clearNativeAttempt();
  // proxyMode: the URL is a /p?u=… wrapper — still HLS underneath,
  // and isNoCorsUrl() is false for it (Worker host), so hls.js
  // plays it with full data access.
  const isHls = url.toLowerCase().includes('.m3u8') || proxyMode;
  const noCors = isNoCorsUrl(url);
  // Native HLS only where hls.js cannot run, or on Apple devices
  // (iOS Safari / WKWebView). Android Chrome and recent desktop Chrome
  // also answer canPlayType('…mpegurl') with "maybe", but native HLS
  // there gives the recorder no hls.js fragments to anchor on and a
  // capture stream that is often blocked — the recording then came
  // from the live edge, ~15-30s away from the picture. hls.js first
  // on those browsers for CORS streams; known no-CORS streams skip
  // hls.js entirely (it can never read them) and go straight to the
  // native attempt, and if hls.js cannot load an unknown stream the
  // ERROR handler below falls back to native playback once.
  const nativeOk = isHls && !!video.canPlayType('application/vnd.apple.mpegurl');
  const hlsJsOk = isHls && window.Hls && window.Hls.isSupported();
  const useNativeAttempt = noCors && nativeOk && !preferNativeHls() && !subForceHls;
  const useNative = !useNativeAttempt && nativeOk && (!hlsJsOk || (preferNativeHls() && !subForceHls));
  const useHls = !useNativeAttempt && !useNative && hlsJsOk;
  // Token + handlers first, resource second: a stale error queued
  // by the previous channel can then be told apart from this
  // channel's own failure (see beginLoad).
  const load = beginLoad(url, seq, !useHls,
    noCors && !proxyMode && !preferNativeHls() ? S('nativeFail') : S('playFail'));
  const failShort = () => failLoad(load, S('playFailShort'));
  if (useNativeAttempt) {
    // Android / desktop native attempt for a no-CORS stream (e.g.
    // GEM Series on cp12): the browser's own player may just play
    // it, like iOS does. Quality/recording/subtitles stay hidden
    // for this path (play() handles that) — no data access.
    startNativeAttempt(url, seq, S('nativeFail'), load);
  } else if (useNative) {
    // iOS Safari / WKWebView: native HLS needs NO CORS header, so
    // streams without Access-Control-Allow-Origin (e.g. GEM on
    // abntv.live) play here while hls.js would refuse them. Native
    // first on iOS; hls.js only where native HLS is unavailable.
    video.src = url;
    video.load();
    video.play().catch(failShort);
  } else if (useHls) {
    hls = new window.Hls({ maxBufferLength: 30, backBufferLength: 120 });
    const inst = hls;
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
      if (!isActiveLoad(load)) return;
      video.play().catch(() => {});
    });
    hls.on(window.Hls.Events.ERROR, (_e, data) => {
      if (data.fatal && isActiveLoad(load)) {
        // Subtitles forced hls.js on Apple and it died: subtitles
        // fail honestly and native playback is restored (one
        // reload inside failSubtitles) — video keeps playing.
        if (subForceHls && (subState === 'loading' || subState === 'on')) {
          try { inst.destroy(); } catch (e) { /* already dead */ }
          if (hls === inst) hls = null;
          failSubtitles('subtitleNoAudio', false);
          return;
        }
        // hls.js could not load it (typically a stream without CORS)
        // but the browser can play HLS natively: try that once.
        if (nativeOk && !inst._nativeTried && (!data.type || data.type === window.Hls.ErrorTypes.NETWORK_ERROR)) {
          inst._nativeTried = true;
          try { inst.destroy(); } catch (e) { /* already dead */ }
          if (hls === inst) hls = null;
          // Same load, new resource assignment: re-arm so an error
          // queued by the hls.js attempt cannot fail the native one.
          load.nativeSrc = true;
          load.armed = false;
          load.failMsg = S('playFail');
          armLoadOnLoadStart(load);
          startNativeAttempt(url, seq, S('playFail'), load);
          return;
        }
        // Known no-CORS stream with no native HLS to attempt (e.g. a
        // favorite opened on Firefox): the fail panel's VLC button
        // is the way out, so say so.
        failLoad(load, noCors ? S('nativeFail') : S('playFail'));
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
  // Changing the stream variant ends any in-progress recording.
  if (recIsActive()) stopRecording('change');
  onSubtitleChannelChange();
  if (audioOnly) { audioOnly = false; audioSwitchedStream = false; hideAudioOverlay(); if (audioBtn) audioBtn.classList.remove('on'); }
  qualitySel = (qualitySel + 1) % (qualityLevels.length + 1);
  updateQualityBtn();
  showQualityToast();
  // Reload the player with the chosen variant (or the master URL
  // for Auto). A variant playlist is single-bitrate, so it plays
  // fine on any player — native HLS included.
  // Variant URLs come from the (possibly proxied) master playlist,
  // so they are already proxied; Auto reloads the master itself.
  const url = qualitySel === 0
    ? (proxyMode ? proxiedUrl(currentChannel.url) : currentChannel.url)
    : qualityLevels[qualitySel - 1].url;
  setStatus(S('playing'));
  resetPlayer();
  loadStream(url, playSeq);
}

function play(c, keepTried) {
  if (isAdultChannel(c) && !adultConfirmed) { showAdultWarning(c, keepTried); return; }
  const seq = ++playSeq;
  // A new channel ends any in-progress recording (its part is downloaded).
  if (recIsActive()) stopRecording('change');
  currentChannel = c;
  onSubtitleChannelChange();
  // Fresh tap on a channel starts a new attempt set; «منبع دیگه»
  // keeps the tried list so it never replays a dead stream. A fresh
  // tap also clears any proxy choice — direct playback first,
  // always (quota protection); playViaProxy() re-enters with
  // keepTried and proxyForUrl set to this channel.
  if (keepTried) triedUrls.add(c.url);
  else { triedUrls = new Set([c.url]); proxyForUrl = ''; }
  proxyMode = !!PROXY_BASE && proxyForUrl === c.url;
  failActionsEl.hidden = true;
  nowPlayingEl.hidden = false;
  npNameEl.textContent = displayChannelName(c);
  npGroupEl.textContent = c.group || '';
  favBtn.classList.toggle('fav', favorites.has(c.id));
  idleOverlay.hidden = true;
  fsBtn.hidden = false;
  setStatus(S('playing'));
  // Tool visibility for this channel: no-CORS streams play through
  // the native player (or VLC) with no JavaScript data access, so
  // recording + live subtitles cannot work and hide, while the VLC
  // button appears. Embed channels hide all three (the iframe owns
  // playback). CORS channels are unchanged. A proxied no-CORS
  // stream HAS data access (Worker re-serves with CORS *), so it
  // behaves exactly like a CORS channel.
  const noCors = isNoCorsUrl(c.url);
  const dataAccess = !noCors || proxyMode;
  const isEmbed = !!channelEmbedUrl(c);
  if (vlcBtn) vlcBtn.hidden = !noCors || proxyMode || isEmbed;
  if (recBtn) recBtn.hidden = !dataAccess || isEmbed;
  if (subtitleBtn) subtitleBtn.hidden = !dataAccess || isEmbed;
  if (subSettingsBtn) subSettingsBtn.hidden = !dataAccess || isEmbed;
  if ((!dataAccess || isEmbed) && subSettingsPanel) subSettingsPanel.hidden = true;
  if (pipBtn) pipBtn.hidden = !PIP_SUPPORTED || isEmbed;
  updateCastBtn();
  if (castPanel) castPanel.hidden = true;
  if (catchupRow) catchupRow.hidden = true;
  if (audioBtn) audioBtn.hidden = isEmbed;
  pushHistory(c);
  // Fresh channel: audio-only resets; radio stations show the
  // logo overlay by default (there is no picture to watch).
  audioOnly = c.feed === 'radio';
  audioSwitchedStream = false;
  audioRenditions = [];
  if (audioBtn) audioBtn.classList.toggle('on', audioOnly);
  if (audioOnly) showAudioOverlay(c); else hideAudioOverlay();
  updateNpEpg(c);
  renderList();
  resetQuality();
  resetCatchup();
  resetPlayer();
  const url = c.url;
  const isHls = url.toLowerCase().includes('.m3u8');
  // Dormant iframe embed: the network's official player page owns
  // playback; no stream is loaded into the video element.
  if (isEmbed) {
    currentFail = null;
    currentPlaying = null;
    hideAudioOverlay();
    showEmbedPlayer(c);
    setStatus(S('nowPlaying') + c.name);
    document.getElementById('playerBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  // Only the newest play may show a failure: a stale error from the
  // previous stream must not blank the current one. The failure is
  // also shown once per attempt — duplicate error events from the
  // same dead stream must not re-run the teardown; a later
  // successful 'playing' (e.g. the user taps the native play
  // button) re-arms it for a genuine later failure.
  let failed = false;
  const fail = (msg) => {
    if (seq !== playSeq || failed) return;
    failed = true;
    clearNativeAttempt();
    if (recIsActive()) stopRecording('error');
    // No restore reload: playback just failed; reloading here
    // would resurrect the stream behind the failure panel.
    if (subState === 'loading' || subState === 'on') stopSubtitles(false);
    if (pseudoFs) exitPseudoFullscreen();
    hideAudioOverlay();
    idleOverlay.hidden = false;
    fsBtn.hidden = true;
    setStatus(msg, true);
    // On failure only: show the failure panel — «منبع دیگه» (another
    // source for the same channel, if the client-side search finds
    // one), plus [پخش با پروکسی] (only when the proxy Worker is
    // deployed and this attempt was not already proxied), [VLC] and
    // [گزارش] for no-CORS channels, whose last in-app chance
    // (native playback) just failed.
    if (proxyFailBtn) proxyFailBtn.hidden = !(PROXY_BASE && noCors && !proxyMode);
    if (vlcFailBtn) vlcFailBtn.hidden = !noCors;
    if (reportFailBtn) reportFailBtn.hidden = !noCors;
    failActionsEl.hidden = false;
  };
  currentFail = fail;
  currentPlaying = () => {
    if (seq !== playSeq) return;
    failed = false;
    failActionsEl.hidden = true;
    idleOverlay.hidden = true;
    fsBtn.hidden = false;
    setStatus(S('nowPlaying') + c.name);
  };
  const streamUrl = proxyMode ? proxiedUrl(url) : url;
  // Handlers are installed inside loadStream (beginLoad), before
  // the resource is assigned — assigning video.onerror here, after
  // the load had already started, is what let the previous
  // channel's queued error land on this channel.
  loadStream(streamUrl, seq);
  // Learn the stream's quality variants in the background (the
  // button appears once the master playlist answers, if it has 2+
  // variants). Non-HLS URLs have no master playlist to parse, and a
  // no-CORS master playlist can never be fetched directly — skip
  // both. A proxied master playlist fetches fine (CORS *).
  if (isHls && dataAccess) fetchQualityLevels(streamUrl, seq);
  document.getElementById('playerBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Client-side search across ALL feeds (substring on the channel name,
// case-insensitive — better than the D1 build's prefix-only FTS5).
// Feeds already in memory answer instantly; the rest are fetched in
// the background (bounded concurrency) and results update as they
// arrive. Deduped by URL, capped at 200, sorted by name (adult matches near the end).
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
    // Adult matches near the end of the results too, a few normal
    // matches after them; the cap trims the normal bulk, not the
    // adult block/tail (see orderAdultNearEnd in data.js).
    const ordered = orderAdultNearEnd(matches, SEARCH_CAP);
    matches.length = 0;
    matches.push(...ordered);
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
  else favorites.set(c.id, { id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url, embed: c.embed || null, adult: isAdultChannel(c) });
  if (currentChannel && currentChannel.id === c.id) {
    favBtn.classList.toggle('fav', favorites.has(c.id));
  }
  saveFavorites();
  renderList();
}

async function loadFeed() {
  setStatus(S('loading'));
  countEl.textContent = '';
  feedTotal = 0;
  renderedCount = 0;
  hasMore = false;
  try {
    if (currentFeed === 'fav') {
      channels = [...favorites.values()];
      feedTotal = channels.length;
      feedPhase = 'ready';
      setStatus(channels.length ? '' : S('noFav'));
      renderList();
      return;
    }
    if (!isFeedFresh(currentFeed)) {
      // Uncached feed: clear the old rows and show the skeleton
      // loader until the fetch lands. Cached feeds skip this so
      // switching back to them never flashes placeholders.
      feedPhase = 'loading';
      channels = [];
      renderList();
    }
    const rows = await getFeedRows(currentFeed);
    channels = visibleRows(rows);
    feedTotal = channels.length;
    feedPhase = 'ready';
    setStatus(channels.length ? '' : S('noChannels'));
    renderList();
  } catch (e) {
    feedPhase = 'error';
    channels = [];
    setStatus(S('loadFail'), true);
    renderList();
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
function openReport() {
  if (!currentChannel) return;
  const url = 'https://t.me/watch_satellite_tv_bot';
  try {
    if (IN_TELEGRAM && tg && tg.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank');
  } catch (e) { window.open(url, '_blank'); }
  setStatus(S('reportHint'));
}
reportBtn.addEventListener('click', openReport);
if (reportFailBtn) reportFailBtn.addEventListener('click', openReport);
searchEl.addEventListener('input', () => {
  query = searchEl.value;
  // Search always runs across ALL feeds (debounced, client-side);
  // clearing the box returns to the current feed's own list.
  clearTimeout(searchTimer);
  const q = query.trim();
  if (q.length < 2) {
    allResults = [];
    searchPhase = 'ready';
    setStatus('');
    renderList();
    return;
  }
  setStatus(S('searching'));
  searchPhase = 'loading';
  renderList();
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
      searchPhase = 'ready';
      setStatus(allResults.length ? '' : S('empty'));
      renderList();
    } catch (e) {
      if (seq !== searchSeq) return;
      searchPhase = 'error';
      setStatus(S('loadFail'), true);
      renderList();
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
const adultModalYes = document.getElementById('adultModalYes');
const adultModalNo = document.getElementById('adultModalNo');
if (adultModalYes) adultModalYes.addEventListener('click', confirmAdult);
if (adultModalNo) adultModalNo.addEventListener('click', hideAdultWarning);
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

// Android hardware Back (Capacitor shell): MainActivity asks the
// page first; return true when a step back was taken (fullscreen ->
// inline, install modal -> closed, search -> feed), false at the
// root so Android exits the app.
window.__mahvarehHandleBack = function () {
  if (pseudoFs) { exitPseudoFullscreen(); return true; }
  if (fsElement()) { exitRealFullscreen(); return true; }
  if (installModal && !installModal.hidden) { hideInstallModal(); return true; }
  if (query) {
    query = '';
    if (searchEl) searchEl.value = '';
    allResults = [];
    searchPhase = 'ready';
    setStatus('');
    renderList();
    return true;
  }
  return false;
};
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
  await Promise.all([loadHidden(), loadQualityMap(), loadSponsors()]);
  await loadFavorites();
  await loadFeed();
  if (deepLinkChannel) {
    const c = deepLinkChannel;
    deepLinkChannel = null;
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
    play(c);
  }
})();
