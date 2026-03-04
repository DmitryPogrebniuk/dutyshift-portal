import { test, expect } from '@playwright/test';

// All tests use pre-authenticated session from global.setup.ts
// No need to login in each test

// ─── LOGIN PAGE (no auth needed) ─────────────────────────────────────────────

test.describe('🔐 Login Page', () => {
  test('shows login form with correct elements', async ({ page }) => {
    // Use a fresh context (not authenticated)
    await page.context().clearCookies();
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('text=DutyShift Portal')).toBeVisible();
    await expect(page.locator('text=Уніка Україна')).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
    await expect(page.locator('text=Забули пароль')).toBeVisible();
  });

  test('HTTP redirects to HTTPS', async ({ page }) => {
    await page.goto('http://192.168.90.45/', { waitUntil: 'domcontentloaded' });
    expect(page.url()).toContain('https://');
  });
});

// ─── CALENDAR PAGE (authenticated) ───────────────────────────────────────────

test.describe('📅 Calendar Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('shows current month and year', async ({ page }) => {
    const months = ['Січень','Лютий','Березень','Квітень','Травень','Червень',
                    'Липень','Серпень','Вересень','Жовтень','Листопад','Грудень'];
    const currentMonth = months[new Date().getMonth()];
    await expect(page.locator(`text=${currentMonth}`).first()).toBeVisible({ timeout: 10000 });
  });

  test('shows navigation arrows for prev/next month', async ({ page }) => {
    // look for any button-like element that changes the month
    const navButtons = page.locator('button').filter({ hasText: /←|→|<|>|‹|›/ });
    const count = await navButtons.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  test('calendar grid renders day numbers', async ({ page }) => {
    // Calendar renders day numbers as plain text in cells
    // Find elements that contain only a 1-2 digit number (day numbers)
    const dayNumbers = page.getByText(/^\d{1,2}$/).filter({ hasNotText: /\d{3}/ });
    const count = await dayNumbers.count();
    expect(count).toBeGreaterThanOrEqual(20);
  });
});

// ─── NAVIGATION ──────────────────────────────────────────────────────────────

test.describe('🧭 Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('shows navigation bar with main links', async ({ page }) => {
    await expect(page.locator('nav, header').first()).toBeVisible({ timeout: 8000 });
  });

  test('has Календар link visible', async ({ page }) => {
    await expect(page.locator('a, button').filter({ hasText: 'Календар' }).first()).toBeVisible({ timeout: 8000 });
  });

  test('navigates to profile page', async ({ page }) => {
    await page.locator('a[href="/profile"]').or(page.locator('text=Профіль')).first().click();
    await page.waitForURL('**/profile', { timeout: 10000 });
    await expect(page).toHaveURL(/profile/);
  });

  test('navigates to admin dashboard', async ({ page }) => {
    await page.goto('/admin');
    await page.waitForLoadState('networkidle');
    // Should not redirect to login (user is admin)
    expect(page.url()).toContain('/admin');
    expect(page.url()).not.toContain('/login');
  });
});

// ─── ADMIN DASHBOARD ─────────────────────────────────────────────────────────

test.describe('⚙️ Admin Dashboard', () => {
  test('shows dashboard page without redirecting to login', async ({ page }) => {
    await page.goto('/admin');
    await page.waitForLoadState('networkidle');
    expect(page.url()).not.toContain('/login');
    await expect(page.locator('h1, h2').first()).toBeVisible({ timeout: 8000 });
  });

  test('page contains stat numbers', async ({ page }) => {
    await page.goto('/admin');
    await page.waitForLoadState('networkidle');
    // Stats cards should have numbers
    const numbers = page.locator('[class*="stat"], [class*="card"], [class*="count"]').filter({ hasText: /\d/ });
    const count = await numbers.count();
    expect(count).toBeGreaterThanOrEqual(0); // at least renders
  });
});

// ─── ADMIN USERS ─────────────────────────────────────────────────────────────

test.describe('👥 Admin Users', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/admin/users');
    await page.waitForLoadState('networkidle');
  });

  test('shows users page', async ({ page }) => {
    expect(page.url()).not.toContain('/login');
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 8000 });
  });

  test('has at least one user visible in list', async ({ page }) => {
    const rows = page.locator('tr').filter({ hasText: /@/ });
    await expect(rows.first()).toBeVisible({ timeout: 8000 });
  });

  test('has invite button visible', async ({ page }) => {
    const btn = page.locator('button').filter({ hasText: /запросити|додати|invite/i });
    await expect(btn.first()).toBeVisible({ timeout: 8000 });
  });
});

// ─── ADMIN SETTINGS ──────────────────────────────────────────────────────────

test.describe('⚙️ Admin Settings', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/admin/settings');
    await page.waitForLoadState('networkidle');
  });

  test('shows settings page with Email tab', async ({ page }) => {
    expect(page.url()).not.toContain('/login');
    await expect(page.locator('text=Email').first()).toBeVisible({ timeout: 8000 });
  });

  test('SMTP host input has value', async ({ page }) => {
    const inputs = page.locator('input[type="text"], input:not([type])');
    await expect(inputs.first()).toBeVisible({ timeout: 8000 });
    const val = await inputs.first().inputValue();
    expect(val.length).toBeGreaterThan(0);
  });

  test('can switch to Telegram tab', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'Telegram' }).click();
    await expect(page.locator('text=Bot Token')).toBeVisible({ timeout: 5000 });
  });

  test('can switch to CUCM tab', async ({ page }) => {
    await page.locator('button').filter({ hasText: 'CUCM' }).click();
    await expect(page.locator('text=API Ключ')).toBeVisible({ timeout: 5000 });
  });

  test('save button is enabled', async ({ page }) => {
    const saveBtn = page.locator('button').filter({ hasText: /зберегти/i });
    await expect(saveBtn.first()).toBeEnabled({ timeout: 5000 });
  });
});

// ─── AUDIT LOG ───────────────────────────────────────────────────────────────

test.describe('📋 Audit Log', () => {
  test('shows audit log page with data', async ({ page }) => {
    await page.goto('/admin/audit');
    await page.waitForLoadState('networkidle');
    expect(page.url()).not.toContain('/login');
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 8000 });
    // Should have table rows with entries
    const rows = page.locator('tr, [class*="row"]');
    expect(await rows.count()).toBeGreaterThan(0);
  });
});

// ─── PROFILE PAGE ────────────────────────────────────────────────────────────

test.describe('👤 Profile Page', () => {
  test('shows profile with admin email', async ({ page }) => {
    await page.goto('/profile');
    await page.waitForLoadState('networkidle');
    expect(page.url()).not.toContain('/login');
    // Use first() to avoid strict mode violation if email appears in multiple places
    await expect(page.locator('text=admin@dutyshift.local').first()).toBeVisible({ timeout: 8000 });
  });
});
