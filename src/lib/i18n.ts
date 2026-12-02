import type { Lang } from './db/menu';

export const UI = {
  search: { ka: 'ძიება მენიუში', en: 'Search the menu', ru: 'Поиск по меню' },
  searchCount: { ka: 'ძიება {n} კერძსა და სასმელში', en: 'Search {n} dishes and drinks', ru: 'Поиск среди {n} блюд и напитков' },
  info: { ka: 'ინფორმაცია', en: 'Info', ru: 'Информация' },
  language: { ka: 'ენა', en: 'Language', ru: 'Язык' },
  back: { ka: 'უკან', en: 'Back', ru: 'Назад' },
  close: { ka: 'დახურვა', en: 'Close', ru: 'Закрыть' },
  soon: { ka: 'მალე', en: 'soon', ru: 'скоро' },
  inSection: { ka: 'განყოფილებაში', en: 'In', ru: 'В разделе' },
  nowShowing: { ka: 'ახლა', en: 'Now showing', ru: 'Сейчас' },
  updated: { ka: 'მენიუ განახლდა', en: 'Menu updated', ru: 'Меню обновлено' },
  showWaiter: { ka: 'ოფიციანტისთვის ჩვენება', en: 'Show to the waiter', ru: 'Показать официанту' },
  hideWaiter: { ka: 'დახურვა', en: 'Back to the dish', ru: 'Назад к блюду' },
  soldOut: { ka: 'ამოიწურა', en: 'Sold out', ru: 'Нет в наличии' },
  noResults: { ka: 'ვერაფერი მოიძებნა', en: 'Nothing found', ru: 'Ничего не найдено' },
  // plural forms, picked with Intl.PluralRules: en one|other, ru one|few|many; Georgian doesn't inflect after a number
  results: { ka: 'შედეგი', en: 'result|results', ru: 'результат|результата|результатов' },
  browseAll: { ka: 'მთელი მენიუს ნახვა', en: 'Browse the whole menu', ru: 'Смотреть всё меню' },
  hours: { ka: 'სამუშაო საათები', en: 'Hours', ru: 'Часы работы' },
  address: { ka: 'მისამართი', en: 'Address', ru: 'Адрес' },
  phone: { ka: 'ტელეფონი', en: 'Phone', ru: 'Телефон' },
  wifi: { ka: 'Wi-Fi', en: 'Wi-Fi', ru: 'Wi-Fi' },
  password: { ka: 'პაროლი', en: 'Password', ru: 'Пароль' },
  map: { ka: 'რუკაზე ნახვა', en: 'Open in Maps', ru: 'Открыть на карте' },
  copy: { ka: 'კოპირება', en: 'Copy', ru: 'Копировать' },
  copied: { ka: 'დაკოპირდა', en: 'Copied', ru: 'Скопировано' },
  offline: { ka: 'ოფლაინ რეჟიმი: ნაჩვენებია ბოლო შენახული მენიუ', en: 'Offline: showing the last saved menu', ru: 'Офлайн: показано последнее сохранённое меню' },
  items: { ka: 'პოზიცია', en: 'items', ru: 'позиций' },
} satisfies Record<string, Record<Lang, string>>;

export const TAG_LABELS: Record<string, Record<Lang, string>> = {
  vegan: { ka: 'ვეგანური', en: 'Vegan', ru: 'Веганское' },
  vegetarian: { ka: 'ვეგეტარიანული', en: 'Vegetarian', ru: 'Вегетарианское' },
  spicy: { ka: 'ცხარე', en: 'Spicy', ru: 'Острое' },
  nuts: { ka: 'შეიცავს თხილს', en: 'Contains nuts', ru: 'Содержит орехи' },
  new: { ka: 'ახალი', en: 'New', ru: 'Новинка' },
  signature: { ka: 'საფირმო', en: 'Signature', ru: 'Фирменное' },
};

/** Common size labels from POS exports, translated so "bottle / glass" reads right in every language. */
export const LABEL_WORDS: Record<string, Record<Lang, string>> = {
  bottle: { ka: 'ბოთლი', en: 'Bottle', ru: 'Бутылка' },
  glass: { ka: 'ჭიქა', en: 'Glass', ru: 'Бокал' },
  carafe: { ka: 'გრაფინი', en: 'Carafe', ru: 'Графин' },
  jug: { ka: 'დოქი', en: 'Jug', ru: 'Кувшин' },
  can: { ka: 'ქილა', en: 'Can', ru: 'Банка' },
  cup: { ka: 'ფინჯანი', en: 'Cup', ru: 'Чашка' },
  pot: { ka: 'ჩაიდანი', en: 'Pot', ru: 'Чайник' },
  small: { ka: 'პატარა', en: 'Small', ru: 'Маленькая' },
  large: { ka: 'დიდი', en: 'Large', ru: 'Большая' },
  big: { ka: 'დიდი', en: 'Large', ru: 'Большая' },
  medium: { ka: 'საშუალო', en: 'Medium', ru: 'Средняя' },
  portion: { ka: 'პორცია', en: 'Portion', ru: 'Порция' },
  half: { ka: 'ნახევარი', en: 'Half', ru: 'Половина' },
  full: { ka: 'სრული', en: 'Full', ru: 'Полная' },
  piece: { ka: 'ცალი', en: 'Piece', ru: 'Штука' },
  shot: { ka: 'შოტი', en: 'Shot', ru: 'Шот' },
  single: { ka: 'ერთმაგი', en: 'Single', ru: 'Одинарный' },
  double: { ka: 'ორმაგი', en: 'Double', ru: 'Двойной' },
  draught: { ka: 'ჩამოსასხმელი', en: 'Draught', ru: 'Разливное' },
  kids: { ka: 'საბავშვო', en: 'Kids', ru: 'Детская' },
};

/** Whole labels whose word order or grammar differs between languages. Checked before word-by-word. */
const LABEL_PHRASES: Record<string, Record<Lang, string>> = {
  'half portion': { ka: 'ნახევარი პორცია', en: 'Half portion', ru: 'Пол порции' },
  'full portion': { ka: 'სრული პორცია', en: 'Full portion', ru: 'Полная порция' },
  'kids portion': { ka: 'საბავშვო პორცია', en: 'Kids portion', ru: 'Детская порция' },
};

export const UNITS: Record<string, Record<Lang, string>> = {
  ml: { ka: 'მლ', en: 'ml', ru: 'мл' },
  cl: { ka: 'სლ', en: 'cl', ru: 'сл' },
  l: { ka: 'ლ', en: 'L', ru: 'л' },
  g: { ka: 'გრ', en: 'g', ru: 'г' },
  kg: { ka: 'კგ', en: 'kg', ru: 'кг' },
  pc: { ka: 'ც', en: 'pc', ru: 'шт' },
  pcs: { ka: 'ც', en: 'pcs', ru: 'шт' },
  cm: { ka: 'სმ', en: 'cm', ru: 'см' },
};

/** Spellings seen in Georgian, Russian and English POS exports, mapped to one key above. */
const ALIASES: Record<string, string> = {
  gr: 'g', gram: 'g', grams: 'g', 'გ': 'g', 'гр': 'g',
  lt: 'l', ltr: 'l', litre: 'l', liter: 'l', 'ლიტრი': 'l',
  'ცალი': 'piece', pieces: 'pcs', 'шт.': 'pcs',
  'ბოკალი': 'glass', 'стакан': 'glass', 'фужер': 'glass',
  'პორციის': 'portion',
};
const WORD_INDEX = new Map<string, { kind: 'word' | 'unit'; key: string }>();
for (const [k, v] of Object.entries(LABEL_WORDS)) for (const w of [k, v.ka, v.en, v.ru]) WORD_INDEX.set(w.toLowerCase(), { kind: 'word', key: k });
for (const [k, v] of Object.entries(UNITS)) for (const w of [k, v.ka, v.en, v.ru]) if (!WORD_INDEX.has(w.toLowerCase())) WORD_INDEX.set(w.toLowerCase(), { kind: 'unit', key: k });
for (const [a, k] of Object.entries(ALIASES)) WORD_INDEX.set(a, { kind: k in UNITS ? 'unit' : 'word', key: k });
// "шт" and "ც" are both pcs; keep the plural key for them
WORD_INDEX.set('шт', { kind: 'unit', key: 'pcs' }); WORD_INDEX.set('ც', { kind: 'unit', key: 'pcs' });

/** A known size word or unit, in any of the three languages ("ჭიქა", "бокал", "glass" -> glass). */
export function sizeWord(token: string): { kind: 'word' | 'unit'; key: string } | undefined {
  const t = token.toLowerCase();
  return WORD_INDEX.get(t) ?? WORD_INDEX.get(t.replace(/\.$/, ''));
}

/** "500ml" -> ["500", "ml"], "0,5л" -> ["0,5", "л"]; anything else stays one token. */
export function splitMeasure(token: string): string[] {
  const m = /^(\d+(?:[.,]\d+)?)([^\d\s.,][^\d\s]*)$/u.exec(token);
  return m && sizeWord(m[2]!)?.kind === 'unit' ? [m[1]!, m[2]!] : [token];
}

/**
 * Translates the known words and units in a size label ("glass 30 ml" -> "ჭიქა 30 მლ", "ბოთლი" -> "Bottle");
 * anything else stays as written. Russian gets a decimal comma (0,5 л).
 */
export function labelTexts(label: string): Record<Lang, string> {
  const t = label.trim().replace(/\s+/g, ' ');
  const phrase = LABEL_PHRASES[t.toLowerCase()];
  if (phrase) return { ...phrase };
  const out = { ka: [] as string[], en: [] as string[], ru: [] as string[] };
  const toks = t ? t.split(' ').flatMap(splitMeasure) : [];
  toks.forEach((tok, n) => {
    const hit = sizeWord(tok);
    const w = hit ? (hit.kind === 'word' ? LABEL_WORDS[hit.key] : UNITS[hit.key]) : undefined;
    for (const l of ['ka', 'en', 'ru'] as const) {
      if (!w) { out[l].push(l === 'ru' && /^\d+\.\d+$/.test(tok) ? tok.replace('.', ',') : tok); continue; }
      // a word after the first is written in lower case ("Bottle 0.75 L", "Small cup")
      const word = hit!.kind === 'word' && n > 0 && l !== 'ka' ? w[l].toLowerCase() : w[l];
      out[l].push(word);
    }
  });
  return { ka: out.ka.join(' '), en: out.en.join(' '), ru: out.ru.join(' ') };
}

export function t(key: keyof typeof UI, lang: Lang, vars: Record<string, string | number> = {}): string {
  let s: string = UI[key][lang];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

const MONTHS: Record<Lang, string[]> = {
  ka: ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
};
export function formatDate(iso: string | null, lang: Lang): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  // Georgia is UTC+4 all year
  const g = new Date(d.getTime() + 4 * 3600_000);
  const day = g.getUTCDate(), m = MONTHS[lang][g.getUTCMonth()]!, y = g.getUTCFullYear();
  return lang === 'en' ? `${day} ${m} ${y}` : `${day} ${m}, ${y}`;
}

export function pickLang(acceptLanguage: string | null, fallback: Lang): Lang {
  const list = (acceptLanguage ?? '').toLowerCase().split(',').map((s) => s.trim().slice(0, 2));
  for (const l of list) if (l === 'ka' || l === 'en' || l === 'ru') return l;
  // phones set to Ukrainian, Belarusian, Kazakh or Armenian usually read Russian more easily than Georgian
  if (list.some((l) => ['uk', 'be', 'kk', 'hy', 'az'].includes(l))) return 'ru';
  if (list.length && list[0] && list[0] !== 'ka') return 'en';
  return fallback;
}
