import type { InfantTermsSnapshot, InfantBillingMonth } from '../../../types/daycareInfantTerms';
import styles from '../DaycareOnboarding.module.scss';
const money=(n:number)=>`${n.toLocaleString('he-IL',{maximumFractionDigits:2})} ₪`;
export default function InfantTermsSummary({terms,plan,className}:{terms:InfantTermsSnapshot;plan:InfantBillingMonth[];className?:string}) {
    return <section className={className ?? styles.agreementCard} aria-label="תנאי מסלול התינוקות שנשמרו בתיק">
        <h2>מסלול קבוצת התינוקות</h2>
        <p>שכר לימוד חודשי: <strong>{money(terms.monthlyPrice)}</strong>{terms.includesEnrichmentFee ? ', כולל דמי שכלול' : ''}.</p>
        <p>{terms.joinMode==='beforeOpening' ? 'הצטרפות לקראת הפתיחה' : 'הצטרפות לקבוצה פעילה'} · {terms.depositAmount ? `מקדמה: ${money(terms.depositAmount)}, מתקזזת מהחודש הראשון ואינה תשלום נוסף.` : 'ללא מקדמה.'}</p>
        <p>מועד כניסה: {terms.entryDate ?? 'טרם נקבע'} · תום ההסכם: <bdi>{terms.contractEndDate}</bdi> כולל.</p>
        {plan.length ? <><p>{plan.length} חודשי חיוב, בהתאם למועד הכניסה. חודש הכניסה מחושב לפי ימים קלנדריים כולל יום הכניסה.</p><dl aria-label="לוח חיובים לפי התנאים השמורים בתיק">{plan.map(row=><div key={row.month}><dt><strong><bdi>{row.month}</bdi></strong></dt><dd>שכר לימוד: {money(row.tuition)} · קיזוז מקדמה: {money(row.depositCredit)} · יתרה: {money(row.balance)}</dd></div>)}</dl></> : <p>לוח החיובים ייקבע לאחר קביעת תאריך כניסה. לא חושב סכום שנתי.</p>}
        <p>המחיר והזכאות למקדמה נשמרו בתיק ואינם משתנים בעקבות עדכון ההגדרות הכלליות.</p>
        <p>טיוטת הסכם התינוקות ממתינה לאישור. האפשרות לחתימה עדיין חסומה.</p>
        {terms.agreementDraft && <details><summary>צפייה בטיוטת ההסכם · אינה פתוחה לחתימה</summary><article><h3>{terms.agreementDraft.title}</h3><p>{terms.agreementDraft.subtitle}</p>{terms.agreementDraft.intro.map(block=>block.type==='paragraph'?<p key={block.id}>{block.text}</p>:null)}{terms.agreementDraft.sections.map(section=><section key={section.id}><h4>{section.title}</h4>{section.blocks.map(block=>block.type==='paragraph'?<p key={block.id}>{block.text}</p>:<ul key={block.id}>{block.items.map(item=><li key={item.id}>{item.text}</li>)}</ul>)}</section>)}</article></details>}
    </section>;
}
