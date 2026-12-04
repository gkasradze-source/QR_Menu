import type { Lang } from './db/menu';
import { isExtra, type ExtraLang, type GuestLang } from './langs';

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
  menu: { ka: 'მენიუ', en: 'Menu', ru: 'Меню' },
  fullMenu: { ka: 'სრული მენიუ', en: 'Full menu', ru: 'Всё меню' },
} satisfies Record<string, Record<Lang, string>>;

type UiKey = keyof typeof UI;

/** The guest screen in the extra languages. Dish texts come from machine translation; these few words are fixed. */
export const UI_EXTRA: Record<ExtraLang, Record<UiKey, string>> = {
  tr: {
    search: 'Menüde ara', searchCount: '{n} yemek ve içecekte ara', info: 'Bilgi', language: 'Dil', back: 'Geri', close: 'Kapat', soon: 'yakında',
    inSection: 'Bölüm', nowShowing: 'Şu an', updated: 'Menü güncellendi', showWaiter: 'Garsona göster', hideWaiter: 'Yemeğe dön', soldOut: 'Tükendi',
    noResults: 'Hiçbir şey bulunamadı', results: 'sonuç', browseAll: 'Tüm menüye göz at', hours: 'Çalışma saatleri', address: 'Adres', phone: 'Telefon',
    wifi: 'Wi-Fi', password: 'Şifre', map: 'Haritada aç', copy: 'Kopyala', copied: 'Kopyalandı', offline: 'Çevrimdışı: son kaydedilen menü gösteriliyor', items: 'ürün', menu: 'Menü', fullMenu: 'Tüm menü',
  },
  he: {
    search: 'חיפוש בתפריט', searchCount: 'חיפוש בין {n} מנות ומשקאות', info: 'מידע', language: 'שפה', back: 'חזרה', close: 'סגירה', soon: 'בקרוב',
    inSection: 'במדור', nowShowing: 'מוצג כעת', updated: 'התפריט עודכן', showWaiter: 'להראות למלצר', hideWaiter: 'חזרה למנה', soldOut: 'אזל',
    noResults: 'לא נמצא דבר', results: 'תוצאה|תוצאות', browseAll: 'לכל התפריט', hours: 'שעות פתיחה', address: 'כתובת', phone: 'טלפון',
    wifi: 'Wi-Fi', password: 'סיסמה', map: 'פתיחה במפות', copy: 'העתקה', copied: 'הועתק', offline: 'אין חיבור: מוצג התפריט האחרון שנשמר', items: 'פריטים', menu: 'תפריט', fullMenu: 'התפריט המלא',
  },
  ar: {
    search: 'ابحث في القائمة', searchCount: 'ابحث بين {n} طبقًا ومشروبًا', info: 'معلومات', language: 'اللغة', back: 'رجوع', close: 'إغلاق', soon: 'قريبًا',
    inSection: 'في قسم', nowShowing: 'المعروض الآن', updated: 'تم تحديث القائمة', showWaiter: 'اعرضه على النادل', hideWaiter: 'العودة إلى الطبق', soldOut: 'نفد',
    noResults: 'لم يتم العثور على شيء', results: 'نتيجة|نتائج|نتيجة|نتيجة', browseAll: 'تصفح القائمة كاملة', hours: 'ساعات العمل', address: 'العنوان', phone: 'الهاتف',
    wifi: 'Wi-Fi', password: 'كلمة المرور', map: 'افتح في الخرائط', copy: 'نسخ', copied: 'تم النسخ', offline: 'غير متصل: تُعرض آخر قائمة محفوظة', items: 'عنصر', menu: 'القائمة', fullMenu: 'القائمة كاملة',
  },
  uk: {
    search: 'Пошук у меню', searchCount: 'Пошук серед {n} страв і напоїв', info: 'Інформація', language: 'Мова', back: 'Назад', close: 'Закрити', soon: 'незабаром',
    inSection: 'У розділі', nowShowing: 'Зараз', updated: 'Меню оновлено', showWaiter: 'Показати офіціанту', hideWaiter: 'Назад до страви', soldOut: 'Немає в наявності',
    noResults: 'Нічого не знайдено', results: 'результат|результати|результатів', browseAll: 'Переглянути все меню', hours: 'Години роботи', address: 'Адреса', phone: 'Телефон',
    wifi: 'Wi-Fi', password: 'Пароль', map: 'Відкрити на карті', copy: 'Копіювати', copied: 'Скопійовано', offline: 'Офлайн: показано останнє збережене меню', items: 'позицій', menu: 'Меню', fullMenu: 'Усе меню',
  },
  de: {
    search: 'Speisekarte durchsuchen', searchCount: '{n} Gerichte und Getränke durchsuchen', info: 'Info', language: 'Sprache', back: 'Zurück', close: 'Schließen', soon: 'bald',
    inSection: 'In', nowShowing: 'Jetzt', updated: 'Speisekarte aktualisiert', showWaiter: 'Dem Kellner zeigen', hideWaiter: 'Zurück zum Gericht', soldOut: 'Ausverkauft',
    noResults: 'Nichts gefunden', results: 'Ergebnis|Ergebnisse', browseAll: 'Ganze Speisekarte ansehen', hours: 'Öffnungszeiten', address: 'Adresse', phone: 'Telefon',
    wifi: 'WLAN', password: 'Passwort', map: 'In Karten öffnen', copy: 'Kopieren', copied: 'Kopiert', offline: 'Offline: zuletzt gespeicherte Speisekarte', items: 'Positionen', menu: 'Speisekarte', fullMenu: 'Ganze Speisekarte',
  },
  fr: {
    search: 'Rechercher dans le menu', searchCount: 'Rechercher parmi {n} plats et boissons', info: 'Infos', language: 'Langue', back: 'Retour', close: 'Fermer', soon: 'bientôt',
    inSection: 'Dans', nowShowing: 'Affiché', updated: 'Menu mis à jour', showWaiter: 'Montrer au serveur', hideWaiter: 'Retour au plat', soldOut: 'Épuisé',
    noResults: 'Aucun résultat', results: 'résultat|résultats', browseAll: 'Voir tout le menu', hours: 'Horaires', address: 'Adresse', phone: 'Téléphone',
    wifi: 'Wi-Fi', password: 'Mot de passe', map: 'Ouvrir dans Plans', copy: 'Copier', copied: 'Copié', offline: 'Hors ligne : dernier menu enregistré', items: 'articles', menu: 'Menu', fullMenu: 'Toute la carte',
  },
  hy: {
    search: 'Որոնել ճաշացանկում', searchCount: 'Որոնել {n} ուտեստների և ըմպելիքների մեջ', info: 'Տեղեկություն', language: 'Լեզու', back: 'Հետ', close: 'Փակել', soon: 'շուտով',
    inSection: 'Բաժին', nowShowing: 'Հիմա', updated: 'Ճաշացանկը թարմացվել է', showWaiter: 'Ցույց տալ մատուցողին', hideWaiter: 'Վերադառնալ ուտեստին', soldOut: 'Սպառված է',
    noResults: 'Ոչինչ չի գտնվել', results: 'արդյունք', browseAll: 'Դիտել ամբողջ ճաշացանկը', hours: 'Աշխատանքային ժամեր', address: 'Հասցե', phone: 'Հեռախոս',
    wifi: 'Wi-Fi', password: 'Գաղտնաբառ', map: 'Բացել քարտեզում', copy: 'Պատճենել', copied: 'Պատճենված է', offline: 'Անցանց. ցուցադրվում է վերջին պահված ճաշացանկը', items: 'դիրք', menu: 'Ճաշացանկ', fullMenu: 'Ամբողջ ճաշացանկը',
  },
  az: {
    search: 'Menyuda axtar', searchCount: '{n} yemək və içki arasında axtar', info: 'Məlumat', language: 'Dil', back: 'Geri', close: 'Bağla', soon: 'tezliklə',
    inSection: 'Bölmə', nowShowing: 'İndi', updated: 'Menyu yeniləndi', showWaiter: 'Ofisianta göstər', hideWaiter: 'Yeməyə qayıt', soldOut: 'Bitib',
    noResults: 'Heç nə tapılmadı', results: 'nəticə', browseAll: 'Bütün menyuya bax', hours: 'İş saatları', address: 'Ünvan', phone: 'Telefon',
    wifi: 'Wi-Fi', password: 'Şifrə', map: 'Xəritədə aç', copy: 'Kopyala', copied: 'Kopyalandı', offline: 'Oflayn: son saxlanmış menyu göstərilir', items: 'mövqe', menu: 'Menyu', fullMenu: 'Bütün menyu',
  },
  zh: {
    search: '搜索菜单', searchCount: '在 {n} 道菜品和饮品中搜索', info: '信息', language: '语言', back: '返回', close: '关闭', soon: '即将推出',
    inSection: '分类', nowShowing: '当前', updated: '菜单更新于', showWaiter: '出示给服务员', hideWaiter: '返回菜品', soldOut: '已售罄',
    noResults: '未找到结果', results: '个结果', browseAll: '浏览完整菜单', hours: '营业时间', address: '地址', phone: '电话',
    wifi: 'Wi-Fi', password: '密码', map: '在地图中打开', copy: '复制', copied: '已复制', offline: '离线：显示上次保存的菜单', items: '项', menu: '菜单', fullMenu: '完整菜单',
  },
};

/** A guest-screen string in any guest language. */
export function uiText(key: UiKey, lang: GuestLang): string {
  return isExtra(lang) ? UI_EXTRA[lang][key] : UI[key][lang];
}

/** Dish tags in the extra languages. */
export const TAG_EXTRA: Record<ExtraLang, Record<string, string>> = {
  tr: { vegan: 'Vegan', vegetarian: 'Vejetaryen', spicy: 'Acı', nuts: 'Kuruyemiş içerir', new: 'Yeni', signature: 'Şefin önerisi' },
  he: { vegan: 'טבעוני', vegetarian: 'צמחוני', spicy: 'חריף', nuts: 'מכיל אגוזים', new: 'חדש', signature: 'מנת הבית' },
  ar: { vegan: 'نباتي صرف', vegetarian: 'نباتي', spicy: 'حار', nuts: 'يحتوي على مكسرات', new: 'جديد', signature: 'طبق مميز' },
  uk: { vegan: 'Веганське', vegetarian: 'Вегетаріанське', spicy: 'Гостре', nuts: 'Містить горіхи', new: 'Новинка', signature: 'Фірмове' },
  de: { vegan: 'Vegan', vegetarian: 'Vegetarisch', spicy: 'Scharf', nuts: 'Enthält Nüsse', new: 'Neu', signature: 'Spezialität' },
  fr: { vegan: 'Végan', vegetarian: 'Végétarien', spicy: 'Épicé', nuts: 'Contient des noix', new: 'Nouveau', signature: 'Spécialité' },
  hy: { vegan: 'Վեգան', vegetarian: 'Բուսակերական', spicy: 'Կծու', nuts: 'Պարունակում է ընկույզ', new: 'Նոր', signature: 'Ֆիրմային' },
  az: { vegan: 'Vegan', vegetarian: 'Vegetarian', spicy: 'Acı', nuts: 'Qoz-fındıq var', new: 'Yeni', signature: 'Firma yeməyi' },
  zh: { vegan: '纯素', vegetarian: '素食', spicy: '辣', nuts: '含坚果', new: '新品', signature: '招牌' },
};
export const tagText = (tag: string, lang: GuestLang): string => (isExtra(lang) ? TAG_EXTRA[lang][tag] : TAG_LABELS[tag]?.[lang]) ?? TAG_LABELS[tag]?.en ?? tag;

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
export function formatDate(iso: string | null, lang: GuestLang): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (isExtra(lang)) return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tbilisi' }).format(d);
  // Georgia is UTC+4 all year
  const g = new Date(d.getTime() + 4 * 3600_000);
  const day = g.getUTCDate(), m = MONTHS[lang][g.getUTCMonth()]!, y = g.getUTCFullYear();
  return lang === 'en' ? `${day} ${m} ${y}` : `${day} ${m}, ${y}`;
}

const KA_SHORT = ['იან', 'თებ', 'მარ', 'აპრ', 'მაი', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];
/**
 * A short admin date ("4 Dec", "4 дек.", "4 დეკ") with an optional time, in Georgia's time zone unless utc is set.
 * Georgian is written out by hand: the Workers runtime has no Georgian date names and would fall back to English.
 */
export function adminDate(d: Date, lang: 'en' | 'ru' | 'ka', time = false, utc = false): string {
  if (lang !== 'ka') return d.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-GB', { timeZone: utc ? 'UTC' : 'Asia/Tbilisi', day: 'numeric', month: 'short', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) });
  const g = new Date(d.getTime() + (utc ? 0 : 4 * 3600_000));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${g.getUTCDate()} ${KA_SHORT[g.getUTCMonth()]}` + (time ? `, ${two(g.getUTCHours())}:${two(g.getUTCMinutes())}` : '');
}

/** The guest's language from the phone's settings, among the venue's languages. */
export function pickLang(acceptLanguage: string | null, fallback: Lang, langs: readonly GuestLang[] = ['ka', 'en', 'ru']): GuestLang {
  const list = (acceptLanguage ?? '').toLowerCase().split(',').map((s) => s.trim().slice(0, 2)).map((l) => (l === 'iw' ? 'he' : l));
  for (const l of list) if ((langs as readonly string[]).includes(l)) return l as GuestLang;
  // phones set to Ukrainian, Belarusian, Kazakh or Armenian usually read Russian more easily than Georgian
  if (list.some((l) => ['uk', 'be', 'kk', 'hy', 'az'].includes(l))) return 'ru';
  if (list.length && list[0] && list[0] !== 'ka') return 'en';
  return fallback;
}
