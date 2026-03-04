# REST API Reference

Base URL: `https://<server>/api/v1`

## Автентифікація

Більшість ендпоінтів вимагають JWT у заголовку:
```
Authorization: Bearer <access_token>
```

Access token отримується через `POST /auth/login` або `POST /auth/refresh`.

---

## Auth

### `POST /auth/login`

Вхід у систему.

**Request:**
```json
{
  "email": "admin@dutyshift.local",
  "password": "Admin123!"
}
```

**Response 200:**
```json
{
  "accessToken": "eyJhbGci...",
  "user": {
    "id": "uuid",
    "email": "admin@dutyshift.local",
    "fullName": "Іван Петров",
    "role": "SUPERADMIN"
  }
}
```
Refresh token встановлюється як httpOnly cookie.

---

### `POST /auth/refresh`

Оновлення access token через refresh token (з cookie).

**Response 200:**
```json
{
  "accessToken": "eyJhbGci..."
}
```

---

### `POST /auth/logout`

Вихід із системи (видаляє refresh token).

---

### `GET /auth/me`

Інформація про поточного користувача.

**Response 200:**
```json
{
  "id": "uuid",
  "email": "admin@dutyshift.local",
  "firstName": "Іван",
  "lastName": "Петров",
  "fullName": "Іван Петров",
  "role": "SUPERADMIN",
  "phone": "0963946906",
  "availabilityStatus": "AVAILABLE"
}
```

---

### `POST /auth/set-password`

Встановлення пароля за запрошенням (token з email).

**Request:**
```json
{
  "token": "invitation-token",
  "password": "NewPassword123!"
}
```

---

## Users

> Вимагає роль ADMIN або SUPERADMIN

### `GET /users`

Список всіх користувачів.

**Response 200:**
```json
[
  {
    "id": "uuid",
    "email": "duty@company.ua",
    "fullName": "Петро Іванов",
    "role": "DUTY",
    "phone": "0501234567",
    "isActive": true,
    "availabilityStatus": "AVAILABLE",
    "color": "#004990"
  }
]
```

---

### `POST /users/invite`

Запросити нового користувача (надсилає email з посиланням).

**Request:**
```json
{
  "email": "newuser@company.ua",
  "firstName": "Олег",
  "lastName": "Сидоренко",
  "middleName": "Васильович",
  "position": "Інженер",
  "role": "DUTY",
  "phone": "0671234567"
}
```

---

### `PUT /users/:id`

Оновити профіль користувача.

**Request:**
```json
{
  "phone": "0671234567",
  "availabilityStatus": "BUSY",
  "color": "#FF5733"
}
```

---

### `DELETE /users/:id`

Деактивувати користувача (soft delete).

---

## Schedule

### `GET /schedule`

Розклад чергувань.

**Query params:**
- `year` — рік (наприклад `2026`)
- `month` — місяць 1-12 (наприклад `3`)

**Response 200:**
```json
[
  {
    "id": "uuid",
    "date": "2026-03-04",
    "isPrimary": true,
    "status": "CONFIRMED",
    "user": {
      "id": "uuid",
      "fullName": "Іван Петров",
      "color": "#004990"
    }
  }
]
```

---

### `POST /schedule`

Створити запис розкладу.

**Request:**
```json
{
  "date": "2026-03-10",
  "userId": "user-uuid",
  "isPrimary": true
}
```

---

### `DELETE /schedule/:id`

Видалити запис розкладу.

---

### `GET /duty/current`

Хто черговий прямо зараз (публічний ендпоінт).

**Response 200:**
```json
{
  "success": true,
  "data": {
    "primary": {
      "id": "uuid",
      "fullName": "Іван Петров",
      "phone": "0963946906"
    },
    "backup": null
  }
}
```

---

## Admin

> Вимагає роль ADMIN або SUPERADMIN

### `GET /admin/settings`

Отримати системні налаштування.

**Response 200:**
```json
{
  "smtp": {
    "host": "smtp.company.ua",
    "port": "587",
    "user": "dutyshift@company.ua",
    "from": "DutyShift <dutyshift@company.ua>"
  },
  "telegram": {
    "botToken": "***masked***",
    "groupChatId": "-1001234567890"
  },
  "cucm": {
    "allowedIps": "192.168.200.100",
    "fallbackNumber": "0443210064"
  }
}
```

---

### `PUT /admin/settings`

Зберегти системні налаштування.

**Request:** (аналогічно GET, з реальними значеннями)

---

### `POST /admin/test-email`

Надіслати тестовий email.

**Request:**
```json
{
  "to": "test@company.ua"
}
```

---

### `POST /admin/test-telegram`

Надіслати тестове повідомлення в Telegram.

---

### `GET /admin/calls`

Лог переадресованих дзвінків.

**Query params:**
- `limit` — кількість записів (default: 100)

**Response 200:**
```json
[
  {
    "id": "uuid",
    "timestamp": "2026-03-04T18:55:05.052Z",
    "callingParty": "0672390386",
    "calledParty": "0443210064",
    "routedTo": "0963946906",
    "isFallback": false,
    "responseTimeMs": 6,
    "routedUser": {
      "fullName": "Іван Петров"
    }
  }
]
```

---

### `GET /admin/curri-stream`

SSE стрім real-time подій CURRI.

**Query params:**
- `token` — JWT access token (обов'язково, бо EventSource не підтримує заголовки)

**Response:** `text/event-stream`

```
data: {"timestamp":"...","callingParty":"0672390386",...}

: ping
```

---

## Audit

> Вимагає роль ADMIN або SUPERADMIN

### `GET /audit`

Журнал аудиту.

**Query params:**
- `page` — сторінка
- `limit` — розмір сторінки
- `level` — `INFO` / `WARNING` / `ERROR` / `CRITICAL`
- `category` — `AUTH` / `USERS` / `SCHEDULE` / `CALLS` / `SYSTEM` тощо

**Response 200:**
```json
{
  "items": [
    {
      "id": "uuid",
      "timestamp": "2026-03-04T18:55:05.052Z",
      "level": "INFO",
      "category": "CALLS",
      "event": "CURRI_ROUTED",
      "description": "Дзвінок від 0672390386 → 0963946906 (Іван Петров)",
      "userId": "uuid",
      "user": { "fullName": "Іван Петров" }
    }
  ],
  "total": 1234,
  "page": 1
}
```

---

## Reports

> Вимагає роль ADMIN або SUPERADMIN

### `GET /reports/calls`

Звіт по дзвінкам за період.

**Query params:**
- `from` — дата початку (`YYYY-MM-DD`)
- `to` — дата кінця (`YYYY-MM-DD`)
- `format` — `json` / `csv`

---

## Health

### `GET /health`

Health check (публічний).

**Response 200:**
```json
{
  "status": "ok",
  "timestamp": "2026-03-04T18:55:05.052Z",
  "database": "ok",
  "redis": "ok",
  "version": "1.0.0"
}
```

---

## CURRI (Cisco CUCM)

> Доступний тільки з IP адрес у whitelist (порт 8080)

### `HEAD /api/curri`
### `HEAD /api/curri/route`

Health check для Cisco CUCM (виконується кожні ~20 секунд).

**Response:** `200 OK`

---

### `POST /api/curri`
### `POST /api/curri/route`

Обробка запиту маршрутизації дзвінка.

**Request:** XACML 2.0 XML (надсилає Cisco CUCM автоматично)

**Response:** XACML Response з CIXML Divert директивою

Детально: [CURRI.md](CURRI.md)

---

## Коди помилок

| HTTP | Код | Опис |
|------|-----|------|
| 400 | VALIDATION_ERROR | Невірні вхідні дані |
| 401 | UNAUTHORIZED | Токен відсутній або прострочений |
| 403 | FORBIDDEN | Недостатньо прав |
| 403 | CURRI_IP_BLOCKED | IP не в whitelist (CURRI) |
| 404 | NOT_FOUND | Ресурс не знайдений |
| 429 | RATE_LIMIT | Забагато запитів |
| 500 | INTERNAL_ERROR | Внутрішня помилка |
