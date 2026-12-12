# ماهواره زنده — Watch Satellite TV

<p align="center">
  <a href="https://mahvareh-online.github.io/"><img src="https://img.shields.io/badge/website-live-red" alt="Website"></a>
  <a href="https://mahvareh-online.github.io/app/"><img src="https://img.shields.io/badge/web%20app-live-orange" alt="Web App"></a>
  <a href="https://t.me/watch_satellite_tv_bot"><img src="https://img.shields.io/badge/Telegram-bot-blue?logo=telegram" alt="Telegram Bot"></a>
  <a href="https://mahvareh-online.github.io/"><img src="https://img.shields.io/badge/channels-20%2C000%2B-red" alt="Channels"></a>
  <a href="https://mahvareh-online.github.io/"><img src="https://img.shields.io/badge/languages-5-brightgreen" alt="Languages"></a>
  <a href="https://github.com/mahvareh-online/mahvareh-online/stargazers"><img src="https://img.shields.io/github/stars/mahvareh-online/mahvareh-online" alt="GitHub Stars"></a>
  <a href="https://github.com/mahvareh-online/mahvareh-online/commits/main"><img src="https://img.shields.io/github/last-commit/mahvareh-online/mahvareh-online" alt="Last Commit"></a>
</p>

> **پخش زنده‌ی شبکه‌های ماهواره‌ای — بدون دیش، فقط با اینترنت.**
> بیش از ۲۰٬۰۰۰ شبکه‌ی تلویزیونی زنده از ۱۸۵+ کشور، مستقیم توی مرورگر. رایگان و متن‌باز — بدون نصب، بدون ثبت‌نام.

## 🔗 لینک‌ها

|  |  |
| --- | --- |
| 🌐 **وب‌اپ** | [mahvareh-online.github.io/app](https://mahvareh-online.github.io/app/) |
| 🏠 **سایت** | [mahvareh-online.github.io](https://mahvareh-online.github.io/) |
| 🤖 **ربات تلگرام** | [@watch_satellite_tv_bot](https://t.me/watch_satellite_tv_bot) |
| 💻 **مخزن کد** | [github.com/mahvareh-online/mahvareh-online](https://github.com/mahvareh-online/mahvareh-online) |

## ✨ امکانات

- 📺 **۲۰٬۰۰۰+ شبکه‌ی زنده** — خبری، فیلم، ورزشی، موسیقی، کودک و بیشتر، از ۱۸۵+ کشور
- 🇮🇷 **۲۸۳ شبکه‌ی فارسی** — دسته‌ی فارسی جداگانه، اولین دسته‌ی اپ
- 🔎 **جستجو در همه‌ی شبکه‌ها** — همه‌ی ۱۹۴ دسته با هم، بدون اینکه حدس بزنی مال کدوم کشوره
- ⭐ **علاقه‌مندی‌ها** — شبکه‌های محبوبت رو ستاره‌دار کن و با یه ضربه پیداشون کن
- 🌍 **۵ زبان** — فارسی، انگلیسی، چینی، عربی و روسی
- 🚩 **گزارش شبکه‌ی خراب** — شبکه‌های مرده بررسی و حذف می‌شن
- 💬 **پیام به پشتیبانی** — از داخل ربات تلگرام، به ۵ زبان
- 📱 **روی هر دستگاه** — توی مرورگر هر گوشی و کامپیوتر کار می‌کنه؛ چیزی نصب نمی‌شه
- 📺 **اپ اندروید و Android TV** — نسخه‌ی نیتیو با Capacitor + AndroidX Media3 (ExoPlayer)؛ پشتیبانی از کانال‌های بدون CORS، سرورهای جایگزین تلوبیون، رادیو، `http://` و `.mpd`، تصویر در تصویر (PiP)، ضبط در گالری (MediaStore) و ریموت تلویزیون (Leanback)

## 📊 آمار

|  |  |
| --- | --- |
| شبکه‌ی تلویزیونی زنده | **۲۰٬۰۰۰+** |
| شبکه‌ی فارسی | **۲۸۳** |
| کشور تحت پوشش | **۱۸۵+** |
| دسته‌بندی | **۱۹۴** |
| زبان | **۵** |

## 🏗 چطور کار می‌کنه؟

پروژه سه بخش داره — همگی بدون سرور و بدون هزینه:

- **وب‌اپ (استاتیک):** فرانت‌اند کاملاً استاتیک که روی GitHub Pages میزبانی می‌شه و از طریق یک Cloudflare Worker سرو می‌شه. بدون دیتابیس، بدون توکن، بدون بک‌اند — پلی‌لیست‌ها مستقیم توی مرورگر خونده و پارس می‌شن و پخش مستقیم از دستگاه کاربر به منبع استریمه. کدش توی `static/` و `docs/app/`ـه.
- **اپ اندروید و Android TV:** همون رابط کاربری وب و تلویزیون توی یک پروژه‌ی Capacitor بسته‌بندی شده و کنارش یک لایه‌ی سبک نیتیو با Kotlin (`android/`) قرار داره که پخش رو به AndroidX Media3 (ExoPlayer)، ذخیره ضبط رو به MediaStore و کلیدهای ریموت TV و نوارهای سیستم (Gesture / سه‌دکمه‌ای / Immersive) رو نیتیو هندل می‌کنه. روی مرورگر و مینی‌اپ تلگرام این لایه بی‌صدا غیرفعاله و رفتار نسخه وب تغییری نمی‌کنه.
- **ربات تلگرام:** با [Telegram Serverless (tgcloud)](https://tgcloud.ai) — پنل ادمین، آمار، پیام همگانی و صندوق پشتیبانی. کدش توی `tgcloud/`ـه.

ویدیو هیچ‌وقت از سرور ما رد نمی‌شه؛ گوشی مستقیم به CDN کانال وصل می‌شه.

## 🚀 اجرای محلی

```bash
git clone https://github.com/mahvareh-online/mahvareh-online.git
cd mahvareh-online
npm install
npm run build
```

### اپلیکیشن اندروید و Android TV

پروژه دو فایل APK مجزا تولید می‌کنه:
- **نسخه‌ی موبایل و تبلت (`mobile` — `com.mahvarehonline.app`):** رابط لمسی، تصویر در تصویر (PiP) و مدیریت نوارهای سیستم (Gesture / سه‌دکمه‌ای / تمام‌صفحه).
- **نسخه‌ی اندروید TV (`tv` — `com.mahvarehonline.app.tv`):** رابط ۱۰ فوتی `/tv/`، لانچر و بنر Leanback، نمایش افقی و کنترل کامل با ریموت (سازگار با Android TV، Google TV و باکس‌های AOSP).

**بیلد خودکار با GitHub Actions (بدون نیاز به نصب Android Studio):**
1. بعد از Push روی شاخه‌ی `main`، تگ نسخه‌ای مثل `v1.0.0`، یا اجرای دستی از تب **Actions ← Build Android & Android TV APK ← Run workflow**، هر دو نسخه‌ی موبایل و Android TV به‌صورت خودکار با JDK 21 و Android SDK ساخته می‌شن.
2. هر دو فایل APK مستقیم توی بخش **Releases** مخزن (زیر تگ `latest` یا تگ نسخه‌ای که پوش کردی) منتشر می‌شن و علاوه بر اون تا ۳۰ روز توی بخش **Artifacts** همون اجرا (`mahvareh-online-mobile-apk` و `mahvareh-online-android-tv-apk`) هم در دسترس هستن.
3. برای بیلد `release` امضاشده می‌تونی سکرت‌های `ANDROID_KEYSTORE_BASE64`، `ANDROID_KEYSTORE_PASSWORD`، `ANDROID_KEY_ALIAS` و `ANDROID_KEY_PASSWORD` رو توی تنظیمات مخزن ست کنی.

**بیلد محلی (Android Studio / Gradle — نیازمند JDK 21 و Node 22+):**

```bash
npm install
npm run test:native        # اجرای تست‌های واحد پل نیتیو
npm run android:sync       # بیلد وب/TV و همگام‌سازی با پوشه android/
cd android && ./gradlew assembleMobileDebug assembleTvDebug
```

فایل‌های خروجی توی این مسیرها ساخته می‌شن (یا می‌تونی پوشه‌ی `android/` رو مستقیم توی Android Studio باز کنی و flavor مورد نظرت رو انتخاب کنی):
- موبایل: `android/app/build/outputs/apk/mobile/debug/app-mobile-debug.apk`
- اندروید TV: `android/app/build/outputs/apk/tv/debug/app-tv-debug.apk`

### ربات تلگرام (tgcloud)

```bash
cp owner.example.js tgcloud/lib/owner.js   # آیدی عددی تلگرام خودت رو بذار
TGCLOUD_TOKEN='<token>' npx tgcloud push
TGCLOUD_TOKEN='<token>' npx tgcloud migrate --yes
```

توکن tgcloud و توکن بات رو هیچ‌وقت کامیت نکن — فقط از طریق متغیر محیطی استفاده کن.

### ورکر (Cloudflare)

جزئیات دیپلوی ورکر توی [`worker-proxy/README.md`](worker-proxy/README.md)ـه.

## 📚 منابع داده

- [iptv-org/iptv](https://github.com/iptv-org/iptv) — پلی‌لیست‌های کشوری و موضوعی
- [Persiana TV](https://github.com/Samhouston010/persiana-tv-epg) — کانال‌های فارسی‌زبان

## 🤝 مشارکت

پروژه متن‌بازه و مشارکت استقبال می‌شه — Issue باز کن یا Pull Request بفرست. قبل از ارسال، `npm run build` و `npm run test:native` رو اجرا کن و مطمئن شو تست‌ها پاس می‌شن.

## ⚖️ نکته

این پروژه فقط استریم‌های زنده‌ی عمومی رو از دایرکتوری‌های عمومی IPTV لیست می‌کنه؛ خودش ویدیو میزبانی نمی‌کنه. پخش مستقیم از دستگاه شما به منبع استریمه.

---

<p align="center">ساخته‌شده با ❤️ برای همه، همه‌جا — رایگان و متن‌باز.</p>

<a id="support-me"></a>

## ❤️ حمایت از من

اگه این اپ به دردت خورد، می‌تونی داوطلبانه از من حمایت کنی تا بتونم نگهش دارم و ابزارهای رایگان بیشتری بسازم. همه‌چیز اینجا رایگان می‌مونه، هیچ اجباری نیست. 🙏

<details>
 <summary><strong>برای دیدن لیست کلیک کنید</strong></summary>

Each address supports its network's native coin and the tokens on that network.

### Crypto

**TON**

```
UQBF_lHUaChxVW1ALJOXAAxTezTh0wdnDpPPfYeHxghbaHir
```

**Ethereum & EVM-compatible networks**

Ethereum, BNB Smart Chain, Base, Arbitrum, Optimism, Polygon, Avalanche, Monad, Hyperliquid, Arc, Robinhood

```
0x07b52D276215E77962F3C994B1C5c5E829D88231
```

**Solana (SOL)**

```
DcKQymDJstLBWZjLNrdFibtmGgax4YkJM52pmM2Si42G
```

**Bitcoin (BTC)**

```
bc1plw30ju7p042yevgrdrjf27apskfpyczmf2g743u7e53wgurk4xhsjwczk3
```

**Litecoin (LTC)**

```
ltc1pq3gp6fsf7v4spph3dkz8jlml0cvw2g4l699qwzvsxkqmh4twm0lqc8yszu
```

**Bitcoin Cash (BCH)**

```
qp09n7y2564urmc6ucrf80hvr8gv668gwckp0xxuq7
```

**Dogecoin (DOGE)**

```
DBnhm3h44wDZCpMvBHULbwG87iMi2uf7gt
```

**Tron (TRX)**

```
TGn5EoNHrLDdG57VvxH99V9HX6iQesbQac
```

### Bank Card (Iran)

**Reza Shakeri**

```
6219 8618 0808 5970
```

</details>
