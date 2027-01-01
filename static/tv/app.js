// Mahvareh Online — TV version (smart TVs, D-pad / remote only).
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

// I18N: same strings as the phone app for the shared keys, plus the
// TV-only keys (back, hint). Default language is Persian.
const I18N = {
  fa: {
    brandTitle: 'ماهواره آنلاین',
    brandSub: 'پخش زنده‌ی شبکه‌های ماهواره‌ای، بدون دیش',
    sourceOnline: 'آنلاین',
    sourceLocal: 'نسخه داخلی',
    sponsorLabel: 'اسپانسر',
    sponsorHouseTitle: 'جای اسپانسر شما اینجاست',
    sponsorHouseText: 'برندت رو به ده‌ها هزار بیننده‌ی ماهواره آنلاین نشون بده - برای رزرو پیام بده',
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
    catchupLabel: 'بازپخش',
    catchupLive: 'زنده',
    catchupAgo: '{t} پیش',
    catchupMin: 'دقیقه',
    catchupHour: 'ساعت',
    adultTitle: '🔞 هشدار ۱۸+',
    adultText: 'این شبکه مخصوص بزرگسالانه و محتوای +۱۸ داره. فقط اگه ۱۸ سالت تموم شده ادامه بده.',
    adultYes: '۱۸ سالمه، پخش کن',
    adultNo: 'انصراف',
    continueTitle: 'ادامه‌ی تماشا',
    sleepLabel: 'تایمر خواب',
    fullscreenLabel: 'تمام‌صفحه',
    subtitleLabel: 'زیرنویس زنده',
    subtitleNoChannel: 'اول یه شبکه رو پخش کن، بعد زیرنویس زنده رو بزن.',
    subtitleUnsupported: 'زیرنویس زنده تو این مرورگر پشتیبانی نمی‌شه.',
    subtitleNoAudio: 'صدای این شبکه برای زیرنویس در دسترس نیست — یه شبکه‌ی دیگه رو امتحان کن.',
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
    subOutputSame: 'همان زبان شبکه',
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
    fsSubtitleHint: 'برای دیدن زیرنویس، تمام‌صفحه‌ی داخلی فعال شد',
    sleepOff: 'خاموش',
    sleepDone: 'تایمر خواب تموم شد — پخش متوقف شد.',
    radioLabel: '📻 رادیو',
    epgNow: 'الان',
    epgNext: 'بعدی',
    hint: 'جهت‌ها: حرکت • OK: پخش • بازگشت: خروج',
    searchPh: 'جستجوی شبکه…',
    searchClear: 'پاک کردن جستجو',
  },
  en: {
    brandTitle: 'Mahvareh Online',
    brandSub: 'Live satellite TV channels, no dish',
    sourceOnline: 'Online',
    sourceLocal: 'Built-in version',
    sponsorLabel: 'Sponsor',
    sponsorHouseTitle: 'Your sponsor spot is here',
    sponsorHouseText: 'Show your brand to tens of thousands of viewers, message us to book',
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
    catchupLabel: 'Catch-up',
    catchupLive: 'Live',
    catchupAgo: '{t} ago',
    catchupMin: 'min',
    catchupHour: 'h',
    adultTitle: '🔞 18+ warning',
    adultText: 'This channel is for adults only and contains 18+ content. Continue only if you are 18 or older.',
    adultYes: 'I am 18+, play',
    adultNo: 'Cancel',
    continueTitle: 'Continue watching',
    sleepLabel: 'Sleep timer',
    fullscreenLabel: 'Fullscreen',
    subtitleLabel: 'Live captions',
    subtitleNoChannel: 'Play a channel first, then tap Live captions.',
    subtitleUnsupported: 'Live captions are not supported in this browser.',
    subtitleNoAudio: 'This channel’s audio is not available for captions — try another channel.',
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
    subOutputSame: 'Same as channel',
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
    fsSubtitleHint: 'In-app fullscreen on, so captions stay visible',
    sleepOff: 'Off',
    sleepDone: 'Sleep timer finished — playback stopped.',
    radioLabel: '📻 Radio',
    epgNow: 'Now',
    epgNext: 'Next',
    hint: 'Arrows: move • OK: play • Back: exit',
    searchPh: 'Search channels…',
    searchClear: 'Clear search',
  },
  zh: {
    brandTitle: '卫星在线',
    brandSub: '卫星电视频道直播，无需卫星锅',
    sourceOnline: '在线版',
    sourceLocal: '内置版',
    sponsorLabel: '赞助商',
    sponsorHouseTitle: '这里是您的赞助位',
    sponsorHouseText: '让数万名观众看到您的品牌，私信预订',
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
    catchupLabel: '回看',
    catchupLive: '直播',
    catchupAgo: '{t}前',
    catchupMin: '分钟',
    catchupHour: '小时',
    adultTitle: '🔞 18+ 警告',
    adultText: '此频道仅限成人，包含 18+ 内容。仅当您已满 18 岁时继续。',
    adultYes: '我已满 18 岁，播放',
    adultNo: '取消',
    continueTitle: '继续观看',
    sleepLabel: '睡眠定时',
    fullscreenLabel: '全屏',
    subtitleLabel: '实时字幕',
    subtitleNoChannel: '请先播放一个频道，再点击实时字幕。',
    subtitleUnsupported: '此浏览器不支持实时字幕。',
    subtitleNoAudio: '此频道的音频无法用于字幕——请试试其他频道。',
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
    subOutputSame: '与频道相同',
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
    fsSubtitleHint: '已开启应用内全屏，字幕保持可见',
    sleepOff: '关闭',
    sleepDone: '睡眠定时结束——已停止播放。',
    radioLabel: '📻 广播',
    epgNow: '正在播出',
    epgNext: '接下来',
    hint: '方向键：移动 • 确定：播放 • 返回：退出',
    searchPh: '搜索频道…',
    searchClear: '清除搜索',
  },
  ar: {
    brandTitle: 'البث الفضائي عبر الإنترنت',
    brandSub: 'قنوات فضائية مباشرة، بدون طبق',
    sourceOnline: 'متصل',
    sourceLocal: 'النسخة المدمجة',
    sponsorLabel: 'راعٍ',
    sponsorHouseTitle: 'مكان الراعي الخاص بك هنا',
    sponsorHouseText: 'اعرض علامتك لعشرات الآلاف من المشاهدين، راسلنا للحجز',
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
    catchupLabel: 'إعادة',
    catchupLive: 'مباشر',
    catchupAgo: 'قبل {t}',
    catchupMin: 'دقيقة',
    catchupHour: 'ساعة',
    adultTitle: '🔞 تحذير +18',
    adultText: 'هذه القناة للبالغين فقط وتحتوي على محتوى +18. تابع فقط إذا كان عمرك 18 عامًا أو أكثر.',
    adultYes: 'عمري 18+، شغّل',
    adultNo: 'إلغاء',
    continueTitle: 'متابعة المشاهدة',
    sleepLabel: 'مؤقت النوم',
    fullscreenLabel: 'ملء الشاشة',
    subtitleLabel: 'ترجمة مباشرة',
    subtitleNoChannel: 'شغّل قناة أولاً، ثم اضغط «ترجمة مباشرة».',
    subtitleUnsupported: 'الترجمة المباشرة غير مدعومة في هذا المتصفح.',
    subtitleNoAudio: 'صوت هذه القناة غير متاح للترجمة — جرّب قناة أخرى.',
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
    subOutputSame: 'نفس لغة القناة',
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
    fsSubtitleHint: 'تم تفعيل ملء الشاشة داخل التطبيق لتبقى الترجمة ظاهرة',
    sleepOff: 'إيقاف',
    sleepDone: 'انتهى مؤقت النوم — توقف التشغيل.',
    radioLabel: '📻 راديو',
    epgNow: 'الآن',
    epgNext: 'التالي',
    hint: 'الأسهم: للتنقل • موافق: للتشغيل • رجوع: للخروج',
    searchPh: 'ابحث عن قناة…',
    searchClear: 'مسح البحث',
  },
  ru: {
    brandTitle: 'Спутник онлайн',
    brandSub: 'Спутниковые каналы в прямом эфире, без антенны',
    sourceOnline: 'Онлайн',
    sourceLocal: 'Встроенная версия',
    sponsorLabel: 'Спонсор',
    sponsorHouseTitle: 'Здесь место вашего спонсора',
    sponsorHouseText: 'Покажите бренд десяткам тысяч зрителей, напишите нам',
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
    catchupLabel: 'Архив',
    catchupLive: 'Прямой эфир',
    catchupAgo: '{t} назад',
    catchupMin: 'мин',
    catchupHour: 'ч',
    adultTitle: '🔞 Предупреждение 18+',
    adultText: 'Этот канал только для взрослых и содержит контент 18+. Продолжайте, только если вам исполнилось 18 лет.',
    adultYes: 'Мне есть 18, играть',
    adultNo: 'Отмена',
    continueTitle: 'Продолжить просмотр',
    sleepLabel: 'Таймер сна',
    fullscreenLabel: 'Во весь экран',
    subtitleLabel: 'Живые субтитры',
    subtitleNoChannel: 'Сначала запустите канал, затем нажмите «Живые субтитры».',
    subtitleUnsupported: 'Живые субтитры не поддерживаются в этом браузере.',
    subtitleNoAudio: 'Звук этого канала недоступен для субтитров — попробуйте другой канал.',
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
    subOutputSame: 'Как на канале',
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
    fsSubtitleHint: 'Включён полноэкранный режим в приложении, субтитры видны',
    sleepOff: 'Выкл',
    sleepDone: 'Таймер сна завершён — воспроизведение остановлено.',
    radioLabel: '📻 Радио',
    epgNow: 'Сейчас',
    epgNext: 'Далее',
    hint: 'Стрелки: перемещение • OK: играть • Назад: выход',
    searchPh: 'Поиск каналов…',
    searchClear: 'Очистить поиск',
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
const statusEl = document.getElementById('status');
const countEl = document.getElementById('count');
const emptyEl = document.getElementById('empty');
const hintEl = document.getElementById('hint');
const langBtn = document.getElementById('langBtn');
const langBtnLabel = document.getElementById('langBtnLabel');
const langMenu = document.getElementById('langMenu');
const langMenuList = document.getElementById('langMenuList');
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
const fullscreenBtn = document.getElementById('fullscreenBtn');
const sleepBtn = document.getElementById('sleepBtn');
const catchupBtn = document.getElementById('catchupBtn');
const npEpgEl = document.getElementById('npEpg');
const audioOverlay = document.getElementById('audioOverlay');
const audioLogo = document.getElementById('audioLogo');
const audioName = document.getElementById('audioName');
const embedFrame = document.getElementById('embedFrame');
// Live-subtitle host elements. Names deliberately differ from the
// generated engine's globals (subtitleBtn, subSettingsPanel, ...)
// in subtitles.js — a same-name const here would make the engine
// script fail to parse when it lazy-loads.
const ccBtn = document.getElementById('subtitleBtn');
const ccGearBtn = document.getElementById('subSettingsBtn');
const subPanelEl = document.getElementById('subSettings');
const subStatusLineEl = document.getElementById('subStatus');

// Player tool buttons are icon-only (2026-12-14, same as phone):
// names in aria-label/title, sleep countdown as a tiny badge,
// quality value flashes in the player status line. Back and
// «منبع دیگه» keep their text — navigation clarity with a remote.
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

// Native HLS support decides the no-CORS filter: TV browsers that
// play HLS natively (like iOS) can play no-CORS hosts; the rest go
// through hls.js and cannot. Keyed off the capability itself, not
// the UA — TV browsers vary too much to guess (the phone app uses
// the same capability rule since 2026-12-12).
// ONE exception (2026-12-31, LG webOS): webOS TVs play HLS natively
// in the media pipeline, but old webOS browsers (3-6, Chromium
// 38-79) answer canPlayType('application/vnd.apple.mpegurl') with
// '' — and the bundled hls.js 1.5 cannot even parse there
// (optional chaining). Trusting canPlayType alone sent every LG
// channel down the dead hls.js path. So a webOS/LG UA forces the
// native path; if a stream truly cannot play natively, the
// existing watchdog/fail state still lands the user on
// «منبع دیگه» instead of a frozen screen.
let IS_WEBOS = false;
let IS_TIZEN = false;
try {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  IS_WEBOS = /Web0S|webOS|NetCast|LG Browser|LGE/i.test(ua);
  // Samsung TVs identify as SMART-TV / Tizen (never a Samsung
  // phone, whose UA has SamsungBrowser but neither token).
  IS_TIZEN = /SMART-TV|Tizen/i.test(ua);
} catch (e) { IS_WEBOS = false; IS_TIZEN = false; }
let NATIVE_HLS = false;
try { NATIVE_HLS = !!video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl') !== ''; } catch (e) { NATIVE_HLS = false; }
// Samsung Tizen is the same story as webOS (2027-01-01 report):
// the TV media pipeline plays HLS natively even when the old
// browser's canPlayType answers '' — trusting it would send every
// channel down the hls.js path (which old Tizen Chromium may not
// even parse) and hide every no-CORS channel. Force native; the
// watchdog/fail state still lands the user on «منبع دیگه» if a
// stream truly cannot play.
if (IS_WEBOS || IS_TIZEN) NATIVE_HLS = true;

// hls.js is loaded LAZILY, only on TVs that actually need it
// (no native HLS). The bundle uses syntax old webOS Chromium
// cannot parse; as a classic <script> it failed harmlessly, but
// it also cost every LG TV a 413KB download+parse attempt for a
// player it will never use. loadHlsJs() injects it on first use
// and resolves false when it cannot load/parse, so loadStream
// can fall back to the native attempt + honest fail state.
let hlsJsPromise = null;
function loadHlsJs() {
  if (typeof window !== 'undefined' && window.Hls) return Promise.resolve(true);
  if (hlsJsPromise) return hlsJsPromise;
  hlsJsPromise = new Promise((resolve) => {
    try {
      const s = document.createElement('script');
      // ../hls.min.js in the source tree; the build rewrites it
      // to hls.min.js in docs/tv/ (copied there).
      s.src = '../hls.min.js';
      s.onload = () => resolve(!!window.Hls);
      s.onerror = () => resolve(false);
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { resolve(false); }
  });
  return hlsJsPromise;
}

// --- State ---
let hls = null;
let playSeq = 0;
// Per-load generation token (same sticky-error fix as the phone
// app): an error queued by the previous channel/reset can dispatch
// after the next channel installed its handlers; handlers and
// play() rejections only act while their load token is active.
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
let returnScrollY = 0; // page scroll when the player was opened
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

// --- Language menu (custom overlay, not a native select element) ---
// The Android TV WebView never opens a native select dropdown for
// a D-pad Enter press (activateFocused only focused it), so the
// language button looked dead on Reza's TV (2026-12-13). This menu
// is plain buttons the D-pad model drives like every other zone.
const LANG_OPTIONS = [
  { code: 'fa', label: '🇮🇷 فارسی' },
  { code: 'en', label: '🇬🇧 English' },
  { code: 'zh', label: '🇨🇳 中文' },
  { code: 'ar', label: '🇸🇦 العربية' },
  { code: 'ru', label: '🇷🇺 Русский' },
];
let langMenuOpen = false;
let langMenuEls = [];

function langOptionIndex(code) {
  const i = LANG_OPTIONS.findIndex((o) => o.code === code);
  return i < 0 ? 0 : i;
}

function updateLangButton() {
  if (langBtnLabel) langBtnLabel.textContent = LANG_OPTIONS[langOptionIndex(lang)].label;
  if (langBtn && langBtn.setAttribute) {
    langBtn.setAttribute('aria-expanded', langMenuOpen ? 'true' : 'false');
  }
}

function renderLangMenu() {
  if (!langMenuList) return;
  langMenuList.innerHTML = '';
  langMenuEls = [];
  LANG_OPTIONS.forEach((opt) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lang-option' + (opt.code === lang ? ' current' : '');
    if (b.classList) {
      b.classList.add('lang-option');
      if (opt.code === lang) b.classList.add('current');
    }
    b.textContent = opt.label + (opt.code === lang ? ' ✓' : '');
    b._langCode = opt.code;
    if (b.setAttribute) {
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', opt.code === lang ? 'true' : 'false');
    }
    b.addEventListener('click', () => chooseLang(opt.code));
    langMenuList.appendChild(b);
    langMenuEls.push(b);
  });
}

function openLangMenu() {
  if (!langMenu || playerOpen) return;
  renderLangMenu();
  langMenuOpen = true;
  langMenu.hidden = false;
  updateLangButton();
  setFocus('langMenu', langOptionIndex(lang));
}

function closeLangMenu() {
  if (!langMenuOpen) return;
  langMenuOpen = false;
  if (langMenu) langMenu.hidden = true;
  updateLangButton();
  // Focus returns to the language button, ring visible.
  setFocus('lang', 0);
  try { if (langBtn && langBtn.focus) langBtn.focus(); } catch (e) { /* stub */ }
}

function chooseLang(code) {
  applyLang(code);
  closeLangMenu();
}

function toggleLangMenu() {
  if (langMenuOpen) closeLangMenu();
  else openLangMenu();
}

// --- Focus model (D-pad) ---
// One focus ring, always visible, never lost. Zones: 'lang' (the
// language button, one item), 'langMenu' (the open language menu),
// 'chips' (feed chips), 'grid' (channel tiles), 'player' (the
// player bar buttons). focusIndex is the index within the current
// zone. Edges clamp — focus never wraps around and never leaves
// the screen.
let focusZone = 'grid';
let focusIndex = 0;
let focusedEl = null;
let cols = 6;

function computeCols() {
  const w = (typeof window !== 'undefined' && window.innerWidth) || 1280;
  if (w >= 1800) return 6;
  if (w >= 1400) return 5;
  if (w >= 1000) return 4;
  return 3;
}

let chipEls = [];
let tileEls = [];

function playerBtns() {
  const bar = [];
  if (!altBtn.hidden) bar.push(altBtn);
  bar.push(favBtn);
  if (qualityBtn && !qualityBtn.hidden) bar.push(qualityBtn);
  if (catchupBtn && !catchupBtn.hidden) bar.push(catchupBtn);
  if (ccBtn && !ccBtn.hidden) bar.push(ccBtn);
  if (ccGearBtn && !ccGearBtn.hidden) bar.push(ccGearBtn);
  bar.push(backBtn);
  if (sleepBtn) bar.push(sleepBtn);
  // Corner buttons join the zone in VISUAL order so ArrowLeft/Right
  // walk the ring the way the eye sees it: fullscreen sits top-right,
  // exit top-left. RTL reads right-to-left (fullscreen first, exit
  // last); LTR reads left-to-right (exit first, fullscreen last).
  if (!fullscreenBtn) return bar.concat([exitBtn]);
  return RTL_LANGS.has(lang)
    ? [fullscreenBtn].concat(bar, [exitBtn])
    : [exitBtn].concat(bar, [fullscreenBtn]);
}

function searchEls() {
  const out = [searchInput];
  if (!searchClearBtn.hidden) out.push(searchClearBtn);
  return out;
}

function focusedElement() {
  if (focusZone === 'lang') return langBtn;
  if (focusZone === 'langMenu') return langMenuEls[focusIndex] || null;
  if (focusZone === 'chips') return chipEls[focusIndex] || null;
  if (focusZone === 'search') return searchEls()[focusIndex] || null;
  if (focusZone === 'grid') return tileEls[focusIndex] || null;
  if (focusZone === 'player') return playerBtns()[focusIndex] || null;
  if (focusZone === 'adult') return adultEls[focusIndex] || null;
  if (focusZone === 'subSettings') return subPanelRows()[focusIndex] || null;
  return null;
}

function renderFocus() {
  if (focusedEl && focusedEl.classList) focusedEl.classList.remove('focused');
  // Clamp the index so a re-render (new feed, new page) never leaves
  // focus pointing at an element that no longer exists.
  if (focusZone === 'chips') focusIndex = Math.max(0, Math.min(focusIndex, chipEls.length - 1));
  if (focusZone === 'search') focusIndex = Math.max(0, Math.min(focusIndex, searchEls().length - 1));
  if (focusZone === 'grid') focusIndex = Math.max(0, Math.min(focusIndex, tileEls.length - 1));
  if (focusZone === 'player') focusIndex = Math.max(0, Math.min(focusIndex, playerBtns().length - 1));
  if (focusZone === 'langMenu') focusIndex = Math.max(0, Math.min(focusIndex, langMenuEls.length - 1));
  if (focusZone === 'adult') focusIndex = Math.max(0, Math.min(focusIndex, adultEls.length - 1));
  if (focusZone === 'subSettings') focusIndex = Math.max(0, Math.min(focusIndex, subPanelRows().length - 1));
  if (focusZone === 'lang') focusIndex = 0;
  const el = focusedElement();
  focusedEl = el;
  if (el) {
    if (el.classList) el.classList.add('focused');
    // Top zones (lang/chips/search) and the first grid row live
    // under the header: scroll the page FULLY to the top so the
    // title/subtitle are whole again. scrollIntoView('nearest')
    // alone left the page scrolled just enough to show the chip
    // with the header cropped at the top edge (Reza's TV,
    // 2026-12-13: go down, come back up, header stays cut).
    // scrollIntoView first so the chips row still scrolls
    // horizontally to the focused chip, then pin the page top.
    const atTop = focusZone === 'lang' || focusZone === 'langMenu' || focusZone === 'chips' ||
      focusZone === 'search' || (focusZone === 'grid' && focusIndex < cols);
    try { if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* stub */ }
    if (atTop) {
      try { if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0); } catch (e) { /* stub */ }
    }
  }
}

function setFocus(zone, index) {
  focusZone = zone;
  focusIndex = index;
  renderFocus();
}

// Horizontal D-pad movement is VISUAL: ArrowLeft must move the ring
// to the element physically on the left. In RTL the DOM order runs
// right-to-left (index 0 is rightmost), so visually-left is index+1;
// in LTR it is index-1. (Reza's TV, 2026-12-13: left went right.)
function horizDelta(dir) {
  const rtl = RTL_LANGS.has(lang);
  if (dir === 'left') return rtl ? 1 : -1;
  if (dir === 'right') return rtl ? -1 : 1;
  return 0;
}

function moveFocus(dir) {
  if (focusZone === 'subSettings') {
    if (dir === 'down') setFocus('subSettings', Math.min(subPanelRows().length - 1, focusIndex + 1));
    else if (dir === 'up') setFocus('subSettings', Math.max(0, focusIndex - 1));
    else if (dir === 'left') cycleSubSetting(-1);
    else if (dir === 'right') cycleSubSetting(1);
    return;
  }
  if (focusZone === 'adult') {
    if (dir === 'left' || dir === 'right') setFocus('adult', Math.max(0, Math.min(adultEls.length - 1, focusIndex + horizDelta(dir))));
    return;
  }
  if (focusZone === 'langMenu') {
    if (dir === 'down') setFocus('langMenu', Math.min(langMenuEls.length - 1, focusIndex + 1));
    else if (dir === 'up') setFocus('langMenu', Math.max(0, focusIndex - 1));
    return;
  }
  if (focusZone === 'lang') {
    if (dir === 'down') setFocus('chips', 0);
    return;
  }
  if (focusZone === 'chips') {
    if (dir === 'left' || dir === 'right') setFocus('chips', Math.max(0, Math.min(chipEls.length - 1, focusIndex + horizDelta(dir))));
    else if (dir === 'up') setFocus('lang', 0);
    else if (dir === 'down') setFocus('search', 0);
    return;
  }
  if (focusZone === 'search') {
    const els = searchEls();
    if (dir === 'left' || dir === 'right') setFocus('search', Math.max(0, Math.min(els.length - 1, focusIndex + horizDelta(dir))));
    else if (dir === 'up') setFocus('chips', Math.min(focusIndex, chipEls.length - 1));
    else if (dir === 'down') {
      if (tileEls.length > 0) setFocus('grid', Math.min(focusIndex, tileEls.length - 1));
    }
    return;
  }
  if (focusZone === 'grid') {
    const last = tileEls.length - 1;
    if (dir === 'left' || dir === 'right') {
      const d = horizDelta(dir);
      if (d > 0 && focusIndex === last && hasMore) loadMoreRows();
      setFocus('grid', Math.max(0, Math.min(tileEls.length - 1, focusIndex + d)));
    } else if (dir === 'up') {
      if (focusIndex < cols) setFocus('search', Math.min(focusIndex, searchEls().length - 1));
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
    if (dir === 'left' || dir === 'right') setFocus('player', Math.max(0, Math.min(btns.length - 1, focusIndex + horizDelta(dir))));
    return;
  }
}

function activateFocused() {
  const el = focusedElement();
  if (!el) return;
  if (focusZone === 'adult') {
    if (focusIndex === 1) confirmAdult(); else hideAdultWarning();
    return;
  }
  if (focusZone === 'lang') {
    openLangMenu();
    return;
  }
  if (focusZone === 'langMenu') {
    if (el._langCode) chooseLang(el._langCode);
    return;
  }
  if (focusZone === 'chips') {
    selectFeed(chipEls[focusIndex] && chipEls[focusIndex]._feedKey);
    return;
  }
  if (focusZone === 'search') {
    // Enter on the input hands it real keyboard focus so the TV's
    // on-screen keyboard opens; Enter on the clear button clears.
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
  if (focusZone === 'subSettings') {
    cycleSubSetting(1);
    return;
  }
  if (focusZone === 'player') {
    if (el === altBtn) tryAlternate();
    else if (el === favBtn) { if (currentChannel) toggleFav(currentChannel); }
    else if (el === qualityBtn) cycleQuality();
    else if (el === catchupBtn) cycleCatchup();
    else if (el === ccBtn) onCcPressed();
    else if (el === ccGearBtn) onCcGearPressed();
    else if (el === sleepBtn) cycleSleep();
    else if (el === backBtn) exitPlayer();
    else if (el === exitBtn) exitPlayer();
    else if (el === fullscreenBtn) toggleFullscreen();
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
  // Remote-specific keyCodes win over e.key: LG webOS sends Back
  // as keyCode 461 with e.key 'GoBack'/'Unidentified' (varies by
  // webOS version), Samsung Tizen uses 10009, and the media keys
  // (play 415 / pause 19 / stop 413 / rewind 412 / fast-forward
  // 417) often arrive with no useful e.key at all.
  if (kc === 461 || kc === 10009) k = 'BrowserBack';
  else if (kc === 415) k = 'MediaPlay';
  else if (kc === 19) k = 'MediaPause';
  else if (kc === 413) k = 'MediaStop';
  else if (kc === 412) k = 'MediaRewind';
  else if (kc === 417) k = 'MediaFastForward';
  else if (kc === 403) k = 'ColorRed';
  else if (kc === 404) k = 'ColorGreen';
  else if (kc === 405) k = 'ColorYellow';
  else if (kc === 406) k = 'ColorBlue';
  if ((!k || k === 'Unidentified') && kc) {
    if (kc === 13) k = 'Enter';
    else if (kc === 37) k = 'ArrowLeft';
    else if (kc === 38) k = 'ArrowUp';
    else if (kc === 39) k = 'ArrowRight';
    else if (kc === 40) k = 'ArrowDown';
    else if (kc === 27) k = 'Escape';
    else if (kc === 8) k = 'BrowserBack';
    else if (kc >= 49 && kc <= 57) k = String(kc - 48);
  }
  if (k === 'GoBack' || k === 'XF86Back') k = 'BrowserBack';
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
  // Open language menu captures the remote: up/down walk the
  // options, Enter applies, Back/Escape closes unchanged. Number
  // keys and grid navigation must not leak through the overlay.
  if (adultPending) {
    if (k === 'ArrowLeft') moveFocus('left');
    else if (k === 'ArrowRight') moveFocus('right');
    else if (k === 'Enter' || k === 'NumpadEnter') activateFocused();
    else if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') hideAdultWarning();
    if (e.preventDefault) e.preventDefault();
    return;
  }
  if (langMenuOpen) {
    if (k === 'ArrowDown') moveFocus('down');
    else if (k === 'ArrowUp') moveFocus('up');
    else if (k === 'Enter' || k === 'NumpadEnter') activateFocused();
    else if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') closeLangMenu();
    if (e.preventDefault) e.preventDefault();
    return;
  }
  // Subtitle settings panel captures the remote (same as the
  // language menu): up/down rows, left/right/OK change the value,
  // Back closes back to the player bar.
  if (subPanelOpen) {
    if (k === 'ArrowDown') moveFocus('down');
    else if (k === 'ArrowUp') moveFocus('up');
    else if (k === 'ArrowLeft') moveFocus('left');
    else if (k === 'ArrowRight') moveFocus('right');
    else if (k === 'Enter' || k === 'NumpadEnter') activateFocused();
    else if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') closeSubSettings();
    if (e.preventDefault) e.preventDefault();
    return;
  }
  // Fullscreen with auto-hidden controls: Back still exits
  // fullscreen (handled below); any other key first just brings
  // the controls back, so a blind OK press cannot hit ✕/Back.
  if (playerOpen && isFullscreen()) {
    const isBack = k === 'Escape' || k === 'Backspace' || k === 'BrowserBack';
    if (controlsHidden && !isBack) {
      showControls();
      if (e.preventDefault) e.preventDefault();
      return;
    }
    showControls(); // visible: restart the auto-hide countdown
  }
  // Remote media/color keys (LG webOS, Samsung, Android TV):
  // play/pause toggle, stop leaves the player, rewind/fast-
  // forward jump 10 minutes inside the stream's DVR window
  // (catchup channels; a no-op clamp on plain live streams),
  // color keys mirror the player-bar buttons.
  if (playerOpen && (k === 'MediaPlay' || k === 'MediaPause'
      || k === 'MediaPlayPause' || k === 'MediaStop'
      || k === 'MediaRewind' || k === 'MediaFastForward'
      || k === 'ColorRed' || k === 'ColorGreen'
      || k === 'ColorYellow' || k === 'ColorBlue')) {
    if (k === 'MediaPlay') { try { video.play().catch(() => {}); } catch (err) { /* stub */ } }
    else if (k === 'MediaPause') { try { video.pause(); } catch (err) { /* stub */ } }
    else if (k === 'MediaPlayPause') {
      try {
        if (video.paused) video.play().catch(() => {});
        else video.pause();
      } catch (err) { /* stub */ }
    }
    else if (k === 'MediaStop') exitPlayer();
    else if (k === 'MediaRewind') seekBy(-600);
    else if (k === 'MediaFastForward') seekBy(600);
    else if (k === 'ColorRed') { if (currentChannel) toggleFav(currentChannel); }
    else if (k === 'ColorGreen') cycleQuality();
    else if (k === 'ColorYellow') cycleSleep();
    else if (k === 'ColorBlue') toggleFullscreen();
    if (e.preventDefault) e.preventDefault();
    return;
  }
  // Number keys 1-9 jump straight to a feed chip.
  if (playerOpen === false && /^[1-9]$/.test(k)) {
    const idx = parseInt(k, 10) - 1;
    if (idx < chipEls.length) {
      selectFeed(chipEls[idx]._feedKey);
      if (e.preventDefault) e.preventDefault();
    }
    return;
  }
  if (k === 'ArrowLeft') { moveFocus('left'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'ArrowRight') { moveFocus('right'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'ArrowUp') { moveFocus('up'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'ArrowDown') { moveFocus('down'); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'Enter' || k === 'NumpadEnter') { activateFocused(); if (e.preventDefault) e.preventDefault(); }
  else if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') {
    // One step back at a time: fullscreen -> player -> grid,
    // search -> feed.
    if (playerOpen && isFullscreen()) { exitFullscreen(); if (e.preventDefault) e.preventDefault(); }
    else if (playerOpen) { exitPlayer(); if (e.preventDefault) e.preventDefault(); }
    else if (searchQuery) { clearSearch(); if (e.preventDefault) e.preventDefault(); }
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
  return rows.filter((c) => {
    if (c.tier !== 'https') return false;
    if (hiddenSet.has(c.feed + '|' + c.url)) return false;
    if (!NATIVE_HLS && isNoCorsUrl(c.url)) return false;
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
  else favorites.set(c.id, { id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url, embed: c.embed || null , adult: isAdultChannel(c) });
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

function renderSourcePill() {
  const el = document.getElementById('sourcePill');
  if (!el) return;
  if (!(typeof window !== 'undefined' && window.MahvarehNative)) { el.hidden = true; return; }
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
  if (el.classList) el.classList.toggle('is-local', src === 'local');
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('mahvareh-source', renderSourcePill);
}

function applyLang(l) {
  if (!I18N[l]) l = 'fa';
  lang = l;
  document.documentElement.lang = l;
  document.documentElement.dir = RTL_LANGS.has(l) ? 'rtl' : 'ltr';
  document.title = S('brandTitle') + ' — ' + (l === 'fa' ? 'تلویزیون' : 'TV');
  document.getElementById('brandTitle').textContent = S('brandTitle');
  document.getElementById('brandSub').textContent = S('brandSub');
  renderSourcePill();
  backBtn.textContent = S('back');
  updateSleepBtn();
  updateCatchupBtn();
  altBtn.textContent = S('tryOther');
  if (exitBtn) exitBtn.setAttribute('aria-label', S('back'));
  if (fullscreenBtn) fullscreenBtn.setAttribute('aria-label', S('fullscreenLabel'));
  if (ccBtn) setBtnName(ccBtn, S('subtitleLabel'));
  if (ccGearBtn) setBtnName(ccGearBtn, S('subtitleSettings'));
  if (subEngineReady()) { renderSubtitleSettings(); updateSubtitleBtn(); refreshSubPanelValues(); }
  hintEl.textContent = S('hint');
  if (searchInput) searchInput.placeholder = S('searchPh');
  if (searchClearBtn) { searchClearBtn.textContent = '✕ ' + S('searchClear'); searchClearBtn.setAttribute('aria-label', S('searchClear')); }
  updateLangButton();
  if (langMenuOpen) renderLangMenu();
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

function renderChips() {
  chipsEl.innerHTML = '';
  chipEls = [];
  const all = [{ key: 'fav', label: S('favChip') }]
    .concat(watchHistory.length ? [{ key: 'recent', label: '▶ ' + S('continueTitle') }] : [])
    .concat(feedList());
  all.forEach((f) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (currentFeed === f.key ? ' active' : '');
    b.textContent = f.label;
    b._feedKey = f.key;
    b.addEventListener('click', () => selectFeed(f.key));
    chipsEl.appendChild(b);
    chipEls.push(b);
  });
}

function playIcon() {
  const s = document.createElement('span');
  s.className = 'tile-play';
  s.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  return s;
}

// Quality badge under the group/category line, small (Reza
// 2026-12-13: beside the name it ate width and Persian names
// broke mid-word — «ایران / ینتر...»). Same data.js helpers as
// the phone app: probed quality.json wins, name marker is fallback.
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

function adultBadge() {
  const b = document.createElement('span');
  b.className = 'adult-badge';
  b.textContent = '18+';
  b.setAttribute('aria-label', '18+');
  return b;
}

// --- Adult (18+) gate (2026-12-31) ---
// First adult playback of a session shows an 18+ warning; the
// remote moves between Cancel (focused first — the safe default)
// and confirm, OK activates, Back cancels. Confirmation is
// remembered for the session only (sessionStorage), so a shared
// family TV asks again after the app is closed.
let adultConfirmed = false;
try { adultConfirmed = sessionStorage.getItem('msat_adult_ok') === '1'; } catch (e) { /* private mode */ }
let adultPending = null;
let adultEls = [];
let adultModalEl = null;
function showAdultWarning(c, keepTried) {
  adultPending = { c, keepTried };
  if (!adultModalEl) {
    adultModalEl = document.createElement('div');
    adultModalEl.className = 'adult-modal';
    const card = document.createElement('div');
    card.className = 'adult-modal-card';
    const title = document.createElement('p');
    title.className = 'adult-modal-title';
    const text = document.createElement('p');
    text.className = 'adult-modal-text';
    const actions = document.createElement('div');
    actions.className = 'adult-modal-actions';
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'adult-modal-btn';
    no.addEventListener('click', hideAdultWarning);
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'adult-modal-btn adult-modal-yes';
    yes.addEventListener('click', confirmAdult);
    actions.appendChild(no);
    actions.appendChild(yes);
    card.appendChild(title);
    card.appendChild(text);
    card.appendChild(actions);
    adultModalEl.appendChild(card);
    document.body.appendChild(adultModalEl);
    adultModalEl._title = title;
    adultModalEl._text = text;
    adultEls = [no, yes];
  }
  adultModalEl._title.textContent = S('adultTitle');
  adultModalEl._text.textContent = S('adultText');
  adultEls[0].textContent = S('adultNo');
  adultEls[1].textContent = S('adultYes');
  adultModalEl.hidden = false;
  setFocus('adult', 0); // Cancel first
}
function hideAdultWarning() {
  if (adultModalEl) adultModalEl.hidden = true;
  adultPending = null;
  if (focusZone === 'adult') setFocus('grid', Math.max(0, Math.min(focusIndex, tileEls.length - 1)));
}
function confirmAdult() {
  const pending = adultPending;
  if (adultModalEl) adultModalEl.hidden = true;
  adultPending = null;
  adultConfirmed = true;
  try { sessionStorage.setItem('msat_adult_ok', '1'); } catch (e) { /* private mode */ }
  if (pending) play(pending.c, pending.keepTried);
}

function makeTile(c) {
  const li = document.createElement('li');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tile' + (currentChannel && currentChannel.id === c.id ? ' playing' : '');
  const logoEl = c.logo ? document.createElement('img') : playIcon();
  if (c.logo) {
    logoEl.className = 'tile-logo';
    logoEl.alt = '';
    logoEl.loading = 'lazy';
    logoEl.src = c.logo;
    logoEl.onerror = () => { logoEl.replaceWith(playIcon()); };
  }
  const body = document.createElement('div');
  body.className = 'tile-body';
  const name = document.createElement('div');
  name.className = 'tile-name';
  name.textContent = displayChannelName(c);
  const group = document.createElement('div');
  group.className = 'tile-group';
  group.textContent = c.group || '';
  body.appendChild(name);
  body.appendChild(group);
  // Badge on its own small row under the category (اخبار/موزیک…),
  // aligned with the text start — never beside the name.
  const badge = qualityBadge(c);
  const aBadge = isAdultChannel(c) ? adultBadge() : null;
  if (badge || aBadge) {
    const badgeRow = document.createElement('div');
    badgeRow.className = 'tile-badge-row';
    if (aBadge) badgeRow.appendChild(aBadge);
    if (badge) badgeRow.appendChild(badge);
    body.appendChild(badgeRow);
  }
  const epg = document.createElement('div');
  epg.className = 'tile-epg';
  epg.hidden = true;
  if (c.tvgId) epg.dataset.tvgid = c.tvgId;
  epg.dataset.name = c.name;
  body.appendChild(epg);
  // The layout lives in a <div> inside the <button>, NOT on the
  // button itself: old TV browsers do not lay out flexbox correctly
  // inside a <button> (the logo and the text collapse together no
  // matter the gap/margin). A plain <div> flexes reliably.
  const inner = document.createElement('div');
  inner.className = 'tile-inner';
  inner.appendChild(logoEl);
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

// Skeleton placeholder tiles shown while a feed/search is loading:
// same box and logo shape as a real .tile, so the grid does not
// jump when the channels arrive. Plain <div>s (never in tileEls),
// so D-pad focus is unaffected; aria-hidden, the status line
// carries the loading text.
function appendSkeletonTiles() {
  for (let i = 0; i < 12; i++) {
    const li = document.createElement('li');
    li.setAttribute('aria-hidden', 'true');
    const tile = document.createElement('div');
    tile.className = 'tile skel-tile';
    const inner = document.createElement('div');
    inner.className = 'tile-inner';
    const logo = document.createElement('div');
    logo.className = 'skel skel-logo';
    const body = document.createElement('div');
    body.className = 'tile-body';
    const line1 = document.createElement('div');
    line1.className = 'skel skel-line skel-w60';
    const line2 = document.createElement('div');
    line2.className = 'skel skel-line skel-w35';
    body.appendChild(line1);
    body.appendChild(line2);
    inner.appendChild(logo);
    inner.appendChild(body);
    tile.appendChild(inner);
    li.appendChild(tile);
    gridEl.appendChild(li);
  }
}


// --- Sponsor tile (2026-12-25): same sponsors.json as the phone
// app (../sponsors.json in source, sponsors.json in docs/tv).
// One tile, random position 3-8, never in favorites/recent/search.
// Empty list -> house card selling the spot. Enter opens the link.
let sponsors = [];
let sponsorPick = null;
const sponsorSeen = new Set();
async function loadSponsors() {
  try {
    const res = await fetch('../sponsors.json', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const today = new Date().toISOString().slice(0, 10);
    sponsors = (Array.isArray(data.sponsors) ? data.sponsors : [])
      .filter((s) => s && s.name && s.url && (!s.until || s.until >= today))
      .slice(0, 3);
  } catch (e) { sponsors = []; }
  sponsorPick = null;
  renderGrid();
}
function currentSponsor() {
  if (!sponsorPick) {
    const pool = sponsors.length ? sponsors : [null];
    sponsorPick = {
      sponsor: pool[Math.floor(Math.random() * pool.length)],
      pos: 2 + Math.floor(Math.random() * 6),
    };
  }
  return sponsorPick;
}
function insertSponsorTile(rowCount) {
  if (currentFeed === 'fav' || currentFeed === 'recent') return;
  if (searchQuery.trim().length >= 2 || rowCount < 3) return;
  const { sponsor, pos } = currentSponsor();
  const li = document.createElement('li');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tile sponsor-tile';
  const logoEl = sponsor && sponsor.logo ? document.createElement('img') : document.createElement('span');
  if (sponsor && sponsor.logo) {
    logoEl.className = 'tile-logo'; logoEl.alt = ''; logoEl.loading = 'lazy';
    logoEl.src = sponsor.logo;
    logoEl.onerror = () => { logoEl.className = 'tile-play sponsor-icon'; logoEl.removeAttribute('src'); };
  } else {
    logoEl.className = 'tile-play sponsor-icon';
    logoEl.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>';
  }
  const body = document.createElement('div'); body.className = 'tile-body';
  const name = document.createElement('div'); name.className = 'tile-name';
  name.textContent = sponsor ? sponsor.name : S('sponsorHouseTitle');
  const group = document.createElement('div'); group.className = 'tile-group sponsor-text';
  group.textContent = sponsor ? (sponsor.text || '') : S('sponsorHouseText');
  const pillRow = document.createElement('div'); pillRow.className = 'tile-badge-row';
  const pill = document.createElement('span'); pill.className = 'sponsor-pill';
  pill.textContent = S('sponsorLabel');
  pillRow.appendChild(pill);
  body.appendChild(name); body.appendChild(group); body.appendChild(pillRow);
  const inner = document.createElement('div'); inner.className = 'tile-inner';
  inner.appendChild(logoEl); inner.appendChild(body);
  btn.appendChild(inner);
  const sid = sponsor ? (sponsor.id || sponsor.name) : 'house';
  const url = sponsor ? sponsor.url : 'https://t.me/ai_ba_reza_tg';
  btn.addEventListener('click', () => {
    sendEvent('sponsor_click', sid);
    try { window.open(url, '_blank'); } catch (e) { location.href = url; }
  });
  li.appendChild(btn);
  const at = Math.min(pos, gridEl.children.length);
  gridEl.insertBefore(li, gridEl.children[at] || null);
  tileEls.splice(at, 0, btn);
  if (!sponsorSeen.has(sid)) { sponsorSeen.add(sid); sendEvent('sponsor_impression', sid); }
}

function renderGrid() {
  const phase = searchQuery.trim().length >= 2 ? searchPhase : feedPhase;
  gridEl.innerHTML = '';
  tileEls = [];
  // «چیزی پیدا نشد» is only for a finished, genuinely empty grid —
  // never while loading (skeleton instead) or after a load error
  // (the status line already explains).
  emptyEl.hidden = channels.length !== 0 || phase !== 'ready';
  gridEl.setAttribute('aria-busy', phase === 'loading' ? 'true' : 'false');
  countEl.textContent = channels.length ? countText(channels.length) : '';
  renderedCount = Math.min(PAGE_SIZE, channels.length);
  hasMore = renderedCount < channels.length;
  if (phase === 'loading' && channels.length === 0) appendSkeletonTiles();
  else { appendRows(channels.slice(0, renderedCount)); if (phase === 'ready') insertSponsorTile(renderedCount); }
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
    watchHistory.unshift({ id: c.id, feed: c.feed, name: c.name, logo: c.logo || '', group: c.group || '', url: c.url, tvgId: c.tvgId || null, embed: c.embed || null, adult: isAdultChannel(c), ts: Date.now() });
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
  if (sleepEndsAt) {
    const left = fmtRemaining(sleepEndsAt - Date.now());
    setBtnBadge(sleepBtn, left);
    setBtnName(sleepBtn, S('sleepLabel') + ': ' + left);
  } else {
    setBtnBadge(sleepBtn, '');
    setBtnName(sleepBtn, S('sleepLabel') + ': ' + S('sleepOff'));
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
// Native-playback attempt watchdog for no-CORS channels (same as
// the phone app): success is 'playing' or buffered data by the
// deadline; failure is an error, a play() rejection, or
// NATIVE_ATTEMPT_TIMEOUT_MS with no progress — then the fail state
// shows «منبع دیگه» focused. No VLC on TV. `let` so tests can
// shrink the window.
let NATIVE_ATTEMPT_TIMEOUT_MS = 8000;
let nativeAttempt = null; // { timer } of the in-flight attempt
function clearNativeAttempt() {
  if (nativeAttempt) { clearTimeout(nativeAttempt.timer); nativeAttempt = null; }
}

// Dormant iframe-embed player (same mechanism as the phone app):
// only used if a channel row ever carries an embed URL. The iframe
// is never focused programmatically, so the D-pad focus model is
// untouched; note a clicked/focused iframe can swallow remote keys
// (known limitation of a dormant path).
function channelEmbedUrl(c) {
  return (c && typeof c.embed === 'string' && /^https:\/\//i.test(c.embed)) ? c.embed : null;
}
function showEmbedPlayer(c) {
  if (!embedFrame) return;
  video.hidden = true;
  embedFrame.src = channelEmbedUrl(c);
  embedFrame.hidden = false;
}
function hideEmbedPlayer() {
  if (!embedFrame || embedFrame.hidden) return;
  embedFrame.hidden = true;
  embedFrame.removeAttribute('src');
  video.hidden = false;
}

// Full reset before every channel switch (same reason as the phone
// app: a failed load leaves the <video> element in an error state
// and every later play() rejects until the element is reset).
function resetPlayer() {
  clearNativeAttempt();
  // Detach the previous load's handlers before touching the
  // element, so an error queued by the reset cannot be delivered
  // to the next channel as its own failure.
  invalidateActiveLoad();
  hideEmbedPlayer();
  try { video.pause(); } catch (e) { /* already paused */ }
  if (hls) { try { hls.destroy(); } catch (e) { /* already dead */ } hls = null; }
  video.removeAttribute('src');
  video.load();
}

function openPlayer() {
  playerOpen = true;
  resetFullscreenState();
  playerOverlay.hidden = false;
}

// --- Fullscreen (top-right ⛶, mirror of the top-left ✕) ---
// Three layers, because each one fails somewhere (Reza's Android
// TV, 2026-12-13: ⛶ did nothing at all — Capacitor's default
// BridgeWebChromeClient.onShowCustomView() instantly calls
// callback.onCustomViewHidden(), cancelling element fullscreen
// before it starts; patch-android.mjs now installs a subclass
// that really shows the custom view):
//   1. real fullscreen on the player overlay (bar + corner
//      buttons stay reachable),
//   2. real fullscreen on the <video> (engines that only allow
//      media fullscreen; webkit prefix for old TV WebViews),
//   3. pseudo-fullscreen: a class that hides the bar + corner
//      buttons so the video fills the viewport. Always works.
// A watchdog covers engines that neither reject nor enter
// fullscreen (silent no-op): if no fullscreenElement appears
// shortly after a request, the next layer is tried.
let pseudoFullscreen = false;
let fsAttempt = 0;        // generation guard for async fallbacks
let fsPending = false;    // a real-fullscreen request is in flight
let controlsTimer = null; // auto-hide timer (fullscreen only)
let controlsHidden = false;

function isRealFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function isFullscreen() {
  return isRealFullscreen() || pseudoFullscreen;
}
function updateFullscreenBtn() {
  if (!fullscreenBtn) return;
  const on = isFullscreen();
  fullscreenBtn.classList.toggle('is-fullscreen', on);
  fullscreenBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

// Controls auto-hide after 3s idle in (pseudo-)fullscreen; any
// D-pad key brings them back (first press only shows, see onKey).
function showControls() {
  controlsHidden = false;
  if (playerOverlay && playerOverlay.classList) {
    playerOverlay.classList.remove('controls-hidden');
  }
  if (controlsTimer) { clearTimeout(controlsTimer); controlsTimer = null; }
  if (playerOpen && isFullscreen()) {
    controlsTimer = setTimeout(() => {
      controlsTimer = null;
      if (playerOpen && isFullscreen()) {
        controlsHidden = true;
        if (playerOverlay && playerOverlay.classList) {
          playerOverlay.classList.add('controls-hidden');
        }
      }
    }, 3000);
  }
}

function enterPseudoFullscreen() {
  fsPending = false;
  pseudoFullscreen = true;
  if (playerOverlay && playerOverlay.classList) {
    playerOverlay.classList.add('pseudo-fullscreen');
  }
  updateFullscreenBtn();
  showControls();
}

function exitPseudoFullscreen() {
  pseudoFullscreen = false;
  if (playerOverlay && playerOverlay.classList) {
    playerOverlay.classList.remove('pseudo-fullscreen');
  }
  updateFullscreenBtn();
  showControls();
}

function resetFullscreenState() {
  fsAttempt++;
  fsPending = false;
  pseudoFullscreen = false;
  controlsHidden = false;
  if (controlsTimer) { clearTimeout(controlsTimer); controlsTimer = null; }
  if (playerOverlay && playerOverlay.classList) {
    playerOverlay.classList.remove('pseudo-fullscreen');
    playerOverlay.classList.remove('controls-hidden');
  }
  updateFullscreenBtn();
}

function exitFullscreen() {
  fsAttempt++;
  fsPending = false;
  if (pseudoFullscreen) { exitPseudoFullscreen(); return; }
  try {
    const p = document.exitFullscreen ? document.exitFullscreen()
      : (document.webkitExitFullscreen && document.webkitExitFullscreen());
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* not fullscreen */ }
  showControls();
}

// Try one fullscreen request; on rejection, throw, missing API,
// or a silent no-op (watchdog), run `next`.
function tryFullscreenRequest(el, gen, next) {
  if (!el) { next(); return; }
  const req = el.requestFullscreen || el.webkitRequestFullscreen
    || el.webkitEnterFullscreen;
  if (!req) { next(); return; }
  let settled = false;
  const fail = () => {
    if (settled || gen !== fsAttempt || !playerOpen) return;
    settled = true;
    next();
  };
  try {
    const p = req.call(el);
    if (p && p.catch) p.catch(fail);
  } catch (e) { fail(); return; }
  // Silent no-op watchdog: some WebViews resolve (or return
  // undefined) without ever entering fullscreen.
  setTimeout(() => {
    if (gen !== fsAttempt || !playerOpen) return;
    if (!isRealFullscreen()) fail();
  }, 800);
}

function toggleFullscreen() {
  if (isFullscreen()) { exitFullscreen(); return; }
  if (fsPending) {
    // Second press while a request is in flight cancels it.
    fsAttempt++;
    fsPending = false;
    return;
  }
  fsPending = true;
  const gen = ++fsAttempt;
  tryFullscreenRequest(playerOverlay, gen, () => {
    // Video-only fullscreen would leave the caption overlay
    // outside the fullscreen element (invisible) — with captions
    // on, go straight to pseudo-fullscreen, which keeps it.
    if (tvSubtitlesActive()) {
      if (gen === fsAttempt && playerOpen) enterPseudoFullscreen();
      return;
    }
    tryFullscreenRequest(video, gen, () => {
      if (gen === fsAttempt && playerOpen) enterPseudoFullscreen();
    });
  });
}

function onFullscreenChange() {
  // A video-only fullscreen (native controls / engine quirk)
  // while captions are on hides the overlay: swap to pseudo.
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl === video && tvSubtitlesActive() && !pseudoFullscreen) {
    exitFullscreen();
    enterPseudoFullscreen();
    setPlayerStatus(S('fsSubtitleHint'));
    return;
  }
  if (isRealFullscreen()) {
    // Real fullscreen landed: cancel pending fallbacks and start
    // the controls auto-hide countdown.
    fsAttempt++;
    fsPending = false;
  }
  updateFullscreenBtn();
  showControls();
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
}

function exitPlayer() {
  if (!playerOpen) return;
  if (subPanelOpen) { subPanelEl.hidden = true; subPanelOpen = false; }
  if (tvSubtitlesActive()) stopSubtitles(false);
  if (isRealFullscreen()) exitFullscreen();
  resetFullscreenState();
  playerOpen = false;
  resetPlayer();
  if (audioOverlay) audioOverlay.hidden = true;
  playerOverlay.hidden = true;
  altBtn.hidden = true;
  setPlayerStatus('');
  // Return to the channel that was playing: renderGrid() in play()
  // reset pagination to the first page, so expand rows until the
  // tile exists again instead of clamping focus to some other tile
  // (Reza's TV, 2026-12-13: ✕ landed elsewhere in the list).
  while (renderedCount <= lastGridIndex && hasMore) loadMoreRows();
  lastGridIndex = Math.max(0, Math.min(lastGridIndex, tileEls.length - 1));
  setFocus('grid', lastGridIndex);
  // Restore the exact scroll position from before the player opened
  // (the focused tile was visible there); scrollIntoView in
  // renderFocus already brought it on screen as a fallback.
  try { if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, returnScrollY); } catch (e) { /* stub */ }
}

// Android hardware/remote Back (Capacitor shell): MainActivity asks
// the page first; return true when a step back was taken (player ->
// grid, search -> feed), false at the root so Android exits the app.
if (typeof window !== 'undefined') {
  window.__mahvarehHandleBack = function () {
    if (langMenuOpen) { closeLangMenu(); return true; }
    if (subPanelOpen) { closeSubSettings(); return true; }
    if (playerOpen && isFullscreen()) { exitFullscreen(); return true; }
    if (playerOpen) { exitPlayer(); return true; }
    if (searchQuery) { clearSearch(); return true; }
    return false;
  };
}

// --- Live subtitles (2026-12-31, user report: no subtitle option
// on Android TV) ---
// Same engine + settings as the phone app: subtitles.js is
// GENERATED from the phone engine (scripts/gen-tv-subtitles.mjs)
// and lazy-loaded on the first CC/gear press, together with the
// mp4-muxer the segment-audio AAC fallback needs. Nothing loads
// before that press, so old TVs (webOS 3-6, old Android WebViews)
// never parse the engine; when the capability gate fails they get
// the honest unsupported message in the player status line
// instead of a dead button. Audio is the segment-fetch path
// (preferNativeHls shim in the generated file), exactly like
// iPhone/Android phone. Settings persist under the phone's key
// (msat_sub_settings_v1): channel language, subtitle language,
// engine, size, show-source — same values, TV-scaled caption px.
let subEngineLoadState = 'idle'; // idle|loading|ready|unsupported|failed
let subEngineLoadPromise = null;
let subPanelOpen = false;

function subEngineReady() {
  return subEngineLoadState === 'ready'
    && typeof toggleSubtitles === 'function';
}
function tvSubtitlesActive() {
  try {
    return subEngineReady()
      && (subState === 'loading' || subState === 'on');
  } catch (e) { return false; }
}

function subAssetVersion() {
  try {
    const src = (document.currentScript && document.currentScript.src) || '';
    const m = /[?&]v=(\d+)/.exec(src);
    if (m) return m[1];
  } catch (e) { /* fallback below */ }
  return '64';
}

function subtitleCapabilityOk() {
  try {
    return typeof Worker !== 'undefined'
      && typeof WebAssembly !== 'undefined'
      && typeof fetch === 'function'
      && typeof Promise !== 'undefined'
      && typeof Blob !== 'undefined'
      && typeof URL !== 'undefined' && !!URL.createObjectURL
      && !!(window.AudioContext || window.webkitAudioContext);
  } catch (e) { return false; }
}

// Module workers are the real gate (the tiny/whisper workers are
// ES modules): probe with a throwaway blob worker instead of
// discovering it as a silent caption failure after a model tap.
function probeModuleWorker() {
  return new Promise((resolve) => {
    let worker = null;
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { if (worker) worker.terminate(); } catch (e) { /* gone */ }
      resolve(ok);
    };
    try {
      const url = URL.createObjectURL(new Blob(
        ['self.onmessage=function(){self.postMessage(1);};'],
        { type: 'text/javascript' }));
      worker = new Worker(url, { type: 'module' });
      worker.onmessage = () => finish(true);
      worker.onerror = () => finish(false);
      setTimeout(() => finish(false), 3000);
      worker.postMessage(1);
    } catch (e) { finish(false); }
  });
}

function loadScriptOnce(src) {
  return new Promise((resolve) => {
    try {
      const el = document.createElement('script');
      el.src = src;
      el.onload = () => resolve(true);
      el.onerror = () => resolve(false);
      (document.head || document.documentElement).appendChild(el);
    } catch (e) { resolve(false); }
  });
}

function showSubUnsupported() {
  setPlayerStatus(S('subtitleUnsupported'), true);
  if (subStatusLineEl) {
    subStatusLineEl.hidden = false;
    subStatusLineEl.textContent = S('subtitleUnsupported');
    if (subStatusLineEl.classList) subStatusLineEl.classList.add('error');
  }
}

function loadSubtitleEngine() {
  if (subEngineReady()) return Promise.resolve(true);
  if (subEngineLoadState === 'unsupported') {
    showSubUnsupported();
    return Promise.resolve(false);
  }
  if (subEngineLoadPromise) return subEngineLoadPromise;
  if (!subtitleCapabilityOk()) {
    subEngineLoadState = 'unsupported';
    showSubUnsupported();
    return Promise.resolve(false);
  }
  subEngineLoadState = 'loading';
  setPlayerStatus(S('subStageLoading'));
  const v = subAssetVersion();
  subEngineLoadPromise = probeModuleWorker().then((ok) => {
    if (!ok) {
      subEngineLoadState = 'unsupported';
      subEngineLoadPromise = null;
      showSubUnsupported();
      return false;
    }
    // ../mp4-muxer.js in the source tree; build.mjs rewrites it
    // to mp4-muxer.js in docs/tv/ (copied there).
    return loadScriptOnce('../mp4-muxer.js?v=' + v)
      .then(() => loadScriptOnce('subtitles.js?v=' + v))
      .then((loaded) => {
        subEngineLoadPromise = null;
        if (!loaded || typeof toggleSubtitles !== 'function') {
          subEngineLoadState = 'failed';
          setPlayerStatus(S('subtitleLoadFailGeneric'), true);
          return false;
        }
        subEngineLoadState = 'ready';
        setPlayerStatus(currentChannel
          ? S('nowPlaying') + currentChannel.name : '');
        renderSubtitleSettings();
        updateSubtitleBtn();
        return true;
      });
  });
  return subEngineLoadPromise;
}

function onCcPressed() {
  if (!currentChannel) {
    setPlayerStatus(S('subtitleNoChannel'), true);
    return;
  }
  if (subEngineReady()) { toggleSubtitles(); return; }
  loadSubtitleEngine().then((ok) => { if (ok) toggleSubtitles(); });
}

function onCcGearPressed() {
  if (subPanelOpen) { closeSubSettings(); return; }
  if (subEngineReady()) { openSubSettings(); return; }
  loadSubtitleEngine().then((ok) => { if (ok) openSubSettings(); });
}

function subPanelRows() {
  if (!subPanelEl || !subPanelEl.querySelectorAll) return [];
  return Array.prototype.slice.call(
    subPanelEl.querySelectorAll('[data-sub-row]'));
}

function refreshSubPanelValues() {
  if (!subEngineReady()) return;
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  set('subEngineValue', subSettings.engine === 'tiny'
    ? S('subEngineTelegram') : S('subEngineWhisper'));
  set('subLangValue', subSettings.lang === 'auto'
    ? S('subLangAuto') : (SUB_LANG_NAMES[subSettings.lang] || subSettings.lang));
  set('subTargetValue', subSettings.target === 'same'
    ? S('subOutputSame') : subLangName(subSettings.target));
}

function openSubSettings() {
  if (!subPanelEl || !subEngineReady()) return;
  renderSubtitleSettings();
  refreshSubPanelValues();
  warmSubtitleWorkers();
  subPanelEl.hidden = false;
  subPanelOpen = true;
  if (ccGearBtn) ccGearBtn.setAttribute('aria-expanded', 'true');
  setFocus('subSettings', 0);
}

function closeSubSettings() {
  if (subPanelEl) subPanelEl.hidden = true;
  subPanelOpen = false;
  if (ccGearBtn) ccGearBtn.setAttribute('aria-expanded', 'false');
  if (playerOpen) setFocus('player', playerBtns().indexOf(ccGearBtn));
}

function dispatchChange(el) {
  try {
    if (typeof Event !== 'undefined') {
      el.dispatchEvent(new Event('change'));
      return;
    }
  } catch (e) { /* legacy path below */ }
  try {
    const ev = document.createEvent('Event');
    ev.initEvent('change', true, false);
    el.dispatchEvent(ev);
  } catch (e) { /* engine reads value on next render */ }
}

// Cycle a hidden native select (the engine's own settings state)
// and fire its change listener — the D-pad rows drive the exact
// phone settings logic instead of duplicating it.
function cycleSubSelect(id, dir) {
  const sel = document.getElementById(id);
  if (!sel || !sel.options || !sel.options.length) return;
  const n = sel.options.length;
  let idx = sel.selectedIndex;
  if (idx < 0) idx = 0;
  idx = ((idx + dir) % n + n) % n;
  sel.selectedIndex = idx;
  sel.value = sel.options[idx].value;
  dispatchChange(sel);
}

function cycleSubSetting(dir) {
  if (!subEngineReady()) return;
  const row = subPanelRows()[focusIndex];
  const kind = row && row.dataset ? row.dataset.subRow : '';
  if (kind === 'engine') cycleSubSelect('subEngineSelect', dir);
  else if (kind === 'lang') cycleSubSelect('subLangSelect', dir);
  else if (kind === 'target') cycleSubSelect('subTargetSelect', dir);
  else if (kind === 'size') {
    const sizes = ['small', 'medium', 'large'];
    const cur = sizes.indexOf(subSettings.size);
    const next = sizes[((cur + dir) % sizes.length + sizes.length) % sizes.length];
    const btn = subPanelEl.querySelector('[data-sub-size="' + next + '"]');
    if (btn && btn.click) btn.click();
  } else if (kind === 'show') {
    const btn = subPanelEl.querySelector(
      '[data-sub-show="' + (subSettings.showSource ? 'only' : 'both') + '"]');
    if (btn && btn.click) btn.click();
  } else if (kind === 'preload') {
    const btn = document.getElementById('subPreloadBtn');
    if (btn && btn.click) btn.click();
  }
  refreshSubPanelValues();
  renderFocus();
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
    setBtnName(qualityBtn, qualityLabel());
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
  resetCatchup();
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
  } catch (e) {
    qualityLevels = [];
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




// TV catchup UI: one player-bar button cycling
// live -> -30m -> -1h -> -2h -> … -> live (offsets filtered to
// the probed DVR window), badge shows the current offset. The
// button only appears when the channel actually supports going
// back (see probeCatchup) — most channels never show it.
function setCatchupStatus(msg) { setPlayerStatus(msg); }
function reloadCatchupLive() {
  setPlayerStatus(S('catchupLive'));
  resetPlayer();
  loadStream(catchupBaseUrl || (currentChannel && currentChannel.url), playSeq);
}
function updateCatchupBtn() {
  if (!catchupBtn) return;
  const offsets = catchupOffsets();
  catchupBtn.hidden = offsets.length === 0;
  setBtnBadge(catchupBtn, catchupOffset ? catchupOffsetLabel(catchupOffset) : '');
  setBtnName(catchupBtn, S('catchupLabel')
    + (catchupOffset ? ': ' + S('catchupAgo').replace('{t}', catchupOffsetLabel(catchupOffset)) : ''));
  // Re-anchor D-pad focus like updateQualityBtn: showing/hiding
  // shifts playerBtns(), keep the ring on the same element.
  if (playerOpen && focusZone === 'player' && focusedEl) {
    const idx = playerBtns().indexOf(focusedEl);
    focusIndex = idx >= 0 ? idx : playerBtns().indexOf(backBtn);
    renderFocus();
  }
}
function cycleCatchup() {
  const offsets = [0].concat(catchupOffsets());
  if (offsets.length <= 1) return;
  const i = offsets.indexOf(catchupOffset);
  const next = offsets[(i + 1) % offsets.length];
  seekToOffset(next);
}

// The fail/playing handlers of the current play() — loadStream
// routes its errors through them, so a variant reload fails (and
// recovers) exactly like the original play (same message, same
// «منبع دیگه» button).
let currentFail = null;
let currentPlaying = null;

// Per-load event attribution (same as the phone app): handlers are
// installed before the resource is assigned and only accept an
// error once THIS load's loadstart has fired (a stale error queued
// by the previous channel/reset dispatches first and is ignored),
// or when the element is terminally no-source for exactly this URL.
function normalizedMediaUrl(url) {
  try { return new URL(url, location.href).href; } catch (e) { return String(url || ''); }
}
function isActiveLoad(load) {
  return !!load && activeLoad === load && load.seq === playSeq;
}
function failLoad(load, msg) {
  if (isActiveLoad(load) && currentFail) currentFail(msg);
}
function beginLoad(url, seq, nativeSrc) {
  if (activeLoad && activeLoad.onLoadStart && video.removeEventListener) {
    video.removeEventListener('loadstart', activeLoad.onLoadStart);
  }
  const load = {
    id: ++loadSeq,
    seq,
    url: normalizedMediaUrl(url),
    nativeSrc: !!nativeSrc,
    armed: false,
    onLoadStart: null,
  };
  activeLoad = load;
  load.onLoadStart = () => {
    if (video.removeEventListener) video.removeEventListener('loadstart', load.onLoadStart);
    if (activeLoad === load) load.armed = true;
  };
  if (video.addEventListener) video.addEventListener('loadstart', load.onLoadStart);
  video.onplaying = () => {
    if (!isActiveLoad(load)) return;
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
      if (!terminalForThisUrl) return;
    }
    failLoad(load, S('playFail'));
  };
  return load;
}

// Loads a stream URL into the <video> element — native HLS where
// the TV browser supports it, hls.js elsewhere, direct otherwise.
// Shared by play() (the master URL) and cycleQuality() (a variant
// URL, or the master URL for Auto).
let currentStreamUrl = '';
function loadStream(url, seq) {
  currentStreamUrl = url;
  clearNativeAttempt();
  const isHls = url.toLowerCase().includes('.m3u8');
  // hls.js not loaded yet (lazy, see loadHlsJs): fetch it, then
  // re-enter loadStream for the same channel if it is still the
  // current one. If it cannot load/parse (old TV browser), fall
  // through to the native attempt below on the retry.
  if (isHls && !NATIVE_HLS && !(typeof window !== 'undefined' && window.Hls)) {
    setPlayerStatus(S('playing'));
    loadHlsJs().then((ok) => {
      if (seq !== playSeq || !playerOpen) return;
      if (!ok) NATIVE_HLS = true; // no hls.js here: native is the only chance
      loadStream(url, seq);
    });
    return;
  }
  const useHls = isHls && !NATIVE_HLS && window.Hls && window.Hls.isSupported();
  // Token + handlers first, resource second (see beginLoad).
  const load = beginLoad(url, seq, !useHls);
  const failShort = () => failLoad(load, S('playFailShort'));
  if (isHls && NATIVE_HLS) {
    video.src = url;
    video.load();
    if (isNoCorsUrl(url)) {
      // No-CORS channel on the native stack: judge the attempt with
      // a watchdog (some TV browsers hang silently instead of
      // erroring) so the user lands on «منبع دیگه», not on a frozen
      // «در حال پخش…» forever.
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
        if (video.readyState >= 3) return; // buffered = it works
        failLoad(load, S('playFail'));
      }, NATIVE_ATTEMPT_TIMEOUT_MS);
      video.play().catch(() => {
        if (!isActiveLoad(load)) return;
        clearNativeAttempt();
        failLoad(load, S('playFail'));
      });
    } else {
      video.play().catch(failShort);
    }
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
        failLoad(load, S('playFail'));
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
  if (subEngineReady()) onSubtitleChannelChange();
  qualitySel = (qualitySel + 1) % (qualityLevels.length + 1);
  updateQualityBtn();
  // Reload the player with the chosen variant (or the master URL
  // for Auto). A variant playlist is single-bitrate, so it plays
  // fine on any player — native HLS included.
  const url = qualitySel === 0 ? currentChannel.url : qualityLevels[qualitySel - 1].url;
  setPlayerStatus(S('playing') + ' · ' + qualityLabel());
  resetPlayer();
  loadStream(url, playSeq);
}

function play(c, keepTried) {
  if (isAdultChannel(c) && !adultConfirmed) { showAdultWarning(c, keepTried); return; }
  const seq = ++playSeq;
  currentChannel = c;
  if (subPanelOpen) { subPanelEl.hidden = true; subPanelOpen = false; }
  if (subEngineReady()) onSubtitleChannelChange();
  if (!keepTried) {
    // Fresh play from the grid: remember where to return on exit.
    // «منبع دیگه» (keepTried) must NOT overwrite this — the alternate
    // may not even be in the current list, and exit must land back
    // on the tile the user originally picked.
    const idx = channels.indexOf(c) >= 0 ? channels.indexOf(c)
      : channels.findIndex((x) => x.url === c.url);
    if (idx >= 0) lastGridIndex = idx;
    try { returnScrollY = (typeof window !== 'undefined' && window.scrollY) || 0; } catch (e) { returnScrollY = 0; }
  }
  if (keepTried) triedUrls.add(c.url);
  else triedUrls = new Set([c.url]);
  altBtn.hidden = true;
  npNameEl.textContent = displayChannelName(c);
  npGroupEl.textContent = c.group || '';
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
  resetCatchup();
  setFocus('player', playerBtns().indexOf(backBtn)); // default focus: Back
  renderGrid();
  resetPlayer();
  const url = c.url;
  const isHls = url.toLowerCase().includes('.m3u8');
  // Dormant iframe embed: the network's official player page owns
  // playback; no stream is loaded into the video element.
  if (channelEmbedUrl(c)) {
    currentFail = null;
    currentPlaying = null;
    if (audioOverlay) audioOverlay.hidden = true;
    showEmbedPlayer(c);
    setPlayerStatus(S('nowPlaying') + c.name);
    return;
  }
  let failed = false;
  const fail = (msg) => {
    if (seq !== playSeq || failed) return;
    failed = true;
    clearNativeAttempt();
    setPlayerStatus(msg, true);
    // On failure only: show «منبع دیگه» and focus it, so OK tries
    // another source for the same channel.
    altBtn.hidden = false;
    setFocus('player', playerBtns().indexOf(altBtn));
  };
  currentFail = fail;
  currentPlaying = () => {
    if (seq !== playSeq) return;
    failed = false;
    altBtn.hidden = true;
    setPlayerStatus(S('nowPlaying') + c.name);
    setFocus('player', playerBtns().indexOf(backBtn));
  };
  // Handlers are installed inside loadStream (beginLoad), before
  // the resource is assigned.
  loadStream(url, seq);
  // Learn the stream's quality variants in the background (the
  // button appears once the master playlist answers, if it has 2+
  // variants). Non-HLS URLs have no master playlist to parse, and a
  // no-CORS master playlist can never be fetched — skip both.
  if (isHls && !isNoCorsUrl(url)) fetchQualityLevels(url, seq);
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
    // Adult matches near the end of the results too, a few normal
    // matches after them; the cap trims the normal bulk, not the
    // adult block/tail (see orderAdultNearEnd in data.js).
    const ordered = orderAdultNearEnd(matches, SEARCH_CAP);
    matches.length = 0;
    matches.push(...ordered);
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
if (catchupBtn) catchupBtn.addEventListener('click', () => { cycleCatchup(); });
backBtn.addEventListener('click', () => { exitPlayer(); });
exitBtn.addEventListener('click', () => { exitPlayer(); });
if (fullscreenBtn) fullscreenBtn.addEventListener('click', () => { toggleFullscreen(); });
if (ccBtn) ccBtn.addEventListener('click', () => { onCcPressed(); });
if (ccGearBtn) ccGearBtn.addEventListener('click', () => { onCcGearPressed(); });
if (langBtn) {
  langBtn.addEventListener('click', () => {
    // Mouse/air-mouse: sync the D-pad ring to the button, then
    // toggle the same menu Enter opens.
    if (!langMenuOpen) setFocus('lang', 0);
    toggleLangMenu();
  });
}
if (langMenu) {
  // Backdrop click (outside the panel) closes without a change.
  langMenu.addEventListener('click', (e) => {
    if (e && e.target === langMenu) closeLangMenu();
  });
}

function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && I18N[saved]) return saved;
  } catch (e) { /* storage unavailable */ }
  return 'fa';
}

(async function init() {
  // Always start at the very top (header whole), never restored
  // mid-page by the WebView.
  try { if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0); } catch (e) { /* stub */ }
  applyLang(detectLang());
  sendEvent('app_open');
  if (searchClearBtn) searchClearBtn.hidden = true;
  await Promise.all([loadHidden(), loadQualityMap(), loadSponsors()]);
  loadFavorites();
  renderChips();
  await loadFeed();
})();
