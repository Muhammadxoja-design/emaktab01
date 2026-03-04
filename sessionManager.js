const fs = require("fs").promises;
const path = require("path");

// Sessiyalarni saqlash uchun papka yo'lini aniqlash (joriy papka ichida 'sessions' papkasi)
const SESSION_DIR = path.join(__dirname, "sessions");

/**
 * Sessiya papkasi mavjudligini tekshiradi, yo'q bo'lsa yaratadi.
 */
async function ensureSessionDir() {
  try {
    await fs.access(SESSION_DIR);
  } catch {
    await fs.mkdir(SESSION_DIR, { recursive: true });
  }
}

/**
 * Foydalanuvchi cookies ma'lumotlarini faylga saqlaydi.
 *
 * @param {string} username - login
 * @param {Array} cookies - puppeteer dan olingan cookie massiv
 */
async function saveSession(username, cookies) {
  await ensureSessionDir();
  const filePath = path.join(SESSION_DIR, `${username}.json`);
  try {
    await fs.writeFile(filePath, JSON.stringify(cookies, null, 2), "utf-8");
    console.log(
      `\x1b[32m[Session]\x1b[0m foydalanuvchi "${username}" uchun sessiya ma'lumotlari muvaffaqiyatli saqlandi!`,
    );
  } catch (error) {
    console.log(
      `\x1b[31m[Session Error]\x1b[0m Sessiyani saqlashda xatolik yuz berdi:`,
      error.message,
    );
  }
}

/**
 * Foydalanuvchi cookies faylini o'qiydi va qaytaradi.
 *
 * @param {string} username - login
 * @returns {Promise<Array|null>} Cookie qatorlari yoki topilmasa null
 */
async function loadSession(username) {
  const filePath = path.join(SESSION_DIR, `${username}.json`);
  try {
    const data = await fs.readFile(filePath, "utf-8");
    console.log(
      `\x1b[36m[Session]\x1b[0m foydalanuvchi "${username}" uchun saqlangan sessiya topildi, yuklanmoqda...`,
    );
    return JSON.parse(data);
  } catch (error) {
    if (error.code === "ENOENT") {
      // Fayl hali mavjud emas (birinchi bor kirilmoqda)
      console.log(
        `\x1b[33m[Session]\x1b[0m foydalanuvchi "${username}" uchun saqlangan sessiya topilmadi (Yangi kirish).`,
      );
    } else {
      console.log(
        `\x1b[31m[Session Error]\x1b[0m Sessiyani o'qishda xatolik yuz berdi:`,
        error.message,
      );
    }
    return null;
  }
}

module.exports = { saveSession, loadSession };
