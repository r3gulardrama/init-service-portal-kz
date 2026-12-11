'use strict';
/**
 * Публичный REST API портала (витрина, регламент ТО, форма заявки).
 * Все маршруты доступны без авторизации.
 */
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const config = require('../config');
const db = require('../database');
const utils = require('../utils');

const router = express.Router();

/* --------------------------- Загрузка файлов ------------------------------ */

const storage = multer.diskStorage({
  destination(req, file, cb) {
    fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });
    cb(null, config.UPLOAD_DIR);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `req-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: config.UPLOAD_MAX_BYTES },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!config.UPLOAD_ALLOWED_EXT.includes(ext)) {
      cb(new Error('Недопустимый формат файла. Разрешены: ' + config.UPLOAD_ALLOWED_EXT.join(', ')));
      return;
    }
    cb(null, true);
  }
});

/** Удаление файла, если заявка не прошла валидацию. */
function removeUploaded(file) {
  if (!file) return;
  fs.promises.unlink(file.path).catch(() => { /* файла уже нет */ });
}

/* ----------------------------- Настройки ---------------------------------- */

const PUBLIC_SETTING_KEYS = [
  'company_name', 'company_name_kz', 'company_bin', 'company_iik', 'company_bik',
  'company_bank', 'company_address', 'company_phone', 'dispatcher_phone',
  'company_email', 'company_email_sales', 'company_website', 'company_director',
  'company_director_position', 'sla_urgent_hours', 'sla_normal_hours',
  'working_hours', 'founded_year', 'objects_under_service', 'archive_min_days',
  'service_cities', 'vat_status'
];

/** Отдаёт реквизиты компании и настройки SLA для подвала и форм. */
router.get('/public/settings', (req, res) => {
  const placeholders = PUBLIC_SETTING_KEYS.map(() => '?').join(', ');
  const rows = db.all(`SELECT key, value FROM settings WHERE key IN (${placeholders})`, PUBLIC_SETTING_KEYS);
  const settings = {};
  for (const row of rows) settings[row.key] = row.value;
  res.json(settings);
});

/** Счётчики для hero-блока и справочные данные для формы. */
router.get('/public/stats', (req, res) => {
  const objects = db.get("SELECT value FROM settings WHERE key = 'objects_under_service'");
  const founded = db.get("SELECT value FROM settings WHERE key = 'founded_year'");
  const sla = db.get("SELECT value FROM settings WHERE key = 'sla_urgent_hours'");
  const total = db.get('SELECT COUNT(*) AS c FROM requests');
  const done = db.get("SELECT COUNT(*) AS c FROM requests WHERE status = 'done'");

  res.json({
    objects_under_service: Number(objects ? objects.value : 120),
    founded_year: Number(founded ? founded.value : 2018),
    sla_urgent_hours: Number(sla ? sla.value : 2),
    requests_total: total ? total.c : 0,
    requests_done: done ? done.c : 0,
    cities: config.CITIES,
    systems: config.SYSTEMS,
    request_types: config.REQUEST_TYPES
  });
});

/* ------------------------------- Услуги ----------------------------------- */

router.get('/services', (req, res) => {
  const rows = db.all('SELECT * FROM services WHERE is_active = 1 ORDER BY sort_order, id');
  res.json(rows.map((row) => ({ ...row, scope: String(row.scope_ru || '').split(';').filter(Boolean) })));
});

/* -------------------------------- Кейсы ----------------------------------- */

router.get('/cases', (req, res) => {
  const { system, industry } = req.query;
  const conditions = ['is_active = 1'];
  const params = [];

  if (system && system !== 'all') { conditions.push('system_code = ?'); params.push(String(system)); }
  if (industry && industry !== 'all') { conditions.push('industry_code = ?'); params.push(String(industry)); }

  const rows = db.all(
    `SELECT * FROM cases WHERE ${conditions.join(' AND ')} ORDER BY year DESC, id DESC`,
    params
  );

  res.json(rows.map((row) => ({ ...row, scope: String(row.scope_ru || '').split(';').filter(Boolean) })));
});

/* ----------------------------- Регламент ТО ------------------------------- */

router.get('/regulations', (req, res) => {
  const { system, periodicity, q } = req.query;
  const conditions = ['is_active = 1'];
  const params = [];

  if (system && system !== 'all') { conditions.push('system_code = ?'); params.push(String(system)); }
  if (periodicity && periodicity !== 'all') { conditions.push('periodicity_code = ?'); params.push(String(periodicity)); }
  if (q) {
    const pattern = `%${utils.likeEscape(q)}%`;
    conditions.push(`(title_ru LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\' OR normative_value LIKE ? ESCAPE '\\')`);
    params.push(pattern, pattern, pattern);
  }

  const rows = db.all(
    `SELECT * FROM regulations WHERE ${conditions.join(' AND ')} ORDER BY sort_order, id`,
    params
  );

  res.json(rows);
});

/* --------------------------- Заявка с портала ----------------------------- */

router.post('/requests', upload.single('attachment'), (req, res) => {
  const body = req.body || {};

  try {
    const clientType = body.client_type === 'individual' ? 'individual' : 'legal';
    const phone = utils.normalizePhone(body.phone);
    const contactPerson = utils.truncate(body.contact_person, 120);
    const companyName = utils.truncate(body.company_name, 200);
    const bin = utils.digitsOnly(body.bin);
    const city = utils.truncate(body.city, 60);
    const systemCode = utils.truncate(body.system_code, 40);
    const requestType = utils.truncate(body.request_type, 40);
    const description = utils.truncate(body.description, 2000);
    const email = utils.truncate(body.email, 120);
    const desiredDate = utils.truncate(body.desired_date, 10);

    const errors = [];
    if (contactPerson.length < 2) errors.push('Укажите контактное лицо');
    if (!phone) errors.push('Телефон должен быть в формате +7 (7XX) XXX-XX-XX');
    if (!config.CITIES.includes(city)) errors.push('Выберите город объекта в Республике Казахстан');
    if (!config.SYSTEMS.includes(systemCode)) errors.push('Выберите систему обслуживания');
    if (!config.REQUEST_TYPES.includes(requestType)) errors.push('Выберите тип обращения');
    if (description.length < 10) errors.push('Опишите задачу подробнее (не менее 10 символов)');
    if (clientType === 'legal') {
      if (companyName.length < 2) errors.push('Укажите наименование организации (ТОО / АО / ИП)');
      if (!utils.isValidBin(bin)) errors.push('БИН должен состоять из 12 цифр');
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.push('Некорректный адрес e-mail');
    if (desiredDate && !/^\d{4}-\d{2}-\d{2}$/.test(desiredDate)) errors.push('Некорректная дата выезда');

    if (errors.length) {
      removeUploaded(req.file);
      return res.status(400).json({ error: errors[0], errors });
    }

    const number = utils.nextRequestNumber();
    const createdAt = utils.nowSql();
    const priority = body.priority === 'urgent' ? 'urgent' : 'normal';
    const attachmentPath = req.file ? `/uploads/${req.file.filename}` : null;

    const result = db.run(
      `INSERT INTO requests
         (number, client_type, company_name, bin, contact_person, phone, email, city, address,
          object_name, system_code, request_type, priority, description, desired_date,
          attachment_path, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
      [
        number, clientType,
        clientType === 'legal' ? companyName : null,
        clientType === 'legal' ? bin : null,
        contactPerson, phone, email || null, city,
        utils.truncate(body.address, 250) || null,
        utils.truncate(body.object_name, 200) || null,
        systemCode, requestType, priority, description, desiredDate || null,
        attachmentPath, createdAt, createdAt
      ]
    );

    db.run(
      `INSERT INTO request_history (request_id, user_id, action, old_status, new_status, comment, created_at)
       VALUES (?, NULL, 'created', NULL, 'new', ?, ?)`,
      [result.lastInsertRowid, 'Заявка создана через веб-портал', createdAt]
    );

    res.status(201).json({
      id: result.lastInsertRowid,
      number,
      status: 'new',
      created_at: createdAt,
      priority,
      attachment: attachmentPath,
      message: 'Заявка зарегистрирована в диспетчерской службе'
    });
  } catch (error) {
    removeUploaded(req.file);
    console.error('[api/requests]', error);
    res.status(500).json({ error: 'Не удалось сохранить заявку. Повторите позже.' });
  }
});

/** Отслеживание статуса заявки по номеру (REQ-2026-0142). */
router.get('/requests/track/:number', (req, res) => {
  const number = String(req.params.number || '').toUpperCase().trim();

  const request = db.get(
    `SELECT r.id, r.number, r.status, r.system_code, r.request_type, r.priority, r.city,
            r.object_name, r.company_name, r.contact_person, r.created_at, r.updated_at,
            r.desired_date, r.closed_at, r.dispatcher_comment, r.estimated_cost_kzt,
            u.full_name AS engineer_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.assigned_engineer_id
      WHERE r.number = ?`,
    [number]
  );

  if (!request) {
    return res.status(404).json({ error: `Заявка ${number} не найдена. Проверьте номер.` });
  }

  const history = db.all(
    `SELECT action, old_status, new_status, comment, created_at
       FROM request_history WHERE request_id = ? ORDER BY id`,
    [request.id]
  );

  const { id, ...publicRequest } = request;
  res.json({ request: publicRequest, history });
});

/* ------------------- Протокол осмотра (чек-лист инженера) ----------------- */

router.post('/inspections', (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  const objectName = utils.truncate(body.object_name, 200);
  const city = utils.truncate(body.city, 60);

  if (objectName.length < 2) return res.status(400).json({ error: 'Укажите объект осмотра' });
  if (!config.CITIES.includes(city)) return res.status(400).json({ error: 'Выберите город объекта' });
  if (!items.length) return res.status(400).json({ error: 'Отметьте хотя бы один пункт регламента' });

  try {
    const protocolNumber = utils.nextProtocolNumber();
    const createdAt = utils.nowSql();
    const requestRow = body.request_number
      ? db.get('SELECT id FROM requests WHERE number = ?', [String(body.request_number).toUpperCase().trim()])
      : null;

    const regulations = new Map(
      db.all('SELECT id, code, title_ru FROM regulations').map((row) => [row.id, row])
    );

    const prepared = items.map((item) => {
      const regulation = regulations.get(Number(item.regulation_id));
      return {
        regulationId: regulation ? regulation.id : null,
        code: regulation ? regulation.code : null,
        title: regulation ? regulation.title_ru : 'Пункт регламента',
        checked: item.is_checked ? 1 : 0,
        note: utils.truncate(item.note, 500) || null
      };
    }).filter((item) => item.regulationId);

    if (!prepared.length) return res.status(400).json({ error: 'Не удалось сопоставить пункты регламента' });

    const completed = prepared.filter((item) => item.checked).length;

    const result = db.run(
      `INSERT INTO inspection_logs
         (protocol_number, request_id, object_name, city, system_code, engineer_name, engineer_id,
          total_items, completed_items, defects_note, status, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'completed', ?, ?)`,
      [
        protocolNumber,
        requestRow ? requestRow.id : null,
        objectName, city, utils.truncate(body.system_code, 40) || null,
        utils.truncate(body.engineer_name, 120) || 'Инженер службы ТО',
        prepared.length, completed,
        utils.truncate(body.defects_note, 2000) || null,
        createdAt, completed > 0 ? createdAt : null
      ]
    );

    for (const item of prepared) {
      db.run(
        `INSERT INTO inspection_log_items (log_id, regulation_id, regulation_code, regulation_title, is_checked, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [result.lastInsertRowid, item.regulationId, item.code, item.title, item.checked, item.note]
      );
    }

    res.status(201).json({
      protocol_number: protocolNumber,
      log_id: result.lastInsertRowid,
      total_items: prepared.length,
      completed_items: completed,
      created_at: createdAt,
      request_number: body.request_number || null,
      items: prepared
    });
  } catch (error) {
    console.error('[api/inspections]', error);
    res.status(500).json({ error: 'Не удалось сохранить протокол осмотра' });
  }
});

module.exports = router;
module.exports.upload = upload;