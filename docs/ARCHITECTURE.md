# Архітектура системи

## Огляд

DutyShift Portal — монорепозиторій з трьома основними компонентами:

```
dutyshift-portal/
├── apps/
│   ├── api/          # Backend (Node.js + Express + TypeScript)
│   └── web/          # Frontend (React + TypeScript + Vite)
├── infra/            # Infrastructure (Docker, Nginx, PostgreSQL)
├── packages/         # Shared types/utilities
├── e2e/              # Playwright E2E тести
└── docs/             # Документація
```

---

## Компоненти

### Backend API (`apps/api`)

**Технології:** Node.js 20, Express 4, TypeScript, Prisma ORM

```
apps/api/src/
├── app.ts                    # Express application setup
├── index.ts                  # Server entry point
├── config/
│   ├── index.ts              # Config from environment variables
│   ├── prisma.ts             # Prisma client singleton
│   ├── redis.ts              # Redis client
│   └── logger.ts             # Winston logger
├── middleware/
│   ├── auth.middleware.ts    # JWT verification
│   ├── audit.middleware.ts   # Audit logging
│   ├── cucm.middleware.ts    # CUCM IP whitelist
│   └── error.middleware.ts   # Global error handler
├── modules/
│   ├── auth/                 # Автентифікація, JWT, запрошення
│   ├── users/                # Управління користувачами
│   ├── schedule/             # Розклад чергувань
│   ├── curri/                # Cisco CUCM CURRI endpoint
│   ├── admin/                # Адмін API + SSE стрім
│   ├── audit/                # Audit logs API
│   ├── reports/              # Звіти
│   ├── notifications/        # Email + Telegram
│   └── health/               # Health check
├── prisma/
│   └── seed.ts               # Database seeding
└── types/                    # TypeScript types
```

### Frontend (`apps/web`)

**Технології:** React 18, TypeScript, Vite, Zustand, Axios, Tailwind CSS

```
apps/web/src/
├── App.tsx                   # Router configuration
├── main.tsx                  # Entry point
├── store/
│   └── auth.store.ts         # Zustand auth state
├── utils/
│   └── api.ts                # Axios instance with interceptors
├── components/
│   ├── layout/               # Layout, Navigation
│   ├── calendar/             # Calendar components
│   ├── admin/                # Admin components
│   └── ui/                   # Reusable UI components
└── pages/
    ├── Auth/                 # Login page
    ├── Calendar/             # Main duty calendar
    ├── Admin/
    │   ├── AdminSettings.tsx # System settings
    │   └── AdminCurriLog.tsx # Live CURRI call log
    └── Profile/              # User profile
```

### Infrastructure (`infra`)

```
infra/
├── docker-compose.yml        # All services
├── .env                      # Environment variables (не в git)
├── nginx/
│   ├── nginx.conf            # Nginx configuration
│   └── certs/                # SSL certificates
├── postgres/
│   └── init/                 # DB initialization scripts
└── pgbackup/
    └── backup.sh             # Backup script
```

---

## База даних

### Схема (Prisma)

```
User ─────────────────── Schedule
  │                         │
  │    CallLog              │
  │      │                  │
  │      └── routedUser     │
  │                         │
  ├── AuditLog              │
  ├── Notification          │
  ├── BlockedDate           │
  └── ApiKey
```

### Основні моделі

| Модель | Опис |
|--------|------|
| `User` | Користувачі системи (SUPERADMIN/ADMIN/DUTY) |
| `Schedule` | Записи розкладу (хто і коли чергує) |
| `CallLog` | Лог переадресованих дзвінків від CUCM |
| `AuditLog` | Аудит всіх дій у системі |
| `SystemConfig` | Конфігурація (SMTP, Telegram, CUCM) |
| `BlockedDate` | Заблоковані дати (відпустки тощо) |
| `Notification` | Черга сповіщень |

### Ролі користувачів

| Роль | Права |
|------|-------|
| `SUPERADMIN` | Повний доступ, управління адмінами |
| `ADMIN` | Управління розкладом, налаштуваннями |
| `DUTY` | Перегляд розкладу, свій профіль |

---

## Потоки даних

### Автентифікація

```
POST /auth/login
  → Перевірка email + password
  → Видача access token (2h) + refresh token (7d)
  → access token: Authorization header / sessionStorage
  → refresh token: httpOnly cookie

POST /auth/refresh
  → Перевірка refresh token з cookie
  → Видача нового access token
```

### CURRI (переадресація дзвінків)

```
Cisco CUCM
  │  POST http://<server>:8080/api/curri
  │  Content-Type: text/xml
  │  Body: XACML request
  │
  ▼
cucmIpWhitelist middleware
  → Перевірка IP з SystemConfig (cucm.allowed_ips)
  │
  ▼
handleCurriRoute
  → Парсинг XACML: callingnumber, callednumber, transformedcdpn
  → Пошук чергового на сьогодні в Schedule
  → Нормалізація номера (видалення +38)
  → Збереження в CallLog
  → SSE emit для live UI
  → Сповіщення Telegram + Email
  │
  ▼
XACML Response (CIXML Divert)
  → <destination>: номер чергового
  → <callingnumber>: transformedcdpn (наприклад 7000)
```

### SSE (Real-time лог)

```
Browser
  │  GET /api/v1/admin/curri-stream?token=<JWT>
  │  EventSource (long-lived connection)
  │
  ▼
admin.router.ts
  → Верифікація JWT з query param
  → Відправка останніх 20 дзвінків з БД (historic)
  → addCurriClient(res)
  │
  ▼  При кожному новому дзвінку:
emitCurriEvent()
  → Broadcast до всіх підключених SSE клієнтів
```

---

## Мережева архітектура

### Docker мережа

Всі контейнери в одній internal мережі `dutyshift`. Зовні доступний тільки Nginx:

```
Internet/Intranet
    │
    ├── :80  ──►  Nginx ──► redirect HTTPS
    ├── :443 ──►  Nginx ──► Web (static) / API (proxy)
    └── :8080 ──► Nginx ──► API /api/curri (тільки CUCM IP)

Internal Docker Network:
    Nginx ──► api:3000
    Nginx ──► web:80
    api   ──► postgres:5432
    api   ──► redis:6379
```

### Firewall (iptables + firewalld)

```
DOCKER-USER chain:
  ACCEPT tcp src=192.168.200.0/24 dport=8080
  DROP   tcp dport=8080  (всі інші)

firewalld public zone:
  ACCEPT http, https (всі)
  ACCEPT ssh src=192.168.90.0/24
  ACCEPT ssh src=10.0.0.0/8

INPUT chain:
  Rate limit SSH: max 3 нових з'єднань / хв / IP
```

---

## Налаштування Nginx

### HTTPS (port 443)
- Проксі до React SPA (`web:80`)
- Проксі API запитів (`/api/v1/*` → `api:3000`)
- SSE оптимізація (`/api/v1/admin/curri-stream`): `proxy_buffering off`, `proxy_read_timeout 3600s`

### CURRI (port 8080)
- Тільки `POST /api/curri` та `HEAD /api/curri`
- Проксі до `api:3000`
- Всі інші шляхи → `403 Forbidden`

---

## Резервне копіювання

Контейнер `pgbackup` виконує щоденний backup PostgreSQL:

```bash
# Щоночі о 03:00
pg_dump → /backups/daily/YYYY-MM-DD.sql.gz
```

Retention: 30 днів (налаштовується через `BACKUP_RETENTION_DAILY`).
