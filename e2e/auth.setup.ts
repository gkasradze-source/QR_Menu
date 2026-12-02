import { expect, test } from '@playwright/test';
import { OWNER } from './global-setup';

test('owner signs in on a phone; a wrong password is refused', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('don’t match');
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password').fill(OWNER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Menu health' })).toBeVisible();
  const cookie = (await page.context().cookies()).find((c) => c.name === 'qm_sid');
  expect(cookie?.httpOnly).toBe(true);
  await page.context().storageState({ path: 'e2e/.auth/owner.json' });
});
