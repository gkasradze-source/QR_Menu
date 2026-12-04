import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Words that stay as they are in the Russian admin: names, codes and units. */
const KEEP = /^(glass|bottle|jug|carafe|can|pcs|pc|small|medium|large|portion|half|full|kids|single|double|cup|pot|POS|QR|SVG|PNG|JPEG|PDF|CSV|xlsx|csv|zip|Wi-Fi|AI|ID|ANTHROPIC_API_KEY|Erdinger|Batumi|Claude|Haiku|iiko|Spacem|Poster|EN|RU|KA|ml|L|g|cm|https?|www|com|maps|google)$/i;
const english = (s: string) => s.replace(/ANTHROPIC_API_KEY|\S+@\S+|\/t\/\w+|Table \d+/g, ' ').match(/[A-Za-z]{3,}/g)?.filter((w) => !KEEP.test(w)) ?? [];

async function leftovers(page: Page, names: string[]): Promise<string[]> {
  return page.evaluate((names) => {
    const own = [...names, ...Array.from(document.querySelectorAll('[data-user]'), (e) => (e.textContent ?? '').trim()).filter(Boolean)];
    const strip = (s: string) => own.reduce((a, n) => a.split(n).join(' '), s);
    const out: string[] = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n: Node | null;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) {
        const p = n.parentElement!;
        if (p.closest('script,style,textarea,option,code,[data-user],[data-nt],.who,.qr-card svg,[lang]:not(html)')) continue;
        const t = (n as Text).data.replace(/\s+/g, ' ').trim();
        if (t) out.push(strip(t));
      } else {
        const el = n as Element;
        for (const a of ['placeholder', 'aria-label', 'title', 'alt']) { const v = el.getAttribute(a); if (v && !el.closest('[data-user],[data-nt],[lang]:not(html)')) out.push(strip(v)); }
      }
    }
    return out;
  }, names);
}

const PAGES = ['/admin', '/admin/import', '/admin/qr', '/admin/look', '/admin/more', '/admin/settings', '/admin/sizes', '/admin/team', '/admin/account',
  '/admin/bulk', '/admin/photos', '/admin/removed', '/admin/item/new', '/admin/category/new', '/admin/reviews', '/admin/calls', '/admin/front', '/admin/words', '/admin/tags', '/admin/platform'];

test('the admin reads in Russian after the switch, and back in English', async ({ page }) => {
  // dish, category and venue names are the restaurant's own text (shown in Russian where it has them): they stay as they are
  await page.goto('/admin');
  await page.getByRole('link', { name: /RU/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  const names = (await page.locator('.it .nm b, details.cat > summary .grow').evaluateAll((els) => els.map((e) => (e.firstChild?.textContent ?? '').trim())))
    .concat(await page.locator('.side-head b').allTextContents())
    .filter(Boolean).sort((a, b) => b.length - a.length);
  const item = await page.locator('a[href^="/admin/item/"]:not([href$="/new"])').first().getAttribute('href');
  const cat = await page.locator('a[href^="/admin/category/"]:not([href$="/new"])').first().getAttribute('href');
  const found = new Map<string, string>();
  for (const url of [...PAGES, item!, cat!]) {
    await page.goto(url);
    for (const t of await leftovers(page, names)) if (english(t).length && !found.has(t)) found.set(t, url);
  }
  // what the import page's script writes: mapping, preview and warnings
  await page.goto('/admin/import');
  await page.locator('#file').setInputFiles('e2e/fixtures/pos-a.xlsx');
  await expect(page.locator('#file-status')).toHaveText('Найдено строк: 9.');
  await page.locator('#col-category').selectOption('Section');
  await page.locator('#col-sizeLabel').selectOption('Size');
  await page.getByRole('button', { name: 'Показать изменения' }).click();
  await expect(page.locator('#preview')).toContainText('7 позиций из 9 строк');
  for (const t of await leftovers(page, names)) if (english(t).length && !found.has(t)) found.set(t, '/admin/import (preview)');
  // signed out: sign-in and forgotten password
  const out = await page.context().browser()!.newContext({ locale: 'en-US' });
  await out.addCookies([{ name: 'qm_alang', value: 'ru', url: page.url() }]);
  const p2 = await out.newPage();
  for (const url of ['/admin/login', '/admin/forgot']) {
    await p2.goto(url);
    if (url === '/admin/login') await expect(p2.getByRole('button', { name: 'Войти' })).toBeVisible();
    for (const t of await leftovers(p2, names)) if (english(t).length && !found.has(t)) found.set(t, url);
  }
  await out.close();
  if (process.env.DUMP_RU) writeFileSync('test-results/ru-leftovers.json', JSON.stringify([...found], null, 1));
  expect([...found.keys()]).toEqual([]);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Здоровье меню' })).toBeVisible();
  await page.getByRole('link', { name: /EN/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
