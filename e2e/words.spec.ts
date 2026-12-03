import { expect, test } from '@playwright/test';

// The owner's own wording, an own dish tag and hours in a second language, as guests see them.
test('owner rewords a button, adds a tag and writes hours in English; guests see them per language', async ({ page, browser }) => {
  await page.goto('/admin/words');
  const back = page.locator('li').filter({ hasText: 'Back button' });
  await back.locator('summary').click();
  await back.locator('input[name="u:back.en"]').fill('Return');
  await page.locator('li').filter({ hasText: 'Search box hint' }).locator('summary').click();
  await page.locator('input[name="u:searchCount.en"]').fill('Search everything');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toContainText('Search box hint');

  await page.goto('/admin/tags');
  await page.locator('input[name="add.en"]').fill('Housemade');
  await page.locator('input[name="add.ka"]').fill('ჩამოსასხმელი');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('new tag names');

  await page.goto('/admin');
  const itemHref = await page.locator('a[href^="/admin/item/"]:not([href$="/new"])').first().getAttribute('href');
  await page.goto(itemHref!);
  await page.getByLabel('Housemade').check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/saved=1/);

  await page.goto('/admin/settings');
  const hoursMain = await page.locator('#hours').inputValue();
  await page.locator('#hours').fill(hoursMain || 'ყოველდღე 12:00–02:00');
  await page.locator('details.other-langs').nth(1).locator('summary').click();
  await page.locator('textarea[name="hours.en"]').fill('Every day 12:00–02:00');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('Saved');

  try {
    const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:8787', locale: 'en-US' });
    const g = await ctx.newPage();
    await g.goto('/erdinger-batumi?lang=en');
    await g.locator('.tile').first().click();
    await expect(g.locator('.view:not([hidden]) .list-bar .back .sr-only')).toHaveText('Return');
    await g.locator('#info-btn').click();
    await expect(g.locator('#info .pre')).toHaveText('Every day 12:00–02:00');
    await g.goto('/erdinger-batumi?lang=en');
    // the tag shows on the dish card, in the guest's language after a switch
    await g.locator('#q').fill('housemade');
    await expect(g.locator('#results [data-item]')).toHaveCount(1);
    await g.locator('#results [data-item]').first().click();
    await expect(g.locator('.sheet-tags')).toContainText('Housemade');
    await g.locator('#sheet [data-close]').click();
    await g.locator('#lang-btn').click();
    await g.locator('.lang-opt[data-lang=ru]').click();
    await expect(g.locator('.view:not([hidden]) .back .sr-only').first()).toHaveText('Назад');
    await ctx.close();
  } finally {
    // back to the built-in wording and tags, so other tests see the menu as before
    await page.goto('/admin/words');
    await page.locator('li').filter({ hasText: 'Back button' }).locator('summary').click();
    await page.locator('input[name="u:back.en"]').fill('');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.goto('/admin/tags');
    await page.getByLabel('Remove this tag (it comes off its dishes)').check();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('None yet.')).toBeVisible();
    await page.goto('/admin/settings');
    await page.locator('details.other-langs').nth(1).locator('summary').click();
    await page.locator('textarea[name="hours.en"]').fill('');
    await page.getByRole('button', { name: 'Save' }).click();
  }
});
