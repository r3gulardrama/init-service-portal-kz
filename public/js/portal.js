/* =============================================================================
   Init-service Portal — логика публичной витрины:
   счётчики hero, карточки услуг, кейсы с живой фильтрацией (AJAX),
   мобильное меню, подстановка направления в форму заявки.
   ========================================================================== */
(function (global) {
  'use strict';

  const state = {
    services: [],
    cases: [],
    settings: {},
    stats: {},
    caseSystem: 'all',
    caseIndustry: 'all'
  };

  const ICONS = { 'СВН': 'video', 'ЛВС': 'network', 'СКУД': 'fingerprint', 'ОПС': 'flame', 'IT': 'server' };

  function app() { return global.App; }

  /* ------------------------------ Настройки ------------------------------- */
  async function loadSettings() {
    try {
      const [settings, stats] = await Promise.all([
        app().API.get('/api/public/settings'),
        app().API.get('/api/public/stats')
      ]);
      state.settings = settings;
      state.stats = stats;
      applySettings();
    } catch (error) {
      console.warn('[portal] настройки не загружены:', error.message);
    }
  }

  function setText(id, value) {
    const node = document.getElementById(id);
    if (node && value != null) node.textContent = value;
  }

  function applySettings() {
    const s = state.settings;

    setText('hero-bin', s.company_bin);
    setText('hero-phone', s.company_phone);
    setText('hero-hours', s.working_hours);
    setText('footer-bin', s.company_bin);
    setText('footer-iik', s.company_iik);
    setText('footer-bik', s.company_bik);
    setText('footer-address', s.company_address);
    setText('side-bin', s.company_bin);
    setText('side-iik', s.company_iik);
    setText('side-bik', s.company_bik);
    setText('side-email', s.company_email);

    const dispatcherPhone = document.getElementById('footer-phone');
    if (dispatcherPhone) {
      dispatcherPhone.textContent = s.dispatcher_phone || s.company_phone;
      dispatcherPhone.setAttribute('href', `tel:${String(s.dispatcher_phone || '').replace(/[^\d+]/g, '')}`);
    }
    const officePhone = document.getElementById('footer-office-phone');
    if (officePhone) {
      officePhone.textContent = s.company_phone;
      officePhone.setAttribute('href', `tel:${String(s.company_phone || '').replace(/[^\d+]/g, '')}`);
    }

    const email = document.getElementById('footer-email');
    if (email) {
      email.textContent = s.company_email;
      email.setAttribute('href', `mailto:${s.company_email}`);
    }

    setText('sla-urgent-text', `${s.sla_urgent_hours} часа`);
    setText('sla-normal-text', `${s.sla_normal_hours} часов`);

    const year = document.getElementById('footer-year');
    if (year) year.textContent = new Date().getFullYear();

    animateNumber('stat-objects', Number(s.objects_under_service) || 120);
    animateNumber('stat-response', Number(s.sla_urgent_hours) || 2);
    animateNumber('stat-founding', Number(s.founded_year) || 2018, { plain: true });

    const citySelect = document.getElementById('checklist-city');
    if (citySelect && state.stats.cities && !citySelect.options.length) {
      citySelect.innerHTML = state.stats.cities
        .map((city) => `<option>${app().escapeHtml(city)}</option>`)
        .join('');
      citySelect.value = 'Астана';
    }
  }

  /** Анимация числового счётчика. */
  function animateNumber(id, target, options = {}) {
    const node = document.getElementById(id);
    if (!node) return;

    if (options.plain) { node.textContent = target; return; }

    const duration = 900;
    const start = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      node.textContent = Math.round(target * eased);
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ------------------------------- Услуги --------------------------------- */
  async function loadServices() {
    const skeleton = document.getElementById('services-skeleton');
    const grid = document.getElementById('services-grid');
    if (!grid) return;

    try {
      state.services = await app().API.get('/api/services');
    } catch (error) {
      app().toast('Не удалось загрузить направления услуг', 'error');
      return;
    }

    if (skeleton) skeleton.remove();
    renderServices();
  }

  function serviceName(service) {
    return global.I18n && global.I18n.lang === 'kz' && service.name_kz ? service.name_kz : service.name_ru;
  }

  function serviceDesc(service) {
    return global.I18n && global.I18n.lang === 'kz' && service.short_desc_kz
      ? service.short_desc_kz
      : service.short_desc_ru;
  }

  function renderServices() {
    const grid = document.getElementById('services-grid');
    if (!grid) return;

    grid.innerHTML = state.services.map((service) => {
      const icon = service.icon || ICONS[service.code] || 'shield';
      return `
        <article class="card card-hover flex flex-col p-5">
          <div class="flex items-start justify-between gap-3">
            <span class="icon-tile"><i data-lucide="${icon}" class="w-5 h-5"></i></span>
            <span class="badge badge-system font-mono">${app().escapeHtml(service.code)}</span>
          </div>
          <h3 class="mt-4 text-[16px] font-bold leading-snug text-slate-900">${app().escapeHtml(serviceName(service))}</h3>
          <p class="mt-2 flex-1 text-[13.5px] leading-relaxed text-slate-600">${app().escapeHtml(serviceDesc(service))}</p>
          <div class="mt-4 flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
            <div>
              <div class="text-[10.5px] uppercase tracking-[0.1em] text-slate-400">${app().escapeHtml(global.I18n ? global.I18n.t('services.price') : 'Базовый тариф')}</div>
              <div class="text-[15px] font-extrabold text-slate-900">от ${app().formatKzt(service.base_price_kzt)}</div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" data-service-open="${service.id}">
              ${app().escapeHtml(global.I18n ? global.I18n.t('services.more') : 'Подробнее')}
              <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </article>`;
    }).join('');

    grid.querySelectorAll('[data-service-open]').forEach((button) => {
      button.addEventListener('click', () => openServiceModal(Number(button.getAttribute('data-service-open'))));
    });

    app().lucideRefresh();
  }

  function openServiceModal(id) {
    const service = state.services.find((item) => item.id === id);
    if (!service) return;

    document.getElementById('service-modal-code').textContent = service.code;
    document.getElementById('service-modal-title').textContent = serviceName(service);
    document.getElementById('service-modal-desc').textContent = serviceDesc(service);
    document.getElementById('service-modal-price').textContent = `от ${app().formatKzt(service.base_price_kzt)}`;
    document.getElementById('service-modal-unit').textContent = service.unit_ru || 'объект/мес';

    document.getElementById('service-modal-icon').innerHTML =
      `<i data-lucide="${service.icon || ICONS[service.code] || 'shield'}" class="w-5 h-5"></i>`;

    document.getElementById('service-modal-scope').innerHTML = (service.scope || [])
      .map((item) => `<li class="flex items-start gap-2"><i data-lucide="check" class="mt-0.5 w-3.5 h-3.5 shrink-0 text-emerald-600"></i><span>${app().escapeHtml(item)}</span></li>`)
      .join('');

    document.getElementById('service-modal-order').onclick = () => {
      app().closeModal('service-modal');
      prefillRequest(service.code);
    };

    app().openModal('service-modal');
  }

  /** Подставляет направление в форму заявки и прокручивает к ней. */
  function prefillRequest(systemCode) {
    const select = document.getElementById('system_code');
    if (!select) return;

    const option = Array.from(select.options).find((item) => item.value === systemCode);
    if (option) select.value = systemCode;

    document.getElementById('request').scrollIntoView({ behavior: 'smooth', block: 'start' });
    app().toast(`Направление «${systemCode}» подставлено в форму заявки`, 'info');
    setTimeout(() => document.getElementById('contact_person')?.focus(), 500);
  }

  global.prefillRequest = prefillRequest;

  /* -------------------------------- Кейсы -------------------------------- */
  async function loadCases() {
    try {
      state.cases = await app().API.get('/api/cases');
    } catch (error) {
      app().toast('Не удалось загрузить портфолио объектов', 'error');
      return;
    }
    renderCaseFilters();
    renderCases();
  }

  function renderCaseFilters() {
    const systemFilters = document.getElementById('cases-system-filters');
    const industryFilters = document.getElementById('cases-industry-filters');
    if (!systemFilters || !industryFilters) return;

    const allLabel = global.I18n ? global.I18n.t('cases.all') : 'Все';
    const systems = Array.from(new Set(state.cases.map((item) => item.system_code)));

    const industries = [];
    const seen = new Set();
    state.cases.forEach((item) => {
      if (seen.has(item.industry_code)) return;
      seen.add(item.industry_code);
      industries.push({ code: item.industry_code, label: item.industry_label });
    });

    systemFilters.innerHTML = [{ code: 'all', label: allLabel }]
      .concat(systems.map((code) => ({ code, label: code })))
      .map((item) => `<button type="button" class="chip ${state.caseSystem === item.code ? 'chip-active' : ''}" data-case-system="${app().escapeHtml(item.code)}">${app().escapeHtml(item.label)}</button>`)
      .join('');

    industryFilters.innerHTML = [{ code: 'all', label: allLabel }]
      .concat(industries)
      .map((item) => `<button type="button" class="chip ${state.caseIndustry === item.code ? 'chip-active' : ''}" data-case-industry="${app().escapeHtml(item.code)}">${app().escapeHtml(item.label)}</button>`)
      .join('');

    systemFilters.querySelectorAll('[data-case-system]').forEach((button) => {
      button.addEventListener('click', () => {
        state.caseSystem = button.getAttribute('data-case-system');
        renderCaseFilters();
        renderCases();
      });
    });

    industryFilters.querySelectorAll('[data-case-industry]').forEach((button) => {
      button.addEventListener('click', () => {
        state.caseIndustry = button.getAttribute('data-case-industry');
        renderCaseFilters();
        renderCases();
      });
    });
  }

  function renderCases() {
    const grid = document.getElementById('cases-grid');
    const empty = document.getElementById('cases-empty');
    if (!grid) return;

    const filtered = state.cases.filter((item) => {
      const bySystem = state.caseSystem === 'all' || item.system_code === state.caseSystem;
      const byIndustry = state.caseIndustry === 'all' || item.industry_code === state.caseIndustry;
      return bySystem && byIndustry;
    });

    if (!filtered.length) {
      grid.innerHTML = '';
      if (empty) empty.classList.remove('hidden');
      return;
    }
    if (empty) empty.classList.add('hidden');

    grid.innerHTML = filtered.map((item) => `
      <article class="card card-hover flex flex-col overflow-hidden">
        <div class="h-1.5 w-full bg-gradient-to-r from-blue-600 via-blue-500 to-sky-400"></div>
        <div class="flex flex-1 flex-col p-5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="badge badge-system">${app().escapeHtml(item.system_code)}</span>
            <span class="badge badge-neutral">${app().escapeHtml(item.industry_label)}</span>
            <span class="ml-auto text-[12px] font-semibold text-slate-400">${app().escapeHtml(String(item.year || ''))}</span>
          </div>
          <h3 class="mt-3 text-[15px] font-bold leading-snug text-slate-900">${app().escapeHtml(item.title_ru)}</h3>
          <p class="mt-2 text-[13px] leading-relaxed text-slate-600">${app().escapeHtml(item.summary_ru || '')}</p>
          <ul class="mt-3 space-y-1.5 text-[12.5px] text-slate-600">
            ${(item.scope || []).slice(0, 2).map((scope) => `<li class="flex items-start gap-2"><i data-lucide="chevron-right" class="mt-0.5 w-3.5 h-3.5 shrink-0 text-accent"></i><span>${app().escapeHtml(scope)}</span></li>`).join('')}
          </ul>
          ${item.result_ru ? `<p class="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-[12.5px] leading-relaxed text-emerald-800"><b>${app().escapeHtml(global.I18n ? global.I18n.t('cases.result') : 'Результат')}:</b> ${app().escapeHtml(item.result_ru)}</p>` : ''}
          <div class="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-[12px] text-slate-500">
            <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-400"></i>
            <span>г. ${app().escapeHtml(item.city)}</span>
          </div>
        </div>
      </article>`).join('');

    app().lucideRefresh();
  }

  /* ---------------------------- Инициализация ---------------------------- */
  let initialized = false;

  document.addEventListener('DOMContentLoaded', () => {
    if (initialized) return;
    initialized = true;

    const button = document.getElementById('mobile-menu-button');
    const menu = document.getElementById('mobile-menu');
    if (button && menu) {
      button.addEventListener('click', () => menu.classList.toggle('hidden'));
      menu.querySelectorAll('[data-mobile-link]').forEach((link) => {
        link.addEventListener('click', () => menu.classList.add('hidden'));
      });
    }

    loadSettings();
    loadServices();
    loadCases();

    document.addEventListener('language:changed', () => {
      if (state.services.length) renderServices();
      if (state.cases.length) {
        renderCaseFilters();
        renderCases();
      }
    });
  });
})(window);