import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb } from '../helpers/sqlite-d1';
import { learnSizes, listSizes, saveSize, untranslated } from '../../src/lib/db/venue-sizes';
import { loadPublicMenu } from '../../src/lib/db/menu';

describe("the venue's own sizes", () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(() => {
    db = makeDb();
    db.raw.exec(`
      INSERT INTO venues (id, slug, name, default_lang) VALUES ('v', 'v', 'V', 'ka');
      INSERT INTO categories (id, venue_id, position, source) VALUES ('c', 'v', 1, 'pos');
      INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES ('c', 'v', 'ka', 'პიცა', 1);
      INSERT INTO items (id, venue_id, category_id, position, source) VALUES ('i', 'v', 'c', 1, 'pos');
      INSERT INTO item_translations (item_id, venue_id, lang, name, reviewed) VALUES ('i', 'v', 'ka', 'მარგარიტა', 1);
      INSERT INTO item_prices (id, item_id, venue_id, label, price_minor, position) VALUES ('p1', 'i', 'v', 'Family', 3500, 1), ('p2', 'i', 'v', '400 g', 2000, 2);
    `);
  });

  it('knows which labels the built-in reading can translate', () => {
    expect(untranslated('Family')).toBe(true);
    expect(untranslated('glass 150 ml')).toBe(false);
    expect(untranslated('400 g')).toBe(false);
    expect(untranslated('2')).toBe(false);
  });

  it('learns an unknown size once, and guests see the owner’s words for it in each language', async () => {
    expect(await learnSizes(db, 'v', ['Family', 'family ', '400 g'])).toBe(1);
    const [z] = await listSizes(db, 'v');
    expect(z!.label).toBe('Family');
    await saveSize(db, 'v', null, { id: z!.id, label: 'Family', texts: { ka: 'საოჯახო', ru: 'Семейная' } });
    const m = await loadPublicMenu(db, 'v');
    const prices = m!.sections[0]!.items[0]!.prices;
    expect(prices[0]!.label).toEqual({ ka: 'საოჯახო', en: 'Family', ru: 'Семейная' });
    expect(prices[1]!.label.ka).toBe('400 გრ');
    await expect(saveSize(db, 'v', null, { label: 'FAMILY', texts: {} })).rejects.toThrow('size_exists');
  });
});
