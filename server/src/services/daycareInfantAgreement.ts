import { DAYCARE_AGREEMENT_DRAFT_2026 } from '../config/daycareAgreementDraft2026';
import type { IDaycareStructuredDocument, IDaycareDocumentBlock } from '../types/daycareAgreement';
import type { InfantTermsSnapshot } from '../types/daycareInfantTerms';
import { buildInfantBillingPlan } from './daycareInfantTerms';
const paragraph=(id:string,text:string):IDaycareDocumentBlock=>({id,type:'paragraph',text});
const price=(n:number)=>`${n.toLocaleString('he-IL',{maximumFractionDigits:2})} ₪`;
export function buildInfantAgreementDraft(terms:InfantTermsSnapshot):IDaycareStructuredDocument {
    const document=structuredClone(DAYCARE_AGREEMENT_DRAFT_2026);
    document.title='טיוטת הסכם התקשרות — קבוצת התינוקות';
    document.subtitle=`טיוטה לאישור בלבד — אינה פתוחה לחתימה. בתוקף ממועד הכניסה ${terms.entryDate ?? '(ייקבע בהמשך)'} ועד ${terms.contractEndDate} כולל.`;
    const replace=(id:string,blocks:IDaycareDocumentBlock[])=>{const section=document.sections.find(s=>s.id===id)!;section.blocks=blocks};
    const activity=document.sections.find(s=>s.id==='activity')!;
    activity.blocks[1]=paragraph('activity-2',`תקופת ההתקשרות מתחילה במועד כניסת הילד ומסתיימת ביום ${terms.contractEndDate} כולל. ${terms.openingDate ? `מועד פתיחת הקבוצה שנשמר בתיק: ${terms.openingDate}.` : `מועד פתיחה צפוי: ${terms.expectedOpeningMonth}; תאריך פתיחה מדויק טרם נקבע.`} שעות הפעילות שנשמרו בתיק: ${terms.weeklyHours.filter(h=>h.open).map(h=>`${['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','שבת'][h.day]} ${h.open}–${h.close}`).join(', ')}.`);
    replace('registration-fee',[
        paragraph('registration-fee-1',terms.depositAmount ? `הצטרפות לקראת פתיחת הקבוצה: מקדמת הרשמה של ${price(terms.depositAmount)}, המתקזזת מהחיוב הראשון ואינה תשלום נוסף על שכר הלימוד.` : 'הצטרפות לקבוצה פעילה: ללא מקדמת הרשמה.'),
        paragraph('registration-fee-2','סוג ההצטרפות, הזכאות למקדמה והסכום נשמרו בעת יצירת התיק ואינם משתנים בעקבות עדכון הגדרות כללי.'),
    ]);
    replace('tuition-payment',[
        paragraph('tuition-payment-1',`שכר הלימוד החודשי הוא ${price(terms.monthlyPrice)}${terms.includesEnrichmentFee ? ', כולל דמי שכלול' : ''}. המחיר נקבע בעת יצירת תיק ההצטרפות.`),
        paragraph('tuition-due-day','בחודשים המלאים החיוב יבוצע ביום 7 בחודש, בהתאם למועד הגבייה שבתבנית הקיימת.'),
        paragraph('tuition-payment-2','מספר חודשי החיוב נגזר ממועד הכניסה ועד סוף אוגוסט כולל; אין התחייבות ל־12 חיובים ואין חישוב סכום שנתי.'),
        paragraph('tuition-payment-3','לאחר חודש הכניסה, יתר החודשים יחויבו בתעריף החודשי המלא עד תום תקופת ההסכם.'),
        ...buildInfantBillingPlan(terms).map(row=>paragraph('billing-'+row.month,`${row.month}: שכר לימוד ${price(row.tuition)}; קיזוז מקדמה ${price(row.depositCredit)}; יתרה לחודש ${price(row.balance)}.`)),
    ]);
    replace('midmonth-joining',[
        paragraph('midmonth-joining-1','בחודש כניסה חלקי החיוב יחושב לפי ימים קלנדריים, כולל יום הכניסה: שכר הלימוד החודשי כפול מספר הימים מיום הכניסה ועד סוף החודש, חלקי מספר הימים הכולל באותו חודש.'),
        paragraph('midmonth-joining-2','הסכום מחושב ללא עיגול של התעריף היומי ומעוגל לאגורות בסיום החישוב. המקדמה, אם חלה, מקוזזת מהחיוב הראשון.'),
        paragraph('midmonth-joining-3','אם המקדמה גבוהה מהחיוב הראשון, נדרשת החלטה פרטנית לפני יצירת חיוב; לא ייווצר חיוב שלילי ולא תועבר יתרה אוטומטית.'),
    ]);
    // Keep the other existing clauses visible for review, not silently approved.
    document.intro[0]=paragraph('intro-parties',`הסכם זה נערך בין מרכז חב״ד יפו, המפעיל את המעון בכתובת ${terms.address}, להלן: המעון, לבין הורי הילד או אפוטרופוסיו, להלן: ההורים.`);
    document.intro.unshift(paragraph('draft-review','טיוטה נפרדת למסלול התינוקות. יתר סעיפי התבנית מובאים לבדיקה ולאישור; אין לפרסם או לאפשר חתימה לפני אישור הנוסח.'));
    return document;
}
