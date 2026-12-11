'use strict';
/**
 * Адаптер доступа к SQLite.
 *
 * Портал должен запускаться «двойным кликом» на любой машине с Node.js,
 * поэтому поддержаны три взаимозаменяемых драйвера (выбираются автоматически):
 *
 *   1. node:sqlite    — встроенный модуль Node.js 22.5+ (ничего ставить не нужно);
 *   2. better-sqlite3 — самый быстрый нативный драйвер (если установлен вручную);
 *   3. sql.js         — SQLite, скомпилированный в WebAssembly (входит в зависимости,
 *                       работает на любой версии Node без компиляции).
 *
 * Все драйверы приводятся к единому синхронному API:
 *   all(sql, params)  → массив объектов
 *   get(sql, params)  → объект или undefined
 *   run(sql, params)  → { changes, lastInsertRowid }
 *   exec(script)      → выполнение нескольких SQL-инструкций (schema.sql / seed.sql)
 */
const fs = require('fs');
const config = require('./config');

let impl = null;                 // активный драйвер
const info = { driver: null, file: config.DB_FILE, seeded: false };

/* -------------------------------------------------------------------------- */
/*  Вспомогательные функции                                                   */
/* -------------------------------------------------------------------------- */

/** Создаёт служебные каталоги (data/, public/uploads/) при первом запуске. */
function ensureDirs() {
  fs.mkdirSync(config.DATA_DIR, { recursive: true });
  fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });
}

/** Приводит bigint (node:sqlite / better-sqlite3) к обычному числу. */
function toNumber(value) {
  return typeof value === 'bigint' ? Number(value) : value;
}

/** Убирает из строк значения типа bigint, которые ломают JSON.stringify. */
function normalizeRow(row) {
  for (const key of Object.keys(row)) {
    if (typeof row[key] === 'bigint') row[key] = Number(row[key]);
  }
  return row;
}

/* -------------------------------------------------------------------------- */
/*  Драйвер 1: node:sqlite (встроен в Node.js 22.5+)                          */
/* -------------------------------------------------------------------------- */
function openNodeSqlite() {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(config.DB_FILE);
  db.exec('PRAGMA foreign_keys = ON');

  return {
    kind: 'node:sqlite',
    all: (sql, params = []) => db.prepare(sql).all(...params).map(normalizeRow),
    get(sql, params = []) {
      const row = db.prepare(sql).get(...params);
      return row === undefined ? undefined : normalizeRow(row);
    },
    run(sql, params = []) {
      const result = db.prepare(sql).run(...params);
      return { changes: toNumber(result.changes), lastInsertRowid: toNumber(result.lastInsertRowid) };
    },
    exec(script) { db.exec(script); },
    flush() {},
    close() { try { db.close(); } catch (_) { /* уже закрыта */ } }
  };
}

/* -------------------------------------------------------------------------- */
/*  Драйвер 2: better-sqlite3 (опционально)                                   */
/* -------------------------------------------------------------------------- */
function openBetterSqlite3() {
  const Database = require('better-sqlite3');
  const db = new Database(config.DB_FILE);
  db.pragma('foreign_keys = ON');

  return {
    kind: 'better-sqlite3',
    all: (sql, params = []) => db.prepare(sql).all(...params).map(normalizeRow),
    get(sql, params = []) {
      const row = db.prepare(sql).get(...params);
      return row === undefined ? undefined : normalizeRow(row);
    },
    run(sql, params = []) {
      const result = db.prepare(sql).run(...params);
      return { changes: toNumber(result.changes), lastInsertRowid: toNumber(result.lastInsertRowid) };
    },
    exec(script) { db.exec(script); },
    flush() {},
    close() { try { db.close(); } catch (_) { /* уже закрыта */ } }
  };
}
/* -------------------------------------------------------------------------- */
/*  Драйвер 3: sql.js (WebAssembly, без нативной компиляции)                  */
/* -------------------------------------------------------------------------- */
async function openSqlJs() {
  const path = require('path');
  const initSqlJs = require('sql.js');

  // Путь к sql-wasm.wasm внутри пакета sql.js
  let wasmPath;
  try {
    wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
  } catch (_) {
    wasmPath = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
  }

  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const db = fs.existsSync(config.DB_FILE)
    ? new SQL.Database(fs.readFileSync(config.DB_FILE))
    : new SQL.Database();

  db.run('PRAGMA foreign_keys = ON');

  // ── Персистентность: sql.js держит БД в памяти, поэтому после каждой
  //    операции экспортируем её в файл (с небольшой задержкой-дебаунсом).
  let dirty = false;
  let timer = null;

  function writeFile() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirty) return;
    fs.writeFileSync(config.DB_FILE, Buffer.from(db.export()));
    dirty = false;
  }

  function scheduleSave() {
    dirty = true;
    if (timer) return;
    timer = setTimeout(writeFile, 40);
    if (typeof timer.unref === 'function') timer.unref();
  }

  // Гарантированная запись файла БД при завершении процесса
  process.on('exit', writeFile);
  process.on('SIGINT', () => { writeFile(); process.exit(0); });
  process.on('SIGTERM', () => { writeFile(); process.exit(0); });

  function rowsFromStatement(sql, params = []) {
    const stmt = db.prepare(sql);
    const rows = [];
    try {
      stmt.bind(params);
      while (stmt.step()) rows.push(stmt.getAsObject());
    } finally {
      stmt.free();
    }
    return rows.map(normalizeRow);
  }

  return {
    kind: 'sql.js',
    all: rowsFromStatement,
    get(sql, params = []) {
      const rows = rowsFromStatement(sql, params);
      return rows.length ? rows[0] : undefined;
    },
    run(sql, params = []) {
      db.run(sql, params);
      const changes = db.getRowsModified();
      const idRows = db.exec('SELECT last_insert_rowid() AS id');
      const lastInsertRowid = idRows.length && idRows[0].values.length ? Number(idRows[0].values[0][0]) : 0;
      scheduleSave();
      return { changes, lastInsertRowid };
    },
    exec(script) {
      db.exec(script);
      scheduleSave();
    },
    flush: writeFile,
    close: writeFile
  };
}
/* -------------------------------------------------------------------------- */
/*  Инициализация и публичный API                                             */
/* -------------------------------------------------------------------------- */

function runSqlFile(filePath, label) {
  const sql = fs.readFileSync(filePath, 'utf8');
  impl.exec(sql);
  console.log(`[db] ${label} применён: ${filePath}`);
}

/**
 * Открывает базу, создаёт схему и наполняет демонстрационными данными.
 * @returns {Promise<{driver: string, file: string, seeded: boolean}>}
 */
async function initDatabase() {
  if (impl) return info;

  ensureDirs();

  const pref = config.DB_DRIVER;
  const candidates = pref === 'auto'
    ? ['node:sqlite', 'better-sqlite3', 'sqljs']
    : [pref];

  const openers = {
    'node:sqlite': openNodeSqlite,
    'better-sqlite3': openBetterSqlite3,
    sqljs: openSqlJs
  };

  const errors = [];
  for (const name of candidates) {
    const opener = openers[name];
    if (!opener) { errors.push(`${name}: неизвестный драйвер`); continue; }
    try {
      impl = await opener();
      console.log(`[db] драйвер: ${impl.kind}, файл: ${config.DB_FILE}`);
      break;
    } catch (error) {
      errors.push(`${name}: ${error.message}`);
      impl = null;
      // node:sqlite требует флаг --experimental-sqlite на Node 22.5–22.12
      if (/experimental-sqlite/i.test(error.message)) {
        console.warn('[db] node:sqlite недоступен без флага, используется резервный драйвер');
      }
    }
  }

  if (!impl) {
    throw new Error(
      'Не удалось открыть базу данных SQLite.\n' +
      'Проверьте установку зависимостей: npm install\n' +
      `Детали: ${errors.join(' | ')}`
    );
  }

  info.driver = impl.kind;

  // Схема создаётся, если основные таблицы ещё не существуют
  const tables = impl.get(
    "SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name IN ('users', 'requests', 'regulations')"
  );
  if (!tables || Number(tables.c) < 3) {
    runSqlFile(config.SCHEMA_FILE, 'schema.sql');
  }

  // Тестовые данные добавляются только в пустую базу
  const users = impl.get('SELECT COUNT(*) AS c FROM users');
  if (!users || Number(users.c) === 0) {
    runSqlFile(config.SEED_FILE, 'seed.sql');
    info.seeded = true;
    console.log('[db] демонстрационные данные загружены: 15 заявок, 26 пунктов регламента, 10 кейсов');
  }

  impl.flush();
  return info;
}

module.exports = {
  initDatabase,
  info,
  /** Массив строк по SQL-запросу. */
  all: (sql, params = []) => impl.all(sql, params),
  /** Первая строка результата или undefined. */
  get: (sql, params = []) => impl.get(sql, params),
  /** Выполнение INSERT / UPDATE / DELETE. */
  run: (sql, params = []) => impl.run(sql, params),
  /** Выполнение произвольного SQL-скрипта (DDL, миграции). */
  exec: (script) => impl.exec(script),
  /** Принудительная запись БД на диск (актуально для sql.js). */
  flush: () => impl && impl.flush(),
  close: () => impl && impl.close()
};