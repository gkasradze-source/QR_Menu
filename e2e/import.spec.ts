import { expect, test, type Page } from '@playwright/test';

async function guestRow(page: Page, sub: string, name: string | RegExp) {
  await page.goto('/erdinger-batumi?lang=ka');
  await page.locator('.tile', { hasText: 'კერძები' }).click();
  await page.locator('.view.list:not([hidden]) .chip', { hasText: sub }).click();
  return page.locator('.view:not([hidden]) .item', { hasText: name });
}

test.describe.serial('import from a POS export', () => {
  test('xlsx with different columns: map, preview, acknowledge, apply', async ({ page }) => {
    await page.goto('/admin/import');
    await page.locator('#file').setInputFiles('e2e/fixtures/pos-a.xlsx');
    await expect(page.locator('#file-status')).toHaveText('9 rows found.');
    // first upload of this format: guessed mapping, owner checks it
    await expect(page.locator('#col-name')).toHaveValue('Item name');
    await expect(page.locator('#col-price')).toHaveValue('Price GEL');
    await expect(page.locator('#col-posId')).toHaveValue('Article');
    await page.locator('#col-category').selectOption('Section');
    await page.locator('#col-sizeLabel').selectOption('Size');
    await page.locator('#map-pos').fill('Spacem');
    await page.getByRole('button', { name: 'Preview changes' }).click();
    const preview = page.locator('#preview');
    await expect(preview).toContainText('7 items from 9 rows');
    await expect(preview).toContainText('ჩიზქეიქი'); // new
    await expect(preview.locator('li', { hasText: 'ხინკალი ქალაქური' })).toContainText('1.90 ₾ → 2.10 ₾');
    // the file is much smaller than the menu: Apply stays off until the owner ticks the warning
    const apply = page.getByRole('button', { name: 'Apply to the menu' });
    await expect(apply).toBeDisabled();
    await page.locator('.ack[value="count_drop"]').check();
    await expect(apply).toBeEnabled();
    await apply.click();
    await expect(page.getByRole('status').filter({ hasText: 'The menu is updated' })).toContainText('1 new');
    await expect((await guestRow(page, 'ხინკალი', 'ხინკალი ქალაქური')).locator('.item-price')).toHaveText('2.10 ₾');
    // missing from one file is not enough to disappear
    await expect(await guestRow(page, 'მაყალი', 'ღორის მწვადი')).toBeVisible();
  });

  test('second import: mapping is remembered, a rename keeps the photo', async ({ page }) => {
    await page.goto('/admin/import');
    await page.locator('#file').setInputFiles('e2e/fixtures/pos-b.csv');
    await expect(page.locator('#map-note')).toContainText('“Spacem”');
    await expect(page.locator('#col-category')).toHaveValue('Section');
    await page.getByRole('button', { name: 'Preview changes' }).click();
    await expect(page.locator('#preview li', { hasText: 'ხინკალი ქალაქური (კლასიკური)' })).toContainText('renamed from ხინკალი ქალაქური');
    await page.locator('.ack[value="count_drop"]').check();
    await page.getByRole('button', { name: 'Apply to the menu' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'The menu is updated' })).toBeVisible();
    const row = await guestRow(page, 'ხინკალი', 'ხინკალი ქალაქური (კლასიკური)');
    await expect(row.locator('img.thumb')).toBeVisible();
  });

  test('a file with errors cannot be applied', async ({ page }) => {
    await page.goto('/admin/import');
    await page.locator('#file').setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('Article,Item name,Section,Price GEL\nX1,ტესტი,სუპები,-5\nX2,ტესტი 2,სუპები,abc\n') });
    await page.locator('#col-category').selectOption('Section');
    await page.getByRole('button', { name: 'Preview changes' }).click();
    await expect(page.locator('#preview [role=alert]')).toContainText('Fix these');
    await expect(page.getByRole('button', { name: 'Apply to the menu' })).toBeDisabled();
  });

  test('rollback restores the menu from before the first import', async ({ page }) => {
    await page.goto('/admin/import');
    const baseline = page.locator('#snapshots li', { hasText: 'before the first import' });
    await baseline.getByRole('button', { name: 'Roll back' }).click();
    await baseline.getByRole('button', { name: 'Tap again to roll back' }).click();
    await expect(page.locator('#snapshots li', { hasText: 'before the first import' }).locator('.pill.ok')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#snapshots .pill.ok')).toHaveCount(1); // the newer version is no longer "current"
    await expect(page.locator('#rollback-status')).toContainText('Rolled back');
    const row = await guestRow(page, 'ხინკალი', 'ხინკალი ქალაქური');
    await expect(row.locator('.item-price')).toHaveText('1.90 ₾');
    await expect(row).not.toContainText('კლასიკური');
    await expect(row.locator('img.thumb')).toBeVisible(); // photos are admin-owned and survive rollback
  });

  test('a dish added by hand survives every import and the rollback', async ({ page }) => {
    const row = await guestRow(page, 'ხინკალი', 'სადღეისო ხინკალი');
    await expect(row.locator('.item-price')).toHaveText('2.50 ₾');
  });
});
