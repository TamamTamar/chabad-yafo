# מערכת העיצוב הציבורית

מטרת המערכת היא אחידות במימוש ובמראה תוך שימור הזהות הקיימת של בית חב״ד יפו: Assistant, כחול וזהב, תוכן, תמונות ומבנה עמודים. אין ספריית UI נוספת. התשתית נשארת Sass ו־CSS Modules.

## גבולות וצרכנים

האצווה הראשונה כוללת כפתורים ב־Hero, בשפרה ופועה ובטופס מכתב לרבי; שדות בשני הטפסים האחרונים. Header ושאר העמודים לא הוסבו. זה מחליף את הצעת הפיילוט הראשונית שכללה Header, כדי ששני הטפסים שהוסבו יקבלו גם כפתור שליחה אחיד.

אין שינוי באדמין. אין להחליף ערכי legacy ב־`_variables.scss`, להפעיל mixins על `body`, `:root`, `_base.scss` או AdminShell, או להניח שרכיב בתיקיית ציבור אינו משותף לאדמין. Container, BaseDialog, ConfirmDialog ו־DonationModalPreview דורשים בדיקת צרכנים נפרדת לפני שינוי.

## מקור אמת

- `client/src/styles/_variables.scss`: tokens ציבוריים בעלי הקידומת `$public-`, בנוסף לערכי המותג הקיימים. ערכי legacy נשמרים.
- `client/src/styles/_public-controls.scss`: mixins ציבוריים מפורשים `button` ו־`focus`. ייבוא אינו מפיק CSS.
- `client/src/styles/_form-fields.scss`: מנגנון השדות הקיים; נוספו `public-tokens`, `public-label`, `public-control`, `public-choice`. המימושים הקודמים וברירות המחדל של האדמין נשמרו.
- CSS Module מקומי מחיל את המתכונים ומגדיר פריסה בלבד.

## כפתורים

הבסיס החזותי הוא כפתורי Hero הקיימים. לכל צרכן שהוסב אותה צורה וטיפוגרפיה, גם כאשר כפתור טופס תופס רוחב מלא. Pill וגרדיאנט אינם ברירת מחדל ציבורית.

| תכונה | ערך |
|---|---|
| גובה מינימום | 48px |
| padding | 12px אנכי, 18px אופקי |
| רדיוס | 10px, alias ל־`$radius-sm` |
| גופן | Assistant בירושה, 16px, משקל 700, line-height 1.25 |
| Primary | `$ui-btn-primary-bg/text`, כחול ולבן קיימים |
| Secondary | `$ui-btn-secondary-bg/text`, זהב וטקסט כהה קיימים |
| Tertiary | ללא מילוי, טקסט מותג; התאמת white למשטח כהה מפורשת |
| Danger | `$ui-danger` ולבן |
| Icon | משטח שקוף, 48×48, ללא padding; נדרש שם נגיש |

Hover משתמש ב־brightness הקיים של Hero, ללא תנועה, צל או גרדיאנט חדשים. ל־tertiary/icon רקע מותג שקוף במעבר עכבר. Disabled מקבל opacity .65, cursor מתאים וללא transform/filter. Loading משתמש ב־disabled ובהתנהגות האסינכרונית הקיימת; `aria-busy` מסמן את המצב, בלי spinner או טקסט חדש. `:active` הגלובלי הקיים נשאר ללא שינוי.

Primary ו־Secondary צורכים את התשתית באצווה הנוכחית. Tertiary/Danger/Icon זמינים במתכון, אך צרכניהם הקיימים עדיין לא הוסבו ולא נבדקו חזותית במסגרת אצווה זו. אין להרחיב את ההסבה אליהם ללא אישור.

```scss
@use '../../styles/public-controls' as controls;

.submit { @include controls.button(primary); width: 100%; }
.secondary { @include controls.button(secondary); }
.heroAction { @include controls.button(primary, $on-dark: true); }
```

שומרים על הסמנטיקה הקיימת: `button` לפעולה, `a`/`Link` לניווט, ו־`type="submit"` רק לשליחת טופס. אין לשנות handlers, refs, href/to או מניעת שליחה כפולה במסגרת הסבה עיצובית. `aria-disabled` לבדו אינו חוסם קישור; מימוש התנהגות חסומה דורש טיפול מפורש בהקשרו ואינו מסופק על ידי CSS.

## שדות ותוויות

הבסיס החזותי הוא שפרה ופועה, עם מסגרת ברורה יותר: `#a9bacb`. Input ו־select רגילים בגובה 48px; textarea שומר rows/גובה מקומי ו־resize. לכל שלושת הסוגים padding זהה של 12px, רדיוס 10px, גופן 16px ומשקל 400. Placeholder במשקל 400. תוויות בגודל 16px ומשקל 500, עם מרווח 8px מהשדה. נוחות המגע נשמרת גם במובייל.

```scss
@use '../../styles/form-fields' as fields;

.form { @include fields.public-tokens; }
.label { @include fields.public-label; margin-bottom: var(--field-label-gap); }
.input, .select, .textarea { @include fields.public-control; }
.textarea { resize: vertical; }
.checkbox { @include fields.public-choice; }
```

יש להחיל `public-tokens` במעטפת הציבורית שמכילה את השדות. `public-label` מגדיר טיפוגרפיה, ללא כפיית מבנה DOM או flex. פריסת התווית נשארת מקומית. `public-choice` שומר checkbox/radio native בגודל 20px; התווית הלחיצה צריכה להציע גובה של 44px לפחות. אין להחיל מתכון שדה טקסט על checkbox, radio, hidden, file, range או canvas חתימה.

המצבים הקיימים ב־form-fields משותפים: hover, focus-visible, aria-invalid/user-invalid, success, disabled ו־readonly. Focus ציבורי משתמש בטבעת זהב כהה 3px ו־offset של 3px; על רקע כהה לבן. גבול השגיאה נשאר נראה גם עם טבעת פוקוס. הודעות וולידציה, payloads ו־react-hook-form register נשמרים. במקרה של הודעת שגיאה יש לחבר `aria-invalid` ו־`aria-describedby` למזהה ההודעה; אין לייצר שגיאה עסקית חדשה לצורך עיצוב.

## כללי פיתוח ו־Code Review

1. כפתור או שדה ציבורי חדש חייב לצרוך את המתכון הקיים. אין להעתיק בלוק סגנון מעמוד אחר או ליצור צבע/רדיוס/placeholder/focus מקומי חדש.
2. משתמשים ב־token לערך בעל תפקיד משותף. משתמשים ב־mixin לחבילת חוקים חוזרת. לא יוצרים token לכל מידה חד־פעמית של פריסה.
3. shared React component מוצדק כשמבנה, סמנטיקה והתנהגות חוזרים בשלושה צרכנים שקולים לפחות. דמיון ב־CSS בלבד אינו מצדיק עטיפת input והעברת register/ref למנגנון חדש.
4. סגנון מקומי מותר לרוחב, grid, breakpoint, מיקום או גובה textarea בהקשרו. חריגה מהמתכון חייבת סיבה שימושית מתועדת; ״העמוד צריך כפתור אחר״ אינה סיבה מספקת.
5. בעת הסבה מסירים חוקים סותרים במקום להוסיף override בסוף הקובץ. אין להוסיף shadows, gradients או animations כחלק מאיחוד כפתורים ושדות.
6. Code Review כולל בדיקת imports וצרכני אדמין, unchanged business logic/content, סמנטיקה ושמות נגישים, ref/register, RTL/LTR, focus/error/disabled/loading, וצילומי לפני/אחרי במחשב, טאבלט ומובייל. שינוי בתשתית המשותפת דורש השוואת פלט CSS של צרכנים שלא הוסבו.
7. הרחבה לעמודים נוספים נעשית באצוות מאושרות. זו תשתית opt-in, לא אישור להחלפה גורפת.

## חריגים שנותרו

Header, סקר משפחות, תרומות ותשלומים, טפסי המעון ושאר העמודים עדיין משתמשים במימושים הקיימים. כפתורי סגירה ומודלי הצלחה לא הוסבו. אין לפרש זאת כבחירת pill כווריאנט קבוע להמשך.

משטחי הטפסים, כותרות, צללים ופריסות נשמרו באצווה זו. שדה textarea של המכתב נשאר בגובה160 ו־line-height1.8; textarea שפרה ופועה נשאר מבוסס rows. הפער הוא בגובה התוכן, לא ב־padding או בטיפוגרפיית השדות הבסיסית.
