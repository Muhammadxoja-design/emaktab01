/**
 * automation.js
 * eMaktab.uz tizimiga inson kabi kirish, cookie orqali sessiyalarni tiklash
 * va sahifalarda harakatlanish moduli - Endi to'liq Playwright standartlariga asoslangan
 */

const { saveSession, loadSession } = require("./sessionManager");

/**
 * Saytga kirish va Kundalik bo'limini ochish asinxron funksiyasi
 * @param {import('playwright').Page} page - browserSetup.js dan kelgan sahifa obyekti
 * @param {string} username - login
 * @param {string} password - parol
 */
async function loginToSystem(page, username, password) {
  try {
    console.log(
      `\n\x1b[36m[Info]\x1b[0m Tizimga kirish (Avtorizatsiya) jarayoni boshlandi...`,
    );
    let isLoggedIn = false;

    // 1. Sessiyani izlash
    const cookies = await loadSession(username);

    if (cookies && cookies.length > 0) {
      // Cookie ma'lumotlarini brauzer sahifasining kontekstiga yuklash (inject)
      // Playwright'da cookies to'g'ridan-to'g'ri context ga o'rnatiladi
      await page.context().addCookies(cookies);

      // 2. Cookie o'rnatilgach, eMaktab ga o'tib sessiya yaroqliligini tekshiramiz
      console.log(
        `\x1b[36m[Info]\x1b[0m Sessiya yaroqliligi tekshirilmoqda...`,
      );
      // Playwright standarti: "networkidle", "load" yoki "domcontentloaded"
      await page.goto("https://emaktab.uz/", { waitUntil: "domcontentloaded" });

      // Agar sahifa manzili login ga qaytib ketsa -> sessiya eskirgan
      if (!page.url().includes("login.emaktab.uz")) {
        isLoggedIn = true;
        console.log(
          `\x1b[32m[Success]\x1b[0m Sessiya yaroqli! Parol termasdan tizimga avtomatik kirildi.`,
        );
      } else {
        console.log(
          `\x1b[33m[Ogohlantirish]\x1b[0m Sessiya eskirgan yoki xato. Qayta avtorizatsiya qilinadi...`,
        );
      }
    }

    // Agar cookie orqali kirolmagan bo'lsak, human-like login ishga tushadi
    if (!isLoggedIn) {
      // https://login.emaktab.uz/ saytiga kirish
      await page.goto("https://login.emaktab.uz/", {
        waitUntil: "domcontentloaded",
      });

      console.log(`\x1b[36m[Info]\x1b[0m Login va parol kiritilmoqda...`);

      // Inputlar selectorlari
      const loginSelector =
        'input[placeholder="Login"], input[name="login"], input[type="text"]';
      const passwordSelector =
        'input[placeholder="Parol"], input[name="password"], input[type="password"]';

      // Playwright standart kutish metodi: { state: 'visible' }
      await page.waitForSelector(loginSelector, { state: "visible" });

      // Odamdek terish: to'g'ridan-to'g'ri Playwright'ning page.type() funksiyasidan foydalanish
      // { delay: 100 } bilan harflar orasida 100ms pauza qilinadi
      await page.click(loginSelector);
      await page.type(loginSelector, username, { delay: 100 });
      await new Promise((r) => setTimeout(r, 600)); // Qisqa o'ylash pauzasi

      await page.click(passwordSelector);
      await page.type(passwordSelector, password, { delay: 100 });
      await new Promise((r) => setTimeout(r, 600)); // Qisqa o'ylash pauzasi

      // Tugmani bosish (Kirish)
      console.log(`\x1b[36m[Info]\x1b[0m "Kirish" tugmasi bosilmoqda...`);
      const submitBtn =
        'button[type="submit"], input[type="submit"], .login__submit';

      await page.waitForSelector(submitBtn, { state: "visible" });
      await page.hover(submitBtn);
      await new Promise((r) => setTimeout(r, 300));
      await page.click(submitBtn);

      // Muvaffaqiyatni yoki Captcha'ni tekshirish
      console.log(
        `\x1b[36m[Info]\x1b[0m Tizimga kirish kutilmoqda, Captcha tekshiruvi...`,
      );

      try {
        // Asosiy url ning login sahifasidan kengayishini (o'zgarishini) kutish
        await page.waitForFunction(
          () => !window.location.href.includes("login.emaktab.uz"),
          { timeout: 8000 },
        );
      } catch (e) {
        console.log(
          `\n\x1b[43m\x1b[30m DIQQAT: Captcha so'ralmoqda yoki xatolik yuz berdi. \n Iltimos, ochiq brauzerda uni hal qiling. Maksimal kutish vaqti 60 soniya... \x1b[0m\n`,
        );
        // Oynada qotib qolmasligi uchun maksimal timeou't qo'shib aqlli kutish
        try {
          await page.waitForFunction(
            () => !window.location.href.includes("login.emaktab.uz"),
            { timeout: 60000 },
          );
          console.log(
            `\x1b[32m[Success]\x1b[0m To'siq (Captcha) hal qilindi, endi davom etamiz...`,
          );
        } catch (captchaErr) {
          // Vaqt tugaganda yoki Captcha hal qilinmasa qat'iy xatolik tashlaymiz
          throw new Error(
            "Kutish vaqti tugadi. Captcha hal qilinmadi yoki noto'g'ri login/parol kiritildi.",
          );
        }
      }

      console.log(
        `\x1b[32m[Success]\x1b[0m Tizimga muvaffaqiyatli avtorizatsiya qilindi!`,
      );

      // Tizimga muvaffaqiyatli kirgandan so'ng eng yangi Cookie'larni context dan tortib olamiz
      const freshCookies = await page.context().cookies();
      await saveSession(username, freshCookies);

      // Tizim ichi yuklanishi uchun tanaffus
      console.log(
        `\x1b[36m[Info]\x1b[0m Tizim ichi to'liq yuklanishi uchun tanaffus...`,
      );
      await new Promise((r) => setTimeout(r, 3000));
    }

    // --- 6. "Kundalik" bo'limiga o'tish logikasi --- //
    if (!page.url().includes("emaktab.uz/marks")) {
      console.log(`\x1b[36m[Info]\x1b[0m "Kundalik" bo'limiga kirilmoqda...`);

      const kundalikSelector = '[data-test-id="Kundalik"], a[href*="marks"]';

      try {
        await page.waitForSelector(kundalikSelector, {
          state: "visible",
          timeout: 10000,
        });
        await page.hover(kundalikSelector);

        const hoverDelay = Math.floor(Math.random() * (900 - 400 + 1)) + 400;
        await new Promise((r) => setTimeout(r, hoverDelay));

        await page.click(kundalikSelector);
        console.log(
          `\x1b[32m[Success]\x1b[0m "Kundalik" tugmasi muvaffaqiyatli bosildi!`,
        );

        // Sahifa almashishini kutish
        await page.waitForLoadState("domcontentloaded");
      } catch (menuErr) {
        console.log(
          `\x1b[33m[Ogohlantirish]\x1b[0m "Kundalik" tugmasi topilmadi. U hozirgi sahifada yo'q yoki dizayn o'zgargan.\n`,
        );
      }
    } else {
      console.log(
        `\x1b[36m[Info]\x1b[0m Siz allaqachon Kundalik sahifasida turibsiz.`,
      );
    }

    // 7. Bosgandan keyin yana 2-3 soniya tasodifiy kutish
    const randomEndWait = Math.floor(Math.random() * (3000 - 2000 + 1)) + 2000;
    console.log(
      `\x1b[36m[Info]\x1b[0m Sahifani yopishdan oldin ${randomEndWait} ms kutilmoqda...`,
    );
    await new Promise((r) => setTimeout(r, randomEndWait));

    // 8. Faqat shu ishlayotgan sahifani yopish
    await page.close();
    console.log(
      `\x1b[32m[Success]\x1b[0m 3-QADAM TUGADI: Oyna yopildi va vazifa muvaffaqiyatli bajarildi!\n`,
    );

    return true; // Main loop uchun muvaffaqiyatli tugaganini bildirish
  } catch (error) {
    console.log(
      `\n\x1b[41m\x1b[37m[ XATOLIK ]\x1b[0m Avtorizatsiya moduli yoki navigatsiya ishlatishda xato:\n`,
      error.message,
    );

    // QAT'IY TALAB: Oynani xatolik bo'lsa ham yopamiz (resurslar osilib qolmasligi uchun)
    if (!page.isClosed()) {
      await page.close();
    }

    // Dastur qolgan o'quvchilarda yalandan "Success" bo'lmasligi uchun xatoni yuqoriga tashlaymiz
    throw error;
  }
}

module.exports = { loginToSystem };
