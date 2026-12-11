/* =============================================================================
   Init-service Portal — модуль регламента технического обслуживания:
   многоуровневая фильтрация, режим чек-листа инженера, прогресс выполнения
   и формирование печатного протокола осмотра объекта.
   ========================================================================== */
(function (global) {
  'use strict';

  const SYSTEMS = [
    { code: 'all', label: 'Все системы' },
    { code: 'СВН', label: 'СВН' },
    { code: 'ЛВС', label: 'ЛВС' },
    { code: 'СКУД', label: 'СКУД' },
    { code: 'ОПС', label: 'ОПС' },
    { code: 'IT', label: 'IT-инфраструктура' }
  ];

  const state = {
    items: [],
    system: 'all',
    periodicity: 'all',
    query: '',
    checklistMode: false,
    checked: new Set(),
    notes: new Map(),
    lastProtocol: null
  };

  let initialized = false;

  function app() { return global.App; }

  /* --------------------------- Фильтры по системам ------------------------ */
  function renderSystemFilters() {
    const container = document.getElementById('reg-system-filters');
    if (!container) return;

    container.innerHTML = SYSTEMS.map((item) => `
      <button type="button" class="chip ${state.system === item.code ? 'chip-active' : ''}" data-reg-system="${item.code}">
        ${app().escapeHtml(item.label)}
      </button>`).join('');

    container.querySelectorAll('[data-reg-system]').forEach((button) => {
      button.addEventListener('click', () => {
        state.system = button.getAttribute('data-reg-system');
        renderSystemFilters();
        loadRegulations();
      });
    });
  }

  /* ------------------------------ Загрузка -------------------------------- */
  async function loadRegulations() {
    const list = document.getElementById('regulations-list');
    if (!list) return;

    const params = new URLSearchParams();
    if (state.system !== 'all') params.set('system', state.system);
    if (state.periodicity !== 'all') params.set('periodicity', state.periodicity);
    if (state.query.trim()) params.set('q', state.query.trim());

    list.classList.add('opacity-60');
    try {
      state.items = await app().API.get(`/api/regulations?${params.toString()}`);
    } catch (error) {
      app().toast('Не удалось загрузить регламент ТО', 'error');
      return;
    } finally {
      list.classList.remove('opacity-60');
    }

    renderRegulations();
    updateProgress();
  }

  /* ------------------------------- Рендер --------------------------------- */
  function renderRegulations() {
    const list = document.getElementById('regulations-list');
    const empty = document.getElementById('regulations-empty');
    const counter = document.getElementById('reg-count');
    if (!list) return;

    if (counter) {
      counter.textContent = `${global.I18n ? global.I18n.t('regulations.found') : 'Найдено пунктов'}: ${state.items.length}`;
    }

    if (!state.items.length) {
      list.innerHTML = '';
      if (empty) empty.classList.remove('hidden');
      return;
    }
    if (empty) empty.classList.add('hidden');

    list.innerHTML = state.items.map((item) => {
      const checked = state.checked.has(item.id);
      const note = state.notes.get(item.id) || '';
      const title = global.I18n && global.I18n.lang === 'kz' && item.title_kz ? item.title_kz : item.title_ru;

      return `
        <article class="check-row ${checked ? 'is-checked' : ''}" data-reg-row="${item.id}">
          <div class="flex min-w-0 items-start gap-3">
            <input type="checkbox" class="check-box mt-0.5" data-reg-check="${item.id}"
                   ${checked ? 'checked' : ''} aria-label="Отметка о выполнении">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="reg-code">${app().escapeHtml(item.code)}</span>
                <span class="badge badge-progress">${app().escapeHtml(item.periodicity_label)}</span>
                <span class="badge badge-system">${app().escapeHtml(item.system_code)}</span>
                <span class="inline-flex items-center gap-1 text-[11.5px] text-slate-400">
                  <i data-lucide="clock" class="w-3.5 h-3.5"></i>${item.duration_min} мин
                </span>
              </div>
              <h3 class="mt-2 text-[14.5px] font-semibold leading-snug text-slate-900">${app().escapeHtml(title)}</h3>
            </div>
          </div>

          <dl class="grid gap-2 text-[12.5px] md:grid-cols-3">
            <div class="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
              <dt class="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">${app().escapeHtml(global.I18n ? global.I18n.t('regulations.norm') : 'Нормативный параметр')}</dt>
              <dd class="mt-1 leading-relaxed text-slate-700">${app().escapeHtml(item.normative_value || '—')}</dd>
            </div>
            <div class="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
              <dt class="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">${app().escapeHtml(global.I18n ? global.I18n.t('regulations.tooling') : 'Инструментарий')}</dt>
              <dd class="mt-1 leading-relaxed text-slate-700">${app().escapeHtml(item.tooling || '—')}</dd>
            </div>
            <div class="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
              <dt class="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">${app().escapeHtml(global.I18n ? global.I18n.t('regulations.standard') : 'Нормативная база')}</dt>
              <dd class="mt-1 leading-relaxed text-slate-700">${app().escapeHtml(item.standard_ref || '—')}</dd>
            </div>
          </dl>

          <div class="check-note">
            <label class="field-label text-[11.5px]">${app().escapeHtml(global.I18n ? global.I18n.t('regulations.note') : 'Примечание по дефектам')}</label>
            <input class="input-field text-[13px]" data-reg-note="${item.id}"
                   placeholder="Например: камера № 37 — расфокусировка объектива" value="${app().escapeHtml(note)}">
          </div>
        </article>`;
    }).join('');

    list.querySelectorAll('[data-reg-check]').forEach((checkbox) => {
      checkbox.addEventListener('change', () => {
        const id = Number(checkbox.getAttribute('data-reg-check'));
        if (checkbox.checked) state.checked.add(id);
        else state.checked.delete(id);

        const row = list.querySelector(`[data-reg-row="${id}"]`);
        if (row) row.classList.toggle('is-checked', checkbox.checked);

        updateProgress();
      });
    });

    list.querySelectorAll('[data-reg-note]').forEach((input) => {
      input.addEventListener('input', () => {
        state.notes.set(Number(input.getAttribute('data-reg-note')), input.value);
      });
    });

    app().lucideRefresh();
  }

  /* ------------------------------- Прогресс ------------------------------- */
  function updateProgress() {
    const total = state.items.length;
    const done = state.items.filter((item) => state.checked.has(item.id)).length;
    const percent = total ? Math.round((done / total) * 100) : 0;

    const text = document.getElementById('progress-text');
    if (text) {
      text.textContent = `${done} ${global.I18n ? global.I18n.t('regulations.of') : 'из'} ${total} ${global.I18n ? global.I18n.t('regulations.points') : 'пунктов'} — ${percent}%`;
    }

    const bar = document.getElementById('progress-bar');
    if (bar) {
      bar.style.width = `${percent}%`;
      bar.classList.toggle('is-complete', percent === 100 && total > 0);
    }

    const badge = document.getElementById('progress-badge');
    if (badge) {
      badge.textContent = `${percent}%`;
      badge.className = `badge ${percent === 100 && total > 0 ? 'badge-done' : percent > 0 ? 'badge-progress' : 'badge-neutral'}`;
    }
  }

  /* ---------------------------- Режим чек-листа --------------------------- */
  function toggleChecklistMode(force) {
    state.checklistMode = force == null ? !state.checklistMode : force;

    const panel = document.getElementById('checklist-panel');
    const actions = document.getElementById('checklist-actions');
    const label = document.getElementById('checklist-toggle-label');
    const list = document.getElementById('regulations-list');
    const allButton = document.getElementById('checklist-all');
    const resetButton = document.getElementById('checklist-reset');

    if (panel) panel.classList.toggle('hidden', !state.checklistMode);
    if (actions) actions.classList.toggle('hidden', !state.checklistMode);
    if (allButton) allButton.classList.toggle('hidden', !state.checklistMode);
    if (resetButton) resetButton.classList.toggle('hidden', !state.checklistMode);
    if (list) list.classList.toggle('checklist-mode', state.checklistMode);

    if (label) {
      label.textContent = global.I18n
        ? global.I18n.t(state.checklistMode ? 'regulations.checklistOff' : 'regulations.checklistOn')
        : (state.checklistMode ? 'Выйти из чек-листа' : 'Включить режим чек-листа');
    }

    app().lucideRefresh();
  }

  /* ---------------------- Протокол осмотра (печать) ----------------------- */
  function escape(value) { return app().escapeHtml(value); }
  function dateOnly(value) { return app().formatDate(value); }

  /** Формирует HTML-документ протокола (и для модального окна, и для печати). */
  function buildProtocolDocument(protocol) {
    const s = state.settings || {};
    const percent = protocol.total_items
      ? Math.round((protocol.completed_items / protocol.total_items) * 100)
      : 0;

    const rows = protocol.items.map((item, index) => `
      <tr>
        <td style="border:1px solid #000; padding:4px 6px; text-align:center;">${index + 1}</td>
        <td style="border:1px solid #000; padding:4px 6px; white-space:nowrap;">${escape(item.code || '')}</td>
        <td style="border:1px solid #000; padding:4px 6px;">${escape(item.title || '')}</td>
        <td style="border:1px solid #000; padding:4px 6px; text-align:center; font-weight:600; color:${item.checked ? '#046c4e' : '#b91c1c'};">
          ${item.checked ? 'Выполнено' : 'Не выполнено'}
        </td>
        <td style="border:1px solid #000; padding:4px 6px;">${escape(item.note || '—')}</td>
      </tr>`).join('');

    return `
      <div style="font-family:'Times New Roman', Georgia, serif; color:#000;">
        <div style="display:flex; justify-content:space-between; gap:24px; border-bottom:2px solid #000; padding-bottom:8px;">
          <div style="font-size:9.5pt; line-height:1.5;">
            <div style="font-size:12.5pt; font-weight:bold;">${escape(s.company_name || 'ТОО «Init-service»')}</div>
            <div>БИН ${escape(s.company_bin || '—')} · ИИК ${escape(s.company_iik || '—')} · БИК ${escape(s.company_bik || '—')}</div>
            <div>${escape(s.company_address || '')}</div>
            <div>Тел.: ${escape(s.dispatcher_phone || s.company_phone || '')} · ${escape(s.company_email || '')}</div>
          </div>
          <div style="font-size:9.5pt; text-align:right; white-space:nowrap;">
            <div>Протокол № <b>${escape(protocol.protocol_number)}</b></div>
            <div>Дата: ${dateOnly(protocol.created_at)}</div>
          </div>
        </div>

        <h1 style="text-align:center; font-size:13.5pt; margin:16px 0 4px;">ПРОТОКОЛ ОСМОТРА ОБЪЕКТА</h1>
        <div style="text-align:center; font-size:9.5pt; margin-bottom:14px;">
          регламентное техническое обслуживание систем безопасности
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:10pt; margin-bottom:12px;">
          <tr><td style="padding:3px 0; width:120px;"><b>Объект:</b></td><td style="padding:3px 0;">${escape(protocol.object_name)}</td></tr>
          <tr><td style="padding:3px 0;"><b>Город:</b></td><td style="padding:3px 0;">${escape(protocol.city)}</td></tr>
          <tr><td style="padding:3px 0;"><b>Система:</b></td><td style="padding:3px 0;">${escape(protocol.system_code || 'Комплексное ТО')}</td></tr>
          <tr><td style="padding:3px 0;"><b>Заявка:</b></td><td style="padding:3px 0;">${escape(protocol.request_number || '—')}</td></tr>
          <tr><td style="padding:3px 0;"><b>Инженер:</b></td><td style="padding:3px 0;">${escape(protocol.engineer_name || '—')}</td></tr>
        </table>

        <table style="width:100%; border-collapse:collapse; font-size:9pt;">
          <thead>
            <tr style="background:#EFEFEF;">
              <th style="border:1px solid #000; padding:4px 6px; width:32px;">№</th>
              <th style="border:1px solid #000; padding:4px 6px; width:70px;">Код</th>
              <th style="border:1px solid #000; padding:4px 6px; text-align:left;">Наименование регламентной операции</th>
              <th style="border:1px solid #000; padding:4px 6px; width:90px;">Отметка</th>
              <th style="border:1px solid #000; padding:4px 6px; width:170px; text-align:left;">Примечание</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>

        <div style="margin-top:12px; font-size:10pt;">
          <b>Итог:</b> выполнено ${protocol.completed_items} из ${protocol.total_items} пунктов регламента — ${percent}%.
        </div>

        <div style="margin-top:10px; font-size:10pt;">
          <b>Выявленные дефекты и замечания:</b><br>
          <span style="display:block; min-height:44px; border-bottom:1px solid #000; padding-top:4px;">
            ${escape(protocol.defects_note || 'Замечаний не выявлено.')}
          </span>
        </div>

        <div style="display:flex; justify-content:space-between; gap:40px; margin-top:34px; font-size:10pt;">
          <div style="flex:1;">
            <div>Инженер службы ТО</div>
            <div style="border-bottom:1px solid #000; height:26px; margin-top:4px;"></div>
            <div style="font-size:8.5pt; margin-top:2px;">подпись / ФИО</div>
          </div>
          <div style="flex:1;">
            <div>Представитель заказчика</div>
            <div style="border-bottom:1px solid #000; height:26px; margin-top:4px;"></div>
            <div style="font-size:8.5pt; margin-top:2px;">подпись / ФИО</div>
          </div>
        </div>

        <div style="margin-top:18px; font-size:8.5pt; color:#444;">
          Документ сформирован автоматически в портале Init-service ${dateOnly(protocol.created_at)}.
          Нормативная база: СН РК, СТ РК, Правила пожарной безопасности Республики Казахстан.
        </div>
      </div>`;
  }

  /* ------------------- Формирование и показ протокола --------------------- */
  async function generateProtocol() {
    const objectName = (document.getElementById('checklist-object')?.value || '').trim();
    const city = document.getElementById('checklist-city')?.value || '';
    const engineer = (document.getElementById('checklist-engineer')?.value || '').trim();
    const requestNumber = (document.getElementById('checklist-request')?.value || '').trim().toUpperCase();
    const defects = (document.getElementById('checklist-defects')?.value || '').trim();

    if (objectName.length < 2) {
      app().toast('Укажите объект осмотра', 'warning');
      document.getElementById('checklist-object')?.focus();
      return;
    }
    if (!state.items.length) {
      app().toast('В регламенте нет пунктов для протокола', 'warning');
      return;
    }
    if (!state.items.some((item) => state.checked.has(item.id))) {
      app().toast('Отметьте хотя бы один выполненный пункт', 'warning');
      return;
    }

    const payload = {
      object_name: objectName,
      city,
      system_code: state.system === 'all' ? null : state.system,
      engineer_name: engineer || 'Инженер службы ТО',
      request_number: requestNumber || null,
      defects_note: defects,
      items: state.items.map((item) => ({
        regulation_id: item.id,
        is_checked: state.checked.has(item.id),
        note: state.notes.get(item.id) || ''
      }))
    };

    const button = document.getElementById('generate-protocol');
    if (button) button.disabled = true;

    try {
      const protocol = await app().API.post('/api/inspections', payload);
      state.lastProtocol = protocol;
      state.lastProtocolHtml = buildProtocolDocument(protocol);

      const subtitle = document.getElementById('protocol-subtitle');
      if (subtitle) {
        subtitle.textContent = `№ ${protocol.protocol_number} · ${protocol.completed_items} из ${protocol.total_items} пунктов · ${app().formatDate(protocol.created_at, true)}`;
      }

      const body = document.getElementById('protocol-body');
      if (body) body.innerHTML = state.lastProtocolHtml;

      app().openModal('protocol-modal');
      app().toast(`Протокол ${protocol.protocol_number} сформирован и сохранён в журнале ТО`, 'success');
    } catch (error) {
      app().toast(error.message, 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  /** Загрузка реквизитов компании для шапки протокола. */
  async function loadCompanySettings() {
    try {
      state.settings = await app().API.get('/api/public/settings');
    } catch (error) {
      state.settings = {};
    }
  }

  /* ---------------------------- Инициализация ---------------------------- */
  document.addEventListener('DOMContentLoaded', () => {
    if (initialized) return;
    initialized = true;

    if (!document.getElementById('regulations-list')) return;

    renderSystemFilters();
    loadCompanySettings();
    loadRegulations();

    document.getElementById('reg-periodicity')?.addEventListener('change', (event) => {
      state.periodicity = event.target.value;
      loadRegulations();
    });

    document.getElementById('reg-search')?.addEventListener('input', app().debounce((event) => {
      state.query = event.target.value;
      loadRegulations();
    }, 300));

    document.getElementById('checklist-toggle')?.addEventListener('click', () => toggleChecklistMode());

    document.getElementById('checklist-all')?.addEventListener('click', () => {
      state.items.forEach((item) => state.checked.add(item.id));
      renderRegulations();
      updateProgress();
      app().toast('Все найденные пункты отмечены как выполненные', 'info');
    });

    document.getElementById('checklist-reset')?.addEventListener('click', () => {
      state.items.forEach((item) => state.checked.delete(item.id));
      renderRegulations();
      updateProgress();
    });

    document.getElementById('generate-protocol')?.addEventListener('click', generateProtocol);

    document.getElementById('protocol-print')?.addEventListener('click', () => {
      if (state.lastProtocolHtml) app().printHtml(state.lastProtocolHtml);
    });

    document.addEventListener('language:changed', () => {
      renderRegulations();
      if (state.checklistMode) toggleChecklistMode(true);
    });
  });
})(window);