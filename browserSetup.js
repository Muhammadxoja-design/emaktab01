const { chromium } = require("playwright-extra");
const stealthPlugin = require("puppeteer-extra-plugin-stealth")();

// Anti-detection: Bot ekanligimizni yashirish uchun stealth plaginini Playwright'ga qo'shamiz
chromium.use(stealthPlugin);

/**
 * Tizimdagi mavjud Chrome brauzerini xavfsizlik va insondek ko'rinish sozlamalari
 * bilan ishga tushiruvchi Playwright funksiyasi.
 *
 * @returns {Promise<{browser: import('playwright').Browser, page: import('playwright').Page}>}
 */
async function connectToBrowser() {
  try {
    console.log(
      `\x1b[36m[Info]\x1b[0m Playwright orqali tizimdagi asosiy Chrome ishga tushirilmoqda...`,
    );

    // 1. Tizimdagi o'rnatilgan brauzerni (executablePath yordamida) ishga tushiramiz
    // Bu Arch Linux (CachyOS) tizimida Playwright o'z qaramliklarini (dependencies) qidirishining va o'rnatishining oldini oladi.
    const browser = await chromium.launch({
      executablePath: "/usr/bin/google-chrome-stable", // Tizimdagi toza Chrome manzili
      headless: false, // Jarayonni va qo'lda Captcha so'ralganda uni yechish uchun ko'rinadigan qilib ochamiz
      args: [
        "--no-sandbox", // Linux tizimida ehtimoliy port va xavfsizlik cheklovlarini aylanib o'tish
        "--disable-setuid-sandbox", // Navbatdagi sandbox xatolarining oldini olish
        "--disable-blink-features=AutomationControlled", // Brauzerga qilingan avtomatik so'rovlarni yashirish (bot emasdek ko'rsatish)
      ],
    });

    console.log(
      `\x1b[32m[Success]\x1b[0m Chrome muvaffaqiyatli ishga tushirildi!`,
    );

    // 2. Yangi, maxsus sessiya (context) yaratish
    console.log(
      `\x1b[36m[Info]\x1b[0m Yangi loyiha uchun maxsus kontekst (sessiya) yaratilmoqda...`,
    );

    // Tizim 8GB RAM va Core i5 protsessorda ishlashini hisobga olib yengil muhit yaratiladi
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 }, // Standart noutbuk ekrani o'lchami
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", // O'zimizni ishonchli Windows 10 foydalanuvchisi sifatida ko'rsatamiz
    });

    console.log(`\x1b[32m[Success]\x1b[0m Kontekst sozlamalari o'rnatildi!`);

    // 3. Ushbu sozlamalarga (context) ega bo'lgan toza sahifa (tab) ochirish
    console.log(`\x1b[36m[Info]\x1b[0m Yangi sahifa (page) ochilmoqda...`);
    const page = await context.newPage();

    console.log(`\x1b[32m[Success]\x1b[0m Sahifa ishlashga tayyor!`);

    // Qolgan scriptlar uchun kerakli obyektlarni qaytaramiz
    return { browser, page };
  } catch (error) {
    // Kutilmagan xatolik yuz bersa (SyntaxError yoki boshqa ushlanmasin oldini olish) konsolga javob yuborish
    console.error(
      `\n\x1b[41m\x1b[37m[ XATOLIK ]\x1b[0m Brauzerni ishga tushirish jarayonida xatolik yuz berdi:\n`,
      error.message,
    );
    throw error;
  }
}

// Global modul sifatida eksport qilish
module.exports = { connectToBrowser };
