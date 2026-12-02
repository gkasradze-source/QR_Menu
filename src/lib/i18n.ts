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
const LABEL_WORDS: Record<string, Record<Lang, string>> = {
  bottle: { ka: 'ბოთლი', en: 'Bottle', ru: 'Бутылка' },
  glass: { ka: 'ჭიქა', en: 'Glass', ru: 'Бокал' },
  small: { ka: 'პატარა', en: 'Small', ru: 'Маленькая' },
  large: { ka: 'დიდი', en: 'Large', ru: 'Большая' },
  big: { ka: 'დიდი', en: 'Large', ru: 'Большая' },
  medium: { ka: 'საშუალო', en: 'Medium', ru: 'Средняя' },
  portion: { ka: 'პორცია', en: 'Portion', ru: 'Порция' },
  half: { ka: 'ნახევარი', en: 'Half', ru: 'Половина' },
  piece: { ka: 'ცალი', en: 'Piece', ru: 'Штука' },
  shot: { ka: 'შოტი', en: 'Shot', ru: 'Шот' },
};

const UNITS: Record<string, Record<Lang, string>> = {
  ml: { ka: 'მლ', en: 'ml', ru: 'мл' },
  cl: { ka: 'სლ', en: 'cl', ru: 'сл' },
  l: { ka: 'ლ', en: 'L', ru: 'л' },
  g: { ka: 'გრ', en: 'g', ru: 'г' },
  gr: { ka: 'გრ', en: 'g', ru: 'г' },
  kg: { ka: 'კგ', en: 'kg', ru: 'кг' },
  pcs: { ka: 'ც', en: 'pcs', ru: 'шт' },
};

/** Translates the known words and units in a size label ("glass 30 ml" -> "ჭიქა 30 მლ"); anything else stays as written. */
export function labelTexts(label: string): Record<Lang, string> {
  const t = label.trim().replace(/\s+/g, ' ');
  const out = { ka: [] as string[], en: [] as string[], ru: [] as string[] };
  for (const tok of t ? t.split(' ') : []) {
    const k = tok.toLowerCase();
    const w = LABEL_WORDS[k] ?? UNITS[k];
    for (const l of ['ka', 'en', 'ru'] as const) out[l].push(w ? (l === 'en' && UNITS[k] ? tok : w[l]) : tok);
  }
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
