/* =============================================================================
   Init-service Portal — общие утилиты интерфейса:
   HTTP-клиент API, Toast-уведомления, модальные окна, маски ввода,
   форматирование сумм в тенге и дат, бейджи статусов, печать документов.
   ========================================================================== */
(function (global) {
  'use strict';

  /** Защита от повторной инициализации обработчиков (защита от двойного подключения). */
  let initialized = false;

  /* ------------------------------- API ----------------------------------- */
  async function request(url, options = {}) {
    const response = await fetch(url, { credentials: 'same-origin', ...options });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }

    if (!response.ok) {
      const error = new Error((data && data.error) || `Ошибка запроса (${response.status})`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  const jsonHeaders = { 'Content-Type': 'application/json' };

  const API = {
    request,
    get: (url) => request(url),
    post: (url, body) => request(url, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(body || {}) }),
    patch: (url, body) => request(url, { method: 'PATCH', headers: jsonHeaders, body: JSON.stringify(body || {}) }),
    put: (url, body) => request(url, { method: 'PUT', headers: jsonHeaders, body: JSON.stringify(body || {}) }),
    del: (url) => request(url, { method: 'DELETE' }),
    postForm: (url, formData) => request(url, { method: 'POST', body: formData })
  };

  /* ------------------------------- Toast --------------------------------- */
  const TOAST_ICONS = {
    success: 'check-circle-2',
    error: 'alert-triangle',
    warning: 'alert-circle',
    info: 'info'
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function ensureToastRoot() {
    let root = document.getElementById('toast-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'toast-root';
      document.body.appendChild(root);
    }
    return root;
  }

  /**
   * Всплывающее уведомление.
   * @param {string} message текст
   * @param {'success'|'error'|'warning'|'info'} type тип
   * @param {number} timeout мс до скрытия
   */
  function toast(message, type = 'info', timeout = 4200) {
    const root = ensureToastRoot();
    const node = document.createElement('div');
    node.className = `toast toast-${type}`;
    node.innerHTML = `
      <i data-lucide="${TOAST_ICONS[type] || 'info'}" class="w-4 h-4 mt-0.5 shrink-0"></i>
      <div class="leading-snug">${escapeHtml(message)}</div>`;
    root.appendChild(node);
    lucideRefresh();

    const remove = () => {
      node.classList.add('is-hiding');
      setTimeout(() => node.remove(), 260);
    };
    node.addEventListener('click', remove);
    setTimeout(remove, timeout);
  }

  /* ------------------------------ Модалки -------------------------------- */
  function openModal(id) {
    const layer = document.getElementById(id);
    if (!layer) return;
    layer.classList.add('is-open');
    layer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    lucideRefresh();
  }

  function closeModal(id) {
    const layer = document.getElementById(id);
    if (!layer) return;
    layer.classList.remove('is-open');
    layer.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal-layer.is-open, .drawer-layer.is-open')) {
      document.body.style.overflow = '';
    }
  }

  function initModals() {
    document.querySelectorAll('.modal-layer').forEach((layer) => {
      layer.addEventListener('click', (event) => {
        if (event.target === layer) closeModal(layer.id);
      });
      layer.querySelectorAll('[data-modal-close]').forEach((button) => {
        button.addEventListener('click', () => closeModal(layer.id));
      });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      document.querySelectorAll('.modal-layer.is-open').forEach((layer) => closeModal(layer.id));
      document.querySelectorAll('.drawer-layer.is-open').forEach((layer) => {
        layer.classList.remove('is-open');
        document.body.style.overflow = '';
      });
    });
  }

  /* --------------------------- Форматирование ---------------------------- */
  const numberFormatter = new Intl.NumberFormat('ru-RU');

  /** 1250000 → «1 250 000 ₸» */
  function formatKzt(value) {
    return `${numberFormatter.format(Math.round(Number(value) || 0))} ₸`;
  }

  function formatNumber(value) {
    return numberFormatter.format(Number(value) || 0);
  }

  /** '2026-11-12 14:30:00' → '12.11.2026' / '12.11.2026 14:30' */
  function formatDate(value, withTime = false) {
    if (!value) return '—';
    const [datePart, timePart = ''] = String(value).split(' ');
    const [year, month, day] = datePart.split('-');
    if (!year || !month || !day) return String(value);
    return withTime ? `${day}.${month}.${year} ${timePart.slice(0, 5)}` : `${day}.${month}.${year}`;
  }

  /* ------------------------------ Статусы -------------------------------- */
  const RU_LABELS = {
    status: { new: 'Новая', in_progress: 'В работе', done: 'Выполнена', cancelled: 'Отменена' },
    priority: { normal: 'Обычный', urgent: 'Срочный выезд' },
    type: {
      to_planned: 'Плановое регламентное ТО',
      emergency: 'Аварийный сбой / диагностика',
      design_install: 'Проектирование и монтаж',
      consultation: 'Консультация инженера'
    }
  };

  function label(group, key) {
    if (global.I18n) {
      const translated = global.I18n.t(`${group}.${key}`);
      if (translated && translated !== `${group}.${key}`) return translated;
    }
    return (RU_LABELS[group] && RU_LABELS[group][key]) || key || '—';
  }

  const STATUS_CLASSES = {
    new: 'badge-new',
    in_progress: 'badge-progress',
    done: 'badge-done',
    cancelled: 'badge-cancelled'
  };

  /** HTML-бейдж статуса заявки. */
  function statusBadge(status) {
    return `<span class="badge ${STATUS_CLASSES[status] || 'badge-neutral'}">
      <span class="badge-dot"></span>${escapeHtml(label('status', status))}</span>`;
  }

  /** HTML-бейдж приоритета (срочный выезд — красный). */
  function priorityBadge(priority) {
    if (priority === 'urgent') {
      return `<span class="badge badge-urgent pulse-urgent">
        <i data-lucide="siren" class="w-3.5 h-3.5"></i>${escapeHtml(label('priority', 'urgent'))}</span>`;
    }
    return `<span class="badge badge-neutral">${escapeHtml(label('priority', 'normal'))}</span>`;
  }

  function requestTypeLabel(type) {
    return label('type', type);
  }

  /* ------------------------- Маски ввода --------------------------------- */
  /**
   * Маска казахстанского телефона: +7 (7XX) XXX-XX-XX.
   * Принимает ввод «87012345678», «+7 701 234 56 78», «7012345678».
   */
  function formatPhoneInput(rawValue) {
    let digits = String(rawValue || '').replace(/\D/g, '');

    if (digits.length > 10 && (digits[0] === '7' || digits[0] === '8')) {
      digits = digits.slice(1);
    }
    digits = digits.slice(0, 10);

    const code = digits.slice(0, 3);
    const first = digits.slice(3, 6);
    const second = digits.slice(6, 8);
    const third = digits.slice(8, 10);

    let output = '+7';
    if (code) output += ` (${code}`;
    if (code.length === 3) output += ')';
    if (first) output += ` ${first}`;
    if (second) output += `-${second}`;
    if (third) output += `-${third}`;
    return output;
  }

  function isValidPhone(value) {
    return /^\+7 \(7\d{2}\) \d{3}-\d{2}-\d{2}$/.test(String(value || '').trim());
  }

  /** Подключает маску телефона к <input>. */
  function attachPhoneMask(input) {
    if (!input) return;
    input.addEventListener('input', () => {
      const cursorAtEnd = input.selectionStart === input.value.length;
      const formatted = formatPhoneInput(input.value);
      input.value = formatted === '+7' ? '' : formatted;
      if (cursorAtEnd) input.setSelectionRange(input.value.length, input.value.length);
      input.classList.remove('is-invalid');
    });
    input.addEventListener('blur', () => {
      input.classList.toggle('is-invalid', Boolean(input.value) && !isValidPhone(input.value));
    });
  }

  /** Маска «только цифры» фиксированной длины (БИН — 12 цифр). */
  function attachDigitMask(input, maxLength) {
    if (!input) return;
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '').slice(0, maxLength);
      input.value = digits;
      input.classList.toggle('is-invalid', digits.length > 0 && digits.length !== maxLength);
    });
  }

  /* ------------------------------- Печать -------------------------------- */
  /** Печать произвольного HTML-документа (акт, протокол осмотра). */
  function printHtml(html) {
    let root = document.getElementById('print-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'print-root';
      document.body.appendChild(root);
    }
    root.innerHTML = `<div class="print-page">${html}</div>`;
    window.print();
  }

  /* --------------------------- Прочие утилиты ---------------------------- */
  function lucideRefresh() {
    if (global.lucide && typeof global.lucide.createIcons === 'function') {
      global.lucide.createIcons();
    }
  }

  function debounce(fn, wait = 280) {
    let timer = null;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  /** Плавное появление блоков при прокрутке. */
  function initReveal() {
    const items = document.querySelectorAll('.fade-up');
    if (!items.length) return;
    if (!('IntersectionObserver' in global)) {
      items.forEach((item) => item.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach((item) => observer.observe(item));
  }

  /** Подсветка активного пункта меню при прокрутке страницы. */
  function initScrollSpy() {
    const links = Array.from(document.querySelectorAll('[data-spy]'));
    if (!links.length) return;
    const sections = links
      .map((link) => document.querySelector(link.getAttribute('href')))
      .filter(Boolean);
    if (!sections.length) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((link) => {
          link.classList.toggle('is-active', link.getAttribute('href') === `#${entry.target.id}`);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });

    sections.forEach((section) => observer.observe(section));
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (initialized) return;
    initialized = true;
    initModals();
    initReveal();
    initScrollSpy();
    lucideRefresh();
  });

  global.App = {
    API,
    toast,
    openModal,
    closeModal,
    formatKzt,
    formatNumber,
    formatDate,
    escapeHtml,
    label,
    statusBadge,
    priorityBadge,
    requestTypeLabel,
    formatPhoneInput,
    attachPhoneMask,
    attachDigitMask,
    isValidPhone,
    printHtml,
    lucideRefresh,
    debounce,
    initReveal
  };
})(window);