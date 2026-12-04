import { expect, test } from '@playwright/test';

// The e2e owner also runs the platform (global setup sets is_platform), so the control room is theirs.
test('control room: add a restaurant, pause and resume its menu, help it from inside its admin', async ({ page, request, browser }) => {
  await page.goto('/admin/more');
  await page.getByRole('link', { name: /Control room/ }).click();
  await expect(page).toHaveURL(/\/admin\/platform$/);
  await expect(page.getByText('Active restaurants')).toBeVisible();

  await page.getByLabel('Restaurant name').fill('E2E Khinkali House');
  await page.getByLabel('Web address').fill('e2e-khinkali');
  await page.getByLabel('Owner’s email').fill('e2e-owner@example.test');
  await page.getByLabel(/Paid until/).fill('2020-01-01');
  await page.getByRole('button', { name: 'Add restaurant' }).click();
  await expect(page.getByText('Restaurant added.')).toBeVisible();
  await expect(page.locator('.secret')).toHaveText(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  const firstPassword = (await page.locator('.secret').textContent())!.trim();
  const row = page.locator('tr', { hasText: 'E2E Khinkali House' });
  await expect(row.getByText('Overdue')).toBeVisible();
  // a taken address is refused
  await page.getByLabel('Restaurant name').fill('Copy');
  await page.getByLabel('Web address').fill('e2e-khinkali');
  await page.getByLabel('Owner’s email').fill('x@example.test');
  await page.getByRole('button', { name: 'Add restaurant' }).click();
  await expect(page.getByRole('alert')).toContainText('already uses');

  // the new menu is live, empty until the owner imports
  expect((await request.get('/e2e-khinkali')).status()).toBe(200);

  await page.getByRole('link', { name: 'E2E Khinkali House' }).click();
  await page.getByLabel('Paid until').fill('2099-12-31');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Pause the menu' }).click();
  await expect(page.getByText(/Menu paused/)).toBeVisible();
  const paused = await request.get('/e2e-khinkali');
  expect(paused.status()).toBe(503);
  expect(await paused.text()).toContain('not available right now');
  await page.getByRole('button', { name: 'Turn the menu back on' }).click();
  expect((await request.get('/e2e-khinkali')).status()).toBe(200);

  // support: inside the restaurant's admin as its owner, then back
  await page.getByRole('button', { name: 'Open admin' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator('.support-bar')).toContainText('E2E Khinkali House');
  await page.getByRole('button', { name: 'Back to the control room' }).click();
  await expect(page).toHaveURL(/\/admin\/platform$/);
  await page.goto('/admin');
  await expect(page.locator('.support-bar')).toHaveCount(0);

  // the new owner signs in with the first password: their own admin, no control room
  const ctx = await browser.newContext();
  const owner = await ctx.newPage();
  await owner.goto('/admin/login');
  await owner.getByLabel('Email').fill('e2e-owner@example.test');
  await owner.getByLabel('Password').fill(firstPassword);
  await owner.getByRole('button', { name: 'Sign in' }).click();
  await expect(owner).toHaveURL(/\/admin$/);
  await expect(owner.locator('.side-head b, .top h1').first()).toBeVisible();
  expect((await owner.goto('/admin/platform'))?.status()).toBe(404);
  await owner.goto('/admin/more');
  await expect(owner.getByRole('link', { name: /Control room/ })).toHaveCount(0);
  await ctx.close();
});

test('the Georgian help page is public and linked from More', async ({ page, request }) => {
  const r = await request.get('/help');
  expect(r.status()).toBe(200);
  expect(await r.text()).toContain('QR კოდების ბეჭდვა');
  await page.goto('/admin/more');
  await expect(page.getByRole('link', { name: /Help/ })).toHaveAttribute('href', '/help');
});
