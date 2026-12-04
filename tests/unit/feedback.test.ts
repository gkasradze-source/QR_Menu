import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb } from '../helpers/sqlite-d1';
import {
  addReviewNote, cancelCall, createCall, createReview, guestCallStatus, listCalls, listReviews, markReviewsRead, reviewStats,
  saveFeatures, setCallStatus, tableByCode, venueBySlug, venueByStaffKey, withStaffKey,
} from '../../src/lib/db/feedback';
import { cleanGoogleUrl, parseFeatures } from '../../src/lib/features';
import { loadAdminMenu, parseKcal, saveItem } from '../../src/lib/db/admin';
import { loadPublicMenu } from '../../src/lib/db/menu';

const V = 'v_test';
function seed(db: ReturnType<typeof makeDb>) {
  const r = db.raw;
  r.prepare(`INSERT INTO venues (id, slug, name, default_lang) VALUES (?, 'test', 'Test', 'ka')`).run(V);
  r.prepare(`INSERT INTO venues (id, slug, name, default_lang) VALUES ('v_other', 'other', 'Other', 'ka')`).run();
  r.prepare(`INSERT INTO tables (id, venue_id, label, short_code) VALUES ('t7', ?, '7', 'abcdefg')`).run(V);
  r.prepare(`INSERT INTO tables (id, venue_id, label, short_code) VALUES ('tall', ?, '', 'venuewd')`).run(V);
  r.prepare(`INSERT INTO tables (id, venue_id, label, short_code) VALUES ('tx', 'v_other', '1', 'otherta')`).run();
  r.prepare(`INSERT INTO categories (id, venue_id, parent_id, position, source) VALUES ('c1', ?, NULL, 1, 'admin')`).run(V);
  r.prepare(`INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES ('c1', ?, 'ka', 'Dishes', 1)`).run(V);
  r.prepare(`INSERT INTO items (id, venue_id, category_id, position, source) VALUES ('i1', ?, 'c1', 1, 'admin')`).run(V);
  r.prepare(`INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed) VALUES ('i1', ?, 'ka', 'Khinkali', 1)`).run(V);
  r.prepare(`INSERT INTO item_prices (id, item_id, venue_id, label, price_minor, source) VALUES ('p1', 'i1', ?, '', 250, 'admin')`).run(V);
}

describe('features settings', () => {
  it('default to off and keep only a Google link', () => {
    expect(parseFeatures('{}')).toEqual({ reviews: { on: false, google: '' }, waiter: { on: false, bill: true, staffKey: '' }, gplace: { on: false, placeId: '', query: '', cap: 1000 } });
    expect(cleanGoogleUrl('https://g.page/r/CabC123/review')).toBe('https://g.page/r/CabC123/review');
    expect(cleanGoogleUrl('https://search.google.com/local/writereview?placeid=X')).toContain('search.google.com');
    expect(cleanGoogleUrl('http://g.page/r/x')).toBe('');
    expect(cleanGoogleUrl('https://evil.example/google.com')).toBe('');
    expect(cleanGoogleUrl('javascript:alert(1)')).toBe('');
  });
});

describe('reviews', () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(() => { db = makeDb(); seed(db); });

  it('save the stars on the tap, then the note with the key', async () => {
    const r = await createReview(db, V, { stars: 2, lang: 'en', tableId: 't7' });
    expect(r).not.toBeNull();
    expect(await addReviewNote(db, V, r!.id, 'wrong', { note: 'x' })).toBe(false);
    expect(await addReviewNote(db, 'v_other', r!.id, r!.key, { note: 'x' })).toBe(false);
    expect(await addReviewNote(db, V, r!.id, r!.key, { note: '  Cold  soup ', contact: '+995 555' })).toBe(true);
    // changing the stars later keeps the note
    expect(await addReviewNote(db, V, r!.id, r!.key, { stars: 3 })).toBe(true);
    const [row] = await listReviews(db, V, { notesOnly: true });
    expect(row).toMatchObject({ stars: 3, note: 'Cold soup', contact: '+995 555', table: '7', lang: 'en', readAt: null });
  });

  it('refuse stars outside 1 to 5', async () => {
    expect(await createReview(db, V, { stars: 0 })).toBeNull();
    expect(await createReview(db, V, { stars: 6 })).toBeNull();
    expect(await createReview(db, V, { stars: Number.NaN })).toBeNull();
  });

  it('count ratings and unread notes', async () => {
    for (const s of [5, 5, 4, 1]) await createReview(db, V, { stars: s });
    const r = await createReview(db, V, { stars: 2 });
    await addReviewNote(db, V, r!.id, r!.key, { note: 'Slow' });
    const st = await reviewStats(db, V);
    expect(st).toMatchObject({ count: 5, average: 3.4, byStars: [1, 1, 0, 1, 2], unread: 1 });
    await markReviewsRead(db, V);
    expect((await reviewStats(db, V)).unread).toBe(0);
    expect(await listReviews(db, V, { notesOnly: true })).toHaveLength(1);
  });
});

describe('waiter calls', () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(() => { db = makeDb(); seed(db); });

  it('only come from a real table of this venue', async () => {
    expect(await tableByCode(db, V, 'abcdefg')).toEqual({ id: 't7', label: '7' });
    expect(await tableByCode(db, V, 'venuewd')).toBeNull(); // the venue-wide code is no table
    expect(await tableByCode(db, V, 'otherta')).toBeNull(); // another venue's table
    expect(await tableByCode(db, V, 'ABC')).toBeNull();
  });

  it('repeat within a minute returns the same call; staff move it on; the guest sees it', async () => {
    const a = await createCall(db, V, 't7', 'waiter');
    const b = await createCall(db, V, 't7', 'waiter');
    expect(b).toMatchObject({ id: a.id, repeat: true });
    const bill = await createCall(db, V, 't7', 'bill_card');
    expect(bill.id).not.toBe(a.id);
    let list = await listCalls(db, V);
    expect(list.active.map((c) => [c.table, c.kind, c.status])).toEqual([['7', 'waiter', 'open'], ['7', 'bill_card', 'open']]);
    expect(await setCallStatus(db, V, a.id, 'seen')).toBe(true);
    expect(await guestCallStatus(db, V, a.id, a.key)).toBe('seen');
    expect(await guestCallStatus(db, V, a.id, 'nope')).toBeNull();
    expect(await setCallStatus(db, 'v_other', bill.id, 'done')).toBe(false);
    expect(await setCallStatus(db, V, a.id, 'done')).toBe(true);
    expect(await setCallStatus(db, V, a.id, 'seen')).toBe(false); // done stays done
    expect(await cancelCall(db, V, bill.id, 'wrong')).toBe(false);
    expect(await cancelCall(db, V, bill.id, bill.key)).toBe(true);
    list = await listCalls(db, V);
    expect(list.active).toHaveLength(0);
    expect(list.recent.map((c) => c.status).sort()).toEqual(['cancelled', 'done']);
    // a finished call doesn't block a new one
    expect((await createCall(db, V, 't7', 'waiter')).repeat).toBe(false);
  });

  it('staff link finds its venue, and a new link replaces the old', async () => {
    const f = withStaffKey({ ...parseFeatures('{}'), waiter: { on: true, bill: true, staffKey: '' } });
    await saveFeatures(db, V, f);
    expect((await venueByStaffKey(db, f.waiter.staffKey))?.id).toBe(V);
    const g = withStaffKey(f, true);
    await saveFeatures(db, V, g);
    expect(await venueByStaffKey(db, f.waiter.staffKey)).toBeNull();
    expect((await venueByStaffKey(db, g.waiter.staffKey))?.id).toBe(V);
    expect(await venueByStaffKey(db, '%')).toBeNull();
    expect((await venueBySlug(db, 'test'))?.features.waiter.on).toBe(true);
  });
});

describe('allergens and calories', () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(() => { db = makeDb(); seed(db); });
  const edit = { nameOverride: 'Khinkali', names: {}, description: {}, tags: [], availability: 'pos' as const, visible: true };

  it('reads calories as the owner types them', () => {
    expect(parseKcal('')).toBeNull();
    expect(parseKcal(' 650 ')).toBe(650);
    expect(parseKcal('650 kcal')).toBe(650);
    expect(parseKcal('6.5')).toBeUndefined();
    expect(parseKcal('20000')).toBeUndefined();
  });

  it('an unchecked dish is unknown to guests, a checked one lists its allergens or none', async () => {
    let menu = await loadPublicMenu(db, 'test');
    expect(menu!.sections[0]!.items[0]).toMatchObject({ allergens: null, kcal: null });

    await saveItem(db, V, 'u', 'i1', { ...edit, allergens: { checked: false, list: ['milk', 'gluten', 'bogus' as never] }, kcal: 640 });
    menu = await loadPublicMenu(db, 'test');
    expect(menu!.sections[0]!.items[0]!.allergens!.sort()).toEqual(['gluten', 'milk']);
    expect(menu!.sections[0]!.items[0]!.kcal).toBe(640);
    const admin = await loadAdminMenu(db, V);
    expect(admin.items[0]).toMatchObject({ allergensChecked: true, allergens: ['gluten', 'milk'], kcal: 640 });

    await saveItem(db, V, 'u', 'i1', { ...edit, allergens: { checked: true, list: [] }, kcal: null });
    menu = await loadPublicMenu(db, 'test');
    expect(menu!.sections[0]!.items[0]).toMatchObject({ allergens: [], kcal: null });

    await saveItem(db, V, 'u', 'i1', { ...edit, allergens: { checked: false, list: [] } });
    expect((await loadPublicMenu(db, 'test'))!.sections[0]!.items[0]!.allergens).toBeNull();
  });

  it('a save without the allergen fields leaves them alone', async () => {
    await saveItem(db, V, 'u', 'i1', { ...edit, allergens: { checked: true, list: ['fish'] }, kcal: 300 });
    await saveItem(db, V, 'u', 'i1', edit);
    expect((await loadPublicMenu(db, 'test'))!.sections[0]!.items[0]).toMatchObject({ allergens: ['fish'], kcal: 300 });
  });
});
