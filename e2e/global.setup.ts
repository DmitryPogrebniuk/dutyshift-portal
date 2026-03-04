import { test as setup, expect } from '@playwright/test';
import { STORAGE_STATE } from '../playwright.config';

setup('authenticate as admin', async ({ page }) => {
  // Navigate to login page
  await page.goto('/login');
  await page.waitForLoadState('networkidle');

  // Intercept the login response to capture cookies set by the API
  await page.fill('input[type="email"]', 'admin@dutyshift.local');
  await page.fill('input[type="password"]', 'Admin123!');

  // Listen for the API response before clicking
  const responsePromise = page.waitForResponse(
    res => res.url().includes('/auth/login') && res.status() === 200,
    { timeout: 15000 }
  );

  await page.click('button[type="submit"]');

  // Wait for login API to succeed
  const loginResponse = await responsePromise;
  expect(loginResponse.status()).toBe(200);

  // Now wait for redirect away from login
  await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15000 });

  // Verify we're on the main app
  expect(page.url()).not.toContain('/login');

  // Save authenticated state (cookies + localStorage)
  await page.context().storageState({ path: STORAGE_STATE });
  console.log('✅ Auth state saved to', STORAGE_STATE);
});
