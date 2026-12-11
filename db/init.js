'use strict';
/**
 * CLI-инициализация базы данных.
 *
 *   node db/init.js            — создать файл БД, схему и тестовые данные (если их нет)
 *   node db/init.js --reset    — удалить файл БД и наполнить её заново
 *
 * Скрипт вызывается из start.bat перед запуском сервера и вручную
 * (npm run db:init / npm run db:reset).
 */
const fs = require('fs');
const config = require('../src/config');
const { initDatabase, all, close } = require('../src/database');

async function main() {
  const reset = process.argv.includes('--reset');

  if (reset && fs.existsSync(config.DB_FILE)) {
    fs.unlinkSync(config.DB_FILE);
    console.log('[db] существующий файл базы удалён (--reset)');
  }

  const info = await initDatabase();

  const list = all(
    `SELECT 'users' AS name, COUNT(*) AS total FROM users
     UNION ALL SELECT 'services', COUNT(*) FROM services
     UNION ALL SELECT 'cases', COUNT(*) FROM cases
     UNION ALL SELECT 'regulations', COUNT(*) FROM regulations
     UNION ALL SELECT 'requests', COUNT(*) FROM requests
     UNION ALL SELECT 'inspection_logs', COUNT(*) FROM inspection_logs`
  );

  console.log('----------------------------------------------------------');
  console.log(' База данных Init-service готова');
  console.log(` Драйвер : ${info.driver}`);
  console.log(` Файл    : ${config.DB_FILE}`);
  console.log('----------------------------------------------------------');
  for (const row of list) {
    console.log(`  ${row.name.padEnd(16)} ${String(row.total).padStart(3)} записей`);
  }
  console.log('----------------------------------------------------------');
  console.log(' Вход в кабинет диспетчера: admin / admin123');
  console.log('----------------------------------------------------------');

  close();
}

main().catch((error) => {
  console.error('[db] Ошибка инициализации:', error.message);
  process.exit(1);
});