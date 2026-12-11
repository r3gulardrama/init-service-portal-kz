@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
title Init-service — портал и заявочная система
cd /d "%~dp0"

echo ================================================================
echo   Init-service — портал безопасности и IT-инфраструктуры (РК)
echo ================================================================
echo.

rem ---------- 1. Проверка Node.js ----------
where node >nul 2>nul
if not errorlevel 1 goto node_ok

echo [!] Node.js не найден в системе.
where winget >nul 2>nul
if errorlevel 1 goto node_missing

echo [i] Пробуем установить Node.js LTS через winget...
winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
where node >nul 2>nul
if not errorlevel 1 goto node_ok

:node_missing
echo.
echo   Установите Node.js 20 LTS или новее: https://nodejs.org/ru
echo   После установки закройте это окно и запустите start.bat снова.
echo.
pause
exit /b 1

:node_ok
for /f "delims=" %%v in ('node --version') do set NODE_VERSION=%%v
echo [1/4] Node.js: !NODE_VERSION!

rem ---------- 2. Установка зависимостей ----------
echo [2/4] Проверка npm-зависимостей...
if exist "node_modules\express\package.json" if exist "node_modules\sql.js\package.json" goto deps_ok

echo       Установка пакетов (express, multer, sql.js)...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo   [X] Не удалось установить зависимости.
  echo       Проверьте подключение к интернету и повторите запуск.
  echo.
  pause
  exit /b 1
)
goto deps_done

:deps_ok
echo       Зависимости уже установлены.

:deps_done

rem ---------- 3. Инициализация базы данных ----------
echo [3/4] Инициализация базы данных SQLite...
node --no-warnings db\init.js
if errorlevel 1 (
  echo.
  echo   [X] Ошибка инициализации базы данных.
  echo.
  pause
  exit /b 1
)

rem ---------- 4. Запуск сервера и браузера ----------
echo [4/4] Запуск локального сервера http://localhost:3000
echo       Браузер откроется автоматически через 3 секунды...
echo       Для остановки сервера нажмите Ctrl + C
echo.

start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
node --no-warnings server.js

echo.
echo Сервер остановлен. Окно можно закрыть.
pause