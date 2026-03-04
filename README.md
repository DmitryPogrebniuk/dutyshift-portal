# DutyShift Portal

> Система управління черговими чергуваннями з інтеграцією Cisco CUCM CURRI для автоматичної переадресації дзвінків.

[![Node.js](https://img.shields.io/badge/Node.js-20-green)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-18-blue)](https://react.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue)](https://postgresql.org)
[![Docker](https://img.shields.io/badge/Docker-Compose-blue)](https://docker.com)

---

## Зміст

- [Огляд системи](#огляд-системи)
- [Можливості](#можливості)
- [Архітектура](#архітектура)
- [Швидкий старт](#швидкий-старт)
- [Конфігурація](#конфігурація)
- [Деплоймент](#деплоймент)
- [Cisco CUCM CURRI](#cisco-cucm-curri)
- [Документація](#документація)

---

## Огляд системи

**DutyShift Portal** — корпоративна система для:
- Ведення графіку чергових (primary/backup)
- Автоматичної переадресації дзвінків від Cisco CUCM до поточного чергового
- Сповіщень через Telegram та Email
- Аудиту всіх дій у системі

### Як це працює

```
Дзвінок на 7000 (Cisco CUCM)
        │
        ▼
  POST /api/curri  ──►  DutyShift API
        │                     │
        │              Хто черговий?
        │                     │
        │              Знаходить у розкладі
        │                     │
        ◄─────── XML CIXML Divert ──────►  0963946906 (черговий)
```

---

## Можливості

### Управління персоналом
- Реєстрація та управління користувачами (SUPERADMIN / ADMIN / DUTY)
- Запрошення через email з токеном
- Профілі з телефоном, Telegram ID, кольором на календарі

### Розклад чергувань
- Щомісячний календар первинних та резервних чергових
- Статуси підтвердження (PENDING / CONFIRMED / REJECTED)
- Блокування дат (відпустка, лікарняний тощо)
- Статус доступності (AVAILABLE / BUSY / TEMPORARILY_UNAVAILABLE)

### Cisco CUCM CURRI
- HTTP endpoint на порту **8080** (Cisco не підтримує HTTPS для CURRI)
- Парсинг XACML запитів від CUCM
- Відповідь у форматі CIXML Divert з переадресацією на чергового
- Обмеження доступу за IP (whitelist)
- Real-time лог дзвінків у веб-інтерфейсі (SSE)

### Сповіщення
- **Telegram**: сповіщення про вхідний дзвінок з інформацією про абонента
- **Email**: сповіщення черговому при виклику
- Ескалація: backup черговий → адміністратор при відсутності відповіді

### Безпека
- JWT автентифікація (access + refresh токени)
- Rate limiting на API
- Audit log всіх дій
- HTTPS через Nginx (self-signed SSL)
- Firewall (firewalld + iptables DOCKER-USER chain)

---

## Архітектура

```
┌─────────────────────────────────────────────────────────┐
│                      Docker Network                      │
│                                                         │
│  ┌─────────┐  :80/:443  ┌─────────┐  :3000  ┌───────┐  │
│  │ Browser │──────────► │  Nginx  │────────► │  API  │  │
│  └─────────┘            └─────────┘          │(Node) │  │
│                              │               └───────┘  │
│  ┌──────────┐  :8080         │                  │       │
│  │ Cisco    │───────────────►│               ┌──┴────┐  │
│  │ CUCM     │                │               │  PG   │  │
│  └──────────┘                │               └───────┘  │
│                         ┌────┴────┐          ┌───────┐  │
│                         │  Web    │          │ Redis │  │
│                         │(React)  │          └───────┘  │
│                         └─────────┘                     │
└─────────────────────────────────────────────────────────┘
```

Детальніше: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## Швидкий старт

### Вимоги

- Docker 24+ та Docker Compose v2
- Node.js 20+ (для локальної розробки)

### 1. Клонування та налаштування

```bash
git clone https://github.com/DmitryPogrebniuk/qms.git dutyshift-portal
cd dutyshift-portal

cp .env.example infra/.env
# Відредагуйте infra/.env — заповніть всі CHANGE_ME значення
```

### 2. Запуск

```bash
cd infra
docker compose up -d --build
```

### 3. Ініціалізація бази даних

```bash
# Міграції та seed (виконуються автоматично при першому запуску API)
docker exec infra-api-1 npx prisma migrate deploy
docker exec infra-api-1 npx prisma db seed
```

### 4. Перший вхід

Відкрийте `https://<SERVER_IP>` у браузері.

За замовчуванням створюється суперадмін:
- Email: `admin@dutyshift.local`
- Пароль: `Admin123!` *(змініть після першого входу)*

---

## Конфігурація

Всі налаштування зберігаються в `infra/.env`. Приклад: [.env.example](.env.example)

### Обов'язкові змінні

| Змінна | Опис |
|--------|------|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | Секрет для access токенів (мін. 32 символи) |
| `JWT_REFRESH_SECRET` | Секрет для refresh токенів (мін. 32 символи) |
| `APP_URL` | Публічна URL сервера (`https://...`) |
| `FRONTEND_URL` | URL фронтенду (зазвичай = APP_URL) |

### SMTP (Email)

| Змінна | Опис |
|--------|------|
| `SMTP_HOST` | SMTP сервер |
| `SMTP_PORT` | Порт (587 / 465 / 25) |
| `SMTP_USER` | Логін |
| `SMTP_PASS` | Пароль |
| `SMTP_FROM` | Відправник |

### Telegram

| Змінна | Опис |
|--------|------|
| `TELEGRAM_BOT_TOKEN` | Токен бота від @BotFather |
| `TELEGRAM_GROUP_CHAT_ID` | ID чату/групи для сповіщень |

### Cisco CUCM CURRI

| Змінна | Опис |
|--------|------|
| `CUCM_ALLOWED_IPS` | Дозволені IP для CURRI (через кому) |
| `CUCM_FALLBACK_NUMBER` | Номер для fallback якщо немає чергового |

> Налаштування SMTP, Telegram, CUCM також можна змінити через веб-інтерфейс: **Адмін → Налаштування**

---

## Деплоймент

Детальний гайд: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

```bash
# Оновлення на сервері
./deploy.sh
```

### Порти

| Порт | Сервіс | Доступ |
|------|--------|--------|
| `80` | HTTP → redirect HTTPS | Всі |
| `443` | HTTPS (веб + API) | Всі |
| `8080` | HTTP CURRI endpoint | Тільки Cisco CUCM IP |
| `22` | SSH | Тільки локальна мережа |

---

## Cisco CUCM CURRI

Детальний гайд налаштування: [docs/CURRI.md](docs/CURRI.md)

### Швидке налаштування в CUCM

1. **External Call Control Profile** → URL: `http://<SERVER_IP>:8080/api/curri`
2. Призначити профіль на Translation Pattern або Route Pattern
3. Перевірити IP сервера в whitelist (Адмін → Налаштування → CUCM)

---

## Документація

| Документ | Опис |
|----------|------|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Архітектура та технічний стек |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Деплоймент та операції |
| [docs/CURRI.md](docs/CURRI.md) | Інтеграція з Cisco CUCM |
| [docs/API.md](docs/API.md) | REST API довідник |

---

## Технічний стек

**Backend:** Node.js 20, Express, TypeScript, Prisma ORM, PostgreSQL 16, Redis 7

**Frontend:** React 18, TypeScript, Vite, Zustand, Axios, Tailwind CSS

**Infrastructure:** Docker, Nginx, Let's Encrypt / Self-signed SSL, firewalld, iptables

**Integrations:** Cisco CUCM CURRI (XACML/CIXML), Telegram Bot API, SMTP

---

## Ліцензія

Proprietary — внутрішній корпоративний проект.
