/* =============================================================================
   Init-service Portal — форма заявки и отслеживание статуса:
   валидация БИН и телефона РК, отправка файла, модальное окно с номером заявки.
   ========================================================================== */
(function (global) {
  'use strict';

  function app() { return global.App; }

  const FIELD_ERRORS = {
    company_name: 'Укажите наименование организации',
    bin: 'БИН должен состоять из 12 цифр',
    contact_person: 'Укажите контактное лицо',
    phone: 'Телефон в формате +7 (7XX) XXX-XX-XX',
    email: 'Некорректный e-mail',
    city: 'Выберите город объекта',
    system_code: 'Выберите систему',
    request_type: 'Выберите тип обращения',
    description: 'Опишите задачу (не менее 10 символов)'
  };

  function clientType() {
    const checked = document.querySelector('input[name="client_type"]:checked');
    return checked ? checked.value : 'legal';
  }

  function toggleLegalFields() {
    const legalFields = document.getElementById('legal-fields');
    if (!legalFields) return;
    const isLegal = clientType() === 'legal';
    legalFields.classList.toggle('hidden', !isLegal);
    legalFields.querySelectorAll('input').forEach((input) => {
      input.required = isLegal;
      if (!isLegal) {
        input.value = '';
        input.classList.remove('is-invalid');
      }
    });
  }

  function clearError(name) {
    const box = document.getElementById(`error-${name}`);
    if (box) {
      box.textContent = '';
      box.classList.remove('is-visible');
    }
    const field = document.getElementById(name);
    if (field) field.classList.remove('is-invalid');
  }

  function showError(name, message) {
    const box = document.getElementById(`error-${name}`);
    if (box) {
      box.textContent = message;
      box.classList.add('is-visible');
    }
    const field = document.getElementById(name);
    if (field) field.classList.add('is-invalid');
  }

  /** Клиентская валидация формы перед отправкой. */
  function validateForm(form) {
    const errors = [];
    const isLegal = clientType() === 'legal';

    ['company_name', 'bin', 'contact_person', 'phone', 'email', 'city', 'system_code', 'request_type', 'description'].forEach(clearError);

    if (isLegal) {
      const company = form.querySelector('#company_name').value.trim();
      if (company.length < 2) { showError('company_name', FIELD_ERRORS.company_name); errors.push('company_name'); }

      const bin = form.querySelector('#bin').value.trim();
      if (!/^\d{12}$/.test(bin)) { showError('bin', FIELD_ERRORS.bin); errors.push('bin'); }
    }

    const contact = form.querySelector('#contact_person').value.trim();
    if (contact.length < 2) { showError('contact_person', FIELD_ERRORS.contact_person); errors.push('contact_person'); }

    const phone = form.querySelector('#phone').value.trim();
    if (!app().isValidPhone(phone)) { showError('phone', FIELD_ERRORS.phone); errors.push('phone'); }

    const email = form.querySelector('#email').value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showError('email', FIELD_ERRORS.email); errors.push('email'); }

    if (!form.querySelector('#city').value) { showError('city', FIELD_ERRORS.city); errors.push('city'); }
    if (!form.querySelector('#system_code').value) { showError('system_code', FIELD_ERRORS.system_code); errors.push('system_code'); }
    if (!form.querySelector('#request_type').value) { showError('request_type', FIELD_ERRORS.request_type); errors.push('request_type'); }
    if (form.querySelector('#description').value.trim().length < 10) {
      showError('description', FIELD_ERRORS.description);
      errors.push('description');
    }

    return errors;
  }

  /* ------------------------------- Отправка ------------------------------- */
  async function submitForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = document.getElementById('request-submit');
    const label = document.getElementById('request-submit-label');

    const errors = validateForm(form);
    if (errors.length) {
      app().toast('Проверьте заполнение полей формы', 'warning');
      document.getElementById(errors[0])?.focus();
      return;
    }

    const formData = new FormData(form);
    formData.set('client_type', clientType());
    formData.set('priority', document.getElementById('priority_urgent').checked ? 'urgent' : 'normal');

    if (clientType() === 'individual') {
      formData.delete('company_name');
      formData.delete('bin');
    }

    if (button) button.disabled = true;
    if (label) label.textContent = global.I18n ? global.I18n.t('request.sending') : 'Отправка...';

    try {
      const result = await app().API.postForm('/api/requests', formData);

      document.getElementById('success-number').textContent = result.number;
      app().openModal('success-modal');
      app().toast(`Заявка ${result.number} зарегистрирована`, 'success');

      form.reset();
      document.getElementById('priority_urgent').checked = false;
      toggleLegalFields();
      document.querySelector('input[name="client_type"][value="legal"]').checked = true;

      // Подставляем номер в блок отслеживания
      const trackInput = document.getElementById('track-input');
      if (trackInput) trackInput.value = result.number;
      const successTrack = document.getElementById('success-track');
      if (successTrack) successTrack.dataset.number = result.number;
    } catch (error) {
      app().toast(error.message || 'Не удалось отправить заявку', 'error');
      if (error.data && Array.isArray(error.data.errors) && error.data.errors.length) {
        app().toast(error.data.errors[0], 'error');
      }
    } finally {
      if (button) button.disabled = false;
      if (label) label.textContent = global.I18n ? global.I18n.t('request.submit') : 'Отправить заявку';
    }
  }

  /* --------------------------- Отслеживание ------------------------------- */
  const STATUS_PROGRESS = { new: 25, in_progress: 60, done: 100, cancelled: 0 };

  function renderTrackResult(data) {
    const container = document.getElementById('track-result');
    if (!container) return;

    const request = data.request;
    const percent = STATUS_PROGRESS[request.status] || 0;

    const history = (data.history || []).map((event) => `
      <li class="timeline-item">
        <div class="flex flex-wrap items-center gap-2">
          ${event.new_status ? app().statusBadge(event.new_status) : '<span class="badge badge-neutral">Создание</span>'}
          <span class="text-[11.5px] text-slate-400">${app().formatDate(event.created_at, true)}</span>
        </div>
        ${event.comment ? `<p class="mt-1.5 text-[12.5px] leading-relaxed text-slate-600">${app().escapeHtml(event.comment)}</p>` : ''}
      </li>`).join('');

    container.innerHTML = `
      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono text-[15px] font-bold text-slate-900">${app().escapeHtml(request.number)}</span>
              ${app().statusBadge(request.status)}
              ${request.priority === 'urgent' ? app().priorityBadge('urgent') : ''}
            </div>
            <p class="mt-1.5 text-[13px] text-slate-600">
              ${app().escapeHtml(request.company_name || request.contact_person || '')} · г. ${app().escapeHtml(request.city || '')}
            </p>
          </div>
          <div class="text-right">
            <div class="text-[11px] uppercase tracking-wide text-slate-400">Готовность</div>
            <div class="text-[18px] font-extrabold text-slate-900">${percent}%</div>
          </div>
        </div>

        <div class="progress-track mt-3">
          <div class="progress-bar ${request.status === 'done' ? 'is-complete' : ''}" style="width:${percent}%"></div>
        </div>

        <dl class="mt-4 grid gap-3 text-[12.5px] sm:grid-cols-2 lg:grid-cols-3">
          <div><dt class="text-slate-400">Система</dt><dd class="mt-0.5 font-semibold text-slate-800">${app().escapeHtml(request.system_code || '—')}</dd></div>
          <div><dt class="text-slate-400">Тип обращения</dt><dd class="mt-0.5 font-semibold text-slate-800">${app().escapeHtml(app().requestTypeLabel(request.request_type))}</dd></div>
          <div><dt class="text-slate-400">${global.I18n ? global.I18n.t('track.engineer') : 'Инженер'}</dt><dd class="mt-0.5 font-semibold text-slate-800">${app().escapeHtml(request.engineer_name || 'не назначен')}</dd></div>
          <div><dt class="text-slate-400">${global.I18n ? global.I18n.t('track.created') : 'Создана'}</dt><dd class="mt-0.5 font-semibold text-slate-800">${app().formatDate(request.created_at, true)}</dd></div>
          <div><dt class="text-slate-400">${global.I18n ? global.I18n.t('track.desired') : 'Желаемая дата'}</dt><dd class="mt-0.5 font-semibold text-slate-800">${app().formatDate(request.desired_date)}</dd></div>
          <div><dt class="text-slate-400">${global.I18n ? global.I18n.t('track.closed') : 'Закрыта'}</dt><dd class="mt-0.5 font-semibold text-slate-800">${request.closed_at ? app().formatDate(request.closed_at, true) : '—'}</dd></div>
        </dl>

        ${request.dispatcher_comment ? `
          <div class="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-3.5 text-[12.5px] leading-relaxed text-slate-700">
            <b>${global.I18n ? global.I18n.t('track.comment') : 'Комментарий диспетчера'}:</b> ${app().escapeHtml(request.dispatcher_comment)}
          </div>` : ''}

        ${history ? `
          <div class="mt-4 border-t border-slate-100 pt-4">
            <div class="text-[11.5px] font-bold uppercase tracking-[0.1em] text-slate-400">${global.I18n ? global.I18n.t('track.history') : 'История обработки'}</div>
            <ul class="timeline mt-3">${history}</ul>
          </div>` : ''}
      </div>`;

    app().lucideRefresh();
  }

  async function trackRequest(number) {
    const container = document.getElementById('track-result');
    if (!container) return;

    const value = String(number || '').trim().toUpperCase();
    if (!value) {
      app().toast('Введите номер заявки', 'warning');
      return;
    }

    container.innerHTML = '<div class="animate-pulse rounded-2xl border border-slate-200 bg-white p-5"><div class="h-4 w-40 rounded bg-slate-100"></div><div class="mt-3 h-3 w-full rounded bg-slate-100"></div></div>';

    try {
      const data = await app().API.get(`/api/requests/track/${encodeURIComponent(value)}`);
      renderTrackResult(data);
    } catch (error) {
      container.innerHTML = `
        <div class="rounded-2xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-800">
          <b>${app().escapeHtml(error.message)}</b>
        </div>`;
    }
  }

  /* ---------------------------- Инициализация ---------------------------- */
  let initialized = false;

  document.addEventListener('DOMContentLoaded', () => {
    if (initialized) return;
    initialized = true;

    const form = document.getElementById('request-form');
    if (!form) return;

    document.querySelectorAll('input[name="client_type"]').forEach((radio) => {
      radio.addEventListener('change', toggleLegalFields);
    });
    toggleLegalFields();

    app().attachPhoneMask(document.getElementById('phone'));
    app().attachDigitMask(document.getElementById('bin'), 12);

    // Минимальная дата выезда — сегодня
    const dateInput = document.getElementById('desired_date');
    if (dateInput) dateInput.min = new Date().toISOString().slice(0, 10);

    ['contact_person', 'phone', 'email', 'company_name', 'bin', 'description'].forEach((name) => {
      document.getElementById(name)?.addEventListener('input', () => clearError(name));
    });
    ['city', 'system_code', 'request_type'].forEach((name) => {
      document.getElementById(name)?.addEventListener('change', () => clearError(name));
    });

    form.addEventListener('submit', submitForm);

    document.getElementById('track-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      trackRequest(document.getElementById('track-input').value);
    });

    document.getElementById('success-copy')?.addEventListener('click', async () => {
      const number = document.getElementById('success-number').textContent;
      try {
        await navigator.clipboard.writeText(number);
        app().toast('Номер заявки скопирован', 'success');
      } catch (_) {
        app().toast(`Номер заявки: ${number}`, 'info');
      }
    });

    document.getElementById('success-track')?.addEventListener('click', () => {
      const number = document.getElementById('success-number').textContent;
      app().closeModal('success-modal');
      const input = document.getElementById('track-input');
      if (input) input.value = number;
      document.getElementById('track')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      trackRequest(number);
    });
  });
})(window);