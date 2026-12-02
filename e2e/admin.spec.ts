import { expect, test } from '@playwright/test';

test.describe('admin', () => {
  test('health panel links to filtered lists', async ({ page }) => {
    await page.goto('/admin');
    const health = page.locator('.health');
    await expect(health.locator('a')).toHaveCount(4);
    await health.getByText('have a photo').click();
    await expect(page).toHaveURL(/filter=nophoto/);
    await expect(page.locator('.it').first()).toBeVisible();
  });

  test('dish editor: description and translations, tag, price override; guests see it', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'სალათები' }).click();
    await page.getByRole('link', { name: /ბერძნული სალათი/ }).click();
    await page.getByLabel('Description in Georgian').fill('პომიდორი, კიტრი, ფეტა');
    await page.locator('#desc-en').fill('Tomato, cucumber, feta');
    await page.locator('#desc-ru').fill('Помидоры, огурцы, фета');
    await page.getByLabel('Vegetarian').check();
    await page.getByLabel(/Override price/).fill('18.50');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Saved');
    await expect(page.getByLabel(/Override price/)).toHaveValue('18.50');

    await page.goto('/erdinger-batumi?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.sub-list:not([hidden]) .sub', { hasText: 'Salads' }).click();
    const row = page.locator('.view:not([hidden]) .item', { hasText: 'Greek Salad' });
    await expect(row.locator('.item-price')).toHaveText('18.50 ₾');
    await expect(row.locator('.item-desc')).toHaveText('Tomato, cucumber, feta');
    await row.click();
    await expect(page.locator('#sheet .sheet-tags')).toContainText('Vegetarian');
  });

  test('a photo uploaded on the phone is resized and shown to guests', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'ხინკალი' }).click();
    await page.getByRole('link', { name: /ხინკალი ქალაქური/ }).click();
    await page.locator('#photo-file').setInputFiles('e2e/fixtures/khinkali.png');
    await expect(page.locator('#photo-status')).toHaveText('Photo saved.');
    const src = await page.locator('#photo').getAttribute('src');
    expect(src).toMatch(/^\/media\/p\/[a-f0-9]{24}-400\.webp$/);
    const res = await page.request.get(src!.replace('-400', '-800'));
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toContain('immutable');
    await page.goto('/erdinger-batumi?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.sub-list:not([hidden]) .sub', { hasText: 'Khinkali' }).click();
    await expect(page.locator('.view:not([hidden]) .item', { hasText: 'City style Khinkali' }).locator('img.thumb')).toBeVisible();
  });

  test('sold out from the menu list shows on the guest page', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'წვნიანები' }).click();
    await page.getByRole('button', { name: /Mark თათარიახლი sold out/ }).click();
    await expect(page.getByRole('button', { name: /Mark თათარიახლი available/ })).toBeVisible();
    await page.goto('/erdinger-batumi?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.sub-list:not([hidden]) .sub', { hasText: 'Soups' }).click();
    await expect(page.locator('.view:not([hidden]) .item.sold-out', { hasText: 'Tatariakhli' })).toBeVisible();
  });

  test('QR page links scan codes to the menu', async ({ page }) => {
    await page.goto('/admin/qr');
    const link = page.locator('.qr-card a').first();
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^\/t\/[a-z2-9]{7}$/);
    const res = await page.request.get(href!, { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    expect(res.headers()['location']).toBe('/erdinger-batumi');
  });

  test('writes from another origin are refused', async ({ page }) => {
    const res = await page.request.post('/api/admin/import/rollback', { headers: { Origin: 'https://evil.example' }, data: { snapshotId: 'x' } });
    expect(res.status()).toBe(403);
  });
});
