import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb } from '../helpers/sqlite-d1';
import { machineTranslate, pendingTranslations, MT_MODEL } from '../../src/lib/translate';
import { loadPublicMenu } from '../../src/lib/db/menu';
import { loadAdminMenu, saveItem } from '../../src/lib/db/admin';
import { saveCategory } from '../../src/lib/db/categories';

/** Answers like the Messages API: every requested text comes back as "<LANG> <source name>". */
function fakeClaude(calls: { body: Record<string, unknown> }[], opts: { drop?: string } = {}): typeof fetch {
  return (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { messages: { content: string }[]; output_config: { format: { schema: { properties: { items: { items: { required: string[] } } } } } } };
    calls.push({ body: body as unknown as Record<string, unknown> });
    const langs = body.output_config.format.schema.properties.items.items.required.filter((k) => k !== 'id');
    const texts = JSON.parse(body.messages[0]!.content.slice(body.messages[0]!.content.indexOf('['))) as { id: string; name: string; description: string }[];
    const items = texts.filter((t) => t.id !== opts.drop).map((t) => ({ id: t.id, ...Object.fromEntries(langs.map((l) => [l, { name: `${l.toUpperCase()} ${t.name}`, description: t.description ? `${l} ${t.description}` : '' }])) }));
    return Response.json({ id: 'msg_1', type: 'message', role: 'assistant', model: MT_MODEL, content: [{ type: 'text', text: JSON.stringify({ items }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } });
  }) as typeof fetch;
}

const env = { ANTHROPIC_API_KEY: 'test-key' };
const tr = (db: ReturnType<typeof makeDb>, id: string, lang: string) =>
  db.raw.prepare('SELECT name, description, reviewed FROM item_translations WHERE item_id = ? AND lang = ?').get(id, lang) as { name: string; description: string; reviewed: number } | undefined;

describe('machine translation', () => {
  let db: ReturnType<typeof makeDb>;
  beforeEach(() => {
    db = makeDb();
    db.raw.exec(`
      INSERT INTO venues (id, slug, name, default_lang) VALUES ('v', 'v', 'V', 'ka');
      INSERT INTO categories (id, venue_id, parent_id, position, source) VALUES ('soups', 'v', NULL, 1, 'pos');
      INSERT INTO category_translations (category_id, venue_id, lang, name, reviewed) VALUES ('soups', 'v', 'ka', 'სუპები', 1);
      INSERT INTO items (id, venue_id, category_id, position, source) VALUES ('i1', 'v', 'soups', 1, 'pos'), ('i2', 'v', 'soups', 2, 'pos');
      INSERT INTO item_translations (item_id, venue_id, lang, name, description, reviewed) VALUES ('i1', 'v', 'ka', 'ხარჩო', 'ძროხის ხორცით', 1), ('i2', 'v', 'ka', 'ჩიხირთმა', '', 1);
      INSERT INTO item_prices (id, item_id, venue_id, label, price_minor) VALUES ('p1', 'i1', 'v', '', 1500), ('p2', 'i2', 'v', '', 1200);
    `);
  });

  it('does nothing without the API key', async () => {
    const calls: { body: Record<string, unknown> }[] = [];
    expect(await machineTranslate(db, {}, 'v', undefined, { fetchImpl: fakeClaude(calls) })).toEqual({ done: 0, failed: 0, left: 0 });
    expect(calls).toHaveLength(0);
  });

  it('translates missing dishes and categories with Haiku; guests see them and the admin marks them auto', async () => {
    const calls: { body: Record<string, unknown> }[] = [];
    const r = await machineTranslate(db, env, 'v', undefined, { fetchImpl: fakeClaude(calls) });
    expect(r).toEqual({ done: 3, failed: 0, left: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.model).toBe('claude-haiku-5-5');
    expect(tr(db, 'i1', 'en')).toEqual({ name: 'EN ხარჩო', description: 'en ძროხის ხორცით', reviewed: 2 });
    const m = await loadPublicMenu(db, 'v');
    expect(m!.sections[0]!.name.ru).toBe('RU სუპები');
    expect(m!.sections[0]!.items[0]!.name.en).toBe('EN ხარჩო');
    const admin = await loadAdminMenu(db, 'v');
    expect(admin.items.find((i) => i.id === 'i1')!.tr.en).toBe('auto');
    // nothing left: a second run makes no call
    expect((await pendingTranslations(db, 'v')).jobs).toHaveLength(0);
    await machineTranslate(db, env, 'v', undefined, { fetchImpl: fakeClaude(calls) });
    expect(calls).toHaveLength(1);
  });

  it('never replaces a translation a person reviewed against the current text, and retranslates when the source changes', async () => {
    const admin = await loadAdminMenu(db, 'v');
    const i1 = admin.items.find((i) => i.id === 'i1')!;
    const edit = (over: Partial<Parameters<typeof saveItem>[4]> = {}) => ({
      nameOverride: '', names: { ka: '', en: 'Kharcho', ru: '' }, description: { ka: i1.description, en: 'Beef soup', ru: '' },
      tags: [], availability: 'pos' as const, visible: true, ...over,
    });
    await saveItem(db, 'v', 'u', 'i1', edit());
    const calls: { body: Record<string, unknown> }[] = [];
    await machineTranslate(db, env, 'v', { items: ['i1'] }, { fetchImpl: fakeClaude(calls) });
    expect(tr(db, 'i1', 'en')).toMatchObject({ name: 'Kharcho', reviewed: 1 });
    expect(tr(db, 'i1', 'ru')).toMatchObject({ name: 'RU ხარჩო', reviewed: 2 });
    // the owner renames the dish and saves without touching the English: it is translated again, not "reviewed"
    await saveItem(db, 'v', 'u', 'i1', edit({ nameOverride: 'ხარჩო მეგრულად' }));
    expect(tr(db, 'i1', 'en')).toMatchObject({ name: 'Kharcho', reviewed: 1 });
    expect((await loadAdminMenu(db, 'v')).items.find((i) => i.id === 'i1')!.tr.en).toBe('stale');
    await machineTranslate(db, env, 'v', { items: ['i1'] }, { fetchImpl: fakeClaude(calls) });
    expect(tr(db, 'i1', 'en')).toMatchObject({ name: 'EN ხარჩო მეგრულად', reviewed: 2 });
    // saving again without touching the auto translations keeps them auto
    const again = (await loadAdminMenu(db, 'v')).items.find((i) => i.id === 'i1')!;
    await saveItem(db, 'v', 'u', 'i1', edit({ nameOverride: 'ხარჩო მეგრულად', names: { ka: '', en: again.translations.en!.name, ru: again.translations.ru!.name }, description: { ka: i1.description, en: again.translations.en!.description, ru: again.translations.ru!.description } }));
    expect(tr(db, 'i1', 'en')!.reviewed).toBe(2);
  });

  it('translates into the extra languages the owner turned on; until then guests see English', async () => {
    db.raw.exec(`UPDATE venues SET extra_langs = '["tr","he"]' WHERE id = 'v'`);
    db.raw.exec(`INSERT INTO item_translations (item_id, venue_id, lang, name, description, source_hash, reviewed) SELECT 'i2', 'v', 'en', 'Chikhirtma', '', '', 0`);
    let m = await loadPublicMenu(db, 'v');
    expect(m!.venue.langs).toEqual(['ka', 'en', 'ru', 'tr', 'he']);
    expect(m!.sections[0]!.items[0]!.name.tr).toBe('ხარჩო'); // no English either: the source
    const calls: { body: Record<string, unknown> }[] = [];
    await machineTranslate(db, env, 'v', { items: ['i1'] }, { fetchImpl: fakeClaude(calls) });
    m = await loadPublicMenu(db, 'v');
    expect(m!.sections[0]!.items[0]!.name.tr).toBe('TR ხარჩო');
    expect(m!.sections[0]!.items[0]!.name.he).toBe('HE ხარჩო');
    expect(JSON.stringify(calls[0]!.body)).toContain('Turkish');
  });

  it('a renamed category is translated again; a failed text stays pending', async () => {
    const calls: { body: Record<string, unknown> }[] = [];
    await machineTranslate(db, env, 'v', undefined, { fetchImpl: fakeClaude(calls, { drop: 'i:i2' }) });
    expect(tr(db, 'i2', 'en')).toBeUndefined();
    expect((await pendingTranslations(db, 'v')).jobs.map((j) => j.id)).toEqual(['i2']);
    await saveCategory(db, 'v', null, 'soups', { names: { ka: 'წვნიანები', en: 'EN სუპები', ru: 'RU სუპები' }, parentId: null });
    const r = await machineTranslate(db, env, 'v', { categories: ['soups'] }, { fetchImpl: fakeClaude(calls) });
    expect(r.done).toBe(1);
    const m = await loadPublicMenu(db, 'v');
    expect(m!.sections[0]!.name.en).toBe('EN წვნიანები');
  });
});
