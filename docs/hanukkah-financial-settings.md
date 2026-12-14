# חנוכה — מקור נתונים משותף לכספים ולתפעול

## היקף השלב

בוטל מימוש ה־CMS מהמשימה הקודמת: הוסרו עורך התוכן, התצוגה המקדימה, API עריכת התוכן, הרחבות מודלי התוכן ומיגרציית התוכן. המלל, התמונות, הכותרות, הכפתורים, פריסת העמוד והמפה שוב מנוהלים בקוד, ב־`client/src/pages/Hanukkah/hanukkahConfig.ts` וברכיבי התצוגה הקיימים.

נשמרו מסך התרומות הקודם, אימות המנהלים, רכיבי האדמין, מזהי הפעילויות והאפשרויות, מנגנוני התשלום, והמראה הציבורי הקיים. לא בוצע git reset, שחזור של כל סביבת העבודה או מחיקת נתוני מסד קיימים. בוטלו רק שינויי ה־CMS הלא מחויבים מהשיחה הזאת. צילומי המסך הישנים נשארו בתיקיית artifacts כתיעוד היסטורי.

באדמין נשארו שתי לשוניות: **הגדרות הקמפיין** ו־**תרומות והקדשות**. בשלב הנוכחי ההגדרות הן סיכום לקריאה בלבד של שבע הפעילויות. אין עורך תוכן ואין עדיין API שמאפשר לשנות הגדרות באדמין. עריכת המחירים והכמויות תתווסף בשלב הבא, עם טפסים מצומצמים בהתאם לסוג הפעילות.

## מקור האמת

האוסף החדש `campaignfinancialsettings` מכיל מסמך אחד עם `_id: "hanukkah"`. הוא נפרד ממודלי Campaign ו־CampaignItem משום שהם דורשים מלל ותמונות, שאינם חלק ממקור הנתונים הכספיים המבוקש. אין צורך ליצור עותק של תוכן העמוד במסד.

```text
CampaignFinancialSettings
  _id: "hanukkah"
  version: 1
  revision: integer
  fundraisingGoal?: number
  activities[]
    activityId: stable identifier
    kind: "options" | "units"
    enabled: boolean
    fundraisingGoal?: number
    plannedQuantity?: integer
    totalSlots?: integer
    # סוג options:
    initialOptionId: stable identifier
    customAmount: { enabled, min }
    options[]: { optionId, amount, enabled, totalSlots? }
    locations[]?: {
      locationId: stable identifier,
      candles[]: { id, startsAt, candleNumber?, enabled }
    }
    # סוג units:
    unitPrice, plannedQuantity
    minQuantity, initialQuantity, quantityStep, quickQuantities[]
```

יעדי גיוס ומספרי חסויות שלא היו להם נתונים קיימים נשארים אופציונליים; המיגרציה אינה ממציאה להם ערכים. יעד מחושב כגון מחיר ערכה כפול כמות מתוכננת מחושב מהנתונים, ולא נשמר כעותק נוסף. כמות מתוכננת אינה מגבלת מלאי; `totalSlots: 0` ואפשרות שמסומנת `enabled: false` אינן זמינות לבקשות חדשות. אין בשלב זה מנגנון תפיסת מלאי או הפחתת מספר חסויות בעקבות בקשה. בקשות חסות והקדשה נשארות כפופות לאישור כפי שהיה קודם.

תוויות, סוגי הקדשה ומזהים נמצאים ב־`server/src/config/hanukkahDonations.ts`, אך **אין בו מחירים או ברירות מחדל של כמויות**. הקובץ מכיל מטא־דאטה של תוכן וכללי סוג בלבד. קובץ התוכן בלקוח אינו מכיל מחירון. סכומים וכמויות מספריים קיימים בצילום המיגרציה הקפוא לצורך אתחול בלבד; צילום זה אינו מיובא בעת טיפול בבקשות בשרת או בלקוח.

## הזרימה

- `GET /api/campaigns/hanukkah/settings` מחזיר מחירון ותפעול מאומתים מתוך המסמך, בשילוב תוויות הקוד. התגובה היא `no-store`.
- `Hanukkah` משלב את תוכן הקוד עם נתוני ה־API ומעביר אותם ל־DonationCampaignPage בממשק ה־props הקיים.
- מועדי הדלקות מגיעים מהמסד ומוצגים במפה ובבחירת הנר. שמות המוקדים, הכתובות והקואורדינטות נשארים בקוד; המזהים הקבועים אינם משתנים.
- השרת משתמש באותו שירות ובאותו מסמך לאימות **בקשות חדשות**. מחיר ישן או אפשרות שהושבתה נדחים. בהיעדר הגדרות תקינות מוצג כשל טעינה; אין מחירון fallback.
- `GET /api/admin/hanukkah-settings` מחייב מנהל ומחזיר את אותו מקור לקריאה בלבד. אין נתיב PUT/PATCH להגדרות בשלב הנוכחי.

## שמירת Intents ותרומות קיימים

ביצירת Intent הסכום המאומת נשמר ברשומה, כפי שהיה קודם, ובנוסף נשמר שדה אופציונלי `pricingRevision`. שינוי מחיר אינו מעדכן Intents קיימים ואינו משנה תרומות או דוחות.

ניסיון חוזר עם אותו מזהה בקשה נבדק מול נתוני ה־Intent המקורי וה־requestHash שלו, בלי לתמחר אותו מחדש מהמחירון העדכני. קיימת תאימות גם ל־Intents קודמים שאין בהם pricingRevision. סכום, תורם והקדשה של בקשה קיימת אינם נדרסים.

`/submit`, דיווחי הספק, callback, חתימות, מעבר הסטטוסים ואימות עסקאות נשארו במנגנון הקיים. `/submit` ממשיך להשתמש בסכום שכבר נשמר ב־Intent. סליקת חנוכה נשארה כבויה כברירת מחדל, ורק `HANUKKAH_PAYMENTS_ENABLED=true` מפעיל אותה; משימה זו אינה מפעילה סליקה בייצור.

## מיגרציה בטוחה

`server/migrations/hanukkah-finance-v1.json` מכיל רק את הנתונים הכספיים והתפעוליים שהיו בקוד: המחירים המקוריים, כמות 300 ערכות, שתי חנוכיות, אפשרויות התרומה ומוקדים ללא מועדים מומצאים. אין בו כותרות, תיאורים או תמונות.

`server/scripts/migrate-hanukkah-finance.cjs` משתמש ב־upsert אטומי עם `$setOnInsert` על `_id` הקבוע. אם המסמך כבר קיים, כל ערכיו נשמרים, כולל עריכות קודמות. אין כתיבה לאוספי Campaign, CampaignItem, תרומות או Intents. הרצה חוזרת אינה יוצרת כפילות ואינה מעדכנת אפילו updatedAt של מסמך קיים. מסמך קיים שאינו תקין לא יידרס: בדיקת dry-run/קריאת ה־API תציג שההגדרות דורשות טיפול.

לבדיקה בסביבה מקומית מנוהלת, לאחר build של השרת:

```sh
NODE_ENV=development SAFE_MONGO_MANIFEST=/absolute/path/to/runtime.json node scripts/migrate-hanukkah-finance.cjs --dry-run
NODE_ENV=development SAFE_MONGO_MANIFEST=/absolute/path/to/runtime.json node scripts/migrate-hanukkah-finance.cjs
```

לייצור — הוראות בלבד, לא בוצעו:

1. לגבות את מסמך ההגדרות אם קיים, ולהשאיר את הסליקה כבויה. אין למחוק או לעדכן תרומות ו־Intents.
2. להכין build של שרת ולקוח, אך לא להחליף עדיין את הלקוח הציבורי. לאחר אישור פריסה נפרד, לפרוס את תשתית השרת שתומכת במקור החדש.
3. עם משתני סביבת הייצור המאושרים (`NODE_ENV=production`, `MONGO_URI`, `PRODUCTION_MONGO_DATABASE`, `PRODUCTION_DATABASE_APPROVAL=ALLOW_PRODUCTION_CONNECTION`) לבצע קריאה בלבד:

   ```sh
   node scripts/migrate-hanukkah-finance.cjs --production --dry-run
   ```

4. רק לאחר אישור מפורש למיגרציה, להגדיר `HANUKKAH_FINANCE_MIGRATION_APPROVAL=APPROVED_HANUKKAH_FINANCE_V1` ולהריץ:

   ```sh
   node scripts/migrate-hanukkah-finance.cjs --production
   node scripts/migrate-hanukkah-finance.cjs --production
   ```

   אם המסמך לא היה קיים, בהרצה הראשונה מתקבל `created:true`; בהרצה השנייה `preservedExisting:true`.
5. לפני החלפת הלקוח, לבדוק ש־`GET /api/campaigns/hanukkah/settings` מחזיר 200, שבע פעילויות, מחירים נכונים והמזהים הקיימים. אם הקריאה נכשלת, לא לפרוס את הלקוח החדש. אין מקור מחירים מקומי חלופי.
6. רק לאחר אישור פריסה נפרד, להחליף את הלקוח ולבדוק את חנוכה ואת שתי לשוניות האדמין ללא חיובים. אין צורך במיגרציית תוכן. יש להסיר מחבילת הפריסה הנוכחית פלטי dist ישנים של מערכת ה־CMS, אם נוצרו בבנייה קודמת; הם אינם חלק מהקוד הנוכחי.

## בדיקות וקבצים

תוצאות: שני ה־builds עברו; 164 בדיקות שרת עברו, 5 בדיקות מסד קיימות סומנו מראש לדילוג ו־0 נכשלו. 42 בדיקות לקוח עברו. בדיקות המסד החדשות הופעלו בפועל על מסד מקומי מבודד. lint ממוקד עבר. בדיקות הדפדפן בששת עמודי הקמפיינים עברו, וצילום חנוכה זהה לצילום המקורי. התוצאות המפורטות ב־`artifacts/hanukkah-finance/verification-results.json`.

בדיקות השרת כוללות מיגרציה פעמיים, שימור מסמך ערוך, מקור חסר או פגום, הרשאות מנהל, מחירים חדשים מול ישנים, כיבוי אפשרות, מועדי הדלקה, Intents עם ובלי pricingRevision ושמירת הסכום המקורי בעת submit. הבדיקות רצות מול MongoDB מקומי חדש ומבודד, ללא ספק סליקה חיצוני.

בדיקות הדפדפן כוללות השוואה לצילום העיצוב המקורי, שתי לשוניות בלבד, היעדר שדות CMS, שבע פעילויות, מובייל, מסך התרומות הישן, וכל ששת עמודי הקמפיינים: פורים, תענית, מחצית השקל, כפרות, יזכור וחנוכה. נבדקות בחירת סכומים, פתיחת טפסים, מחשבון מחצית השקל וחישוב ערכות חנוכה, טעינה, שגיאה וניסיון חוזר. ספקי תשלום חיצוניים חסומים.

להרצה חוזרת:

```sh
npm run build --prefix server
npm run build --prefix client
npm test --prefix server
npm test --prefix client
PLAYWRIGHT_MODULE=/absolute/path/to/playwright node server/scripts/test-hanukkah-finance-ui.cjs
```

הקבצים העיקריים שנוספו: `CampaignFinancialSettings.ts`, `hanukkahFinanceService.ts`, `hanukkahFinanceRoutes.ts`, `migrate-hanukkah-finance.cjs`, `hanukkah-finance-v1.json`, `CampaignSettingsSummary.tsx`, `CampaignsAdmin.tsx`, `hanukkahFinance.ts` ושירות הלקוח המקביל.

הקבצים הקיימים ששונו: `hanukkahConfig.ts`, `Hanukkah.tsx`, טיפוסי הקמפיין ו־ActivitiesCampaignView (זמינות אופציונלית בלבד), `router.tsx`, `index.ts`, מטא־דאטה חנוכה, אימות בקשות תרומה ונתיב יצירת Intent, מודל Intent (שדה גרסת מחיר אופציונלי), ושני צרכני מטא־דאטה במסך התרומות. נוספו/עודכנו בדיקות והסקריפט של בדיקות הלקוח.

לא שונו: StandardCampaignView, ממשק DonationCampaignPage, קובצי החגים האחרים, מערכת המעון, SCSS ציבורי, המפה, Campaign, CampaignItem או ה־API הכללי של תוכן קמפיינים. מסך CampaignDonationsAdmin המקורי נשאר ללא שינוי.

צילומי מסך ותוצאות: `artifacts/hanukkah-finance/`.
