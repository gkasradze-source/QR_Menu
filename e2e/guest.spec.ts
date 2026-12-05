import { expect, test } from '@playwright/test';

const MENU = '/erdinger-batumi';

test.describe('guest menu', () => {
  test('opens on sections, a dish and its price in two taps', async ({ page }) => {
    await page.goto(MENU);
    await expect(page.getByRole('heading', { level: 1, name: 'Erdinger Batumi' })).toBeVisible();
    await expect(page.locator('.tile')).toHaveCount(4); // the empty Hookah section is not shown
    // tap 1: a section opens its dish list; tap 2: a subcategory chip
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Khinkali' }).click();
    const row = page.locator('.view:not([hidden]) .item', { hasText: 'City style Khinkali' });
    await expect(row).toBeInViewport();
    await expect(row.locator('.item-price')).toHaveText('1.90 ₾');
  });

  test('variants show labelled prices', async ({ page }) => {
    await page.goto(MENU + '#/s/' );
    await page.locator('.tile', { hasText: 'Beverages' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Vodka' }).click();
    const row = page.locator('.view:not([hidden]) .item', { hasText: 'Mont Blanc' });
    await expect(row.locator('.v')).toHaveCount(2);
    await expect(row.locator('.v').nth(0)).toContainText('250 ml');
    await expect(row.locator('.v').nth(0)).toContainText('95');
    await expect(row.locator('.v').nth(1)).toContainText('Glass 30 ml');
  });

  for (const look of ['light', 'dark']) {
    test(`wine shows glass 150 ml and bottle 750 ml (${look})`, async ({ page }) => {
      await page.goto(`/erdinger-batumi?lang=ka&home=${look}#/menu`);
      await page.locator('.tile', { hasText: 'ღვინის ბარათი' }).click();
      const row = page.locator('.view:not([hidden]) .item', { hasText: 'საფერავი' }).first();
      await expect(row.locator('.vl').nth(0)).toBeVisible();
      await expect(row.locator('.vl').nth(0)).toHaveText('ჭიქა 150 მლ');
      await expect(row.locator('.vl').nth(1)).toBeVisible();
      await expect(row.locator('.vl').nth(1)).toHaveText('ბოთლი 750 მლ');
    });
  }

  test('search finds dishes across scripts and transliterations', async ({ page }) => {
    await page.goto(MENU);
    await page.locator('#q').fill('hinkali');
    await expect(page.locator('#results .item')).toHaveCount(3);
    await page.locator('#q').fill('ხინკალი');
    await expect(page.locator('#results .item')).toHaveCount(3);
    await page.locator('#q').fill('хачапури');
    await expect(page.locator('#results .item').first()).toContainText('Khachapuri');
    await page.locator('#q').fill('zzzz');
    await expect(page.locator('#results')).toContainText('Nothing found');
    // letters that fold down to two (zzzzqq -> "zk") must not match inside a word like Danzka
    await page.locator('#q').fill('zzzzqq');
    await expect(page.locator('#results .item')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Browse the whole menu' })).toBeVisible();
    await page.locator('#q').fill('Danzka');
    await expect(page.locator('#results-meta')).toHaveText('1 result');
    await page.locator('#q').fill('hinkali');
    await expect(page.locator('#results-meta')).toHaveText('3 results');
  });

  test('dish sheet opens, the back gesture closes it and keeps the scroll position', async ({ page }) => {
    await page.goto(MENU);
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'BBQ' }).click();
    const y = await page.evaluate(() => scrollY);
    expect(y).toBeGreaterThan(500);
    await page.locator('.view:not([hidden]) .item-btn', { hasText: 'Grilled Veal' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.sheet-title')).toHaveText('Grilled Veal');
    await expect(sheet.locator('.sheet-prices')).toContainText('35');
    await page.goBack();
    await expect(sheet).toBeHidden();
    expect(Math.abs((await page.evaluate(() => scrollY)) - y)).toBeLessThan(5);
    // the close button agrees with history: no stale entry left behind
    await page.locator('.view:not([hidden]) .item-btn', { hasText: 'Grilled Veal' }).click();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();
    expect(page.url()).not.toContain('/i/');
  });

  test('the dish sheet shows the dish in Georgian for the waiter', async ({ page }) => {
    await page.goto(MENU + '?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Soups' }).click();
    await page.locator('.view:not([hidden]) .item-btn', { hasText: 'Tatariakhli' }).click();
    const sheet = page.locator('#sheet');
    await sheet.getByRole('button', { name: 'Show to the waiter' }).click();
    await expect(sheet.locator('.waiter-card')).toBeVisible();
    await expect(sheet.locator('.waiter-name')).toHaveAttribute('lang', 'ka');
    await expect(sheet.locator('.waiter-name')).not.toHaveText('Tatariakhli');
    await expect(sheet.locator('.sheet-title')).toBeHidden();
    await sheet.getByRole('button', { name: 'Back to the dish' }).click();
    await expect(sheet.locator('.sheet-title')).toBeVisible();
  });

  test('language switch rewrites the page in place, keeps scroll and the open sheet, and is remembered', async ({ page }) => {
    await page.goto(MENU);
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Soups' }).click();
    const rowTop = async (name: string) => (await page.locator('.view:not([hidden]) .item', { hasText: name }).boundingBox())!.y;
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const before = await rowTop('Tatariakhli');
    await page.locator('.view:not([hidden]) .item-btn', { hasText: 'Tatariakhli' }).click();
    await expect(page.locator('#sheet .sheet-title')).toHaveText('Tatariakhli');
    await page.locator('#lang-btn').click();
    await page.getByRole('button', { name: 'Русский' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('#sheet')).toBeVisible();
    await expect(page.locator('#sheet .sheet-title')).toHaveText('Татариахли');
    await page.goBack();
    await expect(page.locator('#sheet')).toBeHidden();
    // the row the guest was looking at stays where it was on screen
    // (a font file for the new letters can land a moment later; the row is put back once it has)
    await expect.poll(async () => Math.abs((await rowTop('Татариахли')) - before)).toBeLessThan(5);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('#lang-short')).toHaveText('RU');
  });

  test('an explicit ?lang= wins over the phone language', async ({ page }) => {
    await page.goto(MENU + '?lang=ka');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ka');
    await expect(page.locator('.tile').first()).toContainText('კერძები');
  });

  test('both looks render the same menu, from versioned style and script files', async ({ page }) => {
    for (const [look, list] of [['light', 'typeset'], ['dark', 'night']] as const) {
      await page.goto(`${MENU}?home=${look}#/menu`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', list);
      await expect(page.locator('.tile')).toHaveCount(4); // the empty Hookah section is not shown
      const css = await page.locator('link[rel=stylesheet]').getAttribute('href');
      expect(css).toMatch(new RegExp(`^/assets/${look}-[a-z0-9]+\\.css$`));
      const res = await page.request.get(css!);
      expect(res.headers()['cache-control']).toContain('immutable');
    }
    expect(await page.locator('style').count()).toBe(0);
    await expect(page.locator('script[src^="/assets/menu-"]')).toHaveCount(1);
  });

  test('the dark look is near-black on every page', async ({ page }) => {
    await page.goto(`${MENU}?home=dark`);
    await page.goto(`${MENU}?home=dark#/menu`);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(11, 9, 6)');
  });

  test('info sheet shows hours, address and phone', async ({ page }) => {
    await page.goto(MENU);
    await page.getByRole('button', { name: 'Info' }).click();
    const info = page.locator('#info');
    await expect(info).toBeVisible();
    await expect(info).toContainText('10:00');
    await expect(info.locator('a[href^="tel:"]')).toHaveAttribute('href', 'tel:599414669');
    await page.goBack();
    await expect(info).toBeHidden();
  });

  test('round photos: three dishes per group, "more" shows the rest, a dish still opens its card', async ({ page }) => {
    await page.goto(MENU + '?layout=rounds&lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    const view = page.locator('.view.list:not([hidden])');
    const apps = view.locator('.rg', { has: page.getByRole('heading', { name: 'Appetizers' }) });
    await expect(view.locator('.rg').first()).toBeVisible();
    await expect(apps.locator('.item:visible')).toHaveCount(3);
    await expect(apps.locator('.sec-chip')).toHaveCount(0);
    const hidden = await apps.locator('.item.rg-x').count();
    expect(hidden).toBeGreaterThan(0);
    await apps.getByRole('button', { name: `${hidden} more` }).click();
    await expect(apps.locator('.item:visible')).toHaveCount(3 + hidden);
    await apps.locator('.item').first().locator('.item-btn').click();
    await expect(page.locator('#sheet')).toBeVisible();
  });
});

