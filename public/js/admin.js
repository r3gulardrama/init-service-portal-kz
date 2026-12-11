/* =============================================================================
   Init-service Portal — кабинет диспетчера / администратора:
   авторизация, дашборд KPI, CRM-учёт заявок, редактор регламентов ТО,
   отчёты с выгрузкой CSV и печатью акта, настройки портала.
   ========================================================================== */
(function (global) {
  'use strict';

  function app() { return global.App; }
  function esc(value) { return app().escapeHtml(value); }

  const state = {
    user: null,
    view: 'dashboard',
    requests: [],
    engineers: [],
    regulations: [],
    settings: {},
    report: null,
    currentRequestId: null,
    settingsRendered: false
  };

  let initialized = false;

  const VIEW_META = {
    dashboard: { title: 'Дашборд (Сводка)', subtitle: 'Ключевые показатели службы технического обслуживания' },
    requests: { title: 'Управление заявками', subtitle: 'CRM-учёт обращений: статусы, инженеры, стоимость работ' },
    regulations: { title: 'Редактор регламентов', subtitle: 'Настройки регламента технического обслуживания' },
    reports: { title: 'Отчёты и выгрузка', subtitle: 'Сводные отчёты, экспорт CSV и акт выполненных работ' },
    settings: { title: 'Настройки портала', subtitle: 'Реквизиты РК, SLA и управление инженерами' }
  };

  /* --------------------------- Навигация по вкладкам --------------------- */
  function setViewMeta(view) {
    const meta = VIEW_META[view] || VIEW_META.dashboard;
    document.getElementById('view-title').textContent = meta.title;
    document.getElementById('view-subtitle').textContent = meta.subtitle;
  }

  async function switchView(view) {
    state.view = view;
    setViewMeta(view);

    document.querySelectorAll('[data-view]').forEach((button) => {
      button.classList.toggle('is-active', button.getAttribute('data-view') === view && button.classList.contains('sidebar-link'));
      if (button.classList.contains('chip')) {
        button.classList.toggle('chip-active', button.getAttribute('data-view') === view);
      }
    });

    ['dashboard', 'requests', 'regulations', 'reports', 'settings'].forEach((name) => {
      document.getElementById(`view-${name}`)?.classList.toggle('hidden', name !== view);
    });

    if (view === 'dashboard') await loadDashboard();
    if (view === 'requests') await loadRequests();
    if (view === 'regulations') await loadRegulations();
    if (view === 'reports') await loadReport();
    if (view === 'settings') await loadSettings();
  }

  /* -------------------------------- Дашборд ------------------------------ */
  async function loadDashboard() {
    try {
      const data = await app().API.get('/api/admin/dashboard');
      const kpi = data.kpi;

      document.getElementById('kpi-new').textContent = kpi.new_count;
      document.getElementById('kpi-progress').textContent = kpi.in_progress;
      document.getElementById('kpi-done').textContent = kpi.done_month;
      document.getElementById('kpi-response').textContent = kpi.avg_response_hours || '—';

      document.getElementById('header-urgent-text').textContent = `${kpi.urgent_count} срочных`;
      document.getElementById('header-urgent').classList.toggle('hidden', kpi.urgent_count === 0);

      const badge = document.getElementById('sidebar-new-badge');
      if (badge) {
        badge.textContent = kpi.new_count;
        badge.classList.toggle('hidden', kpi.new_count === 0);
      }

      renderBars('chart-system', data.by_system, '#2563EB');
      renderBars('chart-city', data.by_city, '#0EA5E9');

      const tbody = document.getElementById('recent-requests');
      if (tbody) {
        tbody.innerHTML = data.recent.map((row) => `
          <tr data-request-id="${row.id}">
            <td class="font-mono text-[12.5px] font-semibold text-accent">${esc(row.number)}</td>
            <td>${esc(row.company_name || row.contact_person || '—')}</td>
            <td>${esc(row.city)}</td>
            <td><span class="badge badge-system">${esc(row.system_code)}</span></td>
            <td>${app().statusBadge(row.status)}</td>
            <td class="text-slate-600">${esc(row.engineer_name || 'не назначен')}</td>
            <td class="whitespace-nowrap text-slate-500">${app().formatDate(row.created_at, true)}</td>
          </tr>`).join('');

        tbody.querySelectorAll('tr[data-request-id]').forEach((row) => {
          row.addEventListener('click', () => openRequest(Number(row.getAttribute('data-request-id'))));
        });
      }

      app().lucideRefresh();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  /** Горизонтальная диаграмма на CSS. */
  function renderBars(containerId, rows, color) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!rows || !rows.length) {
      container.innerHTML = '<p class="text-[12.5px] text-slate-400">Нет данных за выбранный период</p>';
      return;
    }

    const max = Math.max(1, ...rows.map((row) => row.total));
    container.innerHTML = rows.map((row) => `
      <div class="bar-row">
        <span class="truncate text-[12.5px] font-semibold text-slate-700" title="${esc(row.label)}">${esc(row.label)}</span>
        <div class="bar-track"><div class="bar-fill" data-width="${Math.round((row.total / max) * 100)}"></div></div>
        <span class="text-right text-[12.5px] font-bold text-slate-800">${row.total}</span>
      </div>`).join('');

    if (color) {
      container.querySelectorAll('.bar-fill').forEach((bar) => { bar.style.background = color; });
    }

    requestAnimationFrame(() => {
      container.querySelectorAll('.bar-fill').forEach((bar) => {
        bar.style.width = `${bar.getAttribute('data-width')}%`;
      });
    });
  }

  /* ------------------------------- Заявки -------------------------------- */
  function requestFilters() {
    return {
      q: document.getElementById('filter-search').value.trim(),
      status: document.getElementById('filter-status').value,
      system: document.getElementById('filter-system').value,
      priority: document.getElementById('filter-priority').value,
      city: document.getElementById('filter-city').value
    };
  }

  async function loadRequests() {
    const params = new URLSearchParams();
    const filters = requestFilters();
    Object.keys(filters).forEach((key) => {
      const value = filters[key];
      if (value && value !== 'all') params.set(key, value);
    });

    try {
      const data = await app().API.get(`/api/admin/requests?${params.toString()}`);
      state.requests = data.items;
      renderRequests(data);
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  function renderRequests(data) {
    const tbody = document.getElementById('requests-body');
    const counter = document.getElementById('requests-count');
    if (!tbody) return;

    if (counter) counter.textContent = `· найдено ${data.total}`;

    const chips = document.getElementById('requests-status-chips');
    if (chips) {
      const labels = { new: 'Новые', in_progress: 'В работе', done: 'Выполнены', cancelled: 'Отменены' };
      chips.innerHTML = (data.counts || []).map((row) => `
        <span class="badge badge-neutral">${labels[row.label] || row.label}: <b class="ml-1">${row.total}</b></span>`).join('');
    }

    if (!data.items.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="py-10 text-center text-[13px] text-slate-400">Заявки по выбранным фильтрам не найдены</td></tr>';
      return;
    }

    tbody.innerHTML = data.items.map((row) => `
      <tr data-request-id="${row.id}">
        <td class="whitespace-nowrap font-mono text-[12.5px] font-semibold text-accent">${esc(row.number)}</td>
        <td class="whitespace-nowrap text-[12px] text-slate-500">${app().formatDate(row.created_at, true)}</td>
        <td>
          <div class="font-medium text-slate-800">${esc(row.company_name || 'Физическое лицо')}</div>
          <div class="font-mono text-[11px] text-slate-400">${row.bin ? 'БИН ' + esc(row.bin) : '—'}</div>
        </td>
        <td class="whitespace-nowrap">${esc(row.city)}</td>
        <td><span class="badge badge-system">${esc(row.system_code)}</span></td>
        <td class="text-[12.5px] text-slate-600">${esc(app().requestTypeLabel(row.request_type))}</td>
        <td>${app().priorityBadge(row.priority)}</td>
        <td>${app().statusBadge(row.status)}</td>
        <td class="text-[12.5px] text-slate-600">${esc(row.engineer_name || '—')}</td>
        <td class="whitespace-nowrap text-right font-semibold text-slate-800">${app().formatKzt(row.estimated_cost_kzt)}</td>
      </tr>`).join('');

    tbody.querySelectorAll('tr[data-request-id]').forEach((row) => {
      row.addEventListener('click', () => openRequest(Number(row.getAttribute('data-request-id'))));
    });

    app().lucideRefresh();
  }

  function fillEngineerSelect(selectedId) {
    const select = document.getElementById('drawer-engineer');
    if (!select) return;

    const active = state.engineers.filter((engineer) => engineer.is_active);
    select.innerHTML = '<option value="">— не назначен —</option>' + active.map((engineer) => `
      <option value="${engineer.id}">${esc(engineer.full_name)}${engineer.specialization ? ' · ' + esc(engineer.specialization) : ''}</option>`).join('');

    select.value = selectedId ? String(selectedId) : '';
  }

  async function openRequest(id) {
    try {
      const data = await app().API.get(`/api/admin/requests/${id}`);
      state.currentRequestId = id;
      const request = data.request;

      document.getElementById('drawer-number').textContent = request.number;
      document.getElementById('drawer-status-badge').innerHTML = app().statusBadge(request.status);
      document.getElementById('drawer-priority-badge').innerHTML = request.priority === 'urgent' ? app().priorityBadge('urgent') : '';
      document.getElementById('drawer-client').textContent =
        `${request.company_name || 'Физическое лицо'}${request.bin ? ' · БИН ' + request.bin : ''}`;

      const details = [
        ['Контактное лицо', request.contact_person],
        ['Телефон', request.phone],
        ['E-mail', request.email || '—'],
        ['Город', request.city],
        ['Адрес объекта', request.address || '—'],
        ['Объект', request.object_name || '—'],
        ['Система', request.system_code],
        ['Тип обращения', app().requestTypeLabel(request.request_type)],
        ['Желаемая дата', app().formatDate(request.desired_date)],
        ['Создана', app().formatDate(request.created_at, true)],
        ['Закрыта', request.closed_at ? app().formatDate(request.closed_at, true) : '—'],
        ['Инженер', request.engineer_name || 'не назначен']
      ];

      document.getElementById('drawer-details').innerHTML = details.map(([label, value]) => `
        <div>
          <dt class="text-[11px] uppercase tracking-[0.06em] text-slate-400">${esc(label)}</dt>
          <dd class="mt-0.5 font-medium text-slate-800">${esc(value == null ? '—' : value)}</dd>
        </div>`).join('');

      document.getElementById('drawer-description').textContent = request.description;

      document.getElementById('drawer-attachment').innerHTML = request.attachment_path
        ? `<a href="${esc(request.attachment_path)}" target="_blank" rel="noopener" class="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[12.5px] font-semibold text-accent hover:bg-blue-100">
             <i data-lucide="paperclip" class="w-4 h-4"></i>Вложение к заявке
           </a>`
        : '';

      document.getElementById('drawer-status-select').value = request.status;
      document.getElementById('drawer-cost').value = request.estimated_cost_kzt || 0;
      document.getElementById('drawer-comment').value = request.dispatcher_comment || '';
      fillEngineerSelect(request.assigned_engineer_id);

      document.getElementById('drawer-history').innerHTML = (data.history || []).map((event) => `
        <li class="timeline-item">
          <div class="flex flex-wrap items-center gap-2">
            ${event.new_status ? app().statusBadge(event.new_status) : '<span class="badge badge-neutral">Создание</span>'}
            <span class="text-[11px] text-slate-400">${app().formatDate(event.created_at, true)}</span>
            <span class="text-[11px] text-slate-500">${esc(event.user_name || 'клиент')}</span>
          </div>
          ${event.comment ? `<p class="mt-1 text-[12.5px] leading-relaxed text-slate-600">${esc(event.comment)}</p>` : ''}
        </li>`).join('');

      document.getElementById('drawer-inspections').innerHTML = (data.inspections && data.inspections.length)
        ? `<h4 class="text-[11.5px] font-bold uppercase tracking-[0.08em] text-slate-400">Протоколы осмотра</h4>
           <ul class="mt-2 space-y-2">
             ${data.inspections.map((log) => `
               <li class="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[12.5px]">
                 <div class="font-mono font-semibold text-slate-800">${esc(log.protocol_number)}</div>
                 <div class="mt-1 text-slate-600">${esc(log.object_name)} · ${esc(log.city)}</div>
                 <div class="mt-1 text-slate-500">Выполнено ${log.completed_items} из ${log.total_items} пунктов · ${app().formatDate(log.created_at, true)}</div>
               </li>`).join('')}
           </ul>`
        : '';

      const layer = document.getElementById('request-drawer');
      layer.classList.add('is-open');
      layer.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      app().lucideRefresh();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  function closeRequestDrawer() {
    const layer = document.getElementById('request-drawer');
    if (!layer) return;
    layer.classList.remove('is-open');
    layer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.currentRequestId = null;
  }

  async function saveRequest(event) {
    event.preventDefault();
    const id = state.currentRequestId;
    if (!id) return;

    const payload = {
      status: document.getElementById('drawer-status-select').value,
      assigned_engineer_id: document.getElementById('drawer-engineer').value || null,
      estimated_cost_kzt: document.getElementById('drawer-cost').value || 0,
      dispatcher_comment: document.getElementById('drawer-comment').value
    };

    try {
      const result = await app().API.patch(`/api/admin/requests/${id}`, payload);
      app().toast(`Заявка ${result.request.number} обновлена`, 'success');
      closeRequestDrawer();
      await loadRequests();
      await loadDashboard();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  /* --------------------------- Регламенты ТО ----------------------------- */
  async function loadRegulations() {
    const params = new URLSearchParams();
    const system = document.getElementById('reg-admin-system').value;
    const periodicity = document.getElementById('reg-admin-periodicity').value;
    if (system !== 'all') params.set('system', system);
    if (periodicity !== 'all') params.set('periodicity', periodicity);

    try {
      state.regulations = await app().API.get(`/api/admin/regulations?${params.toString()}`);
      renderRegulations();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  function renderRegulations() {
    const tbody = document.getElementById('regulations-body');
    const counter = document.getElementById('regulations-count');
    if (!tbody) return;

    if (counter) counter.textContent = `Всего пунктов: ${state.regulations.length}`;

    if (!state.regulations.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-10 text-center text-[13px] text-slate-400">Пункты регламента не найдены</td></tr>';
      return;
    }

    tbody.innerHTML = state.regulations.map((row) => `
      <tr data-reg-id="${row.id}">
        <td class="whitespace-nowrap font-mono text-[12.5px] font-semibold text-accent">${esc(row.code)}</td>
        <td><span class="badge badge-system">${esc(row.system_code)}</span></td>
        <td class="min-w-[240px]">
          <div class="font-medium text-slate-800">${esc(row.title_ru)}</div>
          ${row.title_kz ? `<div class="text-[11px] text-slate-400">${esc(row.title_kz)}</div>` : ''}
        </td>
        <td class="whitespace-nowrap text-[12px] text-slate-600">${esc(row.periodicity_label)}</td>
        <td class="min-w-[220px] text-[12px] text-slate-600">${esc(row.normative_value || '—')}</td>
        <td class="text-[12px] text-slate-500">${esc(row.standard_ref || '—')}</td>
        <td class="text-center text-[12.5px]">${row.duration_min}</td>
        <td>
          <label class="inline-flex cursor-pointer items-center gap-2">
            <input type="checkbox" class="h-4 w-4 rounded border-slate-300 text-emerald-600" data-reg-active="${row.id}" ${row.is_active ? 'checked' : ''}>
            <span class="text-[11.5px] font-semibold ${row.is_active ? 'text-emerald-700' : 'text-slate-400'}">${row.is_active ? 'вкл' : 'выкл'}</span>
          </label>
        </td>
        <td class="whitespace-nowrap text-right">
          <button type="button" class="btn btn-ghost btn-sm" data-reg-edit="${row.id}" title="Редактировать">
            <i data-lucide="pencil" class="w-4 h-4"></i>
          </button>
          <button type="button" class="btn btn-ghost btn-sm text-red-600" data-reg-delete="${row.id}" title="Удалить">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </td>
      </tr>`).join('');

    tbody.querySelectorAll('[data-reg-active]').forEach((checkbox) => {
      checkbox.addEventListener('change', async () => {
        const id = Number(checkbox.getAttribute('data-reg-active'));
        try {
          await app().API.patch(`/api/admin/regulations/${id}`, { is_active: checkbox.checked });
          app().toast('Активность пункта регламента обновлена', 'success');
          await loadRegulations();
        } catch (error) {
          app().toast(error.message, 'error');
          checkbox.checked = !checkbox.checked;
        }
      });
    });

    tbody.querySelectorAll('[data-reg-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const id = Number(button.getAttribute('data-reg-edit'));
        const regulation = state.regulations.find((item) => item.id === id);
        if (regulation) openRegulationModal(regulation);
      });
    });

    tbody.querySelectorAll('[data-reg-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = Number(button.getAttribute('data-reg-delete'));
        const regulation = state.regulations.find((item) => item.id === id);
        if (!regulation) return;
        if (!global.confirm(`Удалить пункт ${regulation.code} из регламента ТО?`)) return;

        try {
          await app().API.del(`/api/admin/regulations/${id}`);
          app().toast(`Пункт ${regulation.code} удалён`, 'success');
          await loadRegulations();
        } catch (error) {
          app().toast(error.message, 'error');
        }
      });
    });

    app().lucideRefresh();
  }

  function openRegulationModal(regulation) {
    const isEdit = Boolean(regulation);
    const codeInput = document.getElementById('regulation-code');

    document.getElementById('regulation-modal-title').textContent =
      isEdit ? `Редактирование пункта ${regulation.code}` : 'Новый пункт регламента ТО';

    document.getElementById('regulation-id').value = isEdit ? regulation.id : '';
    codeInput.value = isEdit ? regulation.code : '';
    codeInput.disabled = isEdit;
    document.getElementById('regulation-system').value = isEdit ? regulation.system_code : 'СВН';
    document.getElementById('regulation-periodicity').value = isEdit ? regulation.periodicity_code : 'TO2';
    document.getElementById('regulation-duration').value = isEdit ? regulation.duration_min : 30;
    document.getElementById('regulation-title').value = isEdit ? regulation.title_ru : '';
    document.getElementById('regulation-normative').value = isEdit ? (regulation.normative_value || '') : '';
    document.getElementById('regulation-tooling').value = isEdit ? (regulation.tooling || '') : '';
    document.getElementById('regulation-standard').value = isEdit ? (regulation.standard_ref || '') : '';
    document.getElementById('regulation-active').checked = isEdit ? Boolean(regulation.is_active) : true;

    app().openModal('regulation-modal');
  }

  async function saveRegulation(event) {
    event.preventDefault();
    const id = document.getElementById('regulation-id').value;

    const payload = {
      code: document.getElementById('regulation-code').value.trim().toUpperCase(),
      system_code: document.getElementById('regulation-system').value,
      periodicity_code: document.getElementById('regulation-periodicity').value,
      duration_min: Number(document.getElementById('regulation-duration').value) || 30,
      title_ru: document.getElementById('regulation-title').value.trim(),
      normative_value: document.getElementById('regulation-normative').value.trim(),
      tooling: document.getElementById('regulation-tooling').value.trim(),
      standard_ref: document.getElementById('regulation-standard').value.trim(),
      is_active: document.getElementById('regulation-active').checked
    };

    if (payload.title_ru.length < 5) {
      app().toast('Укажите наименование проверки (не менее 5 символов)', 'warning');
      return;
    }

    try {
      if (id) {
        await app().API.patch(`/api/admin/regulations/${id}`, payload);
        app().toast(`Пункт ${payload.code} обновлён`, 'success');
      } else {
        await app().API.post('/api/admin/regulations', payload);
        app().toast(`Пункт ${payload.code} добавлен в регламент`, 'success');
      }
      app().closeModal('regulation-modal');
      await loadRegulations();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  /* ------------------------------ Отчёты --------------------------------- */
  function initReportDates() {
    const from = document.getElementById('report-from');
    const to = document.getElementById('report-to');
    if (!from.value) {
      const now = new Date();
      from.value = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
    }
    if (!to.value) to.value = new Date().toISOString().slice(0, 10);
  }

  function reportParams() {
    initReportDates();
    const params = new URLSearchParams({
      from: document.getElementById('report-from').value,
      to: document.getElementById('report-to').value
    });
    const status = document.getElementById('report-status').value;
    const system = document.getElementById('report-system').value;
    if (status !== 'all') params.set('status', status);
    if (system !== 'all') params.set('system', system);
    return params;
  }

  async function loadReport() {
    try {
      const data = await app().API.get(`/api/admin/reports?${reportParams().toString()}`);
      state.report = data;
      renderReport(data);
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  function renderReport(data) {
    const summary = data.summary;

    document.getElementById('report-total').textContent = summary.total;
    document.getElementById('report-done').textContent = summary.done;
    document.getElementById('report-done-kzt').textContent = app().formatKzt(summary.done_kzt);
    document.getElementById('report-total-kzt').textContent = app().formatKzt(summary.total_kzt);
    document.getElementById('report-period').textContent = `${app().formatDate(data.from)} — ${app().formatDate(data.to)}`;

    const tbody = document.getElementById('report-body');
    if (!data.rows.length) {
      tbody.innerHTML = '<tr><td colspan="10" class="py-10 text-center text-[13px] text-slate-400">Заявок за выбранный период нет</td></tr>';
      return;
    }

    tbody.innerHTML = data.rows.map((row) => `
      <tr>
        <td class="whitespace-nowrap font-mono text-[12.5px] font-semibold text-accent">${esc(row.number)}</td>
        <td class="whitespace-nowrap text-[12px] text-slate-500">${app().formatDate(row.created_at, true)}</td>
        <td class="whitespace-nowrap text-[12px] text-slate-500">${row.closed_at ? app().formatDate(row.closed_at, true) : '—'}</td>
        <td class="min-w-[180px]">${esc(row.company_name || 'Физическое лицо')}</td>
        <td class="font-mono text-[11.5px] text-slate-500">${esc(row.bin || '—')}</td>
        <td class="whitespace-nowrap">${esc(row.city)}</td>
        <td><span class="badge badge-system">${esc(row.system_code)}</span></td>
        <td>${app().statusBadge(row.status)}</td>
        <td class="text-[12.5px] text-slate-600">${esc(row.engineer_name || '—')}</td>
        <td class="whitespace-nowrap text-right font-semibold">${app().formatKzt(row.estimated_cost_kzt)}</td>
      </tr>`).join('');

    app().lucideRefresh();
  }

  function exportReportCsv() {
    global.location.href = `/api/admin/reports/export.csv?${reportParams().toString()}`;
    app().toast('Формирование CSV-файла для Excel...', 'info');
  }

  /** Печать акта выполненных работ с реквизитами РК. */
  async function printReportAct() {
    if (!state.report) await loadReport();
    if (!state.report) return;

    if (!state.settings.company_name) {
      try {
        const data = await app().API.get('/api/admin/settings');
        state.settings = data.settings || {};
      } catch (_) { state.settings = {}; }
    }

    const s = state.settings;
    const doneRows = state.report.rows.filter((row) => row.status === 'done');
    const total = doneRows.reduce((sum, row) => sum + (row.estimated_cost_kzt || 0), 0);

    const rows = doneRows.map((row, index) => `
      <tr>
        <td style="border:1px solid #000; padding:4px 6px; text-align:center;">${index + 1}</td>
        <td style="border:1px solid #000; padding:4px 6px; white-space:nowrap;">${esc(row.number)}</td>
        <td style="border:1px solid #000; padding:4px 6px; white-space:nowrap;">${app().formatDate(row.closed_at || row.created_at)}</td>
        <td style="border:1px solid #000; padding:4px 6px;">${esc(row.company_name || 'Физическое лицо')}${row.bin ? '<br>БИН ' + esc(row.bin) : ''}</td>
        <td style="border:1px solid #000; padding:4px 6px;">${esc(row.object_name || '—')}, г. ${esc(row.city)}</td>
        <td style="border:1px solid #000; padding:4px 6px;">${esc(row.system_code)}</td>
        <td style="border:1px solid #000; padding:4px 6px; text-align:right; white-space:nowrap;">${app().formatKzt(row.estimated_cost_kzt)}</td>
      </tr>`).join('');

    const html = `
      <div style="font-family:'Times New Roman', Georgia, serif; color:#000;">
        <div style="display:flex; justify-content:space-between; gap:24px; border-bottom:2px solid #000; padding-bottom:8px;">
          <div style="font-size:9.5pt; line-height:1.5;">
            <div style="font-size:12.5pt; font-weight:bold;">${esc(s.company_name || 'ТОО «Init-service»')}</div>
            <div>БИН ${esc(s.company_bin || '—')} · ИИК ${esc(s.company_iik || '—')} · БИК ${esc(s.company_bik || '—')}</div>
            <div>${esc(s.company_bank || '')}</div>
            <div>${esc(s.company_address || '')}</div>
            <div>Тел.: ${esc(s.company_phone || '')} · ${esc(s.company_email || '')}</div>
          </div>
          <div style="font-size:9.5pt; text-align:right; white-space:nowrap;">
            <div>Акт сформирован: ${new Date().toLocaleDateString('ru-RU')}</div>
            <div>Период: ${app().formatDate(state.report.from)} — ${app().formatDate(state.report.to)}</div>
          </div>
        </div>

        <h1 style="text-align:center; font-size:13.5pt; margin:16px 0 4px;">АКТ ВЫПОЛНЕННЫХ РАБОТ</h1>
        <div style="text-align:center; font-size:9.5pt; margin-bottom:14px;">
          по техническому обслуживанию систем безопасности и IT-инфраструктуры
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:9pt;">
          <thead>
            <tr style="background:#EFEFEF;">
              <th style="border:1px solid #000; padding:4px 6px; width:28px;">№</th>
              <th style="border:1px solid #000; padding:4px 6px;">Заявка</th>
              <th style="border:1px solid #000; padding:4px 6px;">Дата</th>
              <th style="border:1px solid #000; padding:4px 6px; text-align:left;">Заказчик</th>
              <th style="border:1px solid #000; padding:4px 6px; text-align:left;">Объект</th>
              <th style="border:1px solid #000; padding:4px 6px;">Система</th>
              <th style="border:1px solid #000; padding:4px 6px; text-align:right;">Стоимость, KZT</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="7" style="border:1px solid #000; padding:10px; text-align:center;">Выполненных работ за период не зарегистрировано</td></tr>'}</tbody>
        </table>

        <div style="margin-top:12px; font-size:11pt; text-align:right;">
          <b>Итого выполнено работ на сумму: ${app().formatKzt(total)}</b>
        </div>
        <div style="margin-top:6px; font-size:9.5pt;">
          Всего заявок в периоде: ${state.report.summary.total}, из них выполнено: ${doneRows.length}.
          ${s.vat_status ? esc(s.vat_status) + '.' : ''}
        </div>

        <div style="display:flex; justify-content:space-between; gap:40px; margin-top:34px; font-size:10pt;">
          <div style="flex:1;">
            <div>Исполнитель: ${esc(s.company_name || 'ТОО «Init-service»')}</div>
            <div style="border-bottom:1px solid #000; height:26px; margin-top:16px;"></div>
            <div style="font-size:8.5pt; margin-top:2px;">${esc(s.company_director || '')}, ${esc(s.company_director_position || 'Директор')}</div>
          </div>
          <div style="flex:1;">
            <div>Заказчик</div>
            <div style="border-bottom:1px solid #000; height:26px; margin-top:16px;"></div>
            <div style="font-size:8.5pt; margin-top:2px;">подпись / ФИО</div>
          </div>
        </div>

        <div style="margin-top:20px; font-size:8.5pt; color:#444;">
          Работы выполнены в соответствии с регламентами технического обслуживания Init-service
          и требованиями СН РК / СТ РК, Правил пожарной безопасности Республики Казахстан.
        </div>
      </div>`;

    app().printHtml(html);
  }

  /* ------------------------------ Настройки ------------------------------- */
  const SETTINGS_GROUPS = {
    company: [
      { key: 'company_name', label: 'Наименование ТОО' },
      { key: 'company_name_kz', label: 'Наименование (KZ)' },
      { key: 'company_bin', label: 'БИН (12 цифр)', mono: true },
      { key: 'company_iik', label: 'ИИК', mono: true },
      { key: 'company_bik', label: 'БИК', mono: true },
      { key: 'company_bank', label: 'Банк' },
      { key: 'company_address', label: 'Юридический адрес', span: 2 },
      { key: 'company_phone', label: 'Телефон офиса', mono: true },
      { key: 'dispatcher_phone', label: 'Телефон диспетчерской', mono: true },
      { key: 'company_email', label: 'E-mail диспетчерской' },
      { key: 'company_email_sales', label: 'E-mail отдела продаж' },
      { key: 'company_director', label: 'Директор (для актов)' },
      { key: 'company_director_position', label: 'Должность' },
      { key: 'vat_status', label: 'Статус по НДС', span: 2 }
    ],
    sla: [
      { key: 'sla_urgent_hours', label: 'SLA срочных заявок, ч', type: 'number' },
      { key: 'sla_normal_hours', label: 'SLA плановых заявок, ч', type: 'number' },
      { key: 'objects_under_service', label: 'Объектов на обслуживании', type: 'number' },
      { key: 'founded_year', label: 'Год основания', type: 'number' },
      { key: 'archive_min_days', label: 'Глубина архива СВН, суток', type: 'number' },
      { key: 'working_hours', label: 'Режим работы', span: 2 },
      { key: 'service_cities', label: 'Города обслуживания', span: 2 }
    ]
  };

  function renderSettingsFields() {
    const render = (fields, containerId) => {
      const container = document.getElementById(containerId);
      if (!container) return;

      container.innerHTML = fields.map((field) => {
        const value = state.settings[field.key] == null ? '' : state.settings[field.key];
        return `
          <div class="${field.span === 2 ? 'sm:col-span-2' : ''}">
            <label class="field-label" for="setting-${field.key}">${esc(field.label)}</label>
            <input id="setting-${field.key}" data-setting="${field.key}"
                   type="${field.type === 'number' ? 'number' : 'text'}"
                   class="input-field ${field.mono ? 'font-mono' : ''}"
                   value="${esc(value)}">
          </div>`;
      }).join('');
    };

    render(SETTINGS_GROUPS.company, 'settings-fields-company');
    render(SETTINGS_GROUPS.sla, 'settings-fields-sla');
  }

  async function loadSettings() {
    try {
      const data = await app().API.get('/api/admin/settings');
      state.settings = data.settings || {};
      renderSettingsFields();
      await loadEngineers();
      app().lucideRefresh();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    const payload = {};
    document.querySelectorAll('[data-setting]').forEach((input) => {
      payload[input.getAttribute('data-setting')] = input.value.trim();
    });

    try {
      await app().API.put('/api/admin/settings', payload);
      state.settings = { ...state.settings, ...payload };
      app().toast('Настройки портала сохранены', 'success');
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  /* ------------------------------- Инженеры ------------------------------- */
  async function loadEngineers() {
    try {
      state.engineers = await app().API.get('/api/admin/engineers');
      renderEngineers();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  function renderEngineers() {
    const tbody = document.getElementById('engineers-body');
    if (!tbody) return;

    if (!state.engineers.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="py-8 text-center text-[13px] text-slate-400">Инженеры не добавлены</td></tr>';
      return;
    }

    tbody.innerHTML = state.engineers.map((engineer) => `
      <tr>
        <td class="font-medium text-slate-800">${esc(engineer.full_name)}</td>
        <td class="font-mono text-[12px] text-slate-500">${esc(engineer.login)}</td>
        <td class="whitespace-nowrap text-[12.5px]">${esc(engineer.phone || '—')}</td>
        <td class="text-[12.5px] text-slate-600">${esc(engineer.specialization || '—')}</td>
        <td>
          <span class="badge ${engineer.is_active ? 'badge-done' : 'badge-cancelled'}">
            <span class="badge-dot"></span>${engineer.is_active ? 'активен' : 'отключён'}
          </span>
        </td>
        <td class="text-right">
          <button type="button" class="btn btn-outline btn-sm" data-engineer-toggle="${engineer.id}" data-active="${engineer.is_active ? 1 : 0}">
            ${engineer.is_active ? 'Отключить' : 'Активировать'}
          </button>
        </td>
      </tr>`).join('');

    tbody.querySelectorAll('[data-engineer-toggle]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = Number(button.getAttribute('data-engineer-toggle'));
        const isActive = button.getAttribute('data-active') !== '1';
        try {
          await app().API.patch(`/api/admin/engineers/${id}`, { is_active: isActive });
          app().toast('Статус инженера обновлён', 'success');
          await loadEngineers();
        } catch (error) {
          app().toast(error.message, 'error');
        }
      });
    });

    app().lucideRefresh();
  }

  async function addEngineer(event) {
    event.preventDefault();
    const payload = {
      full_name: document.getElementById('engineer-full-name').value.trim(),
      login: document.getElementById('engineer-login').value.trim(),
      phone: document.getElementById('engineer-phone').value.trim(),
      specialization: document.getElementById('engineer-specialization').value.trim()
    };

    if (payload.full_name.length < 5) {
      app().toast('Укажите ФИО инженера', 'warning');
      return;
    }

    try {
      const result = await app().API.post('/api/admin/engineers', payload);
      app().toast(`Инженер ${result.full_name} добавлен (пароль по умолчанию engineer123)`, 'success');
      document.getElementById('engineer-form').reset();
      document.getElementById('engineer-form').classList.add('hidden');
      await loadEngineers();
    } catch (error) {
      app().toast(error.message, 'error');
    }
  }

  /* ---------------------------- Инициализация ---------------------------- */
  async function checkAuth() {
    try {
      const me = await app().API.get('/api/auth/me');
      if (!me.authenticated) {
        global.location.replace('/login');
        return false;
      }

      state.user = me.user;
      document.getElementById('sidebar-user-name').textContent = me.user.fullName;
      document.getElementById('sidebar-user-role').textContent =
        me.user.role === 'admin' ? 'Администратор портала' : 'Диспетчер службы ТО';
      document.getElementById('header-role').textContent = me.user.role;

      const initials = me.user.fullName.split(' ').slice(0, 2).map((part) => part.charAt(0)).join('');
      document.getElementById('user-initials').textContent = initials || 'IS';
      return true;
    } catch (error) {
      global.location.replace('/login');
      return false;
    }
  }

  async function logout() {
    try { await app().API.post('/api/auth/logout', {}); } catch (_) { /* уже вышли */ }
    global.location.replace('/login');
  }

  /** При истечении сессии возвращаем пользователя на страницу входа. */
  function patchUnauthorizedRedirect() {
    const original = app().API.request;
    app().API.request = async (url, options) => {
      try {
        return await original(url, options);
      } catch (error) {
        if (error.status === 401 && String(url).indexOf('/auth/') === -1) {
          global.location.replace('/login');
        }
        throw error;
      }
    };
  }

  document.addEventListener('DOMContentLoaded', async () => {
    if (initialized) return;
    initialized = true;

    patchUnauthorizedRedirect();
    if (!(await checkAuth())) return;

    const loading = document.getElementById('admin-loading');
    if (loading) loading.style.display = 'none';

    document.querySelectorAll('[data-view]').forEach((button) => {
      button.addEventListener('click', () => switchView(button.getAttribute('data-view')));
    });
    document.querySelectorAll('[data-goto]').forEach((button) => {
      button.addEventListener('click', () => switchView(button.getAttribute('data-goto')));
    });

    ['logout-button', 'logout-button-mobile'].forEach((id) => {
      document.getElementById(id)?.addEventListener('click', logout);
    });

    document.getElementById('refresh-button')?.addEventListener('click', () => switchView(state.view));

    // Фильтры заявок
    ['filter-status', 'filter-system', 'filter-priority', 'filter-city'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', loadRequests);
    });
    document.getElementById('filter-search')?.addEventListener('input', app().debounce(loadRequests, 350));
    document.getElementById('filter-reset')?.addEventListener('click', () => {
      document.getElementById('filter-search').value = '';
      ['filter-status', 'filter-system', 'filter-priority', 'filter-city'].forEach((id) => {
        document.getElementById(id).value = 'all';
      });
      loadRequests();
    });

    // Карточка заявки (drawer)
    document.getElementById('drawer-close')?.addEventListener('click', closeRequestDrawer);
    document.getElementById('request-drawer')?.addEventListener('click', (event) => {
      if (event.target && event.target.id === 'request-drawer') closeRequestDrawer();
    });
    document.getElementById('drawer-form')?.addEventListener('submit', saveRequest);

    // Редактор регламентов
    document.getElementById('reg-admin-system')?.addEventListener('change', loadRegulations);
    document.getElementById('reg-admin-periodicity')?.addEventListener('change', loadRegulations);
    document.getElementById('regulation-add')?.addEventListener('click', () => openRegulationModal(null));
    document.getElementById('regulation-form')?.addEventListener('submit', saveRegulation);

    // Отчёты
    document.getElementById('report-build')?.addEventListener('click', loadReport);
    document.getElementById('report-csv')?.addEventListener('click', exportReportCsv);
    document.getElementById('report-print')?.addEventListener('click', printReportAct);

    // Настройки и инженеры
    document.getElementById('settings-form')?.addEventListener('submit', saveSettings);
    document.getElementById('engineer-add-toggle')?.addEventListener('click', () => {
      document.getElementById('engineer-form').classList.toggle('hidden');
    });
    document.getElementById('engineer-form')?.addEventListener('submit', addEngineer);
    app().attachPhoneMask(document.getElementById('engineer-phone'));

    await loadEngineers();
    await switchView('dashboard');
  });
})(window);