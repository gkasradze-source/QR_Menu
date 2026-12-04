import { expect, test } from '@playwright/test';

// Reviews, allergens and calories: the owner turns them on, a guest uses them.
test('owner turns on reviews; a guest rates and filters allergens', async ({ page, browser }) => {
  await page.goto('/admin');
  const itemHref = await page.locator('a[href^="/admin/item/"]:not([href$="/new"])').first().getAttribute('href');
  await page.goto(itemHref!);
  await page.locator('input[name="allergen"][value="milk"]').check();
  await expect(page.locator('input[name="allergens_checked"]')).toBeChecked();
  await page.getByLabel('Calories per portion, kcal').fill('six hundred');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('not a calorie count');
  await page.locator('input[name="allergen"][value="milk"]').check();
  await page.getByLabel('Calories per portion, kcal').fill('640');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/saved=1/);

  await page.goto('/admin/reviews');
  await page.getByLabel('Your Google review link').fill('https://evil.example/review');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toContainText('Google review link');
  await page.getByLabel('Ask guests to rate their visit').check();
  await page.getByLabel('Your Google review link').fill('https://g.page/r/test/review');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('Saved');

  await page.goto('/admin/qr');
  const tableHref = await page.locator('.qr-card:has(input[name="label"][value^="Table"]) a[href^="/t/"]').last().getAttribute('href');

  const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:8787', locale: 'en-US', viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const g = await ctx.newPage();
  // a table's QR code opens the plain menu: no table in the address, no waiter bar
  await g.goto(tableHref!);
  await expect(g).toHaveURL(/\/erdinger-batumi$/);
  await expect(g.locator('#tbar')).toHaveCount(0);
  await g.goto('/erdinger-batumi?lang=en');
  await expect(g.locator('.rate-card')).toBeVisible();

  // a low rating goes to the manager, with Google still offered small
  await g.locator('.rate-card [data-rate="2"]').click();
  await expect(g.locator('#fx')).toContainText('Send to the manager');
  await expect(g.locator('#fx a[href="https://g.page/r/test/review"]')).toBeVisible();
  await g.locator('#fx textarea').fill('Soup was cold');
  await g.getByRole('button', { name: 'Send to the manager' }).click();
  await expect(g.locator('#fx')).toContainText(/Thank you/);
  await g.keyboard.press('Escape');

  // allergy filter marks the dish, the dish card lists the allergen and calories
  await g.locator('.al-open').click();
  await g.locator('#fx .al-chip', { hasText: 'Milk' }).click();
  await g.getByRole('button', { name: 'Show the menu' }).click();
  await expect(g.locator('.al-open')).toContainText('Avoiding 1');
  const id = itemHref!.split('/').pop();
  await g.goto(`/erdinger-batumi?lang=en#/i/${id}`);
  await expect(g.locator('.sheet-allergens')).toContainText('Milk');
  await expect(g.locator('.sheet-kcal')).toHaveText('640 kcal');
  await g.keyboard.press('Escape');

  await ctx.close();

  await page.goto('/admin/reviews');
  await expect(page.locator('.review').first()).toContainText('Soup was cold');
});
