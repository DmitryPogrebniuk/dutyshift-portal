/**
 * API Integration Tests — DutyShift Portal
 * Tests run against the live server at https://192.168.90.45
 */
import axios, { AxiosInstance } from 'axios';
import https from 'https';

const BASE_URL = 'https://192.168.90.45/api/v1';
const CURRI_BASE = 'https://192.168.90.45/api/curri';
const ADMIN_EMAIL = 'admin@dutyshift.local';
const ADMIN_PASSWORD = 'Admin123!';

const agent = new https.Agent({ rejectUnauthorized: false });

const TEST_BYPASS_KEY = 'dutyshift_test_bypass_key_2026';

const client: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  httpsAgent: agent,
  validateStatus: () => true,
  headers: { 'x-test-bypass': TEST_BYPASS_KEY },
});

// Shared state across tests
let accessToken = '';
let createdUserId = '';

// Login once before all tests
beforeAll(async () => {
  // Retry login up to 3 times in case of rate limiting from previous run
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await client.post('/auth/login', {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    });
    if (res.status === 200 && res.data.data?.accessToken) {
      accessToken = res.data.data.accessToken;
      return;
    }
    if (res.status === 429) {
      // Wait and retry
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  throw new Error('Could not login — check credentials or rate limit');
}, 30000);

const auth = () => ({ Authorization: `Bearer ${accessToken}` });

// ─── HEALTH ──────────────────────────────────────────────────────────────────

describe('❤️  Health check', () => {
  test('GET /health — returns ok with all services healthy', async () => {
    const res = await client.get('/health');
    expect(res.status).toBe(200);
    expect(res.data.status).toBe('ok');
    expect(res.data.checks.database).toBe('ok');
    expect(res.data.checks.redis).toBe('ok');
  });
});

// ─── AUTH ────────────────────────────────────────────────────────────────────

describe('🔐 Auth module', () => {
  test('Login returns accessToken', () => {
    expect(accessToken).toBeTruthy();
    expect(accessToken.split('.').length).toBe(3); // valid JWT
  });

  test('POST /auth/login — 401 with wrong password', async () => {
    const res = await client.post('/auth/login', {
      email: ADMIN_EMAIL,
      password: 'WrongPassword_xyz_123!',
    });
    expect([401, 429]).toContain(res.status);
  });

  test('POST /auth/login — 400 with invalid email format', async () => {
    const res = await client.post('/auth/login', {
      email: 'not-an-email',
      password: 'Admin123!',
    });
    expect([400, 429]).toContain(res.status);
  });

  test('GET /auth/me — returns current user info', async () => {
    const res = await client.get('/auth/me', { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.data.email).toBe(ADMIN_EMAIL);
    expect(res.data.data.role).toBe('SUPERADMIN');
  });

  test('GET /auth/me — 401 without token', async () => {
    const res = await client.get('/auth/me');
    expect(res.status).toBe(401);
  });
});

// ─── USERS ───────────────────────────────────────────────────────────────────

describe('👥 Users module', () => {
  test('GET /users — returns user list', async () => {
    const res = await client.get('/users', { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
    expect(Array.isArray(res.data.data)).toBe(true);
    expect(res.data.data.length).toBeGreaterThan(0);
  });

  test('GET /users — 401 without auth', async () => {
    const res = await client.get('/users');
    expect(res.status).toBe(401);
  });

  test('POST /users/invite — sends invitation to new duty user', async () => {
    const ts = Date.now();
    const res = await client.post('/users/invite', {
      email: `test.duty.${ts}@dutyshift.local`,
      firstName: 'Тест',
      lastName: 'Черговий',
      middleName: 'Тестович',
      phone: `+38050${String(ts).slice(-7)}`,
      position: 'Черговий інженер',
      role: 'DUTY',
      color: '#ff5733',
    }, { headers: auth() });

    expect([200, 201]).toContain(res.status);
    expect(res.data.success).toBe(true);
    if (res.data.data?.id) createdUserId = res.data.data.id;
  });

  test('GET /users/:id — returns invited user by id', async () => {
    if (!createdUserId) return;
    const res = await client.get(`/users/${createdUserId}`, { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.data.id).toBe(createdUserId);
    expect(res.data.data.role).toBe('DUTY');
  });

  test('PATCH /users/:id — updates user position', async () => {
    if (!createdUserId) return;
    const res = await client.patch(`/users/${createdUserId}`, {
      position: 'Старший черговий інженер',
    }, { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.data.position).toBe('Старший черговий інженер');
  });

  test('POST /users/invite — 400 with invalid email', async () => {
    const res = await client.post('/users/invite', {
      email: 'not-valid',
    }, { headers: auth() });
    expect([400, 422]).toContain(res.status);
    expect(res.status).not.toBe(500);
  });

  test('DELETE /users/:id — deactivates user', async () => {
    if (!createdUserId) return;
    const res = await client.delete(`/users/${createdUserId}`, { headers: auth() });
    expect(res.status).toBe(200);
  });
});

// ─── SCHEDULE ────────────────────────────────────────────────────────────────

describe('📅 Schedule module', () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  test('GET /schedule?year&month — returns entries array', async () => {
    const res = await client.get(`/schedule?year=${year}&month=${month}`, {
      headers: auth(),
    });
    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
    expect(Array.isArray(res.data.data)).toBe(true);
  });

  test('GET /schedule — 401 without auth', async () => {
    const res = await client.get(`/schedule?year=${year}&month=${month}`);
    expect(res.status).toBe(401);
  });

  test('GET /schedule/blocked-dates — returns array', async () => {
    const res = await client.get('/schedule/blocked-dates', { headers: auth() });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.data.data)).toBe(true);
  });

  test('GET /duty/current — public endpoint returns duty officer', async () => {
    const res = await client.get('/duty/current');
    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
  });
});

// ─── ADMIN ───────────────────────────────────────────────────────────────────

describe('⚙️  Admin module', () => {
  test('GET /admin/dashboard — returns stats object', async () => {
    const res = await client.get('/admin/dashboard', { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
    expect(res.data.data).toHaveProperty('totalUsers');
    expect(res.data.data).toHaveProperty('callsToday');
    expect(res.data.data).toHaveProperty('activeUsers');
  });

  test('GET /admin/config — returns system config with smtp settings', async () => {
    const res = await client.get('/admin/config', { headers: auth() });
    expect(res.status).toBe(200);
    expect(Object.keys(res.data.data)).toContain('smtp.host');
    expect(res.data.data['smtp.host']).toBe('192.168.33.133');
    expect(res.data.data['smtp.port']).toBe('25');
  });

  test('PUT /admin/config — saves config update', async () => {
    const res = await client.put('/admin/config', {
      'test.jest.key': `jest_run_${Date.now()}`,
    }, { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
  });

  test('GET /admin/backups — returns backup list array', async () => {
    const res = await client.get('/admin/backups', { headers: auth() });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.data.data)).toBe(true);
  });

  test('GET /admin/calls — returns call logs array', async () => {
    const res = await client.get('/admin/calls', { headers: auth() });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.data.data)).toBe(true);
  });
});

// ─── AUDIT ───────────────────────────────────────────────────────────────────

describe('📋 Audit log module', () => {
  test('GET /audit — returns log entries', async () => {
    const res = await client.get('/audit', { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
    expect(Array.isArray(res.data.data)).toBe(true);
    // Should have entries from our login and config update
    expect(res.data.data.length).toBeGreaterThan(0);
  });

  test('GET /audit?limit=5 — pagination returns max 5 items', async () => {
    const res = await client.get('/audit?limit=5&page=1', { headers: auth() });
    expect(res.status).toBe(200);
    expect(res.data.data.length).toBeLessThanOrEqual(5);
  });

  test('GET /audit — 401 without auth', async () => {
    const res = await client.get('/audit');
    expect(res.status).toBe(401);
  });
});

// ─── CURRI ───────────────────────────────────────────────────────────────────

describe('☎️  CURRI endpoint', () => {
  test('POST /curri/route — 401 without API key', async () => {
    const res = await axios.create({ httpsAgent: agent, validateStatus: () => true })
      .post(`${CURRI_BASE}/route`, {
        calledNumber: '+380441234567',
        callingNumber: '+380501234567',
      });
    expect([401, 403]).toContain(res.status);
  });
});

// ─── SECURITY — placed LAST to avoid rate limiting other tests ───────────────

describe('🛡️  Security (rate limiting)', () => {
  test('POST /auth/login — rate limited after many rapid attempts', async () => {
    const attempts = Array.from({ length: 7 }, () =>
      client.post('/auth/login', {
        email: `bruteforce_${Date.now()}@test.invalid`,
        password: 'wrong',
      })
    );
    const results = await Promise.all(attempts);
    const statuses = results.map(r => r.status);
    const has429 = statuses.some(s => s === 429);
    expect(has429).toBe(true);
  }, 15000);
});
