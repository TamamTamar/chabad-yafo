# הגדרות הרשמה למעון — שלב 5ב׳

## היקף

נוספו מודל הגדרות תחת `DaycareFinanceSettings.registration`, API ניהולי וציבורי, כרטיס מתקפל במסך ההרשמות ואכיפת סגירה בשרת. העמוד הציבורי אינו קורא את ההגדרות החדשות בשלב זה. מחיר, גיל, שעות ופרטים בעמוד הציבורי נשארו ללא שינוי במסגרת 5ב׳.

התנאים הפיננסיים הם **הגדרות לעתיד בלבד**: לא חוברו לתיקי הצטרפות, להסכמים, לתחזיות או למנגנוני החיוב. גם `openingCycleId` ושנת הלימודים אינם מחליפים בשלב זה את שיוך הפניות הקיים.

## מבנה הנתונים

`registration` אופציונלי, ללא ברירת מחדל בסכמה. היעדרו אינו גורם לכתיבה בקריאה ואינו סוגר הרשמה.

```json
{
  "offerId": "infants-2027-01",
  "revision": 1,
  "monthlyPrice": 4200,
  "showPrice": true,
  "ageMinMonths": 3,
  "ageMaxMonths": 12,
  "licenseStatus": "licensed",
  "address": "רחוב יוסי בן יוסי 1, צפון יפו",
  "weeklyHours": [
    { "day": 0, "open": "07:30", "close": "16:00" },
    { "day": 1, "open": "07:30", "close": "16:00" },
    { "day": 2, "open": "07:30", "close": "16:00" },
    { "day": 3, "open": "07:30", "close": "16:00" },
    { "day": 4, "open": "07:30", "close": "16:00" },
    { "day": 5, "open": "07:30", "close": "11:45" },
    { "day": 6, "open": null, "close": null }
  ],
  "expectedOpeningMonth": "2027-01",
  "registrationOpen": true,
  "whatsappE164": "+972537700339",
  "openingCycleId": "2027-01",
  "schoolYear": "2026-2027",
  "financialTerms": {
    "includesEnrichmentFee": true,
    "depositAmount": 500,
    "depositCreditedToFirstMonth": true,
    "partialOpeningMonthPolicy": "prorated",
    "prorationFormula": null,
    "billingMonths": null,
    "priceLocksAt": "onboardingCreation",
    "existingCasesPolicy": "preserve"
  }
}
```

הסכומים בשקלים שלמים. יום 0 הוא ראשון; שעות הן שעות מקומיות ללא יצירת תאריך פתיחה. אין נוסחת חיוב יחסי או חישוב שנתי. מדיניות החיוב היחסי וקיבוע המחיר מצוינות לקריאה בממשק; סכום המקדמה, קיזוזה, הכללת דמי שכלול ומספר חודשי החיוב ניתנים לעריכה. מספר חודשי החיוב יכול להישאר ריק (`null`).

## API

### GET /api/admin/daycare/registration-settings

דורש אדמין. לפני אתחול:

```json
{"success":true,"data":{"initialized":false,"settings":{"revision":0,"monthlyPrice":4200}}}
```

זו דוגמה מקוצרת: `settings` מכיל את כל השדות לעיל. לאחר שמירה ראשונה `initialized:true`, ו־`revision:1`. הקריאות לא יוצרות מסמך.

### PATCH /api/admin/daycare/registration-settings

דורש אדמין, Origin/JSON מאושרים ו־revision נוכחי.

```json
{"revision":1,"changes":{"showPrice":false,"financialTerms":{"billingMonths":null}}}
```

התגובה מכילה את ההגדרות השמורות בגרסה 2. העדכון כולל רק `registration.showPrice`,‏ `registration.financialTerms.billingMonths` והגדלת `registration.revision`, בנוסף למטא־נתוני הזמן של Mongoose. יתר השדות נשמרים.

אתחול יזום, ללא שינוי בברירות המחדל המאושרות:

```json
{"revision":0,"changes":{}}
```

כאשר יש כבר מסמך כספים, נכתב רק האובייקט `registration`. במסד ריק לחלוטין נוצרת רשומת הגדרות אחת עם ברירות המחדל הפיננסיות הוותיקות, ובהן 5,500 ₪. יצירה מקבילה משתמשת במזהה קבוע ובאינדקס `_id` הקיים; עדכון קיים משתמש ב־compare-and-set על revision. אין אינדקס חדש או שינוי באינדקס קיים. ניסיון שמירה מתחרה מוחזר כ־409.

שדות לא מוכרים, סוגים שגויים, טווחי גיל לא תקינים, שעות לא תקינות, סכומים לא שלמים וערכי חיוב בלתי תקינים מוחזרים כ־400. כשל אחסון מוחזר כ־503 עם הודעה כללית שאינה חושפת שגיאת מסד.

### GET /api/daycare/public-settings

ללא אימות, `Cache-Control: no-store`. לפני אתחול:

```json
{"success":true,"data":{"initialized":false,"registrationOpen":true}}
```

לאחר אתחול יוחזרו רק: `initialized`,‏ `offerId`,‏ `showPrice`, מחיר אם מותר לפרסמו, גילאים, סטטוס רישיון, כתובת, שעות, חודש פתיחה, מצב הרשמה ווואטסאפ ציבורי. לא יוחזרו `financialTerms`, שנת לימודים, revision, מזהה מחזור פנימי, נתוני משפחות, שכר עובדים, מחיר legacy או תחזיות.

כאשר `showPrice:false`, המפתח `monthlyPrice` עצמו אינו קיים בתגובה — לא ערך מוסתר ב־CSS ולא `null`.

### הרשמה סגורה

POST ההרשמה מחזיר:

```json
{"success":false,"code":"REGISTRATION_CLOSED","message":"ההרשמה לפניות חדשות סגורה כרגע."}
```

סטטוס 403. הטיפול הניהולי בפניות ובתיקים קיימים אינו נחסם. ארבעת שדות הטופס, הוולידציה, מזהה מניעת הכפילויות וההתראות נשארו כבעבר. לא שונה יעד ההתראות הפנימי. העברת הודעת הסגירה לממשק הציבורי תטופל בחיבור הציבורי בשלב הבא.

## ממשק ניהול

בתוך `/admin/daycare?tab=registrations`, מתחת למדדים ולפני רשימת הפניות:

- כרטיס סגור כברירת מחדל, ברכיבי AdminUI הקיימים.
- בדיקות תקינות, שמירה פעילה רק לשינויים תקינים או לאתחול ראשון.
- תצוגה מקדימה מקומית, שאינה שולחת PATCH ואינה מפרסמת נתונים.
- אישור לפני סגירת הרשמה פעילה.
- חסימת ניווט SPA ו־beforeunload עם שינויים שלא נשמרו; קיפול הכרטיס אינו מוחק טיוטה.
- בהתנגשות 409 נשמרת הטיוטה, עם טעינה מחדש באישור לפני ויתור עליה.

## בדיקות והרצה מבודדת

```sh
npm --prefix server test
npm --prefix client test
npm --prefix client run build
# מתוך שורש המאגר; mongod ו־Chrome מותקנים מקומית.
PLAYWRIGHT_MODULE=/path/to/playwright node server/scripts/test-daycare-settings-integration.cjs --ui
```

רץ האינטגרציה מקים mongod חדש ב־loopback עם dbpath ומסד אקראיים, מאמת בעלות לפי PID ומוודא שהמסד ריק. הוא אינו קורא `.env`, אינו יורש URI או סודות, משתמש בנתוני דמה ובתחליף להתראות, ומסיר את התהליך והמסד בסיום. בדיקות הדפדפן משתמשות ב־API ההגדרות האמיתי של אותו מסד; פאנלי ניהול אחרים מקבלים fixtures ריקים וכל תעבורה חיצונית בדפדפן חסומה.

נבדקו: אתחול ו־CAS אמיתי, GET ללא פקודות כתיבה, שימור כספים ותזרים, עדכון מקונן חלקי, הרשאות, נתונים שגויים, הסתרת מחיר, סגירה/פתיחה, עריכת פנייה קיימת, כפילויות והתראות. הדפדפן נבדק ברוחבים 320, 390, 768, 820, 1024 ו־1440, כולל שמירה אמיתית במסד הבדיקה, תצוגה מקדימה, אישור סגירה, התנגשות והגנת ניווט.

## תוכנית אתחול לייצור — לא בוצעה

1. אישור נפרד לפריסה, גיבוי מסמך ההגדרות ובדיקת קיומה של רשומת ההגדרות היחידה. אין להריץ seed או migration.
2. פריסת תשתית 5ב׳ בלבד, כאשר העמוד הציבורי עדיין אינו מחובר להגדרות. היעדר `registration` שומר על התנהגות ההרשמה הקיימת.
3. חלון שמירה מבוקר עם מנהל אחד; פתיחת הכרטיס ובדיקת כל הערכים, בפרט הרשמה פתוחה, מחיר 4,200 כולל שכלול, מקדמה 500, חודשים ונוסחה `null`.
4. לחיצה יזומה על „אתחול ושמירת הגדרות” ב־revision 0. אין צורך בשינוי פיקטיבי כדי לאשר את הערכים הראשוניים.
5. אימות GET ניהולי וציבורי, בדיקת שדות מותרי פרסום והשוואת יתר שדות הכספים לגיבוי. אין ליצור פניות בדיקה או לשלוח התראות בייצור ללא אישור נפרד.
6. חיבור העמוד הציבורי, קיבוע מחיר בתיקים והטיפול העתידי בהסכמים יבוצעו רק בשלבים שיאושרו בנפרד.

## קבצי שלב 5ב׳ בלבד

לקוח:
- `client/src/pages/Admin/DaycareAdmin/DaycareAdmin.tsx`
- `client/src/pages/Admin/DaycareAdmin/components/RegistrationSettingsEditor.tsx`
- `client/src/pages/Admin/DaycareAdmin/components/RegistrationSettingsEditor.module.scss`
- `client/src/pages/Admin/DaycareAdmin/components/registrationSettingsUtils.ts`
- `client/src/services/daycareRegistrationSettingsService.ts`
- `client/src/types/daycareRegistrationSettings.ts`
- `client/scripts/test-daycare-registration-settings.cjs`

שרת:
- `server/src/index.ts`
- `server/src/routes/adminRoutes.ts`
- `server/src/routes/daycareRegistrationRoutes.ts`
- `server/src/routes/daycareRegistrationSettingsRoutes.ts`
- `server/src/schemas/daycareAdminSchemas.ts`
- `server/src/schemas/daycareRegistrationSettingsSchema.ts`
- `server/src/types/daycareAdmin.ts`
- `server/src/types/daycareRegistrationSettings.ts`
- `server/src/services/daycareRegistrationSettingsService.ts`
- `server/src/services/daycareRegistrationSettingsValidation.ts`
- `server/src/tests/daycareRegistration.test.ts`
- `server/src/tests/daycareRegistrationSettings.test.ts`
- `server/scripts/test-daycare-settings-integration.cjs`

תיעוד: `docs/daycare-registration-settings-5b.md`.

לא שונו בשלב זה קובצי העיצוב הציבורי, pricePerChild, קוד התשלומים, תיקי הצטרפות, הסכמים או אינדקסים. שינויים מקומיים קודמים נשמרו.
