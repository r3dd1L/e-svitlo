# Svitlo PWA

PWA для перегляду графіків відключень електроенергії ДТЕК Дніпрообленерго.

## Вимоги

- Node.js 20.19+ або 22.12+
- npm

## Локальний запуск

```bash
npm ci
npm run dev
```

Розробницький сервер буде доступний на `http://localhost:5173`.

## Production-запуск

```bash
npm ci
npm start
```

Команда збирає production-клієнт і запускає сервер на порту `4173`.
Порт можна змінити змінною `PORT`:

```bash
PORT=8080 npm start
```

## Перевірки

```bash
npm test
npm run test:ui
npm run test:all
npm run build
```

- `/api/health` — перевірка живості сервера.
- `/api/dtek/catalog` — каталог населених пунктів та вулиць.
- `POST /api/dtek/address` — отримання графіка за містом, вулицею та будинком.

Production-сервер кешує відповіді ДТЕК у пам'яті на 5 хвилин для графіків і 15 хвилин для каталогу.