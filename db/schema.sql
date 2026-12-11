-- =============================================================================
--  Init-service Portal — схема базы данных
--  СУБД   : SQLite 3 (файл data/init_service.sqlite)
--  Проект : веб-портал и заявочная система инжиниринговой компании «Init-service»
--  Кодировка: UTF-8
--
--  Структура:
--    1. users               — пользователи системы (администратор, диспетчер, инженер)
--    2. services            — направления услуг и базовые тарифы (KZT)
--    3. cases               — реализованные объекты (портфолио)
--    4. regulations         — справочник регламентных работ ТО
--    5. requests            — заявки клиентов (CRM-ядро)
--    6. request_history     — история изменений заявки (аудит действий диспетчера)
--    7. inspection_logs     — протоколы обхода инженера (чек-листы ТО)
--    8. inspection_log_items— построчные результаты пунктов чек-листа
--    9. settings            — настройки портала (реквизиты РК, SLA)
--
--  Статусы заявки хранятся кодами, а русские подписи формируются в интерфейсе:
--    new → «Новая», in_progress → «В работе», done → «Выполнена», cancelled → «Отменена»
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- 1. Пользователи (закрытый контур: администратор / диспетчер / инженер)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name       TEXT    NOT NULL,                       -- ФИО сотрудника
    login           TEXT    NOT NULL UNIQUE,                -- логин для входа
    password_hash   TEXT    NOT NULL,                       -- scrypt: "соль:хеш"
    role            TEXT    NOT NULL DEFAULT 'engineer'
                            CHECK (role IN ('admin', 'dispatcher', 'engineer')),
    phone           TEXT,                                   -- телефон +7 (7XX) XXX-XX-XX
    email           TEXT,                                   -- корпоративная почта
    specialization  TEXT,                                   -- специализация инженера
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- -----------------------------------------------------------------------------
-- 2. Направления услуг и базовые тарифы в тенге
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS services (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    code            TEXT    NOT NULL UNIQUE,                -- СВН, ЛВС, СКУД, ОПС, IT
    name_ru         TEXT    NOT NULL,
    name_kz         TEXT,
    short_desc_ru   TEXT,
    short_desc_kz   TEXT,
    scope_ru        TEXT,                                   -- перечень работ, разделитель ";"
    base_price_kzt  INTEGER NOT NULL DEFAULT 0,             -- базовый тариф, ₸
    unit_ru         TEXT    DEFAULT 'объект/мес',
    icon            TEXT    DEFAULT 'shield',               -- имя иконки Lucide
    sort_order      INTEGER NOT NULL DEFAULT 0,
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

-- -----------------------------------------------------------------------------
-- 3. Реализованные объекты (кейсы) — фильтрация по системе и отрасли
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cases (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    title_ru        TEXT    NOT NULL,
    city            TEXT    NOT NULL,                       -- город РК
    industry_code   TEXT    NOT NULL,                       -- retail / office / logistics / gov / industry
    industry_label  TEXT    NOT NULL,                       -- подпись отрасли для интерфейса
    system_code     TEXT    NOT NULL,                       -- СВН / ЛВС / СКУД / ОПС / IT
    year            INTEGER,
    summary_ru      TEXT,                                   -- краткое описание проекта
    scope_ru        TEXT,                                   -- выполненные работы, разделитель ";"
    result_ru       TEXT,                                   -- достигнутый результат
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

-- -----------------------------------------------------------------------------
-- 4. Справочник регламентных работ технического обслуживания (ТО)
--    Периодичность: TO1 — еженедельно, TO2 — ежемесячно,
--                   TO3 — ежеквартально, TO4 — ежегодно
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS regulations (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    code              TEXT    NOT NULL UNIQUE,              -- код операции, например SVN-01
    system_code       TEXT    NOT NULL,                     -- СВН / ЛВС / СКУД / ОПС / IT
    title_ru          TEXT    NOT NULL,                     -- наименование проверки
    title_kz          TEXT,                                 -- казахская формулировка
    periodicity_code  TEXT    NOT NULL
                      CHECK (periodicity_code IN ('TO1', 'TO2', 'TO3', 'TO4')),
    periodicity_label TEXT    NOT NULL,                     -- «Ежемесячно (ТО-2)»
    normative_value   TEXT,                                 -- нормативный параметр
    tooling           TEXT,                                 -- инструментарий
    standard_ref      TEXT,                                 -- ссылка на нормы РК
    duration_min      INTEGER DEFAULT 15,                    -- трудозатраты, мин
    sort_order        INTEGER NOT NULL DEFAULT 0,
    is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

-- -----------------------------------------------------------------------------
-- 5. Заявки клиентов (CRM-ядро портала)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS requests (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    number              TEXT    NOT NULL UNIQUE,            -- REQ-2026-0142
    client_type         TEXT    NOT NULL DEFAULT 'legal'
                        CHECK (client_type IN ('legal', 'individual')),
    company_name        TEXT,                               -- наименование ТОО / АО / ИП
    bin                 TEXT,                               -- БИН, 12 цифр (для юр. лиц)
    contact_person      TEXT    NOT NULL,                   -- контактное лицо
    phone               TEXT    NOT NULL,                   -- +7 (7XX) XXX-XX-XX
    email               TEXT,
    city                TEXT    NOT NULL,                   -- город объекта (РК)
    address             TEXT,                               -- адрес объекта
    object_name         TEXT,                               -- название объекта
    system_code         TEXT    NOT NULL,                   -- СВН / ЛВС / СКУД / ОПС / IT / Комплексный аудит
    request_type        TEXT    NOT NULL
                        CHECK (request_type IN ('to_planned', 'emergency', 'design_install', 'consultation')),
    priority            TEXT    NOT NULL DEFAULT 'normal'
                        CHECK (priority IN ('normal', 'urgent')),
    description         TEXT    NOT NULL,
    desired_date        TEXT,                               -- желаемая дата выезда (YYYY-MM-DD)
    attachment_path     TEXT,                               -- путь к загруженному файлу
    status              TEXT    NOT NULL DEFAULT 'new'
                        CHECK (status IN ('new', 'in_progress', 'done', 'cancelled')),
    assigned_engineer_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
    dispatcher_comment  TEXT,
    estimated_cost_kzt  INTEGER DEFAULT 0,                  -- предварительная стоимость, ₸
    created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at          TEXT    NOT NULL DEFAULT (datetime('now')),
    closed_at           TEXT                                -- дата закрытия заявки
);

-- -----------------------------------------------------------------------------
-- 6. История изменений заявки (кто, что и когда изменил)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS request_history (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id  INTEGER NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
    user_id     INTEGER REFERENCES users (id) ON DELETE SET NULL,
    action      TEXT    NOT NULL,                           -- created / status_changed / comment
    old_status  TEXT,
    new_status  TEXT,
    comment     TEXT,
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- -----------------------------------------------------------------------------
-- 7. Протоколы обхода инженера (результат прохождения чек-листа ТО)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inspection_logs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    protocol_number TEXT    NOT NULL UNIQUE,                -- PRT-2026-0007
    request_id      INTEGER REFERENCES requests (id) ON DELETE SET NULL,
    object_name     TEXT    NOT NULL,
    city            TEXT    NOT NULL,
    system_code     TEXT,
    engineer_name   TEXT,
    engineer_id     INTEGER REFERENCES users (id) ON DELETE SET NULL,
    total_items     INTEGER NOT NULL DEFAULT 0,
    completed_items INTEGER NOT NULL DEFAULT 0,
    defects_note    TEXT,
    status          TEXT    NOT NULL DEFAULT 'completed'
                            CHECK (status IN ('draft', 'completed')),
    created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
    completed_at    TEXT
);

-- -----------------------------------------------------------------------------
-- 8. Построчные результаты пунктов чек-листа
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inspection_log_items (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    log_id           INTEGER NOT NULL REFERENCES inspection_logs (id) ON DELETE CASCADE,
    regulation_id    INTEGER REFERENCES regulations (id) ON DELETE SET NULL,
    regulation_code  TEXT,
    regulation_title TEXT,
    is_checked       INTEGER NOT NULL DEFAULT 0 CHECK (is_checked IN (0, 1)),
    note             TEXT                               -- примечание по выявленным дефектам
);

-- -----------------------------------------------------------------------------
-- 9. Настройки портала: реквизиты компании РК, SLA, контакты
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
    key        TEXT PRIMARY KEY,
    value      TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- -----------------------------------------------------------------------------
-- Индексы под основные выборки интерфейса
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_requests_status      ON requests (status);
CREATE INDEX IF NOT EXISTS idx_requests_system      ON requests (system_code);
CREATE INDEX IF NOT EXISTS idx_requests_city        ON requests (city);
CREATE INDEX IF NOT EXISTS idx_requests_created     ON requests (created_at);
CREATE INDEX IF NOT EXISTS idx_requests_engineer    ON requests (assigned_engineer_id);
CREATE INDEX IF NOT EXISTS idx_regulations_system   ON regulations (system_code);
CREATE INDEX IF NOT EXISTS idx_regulations_period   ON regulations (periodicity_code);
CREATE INDEX IF NOT EXISTS idx_history_request      ON request_history (request_id);
CREATE INDEX IF NOT EXISTS idx_log_items_log        ON inspection_log_items (log_id);
CREATE INDEX IF NOT EXISTS idx_cases_filters        ON cases (system_code, industry_code);