const fs = require("fs");
const xlsx = require("xlsx");

/**
 * Excel fayldan o'quvchilar ma'lumotlarini o'qiydi.
 *
 * @param {string} filePath - Excel (.xlsx) faylning joylashuvi
 * @returns {Array} [{ login, password, class }] ko'rinishidagi massiv
 */
function readExcelUsers(filePath) {
  try {
    // Fayl borligini tekshirish
    if (!fs.existsSync(filePath)) {
      console.log(
        `\x1b[33m[Ogohlantirish]\x1b[0m Excel fayl topilmadi: "${filePath}". Faqat qo'lda kiritilgan ma'lumotlar ishlatiladi.`,
      );
      return [];
    }

    // Excel faylni o'qish
    const workbook = xlsx.readFile(filePath);
    const sheetName = workbook.SheetNames[0]; // 1-sahifani olish
    const sheet = workbook.Sheets[sheetName];

    // JSON formatiga o'tkazish
    const data = xlsx.utils.sheet_to_json(sheet);

    // O'quvchilar obyektini shakllantirish va validatsiya (Xatoliklarni tekshirish)
    const users = data
      .map((row, index) => {
        // Ustun nomlari har xil yozilgan bo'lishi mumkinligini hisobga olamiz
        const login = row["Login"] || row["login"];
        const password = row["Parol"] || row["parol"];
        const userClass = row["Sinf"] || row["sinf"] || "Noma'lum sinf";

        if (!login || !password) {
          console.log(
            `\x1b[31m[Xato]\x1b[0m Exceldagi ${index + 2}-qatorda Login yoki Parol yetishmaydi tashlab o'tilmoqda:`,
            row,
          );
          return null;
        }

        return {
          login: String(login).trim(),
          password: String(password).trim(),
          class: String(userClass).trim(),
        };
      })
      .filter(Boolean); // null bo'lib qolgan qatorlarni olib tashlash

    console.log(
      `\x1b[32m[Info]\x1b[0m Excel fayldan ${users.length} ta o'quvchi ma'lumoti o'qildi.`,
    );
    return users;
  } catch (error) {
    console.log(
      `\x1b[41m\x1b[37m[ XATOLIK ]\x1b[0m Excel faylni o'qishda kutilmagan xatolik yuz berdi:\x1b[0m`,
      error.message,
    );
    return []; // Skript qotib qolmasligi uchun bo'sh massiv qaytaramiz
  }
}

/**
 * Excel va qattiq kodlangan (manual) foydalanuvchilar ma'lumotlarini birlashtiradi
 *
 * @param {string} excelPath - Excel fayl yo'li
 * @param {Array} manualUsers - Dastur ichida qo'lda yozilgan foydalanuvchilar massivi
 * @returns {Array} Barcha foydalanuvchilarning birlashgan massivi
 */
function getAllUsers(excelPath, manualUsers = []) {
  const excelUsers = readExcelUsers(excelPath);

  // Ma'lumotlarni birlashtirish
  const combined = [...manualUsers, ...excelUsers];

  console.log(
    `\x1b[36m[Info]\x1b[0m Jami ishlov berish uchun navbatdagi o'quvchilar soni: ${combined.length} ta.\n`,
  );
  return combined;
}

module.exports = { getAllUsers };
