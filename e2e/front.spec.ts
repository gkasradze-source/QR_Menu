import { expect, test } from '@playwright/test';

// The front page: the owner sets a headline and tiles, guests land on it and the tiles lead into the menu.
test('owner turns on the front page; tiles lead to a category, a page of their own and the full menu', async ({ page, browser }) => {
  await page.goto('/admin/look');
  await page.locator('input[name=look][value=dark]').check();
  await page.getByRole('button', { name: 'Save look' }).click();
  await expect(page.locator('.notice')).toContainText('new look');
  await page.goto('/admin/front');
  await page.getByLabel('Show the front page to guests').check();
  await page.locator('input[name="headline.en"]').fill('Erdinger');
  await page.locator('input[name="tagline.en"]').fill('Batumi');
  const tiles = page.locator('[data-tile]');
  await tiles.nth(1).locator('select').selectOption('page');
  await expect(tiles.nth(1).locator('textarea[name="t1.body.en"]')).toBeVisible();
  await page.locator('input[name="t1.title.en"]').fill('Live sports');
  await page.locator('textarea[name="t1.body.en"]').fill('UFC tonight\n23:00');
  await page.getByRole('button', { name: 'Save front page' }).click();
  await expect(page.locator('.notice')).toContainText('Guests see the new front page');

  try {
  const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:8787', locale: 'en-US', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const g = await ctx.newPage();
  await g.goto('/erdinger-batumi?lang=en');
  await expect(g.locator('html')).toHaveAttribute('data-home', 'dark');
  await expect(g.locator('.lp-headline')).toHaveText('Erdinger');
  await expect(g.locator('.lp-tile')).toHaveCount(await tiles.count());
  // a category tile opens its section
  await g.locator('.lp-tile').first().click();
  await expect(g).toHaveURL(/#\/s\//);
  await g.locator('.view:not([hidden]) .list-bar .back').click();
  await expect(g.locator('.landing')).toBeVisible();
  // the owner's page keeps line breaks and follows the language switch
  await g.getByRole('link', { name: /Live sports/i }).click();
  await expect(g.locator('.lp-page-body')).toHaveText('UFC tonight\n23:00');
  await g.goBack();
  await g.locator('.menu-btn').click();
  await expect(g).toHaveURL(/#\/menu$/);
  await expect(g.locator('.sections')).toBeVisible();
  await g.locator('#q').fill('khachapuri');
  await expect(g.locator('#results')).toContainText(/khachapuri/i);
  await ctx.close();
  } finally {
  // off again, so the other guest tests see the menu as before
  await page.goto('/admin/front');
  await page.getByLabel('Show the front page to guests').uncheck();
  await page.getByRole('button', { name: 'Save front page' }).click();
  await expect(page.locator('.notice')).toContainText('don’t see the front page');
  await page.goto('/admin/look');
  await page.locator('input[name=look][value=light]').check();
  await page.getByRole('button', { name: 'Save look' }).click();
  }
});
