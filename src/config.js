'use strict';
/**
 * Конфигурация приложения Init-service Portal.
 * Все значения можно переопределить переменными окружения (см. README.md).
 */
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

module.exports = {
  ROOT,

  // HTTP-сервер
  PORT: Number(process.env.PORT || 3000),
  HOST: process.env.HOST || '127.0.0.1',

  // Файлы приложения
  DATA_DIR: process.env.DATA_DIR || path.join(ROOT, 'data'),
  DB_FILE: process.env.DB_FILE || path.join(ROOT, 'data', 'init_service.sqlite'),
  SCHEMA_FILE: path.join(ROOT, 'db', 'schema.sql'),
  SEED_FILE: path.join(ROOT, 'db', 'seed.sql'),

  // Каталог загрузок (схемы, фото дефектов по заявкам)
  UPLOAD_DIR: path.join(ROOT, 'public', 'uploads'),
  UPLOAD_MAX_BYTES: 5 * 1024 * 1024,
  UPLOAD_ALLOWED_EXT: ['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.doc', '.docx', '.dwg', '.dxf', '.zip'],

  /**
   * Драйвер SQLite:
   *  - auto             — выбрать лучший доступный (node:sqlite → better-sqlite3 → sql.js)
   *  - node:sqlite       — встроенный модуль Node.js 22.5+ (рекомендуется)
   *  - better-sqlite3    — быстрый нативный драйвер (если установлен отдельно)
   *  - sqljs             — SQLite, скомпилированный в WebAssembly (работает на любой версии Node)
   */
  DB_DRIVER: (process.env.DB_DRIVER || 'auto').toLowerCase(),

  // Время жизни сессии диспетчера (часы)
  SESSION_TTL_HOURS: Number(process.env.SESSION_TTL_HOURS || 8),

  // Ключ подписи cookie сессии
  SESSION_SECRET: process.env.SESSION_SECRET || 'init-service-portal-secret-2026',

  // Справочники предметной области (используются в валидации на сервере)
  CITIES: ['Астана', 'Алматы', 'Актобе', 'Шымкент', 'Атырау', 'Караганда', 'Тараз', 'Костанай'],
  SYSTEMS: ['СВН', 'ЛВС', 'СКУД', 'ОПС', 'IT', 'Комплексный аудит'],
  REQUEST_TYPES: ['to_planned', 'emergency', 'design_install', 'consultation'],
  REQUEST_STATUSES: ['new', 'in_progress', 'done', 'cancelled'],
  PRIORITIES: ['normal', 'urgent']
};