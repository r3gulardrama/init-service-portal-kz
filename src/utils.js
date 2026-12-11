'use strict';
/**
 * Утилиты предметной области:
 *  - валидация БИН и казахстанского телефона (+7 (7XX) XXX-XX-XX);
 *  - генерация номеров заявок (REQ-2026-0142) и протоколов (PRT-2026-0006);
 *  - работа с датами в формате SQLite (UTC, 'YYYY-MM-DD HH:MM:SS');
 *  - безопасные LIKE-запросы для живого поиска.
 */
const { get } = require('./database');

/* ------------------------------- Даты ------------------------------------- */

/** Текущая дата-время в формате SQLite (UTC): 2026-11-12 07:30:00 */
function nowSql(date = new Date()) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/** Текущая дата в формате SQLite: 2026-11-12 */
function todaySql(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/** Начало текущего месяца (UTC) — для KPI «Выполнено за месяц». */
function monthStartSql(base = new Date()) {
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

/** Число часов между двумя SQL-датами. */
function hoursBetween(fromSql, toSql) {
  if (!fromSql || !toSql) return 0;
  const from = new Date(fromSql.replace(' ', 'T') + 'Z').getTime();
  const to = new Date(toSql.replace(' ', 'T') + 'Z').getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.max(0, (to - from) / 3600000);
}

/* ------------------------- Телефон и БИН ---------------------------------- */

/** Оставляет только цифры. */
function digitsOnly(value) {
  return String(value == null ? '' : value).replace(/\D/g, '');
}

/**
 * Приводит телефон к виду +7 (7XX) XXX-XX-XX.
 * Мобильные коды Казахстана начинаются с 7 (700–778).
 * @returns {string} нормализованный номер или '' если номер некорректен
 */
function normalizePhone(value) {
  let digits = digitsOnly(value);

  // 87012345678 → 77012345678 (привычная запись через 8)
  if (digits.length === 11 && digits[0] === '8') digits = '7' + digits.slice(1);
  // 7012345678 → 77012345678 (без кода страны)
  if (digits.length === 10) digits = '7' + digits;

  // Должно остаться 11 цифр, начиная с 7, код оператора — 7XX
  if (digits.length !== 11 || digits[0] !== '7' || digits[1] !== '7') return '';

  return `+7 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7, 9)}-${digits.slice(9, 11)}`;
}

/** Проверка телефона на соответствие формату РК. */
function isValidKzPhone(value) {
  return /^\+7 \(7\d{2}\) \d{3}-\d{2}-\d{2}$/.test(String(value || '').trim());
}

/** БИН юридического лица Республики Казахстан — ровно 12 цифр. */
function isValidBin(value) {
  return /^\d{12}$/.test(String(value == null ? '' : value).trim());
}

/** ИИК в формате KZ + 18 символов (2 цифры + 16 латинских/цифровых). */
function isValidIik(value) {
  return /^KZ[A-Z0-9]{18}$/.test(String(value || '').trim().toUpperCase());
}

/* ------------------------- Номера документов ------------------------------ */

function nextSequence(prefix, table, column) {
  const rows = get(
    `SELECT ${column} AS doc FROM ${table} WHERE ${column} LIKE ? ORDER BY id DESC LIMIT 1`,
    [prefix + '%']
  );
  const seq = rows ? parseInt(String(rows.doc).slice(prefix.length), 10) + 1 : 1;
  return prefix + String(Number.isNaN(seq) ? 1 : seq).padStart(4, '0');
}

/** Следующий номер заявки: REQ-2026-0142 */
function nextRequestNumber(year = new Date().getFullYear()) {
  return nextSequence(`REQ-${year}-`, 'requests', 'number');
}

/** Следующий номер протокола осмотра: PRT-2026-0006 */
function nextProtocolNumber(year = new Date().getFullYear()) {
  return nextSequence(`PRT-${year}-`, 'inspection_logs', 'protocol_number');
}

/* ------------------------------ Прочее ------------------------------------ */

/** Экранирование спецсимволов LIKE для живого поиска. */
function likeEscape(value) {
  return String(value == null ? '' : value).replace(/[\\%_]/g, (match) => '\\' + match);
}

/** Обрезка строки до допустимой длины. */
function truncate(value, max) {
  const text = String(value == null ? '' : value).trim();
  return text.length > max ? text.slice(0, max) : text;
}

/** Проверка вхождения значения в белый список. */
function oneOf(value, allowed, fallback = null) {
  return allowed.includes(value) ? value : fallback;
}

/** Безопасное целое число из строки (для параметров фильтра). */
function toInt(value, fallback = 0) {
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

module.exports = {
  nowSql,
  todaySql,
  monthStartSql,
  hoursBetween,
  digitsOnly,
  normalizePhone,
  isValidKzPhone,
  isValidBin,
  isValidIik,
  nextRequestNumber,
  nextProtocolNumber,
  likeEscape,
  truncate,
  oneOf,
  toInt
};