const express = require("express");
const path = require("path");
const { connectToBrowser } = require("./browserSetup");
const { loginToSystem } = require("./automation");
const { getAllUsers } = require("./dataHandler");

const app = express();
const PORT = 3000;

// O'rta qatlam (Middleware) lar
app.use(express.json());
// "public" papkasidagi statik fayllar (index.html) uchun ruxsat
app.use(express.static(path.join(__dirname, "public")));

// Global holat o'zgaruvchilari (State)
let isRunning = false;
let manualUsersList = []; // Dashboarddan qo'shiladigan o'quvchilar
let logs = []; // Jonli loglar
let stats = { total: 0, waiting: 0, success: 0, error: 0 };
let sseClients = []; // SSE uchun ulangan mijozlar (Browserdagi sahifalar)

/** -- SSE (Server-Sent Events) Helper -- **/
// Ma'lumotni barcha ulangan frontend sahifalariga yuborish
function broadcast(type, data) {
  const payload = JSON.stringify({ type, ...data });
  sseClients.forEach((client) => {
    try {
      client.res.write(`data: ${payload}\n\n`);
    } catch (e) {
      // Uncatchable xato paydo bo'lsa ignore qilamiz
    }
  });
}

// Qulay log yozuvchi funksiya
function addLog(login, userClass, status, message = "") {
  const time = new Date().toLocaleTimeString("uz-UZ", { hour12: false });
  const logEntry = { time, login, class: userClass, status, message };
  logs.push(logEntry);

  // Yuborish
  broadcast("log", { log: logEntry });
  // Statistikani ham yangilab yuborish
  broadcast("stats", { stats, isRunning });
}

/** -- API Yo'nalishlari (Routes) -- **/

// 1. Mananual (qo'lda) o'quvchi qo'shish
app.post("/api/add-user", (req, res) => {
  const { login, password, class: userClass } = req.body;
  if (login && password) {
    manualUsersList.push({ login, password, class: userClass || "Bo'sh" });

    // Jami foydalanuvchilar qanchaligini hisoblash
    const activeUsersCount = getAllUsers(
      path.join(__dirname, "users.xlsx"),
      manualUsersList,
    ).length;
    stats.total = activeUsersCount;
    stats.waiting = activeUsersCount;
    broadcast("stats", { stats, isRunning });

    res.json({ success: true, message: "O'quvchi qo'shildi" });
  } else {
    res
      .status(400)
      .json({ success: false, message: "Login yoki parol kiritilmadi" });
  }
});

// 1.5. Exceldan nusxa olib ommaviy (bulk) qo'shish
app.post("/api/add-bulk", (req, res) => {
  const { rawData } = req.body;
  if (!rawData || !rawData.trim()) {
    return res
      .status(400)
      .json({ success: false, message: "Ma'lumot kiritilmadi" });
  }

  // Qatorlarga ajratish
  const lines = rawData.trim().split("\n");
  let addedCount = 0;

  lines.forEach((line) => {
    // har bir qatorni bo'shliqlarga yoki tabulatsiyaga qarab ajratish
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 2) {
      // Eng oxirgi elementni sinf deb, boshidagilarni login va parol deb taxmin qilamiz
      // Yoki oddiygina login parol sinf tartibida
      const login = parts[0];
      const password = parts[1];
      const userClass = parts.length > 2 ? parts.slice(2).join(" ") : "Bo'sh";

      manualUsersList.push({ login, password, class: userClass });
      addedCount++;
    }
  });

  if (addedCount > 0) {
    // Jami foydalanuvchilar qanchaligini hisoblash
    const activeUsersCount = getAllUsers(
      path.join(__dirname, "users.xlsx"),
      manualUsersList,
    ).length;
    stats.total = activeUsersCount;
    stats.waiting = activeUsersCount;
    broadcast("stats", { stats, isRunning });

    return res.json({
      success: true,
      message: `${addedCount} ta o'quvchi muvaffaqiyatli qo'shildi!`,
    });
  } else {
    return res
      .status(400)
      .json({
        success: false,
        message: "Yaroqli login/parol topilmadi. Format: Login Parol Sinf",
      });
  }
});

// 2. Jarayonni boshlash
app.post("/api/start", async (req, res) => {
  if (isRunning) {
    return res.json({
      success: false,
      message: "Jarayon allaqachon boshlangan!",
    });
  }

  const excelFilePath = path.join(__dirname, "users.xlsx");
  const allUsers = getAllUsers(excelFilePath, manualUsersList);

  if (allUsers.length === 0) {
    return res.json({
      success: false,
      message: "Ishlash uchun o'quvchi ma'lumotlari mavjud emas.",
    });
  }

  res.json({ success: true, message: "Jarayon boshlandi..." });

  // Holatni yangilash
  isRunning = true;
  logs = [];
  stats = {
    total: allUsers.length,
    waiting: allUsers.length,
    success: 0,
    error: 0,
  };
  broadcast("stats", { stats, isRunning });

  console.log(
    `\n\x1b[44m\x1b[37m KETMA-KET ISHLOV BERISH BOSHLANDI (Dashboard kuzatmoqda)... \x1b[0m\n`,
  );

  // Asinxron jarayonni boshlash (bu yerda kutmaymiz, chunki web zapros javob qaytarishi kerak)
  runAutomation(allUsers);
});

// 3. SSE Ulanish nuqtasi
app.get("/stream", (req, res) => {
  // Frontend uchun SSE formati va Headerlar
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const client = { id: Date.now(), res };
  sseClients.push(client);

  // Boshlang'ich holatni darhol yuborish
  res.write(`data: ${JSON.stringify({ type: "stats", stats, isRunning })}\n\n`);

  // Ulanish uzilganda ro'yxatdan o'chirish
  req.on("close", () => {
    sseClients = sseClients.filter((c) => c.id !== client.id);
  });
});

/** -- Asosiy Avtomatlashtirish Loop Logikasi (Controlled Concurrency / Boshqariladigan Parallelizm) -- **/
async function runAutomation(allUsers) {
  let browserInstance = null;
  let defaultPage = null;

  try {
    console.log(`\x1b[36m[Info]\x1b[0m Asosiy brauzer tayyorlanmoqda...`);

    // 1. Asosiy brauzerni bir marta ishga tushirib olamiz
    const setup = await connectToBrowser();
    browserInstance = setup.browser;
    defaultPage = setup.page; // Bunga ehtiyoj yo'q bo'lsa yopaveramiz

    if (defaultPage && !defaultPage.isClosed()) {
      await defaultPage.close();
    }

    // Tizim xotirasini zo'riqtirmaslik uchun BIR VAQTNING O'ZIDA ishlashi ruxsat etilgan limit (8GB RAM uchun 2-4 optimal)
    const CONCURRENCY_LIMIT = 3;

    // O'quvchilar ro'yxatini belgilangan guruhlarga (chunks) bo'lamiz
    const chunks = [];
    for (let i = 0; i < allUsers.length; i += CONCURRENCY_LIMIT) {
      chunks.push(allUsers.slice(i, i + CONCURRENCY_LIMIT));
    }

    // Har bir guruh ustida tsikl
    for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
      const currentChunk = chunks[chunkIndex];
      const startIdx = chunkIndex * CONCURRENCY_LIMIT + 1;
      const endIdx = chunkIndex * CONCURRENCY_LIMIT + currentChunk.length;

      console.log(
        `\n\x1b[45m\x1b[37m [Guruh ${chunkIndex + 1}/${chunks.length}] ${startIdx} dan ${endIdx} gacha o'quvchilar guruhda ishga tushdi... \x1b[0m`,
      );

      // Guruh ichidagi har bir jarayon (vazifa) ni yozib olamiz
      const processUser = async (user) => {
        let userContext = null;

        try {
          // Navbat ushbu o'quvchiga kelganligini belgilab ko'rsatamiz
          stats.waiting -= 1;
          addLog(user.login, user.class, "waiting");

          console.log(
            `\x1b[35m[Jarayon]\x1b[0m O'quvchi: ${user.login} jarayonni boshladi...`,
          );

          // 2. Playwright: Har bir o'quvchi uchun mustaqil sessiya (kontekst) ochamiz (Cookielar aralashib ketmaydi)
          userContext = await browserInstance.newContext({
            viewport: { width: 1366, height: 768 },
            userAgent:
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          });

          // Kontekst ichida yangi oyna ochamiz
          const userPage = await userContext.newPage();

          // 3. Login va harakatlarni bajarish ufunksiyasi ishga tushadi
          await loginToSystem(userPage, user.login, user.password);

          // Muvaffaqiyatli topshirilganini yangilash
          stats.success += 1;
          addLog(user.login, user.class, "success");
          console.log(
            `✅ \x1b[32m${user.class} sinf o'quvchisi ${user.login} muvaffaqiyatli kirdi\x1b[0m`,
          );
        } catch (err) {
          // Bitta foydalanuvchida qulash bo'lsa ham qolgani (Butunlay guruh) ishlashda davom etaveradi
          stats.error += 1;
          addLog(user.login, user.class, "error", err.message);
          console.log(
            `❌ \x1b[31m${user.login} kirishida xato:\x1b[0m`,
            err.message,
          );
        } finally {
          // RAM to'lib ketishining oldini olish uchun FOYDALANUVCHI SESSIYASINI TOZALAYMIZ
          if (userContext) {
            await userContext.close();
          }
        }
      };

      // Promise.all yordamida guruhdagi hamma vazifalarni bir vaqtda ishlatamiz
      const chunkPromises = currentChunk.map((user) => processUser(user));
      await Promise.all(chunkPromises);

      // Anti-DDOS himoyasi: Hadeb serverga urilavermaslik hamda bot emaskligimizni bildirish
      // uchun turli guruhlar orasida "sovutish pauzasi" ushlaymiz (ohirgi guruhdan tashqari).
      if (chunkIndex < chunks.length - 1) {
        console.log(
          `\x1b[36m[Info]\x1b[0m Guruh yakunlandi! Keyingi guruh uchun 3 soniya tanaffus olinmoqda...\n`,
        );
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  } catch (criticalErr) {
    // Agar dastlabki brauzer ishga tushmasa, tsikl yopiladi
    console.error(
      `\n\x1b[41m\x1b[37m[ KRITIK XATOLIK ] Brauzerni ishga tushirish qulab tushdi: \x1b[0m`,
      criticalErr.message,
    );
  } finally {
    // Barcha jarayon yoki tsikl batamom tugaganda asosiy brauzerni o'chiramiz xotirani tozalash uchun
    if (browserInstance) {
      console.log(
        `\n\x1b[36m[Info]\x1b[0m Hamma jarayon tugadi. Asosiy brauzer yopilmoqda...`,
      );
      await browserInstance.close();
    }

    // Tsiklni rasman yopiq hisoblaymiz
    isRunning = false;
    broadcast("stats", { stats, isRunning });
    console.log(
      `\n\x1b[42m\x1b[30m BARCHA O'QUVCHILAR UCHUN VAZIFA YAKUNLANDI (Dashboard yangilandi) \x1b[0m\n`,
    );
  }
}

// Serverni ishga tushirish
app.listen(PORT, () => {
  console.log(
    `\x1b[36m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m`,
  );
  console.log(`🚀 \x1b[32m Dashboard Ishga Tushdi!\x1b[0m`);
  console.log(
    `🌐 Brauzeringizda quyidagi manzilni oching: \x1b[34mhttp://localhost:${PORT}\x1b[0m`,
  );
  console.log(
    `\x1b[36m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m\n`,
  );
});
