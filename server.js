'use strict';
/**
 * Init-service Portal — точка входа приложения.
 *
 * Запуск:
 *   npm start           (или двойной клик по start.bat в Windows)
 *
 * Стек: Node.js + Express + SQLite + HTML/Tailwind CSS (CDN) + Vanilla JS.
 */
const path = require('path');
const express = require('express');

const config = require('./src/config');
const { initDatabase, flush, close } = require('./src/database');
const publicRoutes = require('./src/routes/public');
const adminRoutes = require('./src/routes/admin');

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

// Разбор тела запроса (JSON и form-urlencoded)
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Базовые заголовки безопасности
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

/* ------------------------------- REST API --------------------------------- */

app.use('/api', publicRoutes);   // витрина, регламент, заявки, протоколы
app.use('/api', adminRoutes);    // авторизация, дашборд, CRM, отчёты, настройки

/* --------------------------- Статические файлы ---------------------------- */

app.use(express.static(path.join(config.ROOT, 'public'), { extensions: ['html'], maxAge: '1h' }));

// Человекопонятные адреса кабинета
app.get('/login', (req, res) => res.sendFile(path.join(config.ROOT, 'public', 'login.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(config.ROOT, 'public', 'admin.html')));

/* --------------------------------- Ошибки --------------------------------- */

// Неизвестный маршрут API
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Метод API не найден' });
});

// Централизованный обработчик ошибок (включая multer)
app.use((error, req, res, next) => { // eslint-disable-line no-unused-vars
  if (error && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: `Файл больше ${Math.round(config.UPLOAD_MAX_BYTES / (1024 * 1024))} МБ. Приложите файл меньшего размера.`
    });
  }
  if (error && /Недопустимый формат файла/.test(error.message)) {
    return res.status(400).json({ error: error.message });
  }
  console.error('[server] Необработанная ошибка:', error.message);
  res.status(error.status || 500).json({ error: error.message || 'Внутренняя ошибка сервера' });
});

/* -------------------------------- Запуск ---------------------------------- */

async function bootstrap() {
  const dbInfo = await initDatabase();

  const server = app.listen(config.PORT, config.HOST, () => {
    const url = `http://localhost:${config.PORT}`;
    console.log('');
    console.log('  ============================================================');
    console.log('   Init-service — портал безопасности и IT-инфраструктуры РК');
    console.log('  ============================================================');
    console.log(`   Портал            : ${url}`);
    console.log(`   Кабинет диспетчера: ${url}/login  (admin / admin123)`);
    console.log(`   SQLite драйвер    : ${dbInfo.driver}`);
    console.log(`   База данных       : ${dbInfo.file}`);
    console.log('   Остановка сервера : Ctrl + C');
    console.log('  ============================================================');
    console.log('');
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`\n[server] Порт ${config.PORT} уже занят.`);
      console.error('[server] Закройте другое окно сервера или запустите с другим портом:');
      console.error(`[server]   set PORT=3001 && npm start\n`);
    } else {
      console.error('[server] Ошибка HTTP-сервера:', error.message);
    }
    process.exit(1);
  });

  const shutdown = () => {
    console.log('\n[server] Завершение работы, сохранение базы данных...');
    server.close(() => {
      try { flush(); close(); } catch (_) { /* уже закрыта */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1500);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error('\n[server] Не удалось запустить портал:', error.message);
  console.error('[server] Проверьте, что выполнена команда npm install\n');
  process.exit(1);
});