'use strict';
/**
 * Аутентификация и сессии закрытого контура (кабинет диспетчера).
 *
 * Пароли хранятся в виде scrypt-хеша (соль:хеш), сессии — в памяти процесса
 * с токеном в HttpOnly-cookie. Для учебного проекта этого достаточно; для
 * промышленной эксплуатации сессии следует хранить в Redis/БД.
 */
const crypto = require('crypto');
const config = require('./config');
const { get } = require('./database');

const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;
const COOKIE_NAME = 'init_sid';
const SESSION_TTL_MS = config.SESSION_TTL_HOURS * 60 * 60 * 1000;

/* ----------------------------- Пароли ------------------------------------- */

/**
 * Хеширование пароля алгоритмом scrypt.
 * @param {string} password пароль в открытом виде
 * @param {string} [salt] соль в hex (для воспроизводимых тестовых данных)
 */
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, KEY_LENGTH, SCRYPT_OPTIONS).toString('hex');
  return `${salt}:${hash}`;
}

/** Проверка пароля по сохранённому хешу (защита от timing-атак). */
function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;

  const actual = Buffer.from(
    crypto.scryptSync(String(password), salt, KEY_LENGTH, SCRYPT_OPTIONS).toString('hex'),
    'hex'
  );
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/* ----------------------------- Сессии ------------------------------------- */

const sessions = new Map();   // token → { userId, role, fullName, login, expiresAt }

function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    userId: user.id,
    role: user.role,
    fullName: user.full_name,
    login: user.login,
    expiresAt: Date.now() + SESSION_TTL_MS
  });
  return token;
}

function destroySession(token) {
  if (token) sessions.delete(token);
}

/** Разбор cookie без внешних зависимостей. */
function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** Возвращает активную сессию запроса или null. */
function getSession(req) {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

/* --------------------------- Аутентификация ------------------------------- */

// Простое ограничение попыток входа: 10 попыток за 10 минут с одного IP
const loginAttempts = new Map();
const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000;

function isLoginBlocked(ip) {
  const record = loginAttempts.get(ip);
  if (!record) return false;
  if (Date.now() - record.firstAt > ATTEMPT_WINDOW_MS) {
    loginAttempts.delete(ip);
    return false;
  }
  return record.count >= MAX_ATTEMPTS;
}

function registerFailedAttempt(ip) {
  const record = loginAttempts.get(ip);
  if (!record || Date.now() - record.firstAt > ATTEMPT_WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, firstAt: Date.now() });
  } else {
    record.count += 1;
  }
}

/**
 * Проверяет логин и пароль сотрудника.
 * @returns {{user?: object, error?: string}}
 */
function authenticate(login, password, ip = 'unknown') {
  if (isLoginBlocked(ip)) {
    return { error: 'Слишком много попыток входа. Повторите через 10 минут.' };
  }

  const user = get(
    'SELECT * FROM users WHERE lower(login) = ? AND is_active = 1',
    [String(login || '').trim().toLowerCase()]
  );

  if (!user || !verifyPassword(password, user.password_hash)) {
    registerFailedAttempt(ip);
    return { error: 'Неверный логин или пароль' };
  }

  loginAttempts.delete(ip);
  return { user };
}

/* ---------------------------- Middleware ---------------------------------- */

/** Пропускает только авторизованных сотрудников. */
function requireAuth(req, res, next) {
  const session = getSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Требуется авторизация в кабинете диспетчера' });
  }
  req.user = session;
  next();
}

/** Ограничение по ролям: requireRole('admin') или requireRole('admin', 'dispatcher'). */
function requireRole(...roles) {
  return (req, res, next) => {
    const session = getSession(req);
    if (!session) return res.status(401).json({ error: 'Требуется авторизация' });
    if (!roles.includes(session.role)) return res.status(403).json({ error: 'Недостаточно прав доступа' });
    req.user = session;
    next();
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  getSession,
  setSessionCookie,
  clearSessionCookie,
  authenticate,
  requireAuth,
  requireRole,
  COOKIE_NAME
};