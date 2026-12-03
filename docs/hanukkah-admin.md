# ניהול תרומות חנוכה

המסך זמין ב־`/admin/campaign-donations` תחת **קמפיינים והקדשות**. הוא משתמש ב־AdminUI, במעטפת המוגנת, בלקוח HTTP ובאותן הגנות מנהל ומוטציות שבהן משתמש ניהול תרומות המעון. מערכת המעון והעמודים הציבוריים לא שונו.

## תשלומים וסיכומים

- הסיכום הוא של הקמפיין כולו. המסננים חלים על הרשימה בלבד; CSV מייצא את הקמפיין כולו.
- התקבלו ברוטו ומספר תרומות כוללים תשלומים מאומתים, לרבות תשלומים שהוחזרו; נטו מפחית את ההחזרים המתועדים, גם החזרים חלקיים.
- סכומים שטרם אומתו מוצגים בנפרד. בקשות חסות והקדשה ללא תשלום אינן נחשבות כסף שהתקבל או כסף הממתין לאימות.
- בקשות מבוטלות מוצגות בנפרד מהחזרים כספיים. אין מחיקה של רשומות.
- תיעוד החזר דורש סכום, סיבה ואסמכתה להחזר שבוצע בפועל. אין קריאת API להחזר בנדרים, ואין ביצוע החזר או חיוב דרך המסך. כרגע נתמך תיעוד החזר יחיד מלא או חלקי לכל תרומה.
- לאחר ניסיון תשלום, סגירת בקשה ללא חיוב דורשת בירור ואסמכתה. ביטול הקדשה בלבד אינו משנה סכום או סטטוס תשלום.

## אימות והרשאות

אין תור המחייב אישור שוטף. אימות ידני חריג דורש מזהה עסקה, אסמכתה וסיבת הבדיקה. בקשת חסות ללא תשלום אינה ניתנת לאימות כתשלום. מזהה שדווח כבר אינו ניתן להחלפה באמצעות פעולה זו.

לפני רישום תרומה מחוץ לאתר או אימות נבדקת נוכחות אינדקס ייחודי על `externalTransactionId`. האינדקס עצמו נוצר רק במסגרת הכנת מסד הנתונים הקיימת; המסך אינו יוצר אינדקסים אוטומטית. אסמכתאות תרומות מחוץ לאתר נשמרות במרחב שמות נפרד לפי אמצעי קבלת התרומה. יש להשתמש באסמכתה ייחודית לכל תרומה, כולל מזומן.

כל שינוי נרשם אטומית באותה רשומה עם זהות מנהל, תאריך וערכים לפני/אחרי. שדה revision מגן מפני דריסת שינויים מקבילים. פרטי גישה ו־requestHash אינם נחשפים ברשימת המנהל. התשובות מסומנות no-store והייצוא מנטרל תחיליות נוסחאות CSV. אין API לשינוי סטטוס שרירותי.

## חיבור עתידי של אימות ספק רשמי

השדה `verification` כולל method, reference, verifiedAt ו־actorId. בעת חיבור מנגנון ספק רשמי, יש להוסיף שירות פנימי שמוודא מקור, סכום, מטבע, מזהה עסקה ושיוך לבקשה, ורק אחר כך מעדכן אטומית confirmed, מגדיל revision ורושם audit עם מקור ספק. המסך קורא את הרשומות ישירות ולכן יציג את העדכון אוטומטית ברענון, ללא פעולת אישור מנהל.

אין להשתמש בנתיב האימות הידני לאימות אוטומטי. דיווחי הדפדפן וכתובת callback הקיימת נשארים בלתי מאומתים; דיווח מאוחר אינו משנה רשומה מאומתת, מבוטלת או מוחזרת. דגלי פתיחת הסליקה לא שונו.

## אימות מקומי

- `npm run build --prefix server`
- `npm run build --prefix client`
- `npm test --prefix server` — כולל API מול מסד Mongo זמני ונפרד, הרשאות, כפילות, audit, גרסאות, החזר ודיווח דפדפן מאוחר.
- `npm test --prefix client`
- `PLAYWRIGHT_MODULE=/path/to/playwright node client/scripts/check-campaign-admin.cjs` — Vite ב־127.0.0.1:5199, כל ה־API מדומה וללא תעבורה לספק תשלומים. צילומים ב־artifacts/campaign-admin.

## קבצים שנוספו או שונו במשימה זו

קבצים אחרים שכבר היו בשינוי לפני תחילת העבודה נשמרו.

- `client/src/app/router.tsx`
- `client/src/components/AdminNavigation/adminNavigationConfig.ts`
- `client/src/pages/Admin/CampaignDonations/CampaignDonationsAdmin.tsx`
- `client/src/pages/Admin/CampaignDonations/CampaignDonationsAdmin.module.scss`
- `client/scripts/check-campaign-admin.cjs`
- `server/src/index.ts`
- `server/src/models/CampaignDonationIntent.ts`
- `server/src/services/campaignDonationValidation.ts`
- `server/src/services/campaignDonationAdminService.ts`
- `server/src/routes/campaignDonationRoutes.ts` — רק הגנה מדיווח מאוחר על סטטוס סופי והגדלת revision בדיווח; אין שינוי לעמוד הציבורי.
- `server/src/routes/admin/campaignDonationAdminRoutes.ts`
- `server/src/tests/campaignDonationAdmin.test.ts`
- `docs/hanukkah-admin.md`
- `artifacts/campaign-admin/desktop.png`
- `artifacts/campaign-admin/mobile.png`
- `artifacts/campaign-admin/refund-confirmation.png`
