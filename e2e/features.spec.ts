import { expect, test } from '@playwright/test';

// Reviews, allergens and calories, and waiter calls: the owner turns them on, a guest at a table uses them.
test('owner turns on reviews and waiter calls; a guest at a table rates, filters allergens and calls', async ({ page, browser }) => {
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

  await page.goto('/admin/calls');
  await page.getByLabel('Let guests call a waiter from the menu').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('#staff-url')).toHaveValue(/\/staff\/[a-z2-9]{24}$/);
  const staffUrl = await page.locator('#staff-url').inputValue();

  await page.goto('/admin/qr');
  const tableHref = await page.locator('.qr-card:has(input[name="label"][value^="Table"]) a[href^="/t/"]').last().getAttribute('href');

  const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:8787', locale: 'en-US', viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const g = await ctx.newPage();
  // the plain menu link shows no table bar
  await g.goto('/erdinger-batumi?lang=en');
  await expect(g.locator('.rate-card')).toBeVisible();
  await expect(g.locator('#tbar')).toBeHidden();
  // a table's code does, and the code leaves the address bar
  await g.goto(tableHref!);
  await expect(g.locator('#tbar')).toBeVisible();
  expect(g.url()).not.toContain('?t=');
  await g.goto('/erdinger-batumi?lang=en');
  await expect(g.locator('#tbar')).toBeVisible();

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

  // call the waiter; staff see it and answer; the guest sees the answer
  await g.goto('/erdinger-batumi?lang=en');
  await g.locator('[data-call="waiter"]').click();
  await expect(g.locator('#fx')).toContainText('Waiter called');
  const staff = await ctx.newPage();
  await staff.goto(staffUrl);
  const card = staff.locator('.call').first();
  await expect(card).toContainText('Waiter');
  await card.getByRole('button').first().click();
  await expect(g.locator('#fx')).toContainText('Seen by the staff', { timeout: 15000 });
  await ctx.close();

  await page.goto('/admin/reviews');
  await expect(page.locator('.review').first()).toContainText('Soup was cold');
});
