/**
 * Guest features the owner turns on: private reviews, waiter calls; plus allergens and calories on dishes.
 * Settings live in venues.features_json. Guest words for every guest language are here, next to the data.
 */
import type { GuestLang } from './langs';
import { randomBase32 } from './ids';

/** The 14 allergens EU menus must declare (Regulation 1169/2011, Annex II), in that order. */
export const ALLERGENS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'] as const;
export type Allergen = (typeof ALLERGENS)[number];
export const isAllergen = (s: string): s is Allergen => (ALLERGENS as readonly string[]).includes(s);

export interface Features {
  reviews: { on: boolean; google: string };
  waiter: { on: boolean; bill: boolean; staffKey: string };
  /** Google rating and reviews on the menu (Places API): the place to show, what the owner typed to find it, a monthly call limit */
  gplace: { on: boolean; placeId: string; query: string; cap: number };
}

/** A Google place ID (ChIJ…, or the longer kinds Google also issues); the only Places content we may keep. */
export const isPlaceId = (s: string) => /^[A-Za-z0-9_-]{16,300}$/.test(s);
export const GPLACE_CAP = 1000;

/** A Google review link the owner pasted: https only, Google hosts only (g.page, maps.app.goo.gl, google.*). */
export function cleanGoogleUrl(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const h = u.hostname.toLowerCase();
    const ok = h === 'g.page' || h === 'maps.app.goo.gl' || h === 'goo.gl' || /(^|\.)google\.[a-z.]{2,6}$/.test(h);
    return u.protocol === 'https:' && ok && s.length <= 500 ? u.toString() : '';
  } catch { return ''; }
}

export function parseFeatures(json: string | null | undefined): Features {
  let f: { reviews?: Partial<Features['reviews']>; waiter?: Partial<Features['waiter']>; gplace?: Partial<Features['gplace']> } = {};
  try { f = json ? JSON.parse(json) : {}; } catch { /* defaults */ }
  const key = typeof f.waiter?.staffKey === 'string' && /^[a-z2-9]{24}$/.test(f.waiter.staffKey) ? f.waiter.staffKey : '';
  return {
    reviews: { on: f.reviews?.on === true, google: cleanGoogleUrl(String(f.reviews?.google ?? '')) },
    waiter: { on: f.waiter?.on === true, bill: f.waiter?.bill !== false, staffKey: key },
    gplace: {
      on: f.gplace?.on === true,
      placeId: typeof f.gplace?.placeId === 'string' && isPlaceId(f.gplace.placeId) ? f.gplace.placeId : '',
      query: String(f.gplace?.query ?? '').trim().slice(0, 300),
      cap: Number.isInteger(f.gplace?.cap) && f.gplace!.cap! >= 0 && f.gplace!.cap! <= 1_000_000 ? f.gplace!.cap! : GPLACE_CAP,
    },
  };
}

export const newStaffKey = () => randomBase32(24);

type All = Record<GuestLang, string>;
const L = (ka: string, en: string, ru: string, tr: string, he: string, ar: string, uk: string, de: string, fr: string, hy: string, az: string, zh: string): All =>
  ({ ka, en, ru, tr, he, ar, uk, de, fr, hy, az, zh });

export const ALLERGEN_TEXT: Record<Allergen, All> = {
  gluten: L('გლუტენი', 'Gluten', 'Глютен', 'Gluten', 'גלוטן', 'الغلوتين', 'Глютен', 'Gluten', 'Gluten', 'Գլյուտեն', 'Qlüten', '麸质'),
  crustaceans: L('კიბოსნაირები', 'Crustaceans', 'Ракообразные', 'Kabuklular', 'סרטנאים', 'القشريات', 'Ракоподібні', 'Krebstiere', 'Crustacés', 'Խեցգետնանմաններ', 'Xərçəngkimilər', '甲壳类'),
  eggs: L('კვერცხი', 'Eggs', 'Яйца', 'Yumurta', 'ביצים', 'البيض', 'Яйця', 'Eier', 'Œufs', 'Ձու', 'Yumurta', '蛋类'),
  fish: L('თევზი', 'Fish', 'Рыба', 'Balık', 'דגים', 'السمك', 'Риба', 'Fisch', 'Poisson', 'Ձուկ', 'Balıq', '鱼类'),
  peanuts: L('არაქისი', 'Peanuts', 'Арахис', 'Yer fıstığı', 'בוטנים', 'الفول السوداني', 'Арахіс', 'Erdnüsse', 'Arachides', 'Գետնանուշ', 'Yer fındığı', '花生'),
  soy: L('სოიო', 'Soy', 'Соя', 'Soya', 'סויה', 'الصويا', 'Соя', 'Soja', 'Soja', 'Սոյա', 'Soya', '大豆'),
  milk: L('რძე', 'Milk', 'Молоко', 'Süt', 'חלב', 'الحليب', 'Молоко', 'Milch', 'Lait', 'Կաթ', 'Süd', '乳制品'),
  nuts: L('კაკლოვნები', 'Tree nuts', 'Орехи', 'Sert kabuklu yemişler', 'אגוזים', 'المكسرات', 'Горіхи', 'Schalenfrüchte', 'Fruits à coque', 'Ընկույզներ', 'Qoz-fındıq', '坚果'),
  celery: L('ნიახური', 'Celery', 'Сельдерей', 'Kereviz', 'סלרי', 'الكرفس', 'Селера', 'Sellerie', 'Céleri', 'Նեխուր', 'Kərəviz', '芹菜'),
  mustard: L('მდოგვი', 'Mustard', 'Горчица', 'Hardal', 'חרדל', 'الخردل', 'Гірчиця', 'Senf', 'Moutarde', 'Մանանեխ', 'Xardal', '芥末'),
  sesame: L('ქუნჯუთი', 'Sesame', 'Кунжут', 'Susam', 'שומשום', 'السمسم', 'Кунжут', 'Sesam', 'Sésame', 'Քունջութ', 'Küncüt', '芝麻'),
  sulphites: L('სულფიტები', 'Sulphites', 'Сульфиты', 'Sülfitler', 'סולפיטים', 'الكبريتات', 'Сульфіти', 'Sulfite', 'Sulfites', 'Սուլֆիտներ', 'Sulfitlər', '亚硫酸盐'),
  lupin: L('ხანჭკოლა', 'Lupin', 'Люпин', 'Acı bakla', 'תורמוס', 'الترمس', 'Люпин', 'Lupinen', 'Lupin', 'Գայլաոլոռ', 'Acı paxla', '羽扇豆'),
  molluscs: L('მოლუსკები', 'Molluscs', 'Моллюски', 'Yumuşakçalar', 'רכיכות', 'الرخويات', 'Молюски', 'Weichtiere', 'Mollusques', 'Փափկամարմիններ', 'Molyusklar', '软体动物'),
};

/** Guest-screen words for reviews, allergens, calories and waiter calls. */
export const FX_TEXT = {
  rateQ: L('როგორ მოგეწონათ ვიზიტი?', 'How was your visit?', 'Как вам у нас?', 'Ziyaretiniz nasıldı?', 'איך היה הביקור?', 'كيف كانت زيارتك؟', 'Як вам у нас?', 'Wie war Ihr Besuch?', 'Comment s’est passée votre visite ?', 'Ինչպե՞ս էր այցը։', 'Ziyarətiniz necə keçdi?', '您这次用餐体验如何？'),
  rateHint: L('შეეხეთ ვარსკვლავს.', 'Tap a star.', 'Нажмите на звезду.', 'Bir yıldıza dokunun.', 'הקישו על כוכב.', 'اضغط على نجمة.', 'Торкніться зірки.', 'Tippen Sie auf einen Stern.', 'Touchez une étoile.', 'Հպեք աստղին։', 'Ulduza toxunun.', '点一颗星。'),
  rateRow: L('შეაფასეთ ვიზიტი', 'Rate your visit', 'Оцените визит', 'Ziyaretinizi puanlayın', 'דרגו את הביקור', 'قيّم زيارتك', 'Оцініть візит', 'Besuch bewerten', 'Notez votre visite', 'Գնահատեք այցը', 'Ziyarətinizi qiymətləndirin', '为本次用餐评分'),
  starsOf: L('{n} 5-დან', '{n} of 5', '{n} из 5', '{n}/5', '{n} מתוך 5', '{n} من 5', '{n} з 5', '{n} von 5', '{n} sur 5', '{n}՝ 5-ից', '{n}/5', '{n}/5'),
  lowTitle: L('ვწუხვართ, რომ ასე მოხდა', 'Sorry it wasn’t great', 'Жаль, что не всё понравилось', 'Üzgünüz, beklediğiniz gibi olmadı', 'מצטערים שזה לא היה מוצלח', 'نأسف لأنها لم تكن جيدة', 'Шкода, що не все сподобалося', 'Schade, dass es nicht gut war', 'Désolés que ce n’ait pas été parfait', 'Ափսոս, որ լավ չստացվեց', 'Təəssüf ki, yaxşı olmadı', '很抱歉没让您满意'),
  lowSub: L('მოგვწერეთ, რა იყო ცუდად. ამას მხოლოდ რესტორანი ნახავს.', 'Tell the manager what went wrong. Only the restaurant sees this.', 'Напишите менеджеру, что пошло не так. Это увидит только ресторан.', 'Yöneticiye neyin yanlış gittiğini yazın. Bunu yalnızca restoran görür.', 'כתבו למנהל מה השתבש. רק המסעדה תראה את זה.', 'أخبر المدير بما حدث. لن يرى هذا سوى المطعم.', 'Напишіть менеджеру, що пішло не так. Це побачить лише ресторан.', 'Sagen Sie dem Manager, was schiefging. Nur das Restaurant sieht das.', 'Dites au responsable ce qui n’allait pas. Seul le restaurant le voit.', 'Գրեք մենեջերին, թե ինչն էր սխալ։ Սա կտեսնի միայն ռեստորանը։', 'Menecerə nəyin səhv getdiyini yazın. Bunu yalnız restoran görür.', '告诉经理哪里出了问题。只有餐厅能看到。'),
  notePh: L('რა შეგვიძლია გავაუმჯობესოთ?', 'What could we do better?', 'Что нам улучшить?', 'Neyi daha iyi yapabiliriz?', 'מה נוכל לשפר?', 'ما الذي يمكننا تحسينه؟', 'Що нам покращити?', 'Was können wir besser machen?', 'Que pourrions-nous améliorer ?', 'Ի՞նչ կարող ենք բարելավել։', 'Nəyi yaxşılaşdıra bilərik?', '我们可以在哪些方面改进？'),
  contactPh: L('ტელეფონი ან ელფოსტა, თუ პასუხი გსურთ (არასავალდებულო)', 'Phone or email, if you’d like a reply (optional)', 'Телефон или email, если хотите ответ (необязательно)', 'Yanıt isterseniz telefon veya e-posta (isteğe bağlı)', 'טלפון או אימייל, אם תרצו תשובה (לא חובה)', 'الهاتف أو البريد الإلكتروني إن أردت ردًا (اختياري)', 'Телефон або email, якщо хочете відповідь (необов’язково)', 'Telefon oder E-Mail, falls Sie eine Antwort möchten (optional)', 'Téléphone ou e-mail si vous souhaitez une réponse (facultatif)', 'Հեռախոս կամ էլ. փոստ, եթե պատասխան եք ուզում (ոչ պարտադիր)', 'Cavab istəyirsinizsə, telefon və ya e-poçt (istəyə bağlı)', '如需回复，请留下电话或邮箱（选填）'),
  sendManager: L('მენეჯერისთვის გაგზავნა', 'Send to the manager', 'Отправить менеджеру', 'Yöneticiye gönder', 'שליחה למנהל', 'أرسل إلى المدير', 'Надіслати менеджеру', 'An den Manager senden', 'Envoyer au responsable', 'Ուղարկել մենեջերին', 'Menecerə göndər', '发送给经理'),
  orGoogle: L('გირჩევნიათ საჯაროდ დაწეროთ?', 'Rather post it publicly?', 'Хотите написать публично?', 'Herkese açık yazmayı mı tercih edersiniz?', 'מעדיפים לפרסם בפומבי?', 'تفضّل النشر علنًا؟', 'Хочете написати публічно?', 'Lieber öffentlich schreiben?', 'Plutôt publier un avis public ?', 'Նախընտրո՞ւմ եք հրապարակային գրել։', 'Açıq yazmaq istəyirsiniz?', '想公开发表评价？'),
  google: L('შეფასება Google-ზე', 'Write a Google review', 'Отзыв в Google', 'Google’da yorum yaz', 'כתבו ביקורת ב-Google', 'اكتب مراجعة على Google', 'Відгук у Google', 'Google-Bewertung schreiben', 'Écrire un avis Google', 'Գրել կարծիք Google-ում', 'Google-da rəy yazın', '在 Google 上写评价'),
  thanks: L('გმადლობთ!', 'Thank you!', 'Спасибо!', 'Teşekkürler!', 'תודה!', 'شكرًا لك!', 'Дякуємо!', 'Vielen Dank!', 'Merci !', 'Շնորհակալություն։', 'Təşəkkürlər!', '谢谢！'),
  highSub: L('გაგვიზიარებთ Google-ზე? ეს სხვა სტუმრებს ჩვენს პოვნაში ეხმარება.', 'Would you share it on Google? It helps other guests find us.', 'Поделитесь отзывом в Google? Это помогает другим гостям нас найти.', 'Google’da paylaşır mısınız? Diğer misafirlerin bizi bulmasına yardımcı olur.', 'תשתפו ב-Google? זה עוזר לאורחים אחרים למצוא אותנו.', 'هل تشاركها على Google؟ يساعد ذلك الضيوف الآخرين في العثور علينا.', 'Поділитеся відгуком у Google? Це допомагає іншим гостям нас знайти.', 'Teilen Sie es auf Google? Das hilft anderen Gästen, uns zu finden.', 'Le partager sur Google ? Cela aide d’autres clients à nous trouver.', 'Կկիսվե՞ք Google-ում։ Դա օգնում է այլ հյուրերին գտնել մեզ։', 'Google-da paylaşarsınız? Bu, digər qonaqlara bizi tapmağa kömək edir.', '愿意在 Google 上分享吗？这能帮助其他客人找到我们。'),
  highNote: L('გსურთ რამის თქმა? (არასავალდებულო)', 'Anything you’d like to tell us? (optional)', 'Хотите что-то добавить? (необязательно)', 'Eklemek istediğiniz bir şey var mı? (isteğe bağlı)', 'רוצים להוסיף משהו? (לא חובה)', 'هل تود إضافة شيء؟ (اختياري)', 'Хочете щось додати? (необов’язково)', 'Möchten Sie uns etwas sagen? (optional)', 'Quelque chose à nous dire ? (facultatif)', 'Ուզո՞ւմ եք ինչ-որ բան ասել (ոչ պարտադիր)', 'Bizə demək istədiyiniz bir şey var? (istəyə bağlı)', '还有什么想告诉我们的吗？（选填）'),
  send: L('გაგზავნა', 'Send', 'Отправить', 'Gönder', 'שליחה', 'إرسال', 'Надіслати', 'Senden', 'Envoyer', 'Ուղարկել', 'Göndər', '发送'),
  notNow: L('ახლა არა', 'Not now', 'Не сейчас', 'Şimdi değil', 'לא עכשיו', 'ليس الآن', 'Не зараз', 'Nicht jetzt', 'Pas maintenant', 'Ոչ հիմա', 'İndi yox', '暂不'),
  noteSent: L('გმადლობთ. მენეჯერი წაიკითხავს.', 'Thank you. The manager will read it.', 'Спасибо. Менеджер прочитает.', 'Teşekkürler. Yönetici okuyacak.', 'תודה. המנהל יקרא את זה.', 'شكرًا. سيقرؤها المدير.', 'Дякуємо. Менеджер прочитає.', 'Danke. Der Manager liest es.', 'Merci. Le responsable le lira.', 'Շնորհակալություն։ Մենեջերը կկարդա։', 'Təşəkkürlər. Menecer oxuyacaq.', '谢谢，经理会阅读。'),
  more: L('კიდევ {n}', '{n} more', 'Ещё {n}', '{n} tane daha', 'עוד {n}', '{n} أخرى', 'Ще {n}', '{n} weitere', '{n} de plus', 'Եվս {n}', 'Daha {n}', '另外 {n} 项'),
  gReviews: L('შეფასებები', 'Reviews', 'Отзывы', 'Yorumlar', 'ביקורות', 'المراجعات', 'Відгуки', 'Bewertungen', 'Avis', 'Կարծիքներ', 'Rəylər', '评价'),
  gOrder: L('ყველაზე რელევანტური შეფასებები Google-დან', 'Most relevant reviews from Google', 'Самые релевантные отзывы из Google', 'Google’dan en alakalı yorumlar', 'הביקורות הרלוונטיות ביותר מ-Google', 'المراجعات الأكثر صلة من Google', 'Найрелевантніші відгуки з Google', 'Die relevantesten Bewertungen von Google', 'Avis les plus pertinents de Google', 'Ամենահամապատասխան կարծիքները Google-ից', 'Google-dan ən uyğun rəylər', '来自 Google 的最相关评价'),
  gCount: L('{n} შეფასება', '{n} reviews', 'Отзывов: {n}', '{n} yorum', '{n} ביקורות', '{n} مراجعة', 'Відгуків: {n}', '{n} Bewertungen', '{n} avis', '{n} կարծիք', '{n} rəy', '{n} 条评价'),
  gAll: L('ყველა შეფასება Google-ზე', 'All reviews on Google', 'Все отзывы в Google', 'Tüm yorumlar Google’da', 'כל הביקורות ב-Google', 'كل المراجعات على Google', 'Усі відгуки в Google', 'Alle Bewertungen auf Google', 'Tous les avis sur Google', 'Բոլոր կարծիքները Google-ում', 'Bütün rəylər Google-da', '在 Google 上查看全部评价'),
  gTranslated: L('თარგმნა Google-მა', 'Translated by Google', 'Переведено Google', 'Google tarafından çevrildi', 'תורגם על ידי Google', 'ترجمة Google', 'Перекладено Google', 'Von Google übersetzt', 'Traduit par Google', 'Թարգմանվել է Google-ի կողմից', 'Google tərəfindən tərcümə edilib', '由 Google 翻译'),
  rateUs: L('შეგვაფასეთ', 'Rate us', 'Оцените нас', 'Bizi puanlayın', 'דרגו אותנו', 'قيّمنا', 'Оцініть нас', 'Bewerten Sie uns', 'Notez-nous', 'Գնահատեք մեզ', 'Bizi qiymətləndirin', '给我们评分'),
  allergies: L('ალერგია?', 'Allergies?', 'Аллергия?', 'Alerjiniz mi var?', 'אלרגיה?', 'حساسية؟', 'Алергія?', 'Allergien?', 'Allergies ?', 'Ալերգիա՞', 'Allergiya?', '有过敏吗？'),
  allergens: L('ალერგენები', 'Allergens', 'Аллергены', 'Alerjenler', 'אלרגנים', 'مسببات الحساسية', 'Алергени', 'Allergene', 'Allergènes', 'Ալերգեններ', 'Allergenlər', '过敏原'),
  noAllergens: L('14 ძირითადი ალერგენიდან არცერთი', 'None of the 14 main allergens', 'Ни одного из 14 основных аллергенов', '14 temel alerjenin hiçbiri yok', 'אף אחד מ-14 האלרגנים העיקריים', 'لا شيء من مسببات الحساسية الـ14 الرئيسية', 'Жодного з 14 основних алергенів', 'Keines der 14 Hauptallergene', 'Aucun des 14 allergènes principaux', '14 հիմնական ալերգեններից ոչ մեկը', '14 əsas allergendən heç biri yoxdur', '不含 14 种主要过敏原'),
  alSafety: L('მითითებულია რესტორნის მიერ. მძიმე ალერგიის შემთხვევაში, გთხოვთ, უთხრათ ოფიციანტს.', 'Listed by the restaurant. If you have a severe allergy, please tell your waiter.', 'Указано рестораном. При сильной аллергии, пожалуйста, предупредите официанта.', 'Restoran tarafından belirtilmiştir. Ciddi bir alerjiniz varsa lütfen garsona söyleyin.', 'לפי המסעדה. אם יש לכם אלרגיה חמורה, אנא ספרו למלצר.', 'حدّدها المطعم. إن كانت لديك حساسية شديدة، يُرجى إخبار النادل.', 'Вказано рестораном. Якщо у вас сильна алергія, будь ласка, попередьте офіціанта.', 'Vom Restaurant angegeben. Bei einer schweren Allergie sagen Sie bitte dem Service Bescheid.', 'Indiqué par le restaurant. En cas d’allergie grave, prévenez votre serveur.', 'Նշված է ռեստորանի կողմից։ Ծանր ալերգիայի դեպքում խնդրում ենք ասել մատուցողին։', 'Restoran tərəfindən göstərilib. Ciddi allergiyanız varsa, ofisianta deyin.', '由餐厅提供。如有严重过敏，请告知服务员。'),
  alNotListed: L('ალერგენები მითითებული არ არის. გთხოვთ, ჰკითხოთ ოფიციანტს.', 'Allergens not listed. Please ask your waiter.', 'Аллергены не указаны. Спросите официанта.', 'Alerjenler belirtilmemiş. Lütfen garsona sorun.', 'האלרגנים לא צוינו. אנא שאלו את המלצר.', 'مسببات الحساسية غير محددة. يُرجى سؤال النادل.', 'Алергени не вказано. Запитайте офіціанта.', 'Allergene nicht angegeben. Bitte fragen Sie den Service.', 'Allergènes non indiqués. Demandez à votre serveur.', 'Ալերգենները նշված չեն։ Խնդրում ենք հարցնել մատուցողին։', 'Allergenlər göstərilməyib. Ofisiantdan soruşun.', '未标注过敏原，请询问服务员。'),
  alSub: L('აირჩიეთ, რისი ჭამა არ შეგიძლიათ. მოვნიშნავთ ყველა კერძს, რომელიც ამას შეიცავს.', 'Pick what you can’t eat. We’ll mark every dish that contains it.', 'Выберите, что вам нельзя. Мы отметим все блюда, где это есть.', 'Yiyemediklerinizi seçin. İçeren her yemeği işaretleyeceğiz.', 'בחרו מה אינכם יכולים לאכול. נסמן כל מנה שמכילה זאת.', 'اختر ما لا يمكنك تناوله. سنضع علامة على كل طبق يحتوي عليه.', 'Виберіть, що вам не можна. Ми позначимо всі страви, де це є.', 'Wählen Sie, was Sie nicht essen dürfen. Wir markieren jedes Gericht, das es enthält.', 'Choisissez ce que vous ne pouvez pas manger. Nous signalerons chaque plat qui en contient.', 'Ընտրեք, թե ինչ չեք կարող ուտել։ Մենք կնշենք այն պարունակող ամեն ուտեստ։', 'Yeyə bilmədiyinizi seçin. Onu olan hər yeməyi işarələyəcəyik.', '选择您不能吃的食物，我们会标出所有含有它的菜品。'),
  showMenu: L('მენიუს ნახვა', 'Show the menu', 'Показать меню', 'Menüyü göster', 'הצגת התפריט', 'عرض القائمة', 'Показати меню', 'Speisekarte zeigen', 'Voir le menu', 'Ցույց տալ ճաշացանկը', 'Menyunu göstər', '查看菜单'),
  clear: L('გასუფთავება', 'Clear', 'Сбросить', 'Temizle', 'ניקוי', 'مسح', 'Скинути', 'Zurücksetzen', 'Effacer', 'Մաքրել', 'Təmizlə', '清除'),
  avoiding: L('გამორიცხულია: {n}', 'Avoiding {n}', 'Исключено: {n}', '{n} hariç', 'ללא {n}', 'استبعاد {n}', 'Виключено: {n}', '{n} ausgeschlossen', '{n} exclus', 'Բացառված է՝ {n}', '{n} xaric', '已排除 {n} 项'),
  contains: L('შეიცავს', 'Contains', 'Содержит', 'İçerir', 'מכיל', 'يحتوي على', 'Містить', 'Enthält', 'Contient', 'Պարունակում է', 'Tərkibində var', '含有'),
  unknown: L('ალერგენები უცნობია', 'Allergens not listed', 'Аллергены не указаны', 'Alerjenler belirtilmemiş', 'אלרגנים לא צוינו', 'مسببات الحساسية غير محددة', 'Алергени не вказано', 'Allergene nicht angegeben', 'Allergènes non indiqués', 'Ալերգենները նշված չեն', 'Allergenlər göstərilməyib', '未标注过敏原'),
  kcal: L('კკალ', 'kcal', 'ккал', 'kcal', 'קק"ל', 'سعرة', 'ккал', 'kcal', 'kcal', 'կկալ', 'kkal', '千卡'),
  table: L('მაგიდა', 'Table', 'Стол', 'Masa', 'שולחן', 'الطاولة', 'Стіл', 'Tisch', 'Table', 'Սեղան', 'Masa', '桌号'),
  callWaiter: L('ოფიციანტის გამოძახება', 'Call waiter', 'Позвать официанта', 'Garson çağır', 'קריאה למלצר', 'نادِ النادل', 'Покликати офіціанта', 'Kellner rufen', 'Appeler le serveur', 'Կանչել մատուցողին', 'Ofisiantı çağır', '呼叫服务员'),
  bill: L('ანგარიში', 'Bill', 'Счёт', 'Hesap', 'חשבון', 'الحساب', 'Рахунок', 'Rechnung', 'Addition', 'Հաշիվ', 'Hesab', '结账'),
  payHow: L('როგორ გადაიხდით?', 'How will you pay?', 'Как будете платить?', 'Nasıl ödeyeceksiniz?', 'איך תשלמו?', 'كيف ستدفع؟', 'Як будете платити?', 'Wie möchten Sie zahlen?', 'Comment allez-vous payer ?', 'Ինչպե՞ս եք վճարելու։', 'Necə ödəyəcəksiniz?', '您想如何付款？'),
  byCard: L('ბარათით', 'By card', 'Картой', 'Kartla', 'בכרטיס', 'بالبطاقة', 'Карткою', 'Mit Karte', 'Par carte', 'Քարտով', 'Kartla', '刷卡'),
  byCash: L('ნაღდით', 'In cash', 'Наличными', 'Nakit', 'במזומן', 'نقدًا', 'Готівкою', 'Bar', 'En espèces', 'Կանխիկ', 'Nağd', '现金'),
  waiterSent: L('ოფიციანტი გამოძახებულია', 'Waiter called', 'Официант вызван', 'Garson çağrıldı', 'המלצר נקרא', 'تم استدعاء النادل', 'Офіціанта викликано', 'Kellner gerufen', 'Serveur appelé', 'Մատուցողը կանչված է', 'Ofisiant çağırıldı', '已呼叫服务员'),
  billSent: L('ანგარიში მოთხოვნილია', 'Bill requested', 'Счёт запрошен', 'Hesap istendi', 'החשבון התבקש', 'تم طلب الحساب', 'Рахунок запрошено', 'Rechnung angefordert', 'Addition demandée', 'Հաշիվը խնդրված է', 'Hesab istənildi', '已请求结账'),
  seen: L('პერსონალმა ნახა', 'Seen by the staff', 'Персонал увидел', 'Personel gördü', 'הצוות ראה', 'رآه الطاقم', 'Персонал побачив', 'Vom Personal gesehen', 'Vu par l’équipe', 'Անձնակազմը տեսավ', 'İşçilər gördü', '服务员已看到'),
  cancelCall: L('გამოძახების გაუქმება', 'Cancel the call', 'Отменить вызов', 'Çağrıyı iptal et', 'ביטול הקריאה', 'إلغاء الطلب', 'Скасувати виклик', 'Ruf abbrechen', 'Annuler l’appel', 'Չեղարկել կանչը', 'Çağırışı ləğv et', '取消呼叫'),
  callFail: L('ვერ გაიგზავნა. გთხოვთ, ხელით ანიშნოთ ოფიციანტს.', 'Couldn’t send. Please wave to a waiter.', 'Не удалось отправить. Позовите официанта жестом.', 'Gönderilemedi. Lütfen bir garsona el sallayın.', 'השליחה נכשלה. אנא סמנו למלצר.', 'تعذّر الإرسال. يُرجى الإشارة إلى النادل.', 'Не вдалося надіслати. Покличте офіціанта жестом.', 'Senden fehlgeschlagen. Bitte winken Sie dem Service.', 'Envoi impossible. Faites signe à un serveur.', 'Չհաջողվեց ուղարկել։ Խնդրում ենք ձեռքով նշան անել մատուցողին։', 'Göndərmək olmadı. Ofisianta əl edin.', '发送失败，请向服务员招手。'),
} satisfies Record<string, All>;
export type FxKey = keyof typeof FX_TEXT;
