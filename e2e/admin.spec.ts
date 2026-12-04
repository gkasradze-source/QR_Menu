import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { OWNER } from './global-setup';

const local = (cmd: string) => execSync(`npx wrangler ${cmd}`, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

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
    await page.locator('summary', { hasText: 'Salads' }).click();
    await page.getByRole('link', { name: /Greek Salad/ }).click();
    await page.getByLabel('Description in Georgian').fill('პომიდორი, კიტრი, ფეტა');
    await page.locator('#desc-en').fill('Tomato, cucumber, feta');
    await page.locator('#desc-ru').fill('Помидоры, огурцы, фета');
    await page.getByLabel('Vegetarian').check();
    await page.getByLabel(/Your price/).fill('18.50');
    // the preview at the top follows the form before saving
    await expect(page.locator('#gp-desc')).toHaveText('პომიდორი, კიტრი, ფეტა');
    await expect(page.locator('#gp-prices')).toHaveText('18.50 ₾');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Saved');
    await expect(page.getByLabel(/Your price/)).toHaveValue('18.50');

    await page.goto('/erdinger-batumi?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Salads' }).click();
    const row = page.locator('.view:not([hidden]) .item', { hasText: 'Greek Salad' });
    await expect(row.locator('.item-price')).toHaveText('18.50 ₾');
    await expect(row.locator('.item-desc')).toHaveText('Tomato, cucumber, feta');
    await row.click();
    await expect(page.locator('#sheet .sheet-tags')).toContainText('Vegetarian');
  });

  test('a photo uploaded on the phone is resized and shown to guests', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'Khinkali' }).click();
    await page.getByRole('link', { name: /City style Khinkali/ }).click();
    await page.locator('#photo-file').setInputFiles('e2e/fixtures/khinkali.png');
    // the owner frames the photo: zoom in a little, then use it
    const dialog = page.locator('dialog.crop-dialog');
    await expect(dialog).toBeVisible();
    await dialog.locator('input[type=range]').fill('1.5');
    await dialog.getByRole('button', { name: 'Use photo' }).click();
    await expect(page.locator('#photo-status')).toHaveText('Photo saved.');
    const src = await page.locator('#photo').getAttribute('src');
    expect(src).toMatch(/^\/media\/p\/[a-f0-9]{24}-400\.webp$/);
    const res = await page.request.get(src!.replace('-400', '-800'));
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toContain('immutable');
    await page.goto('/erdinger-batumi?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Khinkali' }).click();
    await expect(page.locator('.view:not([hidden]) .item', { hasText: 'City style Khinkali' }).locator('img.thumb')).toBeVisible();
  });

  test('sold out from the menu list shows on the guest page', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'Soups' }).click();
    await page.getByRole('button', { name: /Mark Tatariakhli sold out/ }).click();
    await expect(page.getByRole('button', { name: /Mark Tatariakhli available/ })).toBeVisible();
    await page.goto('/erdinger-batumi?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Soups' }).click();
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
  test('a dish added by hand appears for guests, can be edited and removed', async ({ page }) => {
    await page.goto('/admin');
    await page.getByRole('link', { name: 'Add a dish', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/item\/new/);
    await page.getByLabel('Where it goes').selectOption({ label: 'Dishes › Khinkali (Georgian dumpling)' });
    await page.getByLabel('Name in Georgian').fill('სადღეისო ხინკალი');
    await page.getByLabel(/Price 1/).fill('2,40');
    await page.getByRole('button', { name: 'Add to the menu' }).click();
    await expect(page.getByRole('status')).toContainText('Added to the menu');
    await expect(page.getByText('added by hand')).toBeVisible();
    // its own price, edited directly; an English name
    await page.locator('input[name^="sprice:"]').fill('2.50');
    await page.locator('#name-en').fill('Khinkali of the day');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Saved');
    await page.goto('/erdinger-batumi?lang=en');
    await page.locator('.tile', { hasText: 'Dishes' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Khinkali' }).click();
    await expect(page.locator('.view:not([hidden]) .item', { hasText: 'Khinkali of the day' }).locator('.item-price')).toHaveText('2.50 ₾');

    // a second one, removed again
    await page.goto('/admin/item/new');
    await page.getByLabel('Where it goes').selectOption({ label: 'Dishes › Khinkali (Georgian dumpling)' });
    await page.getByLabel('Name in Georgian').fill('დროებითი');
    await page.getByLabel(/Price 1/).fill('1');
    await page.getByRole('button', { name: 'Add to the menu' }).click();
    await page.getByLabel('Yes, remove this dish').check();
    await page.getByRole('button', { name: 'Remove from the menu' }).click();
    await expect(page.getByRole('status')).toContainText('Dish removed');
    await page.goto('/erdinger-batumi?lang=ka');
    await expect(page.locator('.item', { hasText: 'დროებითი' })).toHaveCount(0);
  });

  test('sizes from presets on a POS dish; removing it, and putting it back', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'Appetizers' }).click();
    await page.getByRole('link', { name: /Garlic Bread/ }).click();
    const url = page.url();
    // the POS size gets a label guests see; a second size comes from a preset
    await page.locator('input[name^="slabel:"]').fill('full portion');
    await page.locator('summary', { hasText: 'Size presets' }).click();
    await page.locator('.presets .chip', { hasText: /^half portion$/ }).click();
    await expect(page.locator('input[name="nlabel"]').first()).toHaveValue('half portion');
    await expect(page.locator('input[name="nprice"]').first()).toBeFocused();
    await page.locator('input[name="nprice"]').first().fill('4');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Saved');

    await page.goto('/erdinger-batumi?lang=ru');
    await page.locator('.tile', { hasText: 'Блюда' }).click();
    await page.locator('.view.list:not([hidden]) .chip', { hasText: 'Апетайзеры' }).click();
    const row = page.locator('.view:not([hidden]) .item', { hasText: 'Чесночный хлеб' });
    await expect(row.locator('.v')).toHaveCount(2);
    await expect(row.locator('.v').nth(0)).toContainText('Полная порция');
    await expect(row.locator('.v').nth(1)).toContainText('Пол порции');

    // a dish from the POS can be removed too, and put back from Removed dishes
    await page.goto(url);
    await page.getByLabel('Yes, remove this dish').check();
    await page.getByRole('button', { name: 'Remove from the menu' }).click();
    await expect(page.getByRole('status')).toContainText('Dish removed');
    await page.goto('/erdinger-batumi?lang=ka');
    await expect(page.locator('.item', { hasText: 'ნივრიანი პური' })).toHaveCount(0);
    await page.goto('/admin/removed');
    await page.getByRole('button', { name: /Put Garlic Bread back/ }).click();
    await expect(page.getByRole('status')).toContainText('Back on the menu');
    await page.goto('/erdinger-batumi?lang=ka');
    await expect(page.locator('.item', { hasText: 'ნივრიანი პური' })).toHaveCount(1);
  });

  test('scans overview on the admin home counts table scans by day and language', async ({ page, browser }) => {
    await page.goto('/admin/qr');
    const href = (await page.locator('.qr-card a').first().getAttribute('href'))!;
    const guest = await browser.newContext({ locale: 'ru-RU' });
    await guest.request.get(href, { maxRedirects: 0, headers: { 'Accept-Language': 'ru-RU,ru;q=0.9' } });
    await guest.close();
    await page.goto('/admin');
    const scans = page.locator('section', { has: page.getByRole('heading', { name: 'Menu scans, last 14 days' }) });
    await expect(scans).toBeVisible();
    await expect(scans.locator('.big')).not.toHaveText('0');
    await expect(scans.locator('.split').first()).toContainText('Russian');
    await expect(scans.locator('.spark li')).toHaveCount(14);
  });

  test('getting started lists what a new owner should do first', async ({ page }) => {
    await page.goto('/admin');
    const start = page.locator('section', { has: page.getByRole('heading', { name: /Getting started/ }) });
    await expect(start).toBeVisible();
    await expect(start.getByRole('link', { name: 'Choose the look' })).toHaveAttribute('href', '/admin/look');
  });

  test('a user changes their own password; the old one stops working', async ({ page, browser }) => {
    const NEW = 'a-brand-new-password-1';
    await page.goto('/admin/more');
    await page.getByRole('link', { name: 'Your account', exact: true }).click();
    await page.getByLabel('Current password').fill('wrong-password');
    await page.getByLabel('New password', { exact: true }).fill(NEW);
    await page.getByLabel('New password again').fill(NEW);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('alert')).toContainText('current password is not right');
    await page.getByLabel('Current password').fill(OWNER.password);
    await page.getByLabel('New password', { exact: true }).fill(NEW);
    await page.getByLabel('New password again').fill(NEW);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('status')).toContainText('Password changed');
    // this session stays signed in
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin$/);
    // a fresh phone: the old password fails, the new one works
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await p2.goto('/admin/login');
    await p2.getByLabel('Email').fill(OWNER.email);
    await p2.getByLabel('Password').fill(OWNER.password);
    await p2.getByRole('button', { name: 'Sign in' }).click();
    await expect(p2.getByRole('alert')).toContainText('don’t match');
    await other.close();
    // the new one is the password now: it is accepted as the current one to put the old one back
    // (sign-ins are rate limited per IP, so the suite keeps them few)
    await page.goto('/admin/account');
    await page.getByLabel('Current password').fill(NEW);
    await page.getByLabel('New password', { exact: true }).fill(OWNER.password);
    await page.getByLabel('New password again').fill(OWNER.password);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('status')).toContainText('Password changed');
  });

  test('an owner sets a new password for a teammate who forgot theirs', async ({ page, browser }) => {
    const EMAIL = `editor-${Date.now()}@example.test`;
    await page.goto('/admin/team');
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Name').fill('Nino');
    await page.getByLabel('First password').fill('first-password-1');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('status')).toContainText(`Added ${EMAIL}`);
    await page.getByText('Set a new password for Nino').click();
    const form = page.locator('details[open] form');
    await form.getByLabel('New password').fill('reset-password-22');
    await form.getByRole('button', { name: 'Set password' }).click();
    await expect(page.getByRole('status')).toContainText(`New password set for ${EMAIL}`);
    const other = await browser.newContext();
    const p2 = await other.newPage();
    await p2.goto('/admin/login');
    await p2.getByLabel('Email').fill(EMAIL);
    await p2.getByLabel('Password').fill('reset-password-22');
    await p2.getByRole('button', { name: 'Sign in' }).click();
    await expect(p2).toHaveURL(/\/admin$/);
    // editors don't manage the team
    await p2.goto('/admin/more');
    await expect(p2.getByRole('link', { name: /^Team/ })).toHaveCount(0);
    await other.close();
  });

  test('name and logo: the owner sets them under Look and guests see them in every version', async ({ page }) => {
    await page.goto('/admin/look');
    const original = await page.getByLabel('Restaurant name').inputValue();
    await page.getByLabel('Restaurant name').fill('Erdinger Test Garden');
    await expect(page.locator('#brand-preview .bp-name').first()).toHaveText('Erdinger Test Garden');
    await page.locator('#logo-file').setInputFiles('e2e/fixtures/khinkali.png');
    await expect(page.locator('#logo-status')).toContainText('Logo saved');
    await page.getByLabel('The logo already shows the name').check();
    await page.getByRole('button', { name: 'Save name and logo' }).click();
    await expect(page.getByRole('status').first()).toContainText('Guests see the new name');
    for (const t of ['typeset', 'night', 'compass']) {
      await page.goto(`/erdinger-batumi?theme=${t}&lang=en`);
      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toHaveAccessibleName('Erdinger Test Garden');
      const logo = title.locator('img.brand-logo');
      await expect(logo).toBeVisible();
      expect(await logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      await expect(page.locator('.bar img.brand-logo')).toBeVisible();
      await expect(page).toHaveTitle(/Erdinger Test Garden/);
    }
    // remove the logo: the text name comes back
    await page.goto('/admin/look');
    await page.getByRole('button', { name: 'Remove logo' }).click();
    await expect(page.locator('#logo-status')).toContainText('Logo removed');
    await page.getByLabel('Restaurant name').fill(original);
    await page.getByRole('button', { name: 'Save name and logo' }).click();
    await page.goto('/erdinger-batumi?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(original);
    await expect(page.locator('img.brand-logo')).toHaveCount(0);
  });

  test('forgot password: an emailed link sets a new password once and signs the person out', async ({ page, browser }) => {
    const EMAIL = `forgot-${Date.now()}@example.test`;
    await page.goto('/admin/team');
    await page.getByLabel('Email').fill(EMAIL);
    await page.getByLabel('Name').fill('Lasha');
    await page.getByLabel('First password').fill('first-password-1');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('status')).toContainText(`Added ${EMAIL}`);
    local(`d1 execute DB --local --command "DELETE FROM login_attempts"`);

    const other = await browser.newContext();
    const p2 = await other.newPage();
    await p2.goto('/admin/login');
    await p2.getByRole('link', { name: 'Forgot your password?' }).click();
    // an unknown email gets the same answer, so the page can't be used to find accounts
    await p2.getByLabel('Email').fill('nobody-here@example.test');
    await p2.getByRole('button', { name: 'Send me a link' }).click();
    await expect(p2.getByRole('status').first()).toContainText('Check your inbox');
    await p2.goto('/admin/forgot');
    await p2.getByLabel('Email').fill(EMAIL.toUpperCase());
    await p2.getByRole('button', { name: 'Send me a link' }).click();
    await expect(p2.getByRole('status').first()).toContainText('Check your inbox');
    let mail: { to: string; text: string } | null = null;
    await expect.poll(() => {
      try { mail = JSON.parse(local('r2 object get qr-menu-media/outbox/latest.json --local --pipe')); } catch { mail = null; }
      return mail?.to;
    }, { timeout: 15_000 }).toBe(EMAIL);
    const link = /https?:\/\/\S+\/admin\/reset\?token=[0-9a-f]{64}/.exec(mail!.text)![0];
    await p2.goto(link);
    await expect(p2.getByText(EMAIL)).toBeVisible();
    await p2.getByLabel('New password', { exact: true }).fill('recovered-pass-77');
    await p2.getByLabel('New password again').fill('recovered-pass-77');
    await p2.getByRole('button', { name: 'Save new password' }).click();
    await expect(p2).toHaveURL(/\/admin\/login\?reset=1/);
    await expect(p2.getByRole('status')).toContainText('Password changed');
    await p2.getByLabel('Email').fill(EMAIL);
    await p2.getByLabel('Password').fill('recovered-pass-77');
    await p2.getByRole('button', { name: 'Sign in' }).click();
    await expect(p2).toHaveURL(/\/admin$/);
    // the link is spent
    await p2.goto(link);
    await expect(p2.getByRole('alert')).toContainText('expired or was already used');
    await other.close();
  });

  test('the home page explains the product and leads staff to sign in', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'Restaurant sign-in' }).first().click();
    await expect(page).toHaveURL(/\/admin/);
  });

  test('the guest menu never links to the admin', async ({ page }) => {
    for (const t of ['typeset', 'night', 'compass', 'plate', 'grid']) {
      await page.goto(`/erdinger-batumi?theme=${t}`);
      await expect(page.locator('a[href*="admin"]')).toHaveCount(0);
    }
  });
});

test.describe('categories and quick actions', () => {
  test('an owner adds a category, names it in three languages and guests see it with a dish', async ({ page }) => {
    await page.goto('/admin');
    await page.getByRole('link', { name: 'Add a category', exact: true }).click();
    await page.getByLabel('Name in Georgian').fill('ცხელი სასმელები');
    await page.getByRole('button', { name: 'Add category' }).click();
    await expect(page.getByRole('status')).toContainText('Category added');
    await page.getByLabel('Name in English').fill('Hot drinks');
    await page.getByLabel('Name in Russian').fill('Горячие напитки');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Saved');
    const catUrl = page.url().replace(/\?.*$/, '');
    // move a dish into it, so guests see the section
    await page.goto('/admin/item/new');
    await page.locator('select#category').selectOption({ label: 'Hot drinks' });
    await page.locator('#name').fill('ჩაი');
    await page.locator('#price-0').fill('5');
    await page.getByRole('button', { name: 'Add to the menu' }).click();
    await expect(page.getByRole('status')).toContainText('Added to the menu');
    await page.goto('/erdinger-batumi?lang=en');
    await expect(page.locator('.tile', { hasText: 'Hot drinks' })).toBeVisible();
    expect(catUrl).toMatch(/\/admin\/category\//);
  });

  test('the ⋯ menu on a dish row removes it, with undo', async ({ page }) => {
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'Breakfast' }).click();
    const row = page.locator('.it', { hasText: 'omelette' });
    const name = (await row.locator('.nm b').innerText()).trim();
    await row.locator('.more-menu summary').click();
    await row.getByRole('button', { name: 'Remove from the menu' }).click();
    await expect(page.getByRole('status')).toContainText('Dish removed');
    await page.getByRole('link', { name: 'Undo' }).click();
    await expect(page.getByText(name).first()).toBeVisible();
  });

  test('the owner turns on Turkish and Hebrew; guests get them, Hebrew right to left', async ({ page }) => {
    await page.goto('/admin/settings');
    await page.getByLabel(/Turkish/).check();
    await page.getByLabel(/Hebrew/).check();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Saved');

    await page.goto('/erdinger-batumi?lang=tr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
    await expect(page.locator('#q')).toHaveAttribute('placeholder', /yemek ve içecekte ara/);
    // not translated yet (no API key here): dishes show in English rather than Georgian
    await expect(page.locator('.tile').first()).toContainText('Dishes');
    await page.locator('#lang-btn').click();
    await page.getByRole('button', { name: 'עברית' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('#lang-short')).toHaveText('HE');
    await page.locator('#lang-btn').click();
    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    // the dish page offers the new languages too
    await page.goto('/admin');
    await page.locator('summary', { hasText: 'Salads' }).click();
    await page.getByRole('link', { name: /Greek Salad/ }).click();
    await expect(page.locator('#name-tr')).toBeVisible();
    await expect(page.locator('#name-he')).toHaveAttribute('dir', 'rtl');

    await page.goto('/admin/settings');
    await page.getByLabel(/Turkish/).uncheck();
    await page.getByLabel(/Hebrew/).uncheck();
    await page.getByRole('button', { name: 'Save' }).click();
    await page.goto('/erdinger-batumi?lang=tr');
    await expect(page.locator('html')).not.toHaveAttribute('lang', 'tr');
  });
});

test.describe('QR codes', () => {
  test('a deleted table code still opens the menu; the design and downloads work', async ({ page, request }) => {
    await page.goto('/admin/qr');
    const card = page.locator('.qr-card').nth(1);
    const href = await card.locator('a[href^="/t/"]').getAttribute('href');
    await card.locator('summary', { hasText: 'Delete' }).click();
    await card.getByRole('button', { name: /Yes, delete/ }).click();
    await expect(page.locator(`.qr-card a[href="${href}"]`)).toHaveCount(0);
    const r = await request.get(href!, { maxRedirects: 0 });
    expect(r.status()).toBe(302);
    expect(r.headers()['location']).toBe('/erdinger-batumi');
    await page.locator('input[name="dots"][value="round"]').check();
    await page.getByRole('button', { name: 'Save design' }).click();
    await expect(page.getByRole('status')).toContainText('Saved');
    const svg = await page.request.get('/admin/qr-file?id=' + (await page.locator('[data-png]').first().getAttribute('data-png')));
    expect(svg.headers()['content-type']).toContain('image/svg+xml');
    expect(await svg.text()).toContain('<circle');
    const zip = await page.request.get('/admin/qr-file?all=1');
    expect(zip.headers()['content-type']).toBe('application/zip');
    await page.goto('/admin/qr?print&layout=tent');
    await expect(page.locator('.tent').first()).toBeVisible();
  });
});

test('the QR page shows a live print preview that follows the design form', async ({ page }) => {
  await page.goto('/admin/qr');
  const card = page.frameLocator('#qr-live');
  await expect(card.locator('body')).toContainText('Erdinger Batumi');
  await page.getByText('Black', { exact: true }).first().click();
  await expect.poll(async () => page.locator('#qr-live').getAttribute('src')).toContain('color=black');
});
