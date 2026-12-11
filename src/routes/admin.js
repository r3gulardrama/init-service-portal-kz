'use strict';
/**
 * REST API закрытого контура: кабинет диспетчера / администратора.
 * Все маршруты (кроме /auth/*) защищены middleware requireAuth / requireRole.
 */
const express = require('express');

const config = require('../config');
const db = require('../database');
const utils = require('../utils');
const auth = require('../auth');

const router = express.Router();

/** Подписи периодичности регламента ТО. */
const PERIODICITY_LABELS = {
  TO1: 'Еженедельно (ТО-1)',
  TO2: 'Ежемесячно (ТО-2)',
  TO3: 'Ежеквартально (ТО-3)',
  TO4: 'Ежегодно (ТО-4)'
};

/** Ключи настроек, которые разрешено менять из интерфейса. */
const EDITABLE_SETTINGS = [
  'company_name', 'company_name_kz', 'company_bin', 'company_iik', 'company_bik',
  'company_bank', 'company_address', 'company_phone', 'dispatcher_phone',
  'company_email', 'company_email_sales', 'company_website', 'company_director',
  'company_director_position', 'sla_urgent_hours', 'sla_normal_hours',
  'working_hours', 'founded_year', 'objects_under_service', 'archive_min_days',
  'service_cities', 'vat_status'
];

/* ------------------------------- Авторизация ------------------------------ */

router.post('/auth/login', (req, res) => {
  const { login, password } = req.body || {};
  const ip = req.ip || 'unknown';

  if (!login || !password) {
    return res.status(400).json({ error: 'Введите логин и пароль' });
  }

  const result = auth.authenticate(login, password, ip);
  if (result.error) {
    return res.status(401).json({ error: result.error });
  }

  const token = auth.createSession(result.user);
  auth.setSessionCookie(res, token);

  res.json({
    user: {
      id: result.user.id,
      fullName: result.user.full_name,
      login: result.user.login,
      role: result.user.role,
      specialization: result.user.specialization
    }
  });
});

router.post('/auth/logout', (req, res) => {
  const session = auth.getSession(req);
  if (session) auth.destroySession(session.token);
  auth.clearSessionCookie(res);
  res.json({ ok: true });
});

/** Текущий пользователь (для отрисовки панели при перезагрузке страницы). */
router.get('/auth/me', (req, res) => {
  const session = auth.getSession(req);
  if (!session) return res.json({ authenticated: false });
  res.json({
    authenticated: true,
    user: {
      id: session.userId,
      fullName: session.fullName,
      login: session.login,
      role: session.role
    }
  });
});

/* -------------------------------- Дашборд --------------------------------- */

router.get('/admin/dashboard', auth.requireAuth, (req, res) => {
  const monthStart = utils.monthStartSql();

  const newCount = db.get("SELECT COUNT(*) AS c FROM requests WHERE status = 'new'");
  const inProgress = db.get("SELECT COUNT(*) AS c FROM requests WHERE status = 'in_progress'");
  const doneMonth = db.get(
    "SELECT COUNT(*) AS c FROM requests WHERE status = 'done' AND date(closed_at) >= ?",
    [monthStart]
  );
  const doneTotal = db.get("SELECT COUNT(*) AS c FROM requests WHERE status = 'done'");
  const urgentCount = db.get(
    "SELECT COUNT(*) AS c FROM requests WHERE priority = 'urgent' AND status IN ('new', 'in_progress')"
  );

  // Среднее время реакции диспетчера: от создания заявки до перевода «В работе»
  const reaction = db.get(
    `SELECT AVG((julianday(h.created_at) - julianday(r.created_at)) * 24) AS avg_hours
       FROM request_history h
       JOIN requests r ON r.id = h.request_id
      WHERE h.new_status = 'in_progress'`
  );

  const bySystem = db.all(
    'SELECT system_code AS label, COUNT(*) AS total FROM requests GROUP BY system_code ORDER BY total DESC'
  );
  const byCity = db.all(
    'SELECT city AS label, COUNT(*) AS total FROM requests GROUP BY city ORDER BY total DESC'
  );
  const byStatus = db.all('SELECT status AS label, COUNT(*) AS total FROM requests GROUP BY status');

  const recent = db.all(
    `SELECT r.id, r.number, r.company_name, r.contact_person, r.city, r.system_code, r.status,
            r.priority, r.created_at, r.estimated_cost_kzt, u.full_name AS engineer_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.assigned_engineer_id
      ORDER BY r.created_at DESC LIMIT 6`
  );

  const inspections = db.get('SELECT COUNT(*) AS c FROM inspection_logs');

  res.json({
    kpi: {
      new_count: newCount ? newCount.c : 0,
      in_progress: inProgress ? inProgress.c : 0,
      done_month: doneMonth ? doneMonth.c : 0,
      done_total: doneTotal ? doneTotal.c : 0,
      urgent_count: urgentCount ? urgentCount.c : 0,
      avg_response_hours: reaction && reaction.avg_hours
        ? Math.round(Number(reaction.avg_hours) * 10) / 10
        : 0
    },
    by_system: bySystem,
    by_city: byCity,
    by_status: byStatus,
    recent,
    inspection_logs: inspections ? inspections.c : 0
  });
});

/* -------------------------------- Инженеры -------------------------------- */

router.get('/admin/engineers', auth.requireAuth, (req, res) => {
  const engineers = db.all(
    `SELECT id, full_name, login, phone, email, specialization, is_active
       FROM users WHERE role = 'engineer' ORDER BY full_name`
  );
  res.json(engineers);
});

router.post('/admin/engineers', auth.requireRole('admin'), (req, res) => {
  const body = req.body || {};
  const fullName = utils.truncate(body.full_name, 120);
  const phone = utils.normalizePhone(body.phone);
  const login = utils.truncate(body.login, 40).toLowerCase();
  const password = String(body.password || 'engineer123');

  if (fullName.length < 5) return res.status(400).json({ error: 'Укажите ФИО инженера' });
  if (!/^[a-z0-9_.-]{3,40}$/.test(login)) {
    return res.status(400).json({ error: 'Логин: латиница, цифры, от 3 символов' });
  }
  if (password.length < 6) return res.status(400).json({ error: 'Пароль не короче 6 символов' });

  const exists = db.get('SELECT id FROM users WHERE lower(login) = ?', [login]);
  if (exists) return res.status(409).json({ error: 'Сотрудник с таким логином уже существует' });

  const result = db.run(
    `INSERT INTO users (full_name, login, password_hash, role, phone, email, specialization, is_active)
     VALUES (?, ?, ?, 'engineer', ?, ?, ?, 1)`,
    [
      fullName, login, auth.hashPassword(password),
      phone || null,
      utils.truncate(body.email, 120) || null,
      utils.truncate(body.specialization, 160) || null
    ]
  );

  res.status(201).json({ id: result.lastInsertRowid, login, full_name: fullName });
});

router.patch('/admin/engineers/:id', auth.requireRole('admin'), (req, res) => {
  const id = utils.toInt(req.params.id);
  const engineer = db.get("SELECT * FROM users WHERE id = ? AND role = 'engineer'", [id]);
  if (!engineer) return res.status(404).json({ error: 'Инженер не найден' });

  const body = req.body || {};
  const isActive = body.is_active === undefined ? engineer.is_active : (body.is_active ? 1 : 0);

  db.run(
    `UPDATE users SET is_active = ?,
            full_name = COALESCE(?, full_name),
            phone = COALESCE(?, phone),
            specialization = COALESCE(?, specialization)
      WHERE id = ?`,
    [
      isActive,
      body.full_name ? utils.truncate(body.full_name, 120) : null,
      body.phone ? utils.normalizePhone(body.phone) || null : null,
      body.specialization !== undefined ? utils.truncate(body.specialization, 160) : null,
      id
    ]
  );

  res.json({ ok: true, is_active: isActive });
});

/* ------------------------------ Заявки (CRM) ------------------------------ */

router.get('/admin/requests', auth.requireAuth, (req, res) => {
  const { status, system, priority, city, q } = req.query;
  const conditions = ['1 = 1'];
  const params = [];

  if (status && status !== 'all') { conditions.push('r.status = ?'); params.push(String(status)); }
  if (system && system !== 'all') { conditions.push('r.system_code = ?'); params.push(String(system)); }
  if (priority && priority !== 'all') { conditions.push('r.priority = ?'); params.push(String(priority)); }
  if (city && city !== 'all') { conditions.push('r.city = ?'); params.push(String(city)); }
  if (q) {
    const pattern = `%${utils.likeEscape(q)}%`;
    conditions.push(
      `(r.number LIKE ? ESCAPE '\\' OR r.bin LIKE ? ESCAPE '\\' OR r.company_name LIKE ? ESCAPE '\\' OR r.contact_person LIKE ? ESCAPE '\\')`
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const items = db.all(
    `SELECT r.id, r.number, r.client_type, r.company_name, r.bin, r.contact_person, r.phone,
            r.city, r.object_name, r.system_code, r.request_type, r.priority, r.status,
            r.created_at, r.updated_at, r.closed_at, r.estimated_cost_kzt, r.desired_date,
            u.full_name AS engineer_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.assigned_engineer_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY CASE r.priority WHEN 'urgent' THEN 0 ELSE 1 END, r.created_at DESC
      LIMIT 300`,
    params
  );

  const counts = db.all('SELECT status AS label, COUNT(*) AS total FROM requests GROUP BY status');

  res.json({ items, total: items.length, counts });
});

router.get('/admin/requests/:id', auth.requireAuth, (req, res) => {
  const id = utils.toInt(req.params.id);
  const request = db.get(
    `SELECT r.*, u.full_name AS engineer_name, u.specialization AS engineer_specialization
       FROM requests r
       LEFT JOIN users u ON u.id = r.assigned_engineer_id
      WHERE r.id = ?`,
    [id]
  );
  if (!request) return res.status(404).json({ error: 'Заявка не найдена' });

  const history = db.all(
    `SELECT h.id, h.action, h.old_status, h.new_status, h.comment, h.created_at,
            u.full_name AS user_name
       FROM request_history h
       LEFT JOIN users u ON u.id = h.user_id
      WHERE h.request_id = ?
      ORDER BY h.id`,
    [id]
  );

  const inspections = db.all(
    `SELECT protocol_number, object_name, city, system_code, engineer_name,
            total_items, completed_items, defects_note, status, created_at
       FROM inspection_logs WHERE request_id = ? ORDER BY id DESC`,
    [id]
  );

  res.json({ request, history, inspections });
});

router.patch('/admin/requests/:id', auth.requireAuth, (req, res) => {
  const id = utils.toInt(req.params.id);
  const existing = db.get('SELECT * FROM requests WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Заявка не найдена' });

  const body = req.body || {};

  // Статус
  const status = config.REQUEST_STATUSES.includes(body.status) ? body.status : existing.status;

  // Ответственный инженер
  let engineerId = existing.assigned_engineer_id;
  if (body.assigned_engineer_id !== undefined) {
    if (body.assigned_engineer_id === null || body.assigned_engineer_id === '') {
      engineerId = null;
    } else {
      const candidate = db.get(
        "SELECT id FROM users WHERE id = ? AND role = 'engineer' AND is_active = 1",
        [utils.toInt(body.assigned_engineer_id)]
      );
      if (!candidate) return res.status(400).json({ error: 'Инженер не найден или деактивирован' });
      engineerId = candidate.id;
    }
  }

  // Внутренний комментарий диспетчера
  const comment = body.dispatcher_comment === undefined
    ? existing.dispatcher_comment
    : utils.truncate(body.dispatcher_comment, 1000) || null;

  // Предварительная стоимость работ в тенге
  let cost = existing.estimated_cost_kzt || 0;
  if (body.estimated_cost_kzt !== undefined && body.estimated_cost_kzt !== '') {
    const parsed = Number(body.estimated_cost_kzt);
    if (Number.isNaN(parsed) || parsed < 0) {
      return res.status(400).json({ error: 'Стоимость работ должна быть положительным числом (₸)' });
    }
    cost = Math.round(parsed);
  }

  const now = utils.nowSql();
  const closedAt = (status === 'done' || status === 'cancelled')
    ? (existing.closed_at || now)
    : null;

  db.run(
    `UPDATE requests
        SET status = ?, assigned_engineer_id = ?, dispatcher_comment = ?,
            estimated_cost_kzt = ?, updated_at = ?, closed_at = ?
      WHERE id = ?`,
    [status, engineerId, comment, cost, now, closedAt, id]
  );

  // Журнал действий: смена статуса, назначение инженера, комментарий
  if (status !== existing.status) {
    db.run(
      `INSERT INTO request_history (request_id, user_id, action, old_status, new_status, comment, created_at)
       VALUES (?, ?, 'status_changed', ?, ?, ?, ?)`,
      [id, req.user.userId, existing.status, status, comment || null, now]
    );
  } else if (engineerId !== existing.assigned_engineer_id) {
    db.run(
      `INSERT INTO request_history (request_id, user_id, action, old_status, new_status, comment, created_at)
       VALUES (?, ?, 'engineer_assigned', ?, ?, ?, ?)`,
      [id, req.user.userId, existing.status, existing.status, 'Назначен ответственный инженер', now]
    );
  } else if (comment !== existing.dispatcher_comment) {
    db.run(
      `INSERT INTO request_history (request_id, user_id, action, old_status, new_status, comment, created_at)
       VALUES (?, ?, 'comment', ?, ?, ?, ?)`,
      [id, req.user.userId, existing.status, existing.status, comment, now]
    );
  }

  const updated = db.get(
    `SELECT r.*, u.full_name AS engineer_name
       FROM requests r LEFT JOIN users u ON u.id = r.assigned_engineer_id
      WHERE r.id = ?`,
    [id]
  );

  res.json({ ok: true, request: updated });
});

/* --------------------------- Редактор регламентов ------------------------- */

const REGULATION_SYSTEMS = ['СВН', 'ЛВС', 'СКУД', 'ОПС', 'IT'];

router.get('/admin/regulations', auth.requireAuth, (req, res) => {
  const { system, periodicity } = req.query;
  const conditions = ['1 = 1'];
  const params = [];

  if (system && system !== 'all') { conditions.push('system_code = ?'); params.push(String(system)); }
  if (periodicity && periodicity !== 'all') { conditions.push('periodicity_code = ?'); params.push(String(periodicity)); }

  const rows = db.all(
    `SELECT * FROM regulations WHERE ${conditions.join(' AND ')} ORDER BY sort_order, id`,
    params
  );
  res.json(rows);
});

router.post('/admin/regulations', auth.requireRole('admin'), (req, res) => {
  const body = req.body || {};
  const code = utils.truncate(body.code, 20).toUpperCase();
  const system = utils.truncate(body.system_code, 10).toUpperCase();
  const title = utils.truncate(body.title_ru, 300);
  const periodicity = utils.truncate(body.periodicity_code, 5).toUpperCase();

  if (!/^[A-ZА-Я]{2,6}-\d{1,3}$/.test(code)) {
    return res.status(400).json({ error: 'Код операции в формате SVN-07 (система-номер)' });
  }
  if (!REGULATION_SYSTEMS.includes(system)) {
    return res.status(400).json({ error: 'Система: СВН, ЛВС, СКУД, ОПС или IT' });
  }
  if (title.length < 5) return res.status(400).json({ error: 'Укажите наименование проверки' });
  if (!PERIODICITY_LABELS[periodicity]) {
    return res.status(400).json({ error: 'Периодичность: TO1, TO2, TO3 или TO4' });
  }
  if (db.get('SELECT id FROM regulations WHERE code = ?', [code])) {
    return res.status(409).json({ error: `Код ${code} уже используется` });
  }

  const maxOrder = db.get('SELECT COALESCE(MAX(sort_order), 0) AS m FROM regulations');

  const result = db.run(
    `INSERT INTO regulations
       (code, system_code, title_ru, title_kz, periodicity_code, periodicity_label,
        normative_value, tooling, standard_ref, duration_min, sort_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      code, system, title,
      utils.truncate(body.title_kz, 300) || null,
      periodicity, PERIODICITY_LABELS[periodicity],
      utils.truncate(body.normative_value, 400) || null,
      utils.truncate(body.tooling, 400) || null,
      utils.truncate(body.standard_ref, 200) || null,
      utils.toInt(body.duration_min, 15) || 15,
      (maxOrder ? maxOrder.m : 0) + 1,
      body.is_active === undefined ? 1 : (body.is_active ? 1 : 0)
    ]
  );

  res.status(201).json({ id: result.lastInsertRowid, code });
});

router.patch('/admin/regulations/:id', auth.requireRole('admin'), (req, res) => {
  const id = utils.toInt(req.params.id);
  const existing = db.get('SELECT * FROM regulations WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Пункт регламента не найден' });

  const body = req.body || {};
  let periodicityCode = existing.periodicity_code;
  if (body.periodicity_code && PERIODICITY_LABELS[String(body.periodicity_code).toUpperCase()]) {
    periodicityCode = String(body.periodicity_code).toUpperCase();
  }

  const isActive = body.is_active === undefined ? existing.is_active : (body.is_active ? 1 : 0);

  db.run(
    `UPDATE regulations
        SET title_ru = ?, title_kz = ?, periodicity_code = ?, periodicity_label = ?,
            normative_value = ?, tooling = ?, standard_ref = ?, duration_min = ?, is_active = ?
      WHERE id = ?`,
    [
      body.title_ru !== undefined ? utils.truncate(body.title_ru, 300) : existing.title_ru,
      body.title_kz !== undefined ? utils.truncate(body.title_kz, 300) || null : existing.title_kz,
      periodicityCode,
      PERIODICITY_LABELS[periodicityCode],
      body.normative_value !== undefined ? utils.truncate(body.normative_value, 400) || null : existing.normative_value,
      body.tooling !== undefined ? utils.truncate(body.tooling, 400) || null : existing.tooling,
      body.standard_ref !== undefined ? utils.truncate(body.standard_ref, 200) || null : existing.standard_ref,
      body.duration_min !== undefined ? (utils.toInt(body.duration_min, existing.duration_min) || existing.duration_min) : existing.duration_min,
      isActive,
      id
    ]
  );

  res.json({ ok: true, is_active: isActive });
});

router.delete('/admin/regulations/:id', auth.requireRole('admin'), (req, res) => {
  const id = utils.toInt(req.params.id);
  const existing = db.get('SELECT id FROM regulations WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Пункт регламента не найден' });

  db.run('DELETE FROM regulations WHERE id = ?', [id]);
  res.json({ ok: true });
});

/* ------------------------- Отчёты и выгрузка CSV -------------------------- */

const STATUS_LABELS = { new: 'Новая', in_progress: 'В работе', done: 'Выполнена', cancelled: 'Отменена' };
const PRIORITY_LABELS = { normal: 'Обычный', urgent: 'Срочный выезд' };
const REQUEST_TYPE_LABELS = {
  to_planned: 'Плановое регламентное ТО',
  emergency: 'Аварийный сбой / диагностика',
  design_install: 'Проектирование и монтаж',
  consultation: 'Консультация инженера'
};

/** Преобразует SQL-дату в привычный вид 12.11.2026 14:30. */
function formatSqlDate(value, withTime = false) {
  if (!value) return '';
  const [datePart, timePart = ''] = String(value).split(' ');
  const [year, month, day] = datePart.split('-');
  if (!year || !month || !day) return String(value);
  return withTime ? `${day}.${month}.${year} ${timePart.slice(0, 5)}` : `${day}.${month}.${year}`;
}

/** Формирует выборку для вкладки «Отчёты и выгрузка». */
function loadReport(query) {
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(query.from || '')) ? query.from : utils.monthStartSql();
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(query.to || '')) ? query.to : utils.todaySql();

  const conditions = ['date(r.created_at) BETWEEN ? AND ?'];
  const params = [from, to];

  if (query.status && query.status !== 'all') { conditions.push('r.status = ?'); params.push(String(query.status)); }
  if (query.system && query.system !== 'all') { conditions.push('r.system_code = ?'); params.push(String(query.system)); }

  const rows = db.all(
    `SELECT r.number, r.created_at, r.closed_at, r.company_name, r.bin, r.city, r.object_name,
            r.system_code, r.request_type, r.priority, r.status, r.estimated_cost_kzt,
            r.contact_person, r.phone, u.full_name AS engineer_name
       FROM requests r
       LEFT JOIN users u ON u.id = r.assigned_engineer_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY r.created_at DESC`,
    params
  );

  const summary = {
    from,
    to,
    total: rows.length,
    new: rows.filter((row) => row.status === 'new').length,
    in_progress: rows.filter((row) => row.status === 'in_progress').length,
    done: rows.filter((row) => row.status === 'done').length,
    cancelled: rows.filter((row) => row.status === 'cancelled').length,
    total_kzt: rows.reduce((sum, row) => sum + (row.estimated_cost_kzt || 0), 0),
    done_kzt: rows
      .filter((row) => row.status === 'done')
      .reduce((sum, row) => sum + (row.estimated_cost_kzt || 0), 0)
  };

  const bySystem = new Map();
  for (const row of rows) {
    const current = bySystem.get(row.system_code) || { label: row.system_code, total: 0, sum: 0 };
    current.total += 1;
    current.sum += row.estimated_cost_kzt || 0;
    bySystem.set(row.system_code, current);
  }
  summary.by_system = Array.from(bySystem.values()).sort((a, b) => b.total - a.total);

  return { from, to, rows, summary };
}

router.get('/admin/reports', auth.requireAuth, (req, res) => {
  res.json(loadReport(req.query));
});

/** Экранирование значения для CSV (Excel, разделитель «;»). */
function csvCell(value) {
  const text = String(value === null || value === undefined ? '' : value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

router.get('/admin/reports/export.csv', auth.requireAuth, (req, res) => {
  const { rows, summary } = loadReport(req.query);
  const settings = {};
  for (const row of db.all('SELECT key, value FROM settings')) settings[row.key] = row.value;

  const header = [
    '№ заявки', 'Дата создания', 'Дата закрытия', 'Заказчик', 'БИН', 'Город', 'Объект',
    'Система', 'Тип обращения', 'Приоритет', 'Статус', 'Инженер', 'Стоимость, KZT'
  ];

  const lines = [
    [`${settings.company_name || 'ТОО «Init-service»'} — сводный отчёт по заявкам`],
    [`Период: ${formatSqlDate(summary.from)} — ${formatSqlDate(summary.to)}`],
    [`БИН: ${settings.company_bin || ''}; ИИК: ${settings.company_iik || ''}; БИК: ${settings.company_bik || ''}`],
    [`Сформировано: ${formatSqlDate(utils.nowSql(), true)}`],
    [],
    header
  ];

  for (const row of rows) {
    lines.push([
      row.number,
      formatSqlDate(row.created_at, true),
      formatSqlDate(row.closed_at, true),
      row.company_name || 'Физическое лицо',
      row.bin || '',
      row.city,
      row.object_name || '',
      row.system_code,
      REQUEST_TYPE_LABELS[row.request_type] || row.request_type,
      PRIORITY_LABELS[row.priority] || row.priority,
      STATUS_LABELS[row.status] || row.status,
      row.engineer_name || 'Не назначен',
      row.estimated_cost_kzt || 0
    ]);
  }

  lines.push([]);
  lines.push(['Всего заявок', summary.total, 'Выполнено', summary.done, '', 'Сумма выполненных работ, KZT', summary.done_kzt]);
  lines.push(['Общая стоимость по заявкам, KZT', summary.total_kzt]);

  const csv = '\uFEFF' + lines.map((line) => line.map(csvCell).join(';')).join('\r\n');
  const filename = `init-service-report-${summary.from}_${summary.to}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
});

/* --------------------------- Настройки портала ---------------------------- */

router.get('/admin/settings', auth.requireAuth, (req, res) => {
  const settings = {};
  for (const row of db.all('SELECT key, value, updated_at FROM settings ORDER BY key')) {
    settings[row.key] = row.value;
  }
  res.json({ settings, editable: EDITABLE_SETTINGS });
});

router.put('/admin/settings', auth.requireRole('admin'), (req, res) => {
  const body = req.body || {};
  const updated = [];

  for (const key of EDITABLE_SETTINGS) {
    if (!(key in body)) continue;
    const value = utils.truncate(body[key], 400);
    db.run(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, value, utils.nowSql()]
    );
    updated.push(key);
  }

  res.json({ ok: true, updated });
});

/* ---------------------- Протоколы осмотра (журнал ТО) --------------------- */

router.get('/admin/inspections', auth.requireAuth, (req, res) => {
  const logs = db.all(
    `SELECT l.*, r.number AS request_number
       FROM inspection_logs l
       LEFT JOIN requests r ON r.id = l.request_id
      ORDER BY l.created_at DESC LIMIT 100`
  );
  res.json(logs);
});

module.exports = router;