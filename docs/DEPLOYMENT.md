# Деплоймент

## Вимоги до сервера

| Компонент | Мінімум | Рекомендовано |
|-----------|---------|---------------|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB | 8 GB |
| Disk | 40 GB | 100 GB |
| OS | Ubuntu 22.04 / Oracle Linux 10 | Oracle Linux 10 |
| Docker | 24+ | Latest |
| Docker Compose | v2 | v2 |

---

## Перший деплоймент

### 1. Підготовка сервера

```bash
# Oracle Linux / RHEL
dnf install -y docker-ce docker-compose-plugin git
systemctl enable --now docker

# Ubuntu
apt install -y docker.io docker-compose-plugin git
systemctl enable --now docker
```

### 2. Клонування репозиторію

```bash
mkdir -p /opt/dutyshift-portal
cd /opt/dutyshift-portal
git clone https://github.com/DmitryPogrebniuk/qms.git .
```

### 3. Налаштування оточення

```bash
cp .env.example infra/.env
nano infra/.env
```

Обов'язково змінити:
```env
APP_URL=https://192.168.90.45          # або реальний домен
FRONTEND_URL=https://192.168.90.45

JWT_ACCESS_SECRET=<32+ random chars>
JWT_REFRESH_SECRET=<32+ random chars>

POSTGRES_PASSWORD=<strong password>
```

### 4. SSL сертифікати

**Self-signed (для внутрішньої мережі):**
```bash
mkdir -p infra/nginx/certs
docker run --rm -v $(pwd)/infra/nginx/certs:/certs alpine \
  sh -c "apk add openssl && openssl req -x509 -nodes -days 3650 \
  -newkey rsa:2048 \
  -keyout /certs/server.key \
  -out /certs/server.crt \
  -subj '/CN=dutyshift.local/O=DutyShift/C=UA'"
```

**Let's Encrypt (для публічного домену):**
```bash
# Встановити certbot та отримати сертифікат
certbot certonly --standalone -d dutyshift.yourdomain.com
cp /etc/letsencrypt/live/dutyshift.yourdomain.com/fullchain.pem infra/nginx/certs/server.crt
cp /etc/letsencrypt/live/dutyshift.yourdomain.com/privkey.pem infra/nginx/certs/server.key
```

### 5. Запуск

```bash
cd /opt/dutyshift-portal
docker compose -f infra/docker-compose.yml up -d --build
```

### 6. Перевірка

```bash
# Перевірити що всі контейнери запущені
docker compose -f infra/docker-compose.yml ps

# Переглянути логи
docker compose -f infra/docker-compose.yml logs -f api

# Перевірити health endpoint
curl -k https://localhost/api/v1/health
```

---

## Оновлення (Re-deploy)

### Автоматичний скрипт

```bash
./deploy.sh
```

### Ручне оновлення

```bash
cd /opt/dutyshift-portal

# Оновити код (якщо треба)
git pull

# Перебудувати та перезапустити
docker compose -f infra/docker-compose.yml up -d --build

# Або тільки конкретний сервіс
docker compose -f infra/docker-compose.yml up -d --build api
docker compose -f infra/docker-compose.yml up -d --build web
```

### Оновлення файлів без rebuild

```bash
# Скопіювати файл на сервер
scp apps/api/src/modules/curri/curri.router.ts root@192.168.90.45:/opt/dutyshift-portal/apps/api/src/modules/curri/
# Перебудувати тільки api
ssh root@192.168.90.45 "cd /opt/dutyshift-portal && docker compose -f infra/docker-compose.yml up -d --build api"
```

---

## Налаштування firewall

### iptables (DOCKER-USER chain)

Docker обходить firewalld через iptables. Для обмеження доступу використовується `DOCKER-USER` chain:

```bash
# Порт 8080 — тільки для Cisco CUCM
iptables -I DOCKER-USER 1 -p tcp --dport 8080 -s 192.168.200.0/24 -j ACCEPT
iptables -I DOCKER-USER 2 -p tcp --dport 8080 -j DROP

# Зберегти правила
iptables-save > /etc/sysconfig/iptables
```

### firewalld

```bash
# SSH тільки з локальних мереж
firewall-cmd --permanent --zone=public --remove-service=ssh
firewall-cmd --permanent --zone=public --add-rich-rule='rule family="ipv4" source address="192.168.90.0/24" service name="ssh" accept'
firewall-cmd --permanent --zone=public --add-rich-rule='rule family="ipv4" source address="10.0.0.0/8" service name="ssh" accept'

# HTTP/HTTPS
firewall-cmd --permanent --zone=public --add-service=http
firewall-cmd --permanent --zone=public --add-service=https

firewall-cmd --reload
```

### SSH rate limiting

```bash
# Захист від brute-force: max 3 нових з'єднань / 60 сек / IP
iptables -I INPUT 1 -p tcp --dport 22 -m state --state NEW -m recent --set --name SSH
iptables -I INPUT 2 -p tcp --dport 22 -m state --state NEW -m recent --update --seconds 60 --hitcount 4 --name SSH -j DROP
iptables-save > /etc/sysconfig/iptables
```

---

## Операційні процедури

### Перегляд логів

```bash
# API логи
docker logs infra-api-1 --tail 100 -f

# Nginx логи
docker logs infra-nginx-1 --tail 100

# PostgreSQL
docker logs infra-postgres-1 --tail 50

# Всі сервіси
docker compose -f infra/docker-compose.yml logs -f
```

### База даних

```bash
# Підключитися до PostgreSQL
docker exec -it infra-postgres-1 psql -U dutyshift -d dutyshift

# Останні дзвінки
docker exec infra-postgres-1 psql -U dutyshift -d dutyshift -c \
  "SELECT \"callingParty\", \"calledParty\", \"routedTo\", \"timestamp\" FROM call_logs ORDER BY timestamp DESC LIMIT 10;"

# Системні налаштування
docker exec infra-postgres-1 psql -U dutyshift -d dutyshift -c \
  "SELECT key, value FROM system_config;"
```

### Резервне копіювання

```bash
# Ручний backup
docker exec infra-postgres-1 pg_dump -U dutyshift dutyshift | gzip > backup_$(date +%Y%m%d).sql.gz

# Відновлення
gunzip -c backup_20260304.sql.gz | docker exec -i infra-postgres-1 psql -U dutyshift -d dutyshift
```

### Restart сервісів

```bash
# Перезапустити API (скидає rate limit)
docker compose -f infra/docker-compose.yml restart api

# Перезапустити Nginx
docker compose -f infra/docker-compose.yml restart nginx

# Повний restart
docker compose -f infra/docker-compose.yml restart
```

---

## Моніторинг

### Health check

```bash
curl -k https://localhost/api/v1/health
# {"status":"ok","timestamp":"...","database":"ok","redis":"ok"}
```

### Статус контейнерів

```bash
docker compose -f infra/docker-compose.yml ps
```

### Дискові квоти

```bash
# Розмір volumes
docker system df -v

# Очищення старих образів
docker image prune -f
```

---

## Troubleshooting

### API не запускається

```bash
docker logs infra-api-1 2>&1 | head -30
# Перевірити DATABASE_URL в infra/.env
# Перевірити що postgres запущений і healthy
```

### Cisco не підключається на порт 8080

```bash
# Перевірити DOCKER-USER правила
iptables -L DOCKER-USER -n -v

# Перевірити що IP Cisco в whitelist
docker exec infra-postgres-1 psql -U dutyshift -d dutyshift -c \
  "SELECT value FROM system_config WHERE key='cucm.allowed_ips';"
```

### SSH заблокований

Якщо SSH rate limit спрацював — зачекайте 60 секунд, або підключіться через консоль VM та очистіть:
```bash
iptables -F INPUT
iptables-restore /etc/sysconfig/iptables
```

### Сертифікат прострочений

```bash
# Перегенерувати self-signed
docker run --rm -v /opt/dutyshift-portal/infra/nginx/certs:/certs alpine \
  sh -c "apk add openssl && openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
  -keyout /certs/server.key -out /certs/server.crt \
  -subj '/CN=dutyshift.local/O=DutyShift/C=UA'"
docker compose -f infra/docker-compose.yml restart nginx
```
