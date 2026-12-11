/* =============================================================================
   Init-service Portal — авторизация в кабинете диспетчера.
   ========================================================================== */
(function (global) {
  'use strict';

  function app() { return global.App; }

  let initialized = false;

  document.addEventListener('DOMContentLoaded', async () => {
    if (initialized) return;
    initialized = true;

    const form = document.getElementById('login-form');
    if (!form) return;

    document.getElementById('login-year').textContent = new Date().getFullYear();
    document.getElementById('login')?.focus();

    // Если сессия уже активна — сразу в кабинет
    try {
      const me = await app().API.get('/api/auth/me');
      if (me && me.authenticated) {
        window.location.replace('/admin');
        return;
      }
    } catch (_) { /* гость */ }

    document.getElementById('password-toggle')?.addEventListener('click', () => {
      const input = document.getElementById('password');
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();

      const login = document.getElementById('login').value.trim();
      const password = document.getElementById('password').value;
      const errorBox = document.getElementById('login-error');
      const button = document.getElementById('login-submit');
      const label = document.getElementById('login-submit-label');

      errorBox.classList.remove('is-visible');
      errorBox.textContent = '';

      if (!login || !password) {
        errorBox.textContent = 'Введите логин и пароль';
        errorBox.classList.add('is-visible');
        return;
      }

      button.disabled = true;
      label.textContent = 'Проверка...';

      try {
        await app().API.post('/api/auth/login', { login, password });
        label.textContent = 'Вход выполнен';
        app().toast('Добро пожаловать в кабинет диспетчера', 'success');
        setTimeout(() => window.location.replace('/admin'), 350);
      } catch (error) {
        errorBox.textContent = error.message || 'Неверный логин или пароль';
        errorBox.classList.add('is-visible');
        app().toast(error.message || 'Неверный логин или пароль', 'error');
        document.getElementById('password').select();
      } finally {
        button.disabled = false;
        label.textContent = 'Войти в кабинет';
      }
    });
  });
})(window);