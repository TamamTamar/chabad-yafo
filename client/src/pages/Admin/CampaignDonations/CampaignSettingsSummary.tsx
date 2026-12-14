import {useEffect, useState} from 'react';
import {AdminCard, AdminButton} from '../../../components/AdminUI';
import http from '../../../services/http';
import type {HanukkahFinance} from '../../../services/hanukkahFinanceService';
import {hanukkahContent} from '../../Hanukkah/hanukkahConfig';
const money = (amount: number) => new Intl.NumberFormat('he-IL', {style: 'currency', currency: 'ILS', maximumFractionDigits: 2}).format(amount);
export default function CampaignSettingsSummary() {
    const [data, setData] = useState<HanukkahFinance>(); const [error, setError] = useState(false); const [attempt, setAttempt] = useState(0);
    useEffect(() => {const controller = new AbortController(); http.get<HanukkahFinance>('/admin/hanukkah-settings', {signal: controller.signal}).then(r => {if (!controller.signal.aborted) setData(r.data);}).catch(() => {if (!controller.signal.aborted) setError(true);}); return () => controller.abort();}, [attempt]);
    return <div style={{padding: '1rem', display: 'grid', gap: '1rem'}}><h1>הגדרות הקמפיין</h1><p>המחירים והכמויות נטענים מ־MongoDB. בשלב זה התצוגה לקריאה בלבד; ממשק עריכה יתווסף בשלב נפרד.</p>
        {error ? <p role="alert">לא ניתן לטעון את ההגדרות. יש לוודא שמיגרציית הנתונים הכספיים הושלמה. <AdminButton onClick={() => {setError(false); setAttempt(n => n + 1);}}>ניסיון נוסף</AdminButton></p> : !data ? <p role="status">טוען הגדרות…</p> : <>
            {data.fundraisingGoal !== undefined && <p>יעד גיוס הקמפיין: {money(data.fundraisingGoal)}</p>}
            {hanukkahContent.items.map(item => {const c = data.choices[item._id]; const a = data.activities.find(a => a.activityId === item._id); return <AdminCard key={item._id}><h2>{item.title}</h2><p>{c.enabled === false ? 'הפעילות אינה זמינה לתרומה' : 'הפעילות זמינה לתרומה'}</p>
                {c.type === 'units' ? <p>מחיר ליחידה: <strong>{money(c.unitPrice)}</strong> · כמות מתוכננת: {c.plannedQuantity} · יעד מחושב: {money(c.unitPrice * c.plannedQuantity)}</p> : <><div style={{display: 'flex', flexWrap: 'wrap', gap: '1rem'}}>{c.options.map(o => <span key={o.id}>{o.label}: <strong>{money(o.amount)}</strong>{o.enabled === false ? ' — לא זמין' : ''}{o.totalSlots !== undefined ? ` · מספר חסויות/הקדשות: ${o.totalSlots}` : ''}</span>)}</div>{c.plannedQuantity !== undefined && <p>כמות מתוכננת: {c.plannedQuantity}</p>}{c.customAmount && <p>סכום חופשי החל מ־{money(c.customAmount.min)}</p>}{c.locations?.map(l => <p key={l.id}>{l.label}: {l.candles.length ? l.candles.map(c => c.label).join(' · ') : 'טרם הוגדרו מועדי הדלקה'}</p>)}</>}
                {a?.fundraisingGoal !== undefined && <p>יעד גיוס: {money(a.fundraisingGoal)}</p>}{a?.totalSlots !== undefined && <p>מספר חסויות/הקדשות: {a.totalSlots}</p>}
            </AdminCard>;})}</>}
    </div>;
}
