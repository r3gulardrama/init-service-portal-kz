# Init-service Portal — готовый образ для развёртывания
FROM node:22-alpine

WORKDIR /app

# Сначала зависимости (кэшируемый слой)
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

# Затем исходный код
COPY . .

ENV PORT=3000 \
    HOST=0.0.0.0 \
    NODE_ENV=production

EXPOSE 3000

# База данных создаётся автоматически при первом запуске (db/schema.sql + db/seed.sql)
CMD ["node", "--no-warnings", "server.js"]