#!/usr/bin/env bash
# Init-service Portal — запуск на Linux / macOS
set -e
cd "$(dirname "$0")"

echo "================================================================"
echo "  Init-service — портал безопасности и IT-инфраструктуры (РК)"
echo "================================================================"

if ! command -v node >/dev/null 2>&1; then
  echo "[X] Node.js не найден. Установите Node.js 20+ и повторите запуск."
  exit 1
fi

echo "[1/3] Node.js: $(node --version)"

echo "[2/3] Проверка зависимостей..."
if [ ! -f node_modules/express/package.json ]; then
  npm install --no-audit --no-fund
fi

echo "[3/3] Инициализация базы данных..."
node --no-warnings db/init.js

echo "Запуск сервера: http://localhost:${PORT:-3000}"
node --no-warnings server.js