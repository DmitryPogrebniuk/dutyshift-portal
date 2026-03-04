# Cisco CUCM CURRI Integration

## Що таке CURRI?

**CURRI (Cisco Unified Routing Rules Interface)** — XML/HTTP інтерфейс, що дозволяє зовнішньому серверу керувати маршрутизацією дзвінків у Cisco Unified Communications Manager (CUCM).

При кожному дзвінку на визначений номер (наприклад `7000`), CUCM надсилає HTTP POST запит на наш сервер (Route Server) з деталями дзвінка. Сервер відповідає директивою — куди перенаправити дзвінок.

### Схема роботи

```
Абонент → дзвонить на 7000
                │
                ▼
          Cisco CUCM
                │  POST http://<server>:8080/api/curri
                │  (XACML request з деталями дзвінка)
                ▼
          DutyShift API
                │  Хто черговий сьогодні?
                │  → Знаходить у розкладі
                ▼
          XACML Response (CIXML Divert)
                │  <destination>0963946906</destination>
                │  <callingnumber>7000</callingnumber>
                ▼
          Cisco CUCM
                │  Переадресовує дзвінок
                ▼
          Черговий (0963946906)
          (бачить вхідний від 7000)
```

---

## Чому HTTP, а не HTTPS?

Cisco CUCM (старі версії до 12.x) **не підтримує HTTPS** для CURRI запитів. Тому:
- CURRI endpoint доступний по **HTTP на порту 8080**
- Безпека забезпечується **IP whitelisting** (тільки IP адреса CUCM сервера)
- Порт 8080 закритий для всіх інших через `iptables DOCKER-USER` chain

---

## Налаштування CUCM

### Крок 1: External Call Control Profile

1. CUCM Admin → **Call Routing** → **External Call Control Profile**
2. Натиснути **Add New**
3. Заповнити:

| Поле | Значення |
|------|----------|
| Name | `DutyShift-CURRI` |
| Primary Routing Server URI | `http://192.168.90.45:8080/api/curri` |
| Routing Request Timer (sec) | `5` |
| Diversion on Route Failure | `true` (відповідно до налаштувань) |
| Call Treatment on Failures | `Continue` або `Route to Voicemail` |

> **Важливо:** URI має починатися з `http://` (не `https://`)

### Крок 2: Призначити профіль

Профіль призначається на **Translation Pattern** або **Route Pattern**:

**Translation Pattern** (рекомендовано):
1. CUCM Admin → **Call Routing** → **Translation Pattern**
2. Знайти або створити pattern `7000` (або потрібний внутрішній номер)
3. В розділі **External Call Control Profile** → вибрати `DutyShift-CURRI`
4. **Call Direction**: `Incoming`
5. Зберегти

**Directory Number** (на конкретному телефоні):
1. CUCM Admin → **Call Routing** → **Directory Number**
2. Знайти номер
3. В розділі **External Call Control** → вибрати `DutyShift-CURRI`

### Крок 3: Перевірка

Після налаштування CUCM починає надсилати `HEAD /api/curri` кожні ~20 секунд для health check.

У логах сервера має з'явитися:
```
192.168.200.100 - - "HEAD /api/curri HTTP/1.1" 200
```

---

## Формат запиту від CUCM

Cisco надсилає **XACML 2.0** запит:

```xml
POST /api/curri HTTP/1.1
Host: 192.168.90.45:8080
Content-Type: text/xml; charset=ISO-8859-1
User-Agent: CiscoUCM-HttpClient/1.0
Connection: Keep-Alive

<?xml version="1.0" encoding="UTF-8"?>
<Request xmlns="urn:oasis:names:tc:xacml:2.0:context:schema:os">
  <Subject SubjectCategory="urn:oasis:names:tc:xacml:1.0:subject-category:access-subject">

    <!-- Хто дзвонить (реальний номер абонента) -->
    <Attribute AttributeId="urn:Cisco:uc:1.0:callingnumber"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>0672390386</AttributeValue>
    </Attribute>

    <!-- На який номер дзвонять (зовнішній) -->
    <Attribute AttributeId="urn:Cisco:uc:1.0:callednumber"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>0443210064</AttributeValue>
    </Attribute>

    <!-- Трансформований номер того хто дзвонить -->
    <Attribute AttributeId="urn:Cisco:uc:1.0:transformedcgpn"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>0672390386</AttributeValue>
    </Attribute>

    <!-- Трансформований набраний номер (внутрішній, наприклад 7000) -->
    <Attribute AttributeId="urn:Cisco:uc:1.0:transformedcdpn"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>7000</AttributeValue>
    </Attribute>

    <!-- Назва пристрою -->
    <Attribute AttributeId="urn:Cisco:uc:1.0:callingdevicename"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>Cisco200_6</AttributeValue>
    </Attribute>
  </Subject>
  <Resource>
    <Attribute AttributeId="urn:oasis:names:tc:xacml:1.0:resource:resource-id"
               DataType="http://www.w3.org/2001/XMLSchema#anyURI">
      <AttributeValue>CISCO:UC:VoiceOrVideoCall</AttributeValue>
    </Attribute>
  </Resource>
  <Action>
    <Attribute AttributeId="urn:oasis:names:tc:xacml:1.0:action:action-id"
               DataType="http://www.w3.org/2001/XMLSchema#anyURI">
      <AttributeValue>any</AttributeValue>
    </Attribute>
  </Action>
  <Environment>
    <Attribute AttributeId="urn:Cisco:uc:1.0:triggerpointtype"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>translationpattern</AttributeValue>
    </Attribute>
  </Environment>
</Request>
```

### Що ми парсимо

| XACML AttributeId | Що означає | Змінна в коді |
|-------------------|------------|---------------|
| `urn:Cisco:uc:1.0:callingnumber` | Хто дзвонить | `callingParty` |
| `urn:Cisco:uc:1.0:callednumber` | Куди дзвонять | `calledParty` |
| `urn:Cisco:uc:1.0:transformedcdpn` | Внутрішній набраний номер | `transformedCdpn` |

---

## Формат відповіді

DutyShift відповідає **XACML Response з CIXML Divert** директивою.

> **Важливо:** CIXML всередині `<attributevalue>` має бути HTML-escaped (`<` → `&lt;`, `>` → `&gt;`)

```xml
HTTP/1.1 200 OK
Content-Type: text/xml

<?xml version="1.0" encoding="UTF-8"?>
<response>
  <result resourceid="CISCO:UC:VoiceOrVideoCall">
    <decision>Permit</decision>
    <status>
      <statuscode value="urn:oasis:names:tc:xacml:1.0:status:ok"/>
    </status>
    <obligations>
      <obligation fulfillon="Permit"
                  obligationid="urn:cisco:cepm:3.3:xacml:policy-attribute">
        <attributeassignment
            attributeid="urn:cisco:cepm:3.3:xacml:obligation:cixml">
          <attributevalue datatype="http://www.w3.org/2001/XMLSchema#string">
            &lt;cixml ver="1.0"&gt;
              &lt;divert&gt;
                &lt;destination&gt;0963946906&lt;/destination&gt;
                &lt;callingnumber&gt;7000&lt;/callingnumber&gt;
              &lt;/divert&gt;
              &lt;reason&gt;dutyshift&lt;/reason&gt;
            &lt;/cixml&gt;
          </attributevalue>
        </attributeassignment>
      </obligation>
    </obligations>
  </result>
</response>
```

### Пояснення полів

| Поле | Значення | Опис |
|------|----------|------|
| `decision` | `Permit` | Дозволити дзвінок |
| `divert/destination` | `0963946906` | Номер чергового (куди перенаправити) |
| `divert/callingnumber` | `7000` | Caller ID, який бачить черговий |
| `reason` | `dutyshift` | Причина переадресації |

---

## Логіка вибору чергового

```typescript
// 1. Знайти primary чергового на сьогодні
const primary = await prisma.schedule.findFirst({
  where: { date: today, isPrimary: true },
  include: { user: true },
});

// 2. Якщо primary активний і доступний — переадресувати на нього
if (primary?.user?.isActive &&
    primary.user.availabilityStatus !== 'TEMPORARILY_UNAVAILABLE') {
  return primary.user.phone; // → 0963946906
}

// 3. Інакше — шукати backup чергового
const backup = await prisma.schedule.findFirst({
  where: { date: today, isPrimary: false },
  include: { user: true },
});

if (backup?.user?.isActive) {
  return backup.user.phone; // isFallback = true
}

// 4. Якщо нікого немає — fallback номер з налаштувань
return await getFallbackNumber(); // cucm.fallback_number
```

### Нормалізація номера

Cisco CUCM не сприймає номери з `+38` префіксом:

```typescript
function normalizeCucmNumber(phone: string): string {
  return phone.replace(/^\+38/, '');
}
// "+380963946906" → "0963946906"
```

---

## Налаштування в DutyShift

### IP Whitelist

Тільки дозволені IP мають доступ до CURRI endpoint.

**Через UI:** Адмін → Налаштування → CUCM → Allowed IPs

**Напряму в БД:**
```sql
UPDATE system_config SET value = '192.168.200.100,192.168.200.101'
WHERE key = 'cucm.allowed_ips';
```

### Fallback номер

Номер на який переадресовується дзвінок якщо немає чергового.

**Через UI:** Адмін → Налаштування → CUCM → Fallback Number

---

## Real-time моніторинг

Сторінка `/admin/curri` у веб-інтерфейсі показує:
- Останні 20 дзвінків (з БД, при відкритті сторінки)
- Live події через **Server-Sent Events (SSE)**
- Колір картки: зелений (успішно), жовтий (fallback), червоний (помилка), сірий (历史)

---

## Тестування CURRI

```bash
# Тестовий запит (замінити SERVER_IP)
curl -X POST http://SERVER_IP:8080/api/curri \
  -H "Content-Type: text/xml" \
  --data '<?xml version="1.0" encoding="UTF-8"?>
<Request xmlns="urn:oasis:names:tc:xacml:2.0:context:schema:os">
  <Subject SubjectCategory="urn:oasis:names:tc:xacml:1.0:subject-category:access-subject">
    <Attribute AttributeId="urn:Cisco:uc:1.0:callingnumber"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>0501234567</AttributeValue>
    </Attribute>
    <Attribute AttributeId="urn:Cisco:uc:1.0:callednumber"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>0443210064</AttributeValue>
    </Attribute>
    <Attribute AttributeId="urn:Cisco:uc:1.0:transformedcdpn"
               DataType="http://www.w3.org/2001/XMLSchema#string">
      <AttributeValue>7000</AttributeValue>
    </Attribute>
  </Subject>
</Request>'
```

Очікувана відповідь — XML з `<destination>` номером поточного чергового.

---

## Troubleshooting

### CUCM не підключається

1. Перевірити що порт 8080 відкритий: `nc -zv 192.168.90.45 8080`
2. Перевірити IP CUCM у whitelist (Адмін → Налаштування)
3. Перевірити `iptables -L DOCKER-USER -n`
4. Перевірити логи: `docker logs infra-nginx-1 --tail 50`

### Переадресація не відбувається

1. Перевірити формат відповіді — має бути `<decision>Permit</decision>`
2. Перевірити що `callingnumber` в CIXML без `+38` prefix
3. Перевірити лог дзвінків: `docker exec infra-postgres-1 psql -U dutyshift -d dutyshift -c "SELECT * FROM call_logs ORDER BY timestamp DESC LIMIT 5;"`
4. Перевірити чи є черговий на сьогодні в розкладі

### Черговий не знайдений (fallback)

- Перевірити розклад на сьогодні в UI
- Перевірити статус доступності чергового (має бути AVAILABLE)
- Перевірити що телефон чергового заповнений у профілі
