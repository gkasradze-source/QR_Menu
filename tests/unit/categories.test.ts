import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb } from '../helpers/sqlite-d1';
import { createCategory, deleteCategory, moveItem, saveCategory } from '../../src/lib/db/categories';
import { loadPublicMenu } from '../../src/lib/db/menu';
import { loadState } from '../../src/lib/import/apply';

describe('categories the owner manages', () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(() => {
    db = makeDb();
    db.raw.exec(`
      INSERT INTO venues (id, slug, name, default_lang) VALUES ('v', 'v', 'V', 'ka');
      INSERT INTO categories (id, venue_id, parent_id, position, source) VALUES ('food', 'v', NULL, 1, 'pos'), ('soups', 'v', 'food', 1, 'pos');
      INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES ('food', 'v', 'ka', 'კერძები', 1), ('soups', 'v', 'ka', 'სუპები', 1);
      INSERT INTO items (id, venue_id, category_id, position, source) VALUES ('i1', 'v', 'soups', 1, 'pos');
      INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed) VALUES ('i1', 'v', 'ka', 'ხარჩო', 1);
      INSERT INTO item_prices (id, item_id, venue_id, label, price_minor) VALUES ('p1', 'i1', 'v', '', 1500);
    `);
  });

  it('adds a section with a name that guests see, in the right place', async () => {
    const id = await createCategory(db, 'v', null, 'ცხელი სასმელები', null);
    const sub = await createCategory(db, 'v', null, 'ყავა', id);
    await moveItem(db, 'v', null, 'i1', sub);
    const m = await loadPublicMenu(db, 'v');
    const s = m!.sections.find((x) => x.id === id)!;
    expect(s.name.ka).toBe('ცხელი სასმელები');
    expect(s.children[0]!.name.ka).toBe('ყავა');
    expect(s.count).toBe(1);
    await expect(createCategory(db, 'v', null, '  ', null)).rejects.toThrow('name_required');
  });

  it('renaming a POS category keeps the POS name for imports, guests see the new name and its translations', async () => {
    await saveCategory(db, 'v', null, 'soups', { names: { ka: 'წვნიანები', en: 'Soups', ru: 'Супы' }, parentId: 'food' });
    const m = await loadPublicMenu(db, 'v');
    const soups = m!.sections[0]!.children[0]!;
    expect(soups.name).toEqual({ ka: 'წვნიანები', en: 'Soups', ru: 'Супы' });
    const st = await loadState(db, 'v');
    expect(st.categories.find((c) => c.id === 'soups')!.name).toBe('სუპები');
  });

  it("can't move a category inside itself", async () => {
    await expect(saveCategory(db, 'v', null, 'food', { names: { ka: 'კერძები', en: '', ru: '' }, parentId: 'soups' })).rejects.toThrow('bad_parent');
  });

  it('deletes only an empty category; archived dishes go with it', async () => {
    expect(await deleteCategory(db, 'v', null, 'food')).toMatch(/inside it/);
    expect(await deleteCategory(db, 'v', null, 'soups')).toMatch(/1 dish/);
    db.raw.exec(`UPDATE items SET is_archived = 1 WHERE id = 'i1'`);
    expect(await deleteCategory(db, 'v', null, 'soups')).toBeNull();
    expect(db.raw.prepare(`SELECT COUNT(*) n FROM categories WHERE id = 'soups'`).get()).toEqual({ n: 0 });
  });
});
