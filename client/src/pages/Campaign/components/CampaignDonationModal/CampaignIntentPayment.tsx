import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { apiBaseUrl } from '../../../../services/http';
import { buildNedarimPayload, type BuildNedarimPayloadArgs } from '../../../../shared/donations/nedarimPayload';
import { useNedarimIframe } from '../../../../shared/donations/useNedarimIframe';
import CampaignPaymentFrame from './CampaignPaymentFrame';

const base = `${apiBaseUrl.replace(/\/$/, '')}/campaigns/hanukkah/donations`;
export async function campaignPaymentAvailable() {
    try { return (await axios.get(`${base}/availability`)).data.enabled === true; } catch { return false; }
}
type Intent = {requestId: string; amount: number; status: string; requestOnly: boolean; submitted: boolean};
// Persist only capability credentials, never donor, dedication or provider payment data.
function identity(activityId: string) {
    const key = `hanukkah-intent-v1:${activityId}`;
    const saved = sessionStorage.getItem(key);
    if (saved) return JSON.parse(saved) as {requestId: string; accessToken: string};
    const value = {requestId: crypto.randomUUID(), accessToken: Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')};
    sessionStorage.setItem(key, JSON.stringify(value));
    return value;
}
export default function CampaignIntentPayment({ request }: {request: Record<string, unknown> & {activityId: string}}) {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [intent, setIntent] = useState<Intent>();
    const [message, setMessage] = useState('שומרים את בקשת התרומה…');
    const [locked, setLocked] = useState(false);
    const attempt = useRef(false);
    const auth = useRef<ReturnType<typeof identity> | null>(null);
    const report = useCallback(async (outcome: string, transactionId?: string) => {
        setLocked(true);
        setMessage(outcome === 'success' ? 'התקבל דיווח על התשלום והוא ממתין לאישור בית חב״ד. התרומה טרם אושרה.' : outcome === 'failed' ? 'התקבל דיווח על שגיאה בתשלום. אין לבצע חיוב נוסף לפני בירור עם בית חב״ד.' : 'מצב התשלום אינו ידוע והוא ממתין לבדיקה. אין לבצע תשלום נוסף; פנו לבית חב״ד.');
        try { await axios.post(`${base}/report`, {...auth.current, outcome, transactionId}); }
        catch { setMessage('לא ניתן לשמור את דיווח התשלום. מצב התשלום דורש בירור מול בית חב״ד. אין לבצע תשלום נוסף.'); }
    }, []);
    const onResponse = useCallback((response: {Status?: string; TransactionId?: string}) => {
        if (!attempt.current) return;
        void report(response.Status === 'OK' || response.Status === 'Ok' ? 'success' : response.Status === 'Error' ? 'failed' : 'unknown', response.TransactionId);
    }, [report]);
    const onUnknown = useCallback(() => { void report('unknown'); }, [report]);
    const {isReady, isPaying, errorText, startPayment} = useNedarimIframe({enabled: !!intent && !intent.requestOnly, iframeRef, onResponse, onUnknown});
    useEffect(() => {
        let active = true;
        try { auth.current = identity(request.activityId); } catch { setMessage('לא ניתן לשמור מזהה בטוח לבקשה. התשלום חסום.'); return; }
        axios.post(`${base}/intents`, {...request, ...auth.current}).then(({data}: {data: Intent}) => {
            if (!active) return;
            setIntent(data);
            setLocked(data.submitted || data.status !== 'pending');
            setMessage(data.requestOnly ? 'בקשת החסות או ההקדשה נשמרה והיא כפופה לאישור בית חב״ד. לא בוצעו חיוב או שריון.' : data.submitted || data.status !== 'pending' ? 'הבקשה כבר בטיפול. אין לבצע חיוב נוסף; פנו לבית חב״ד לבירור.' : 'תרומה חד־פעמית. לאחר התשלום נמתין לאישור בית חב״ד.');
        }).catch(() => { if (active) setMessage('לא ניתן להשלים את שמירת הבקשה. אם כבר התחיל ניסיון תשלום, אין לשלם שוב; פנו לבית חב״ד לבירור.'); });
        return () => { active = false; };
    }, [request]);
    const pay = async () => {
        if (attempt.current || locked || !isReady) return;
        attempt.current = true;
        setLocked(true);
        setMessage('מתחילים ניסיון תשלום. נא להמתין ולא לשלוח תשלום נוסף.');
        try {
            const {data} = await axios.post<BuildNedarimPayloadArgs>(`${base}/submit`, auth.current);
            startPayment(buildNedarimPayload(data));
        } catch { void report('unknown'); }
    };
    return <section aria-label="תשלום תרומה" dir="rtl">
        <p role="status">{message}</p>
        {intent && !intent.requestOnly && (!locked || attempt.current) && <CampaignPaymentFrame iframeRef={iframeRef} selectedAmount={intent.amount} />}
        {intent && <small>מספר בקשה: {intent.requestId}</small>}
        {intent && !intent.requestOnly && <button type="button" disabled={locked || isPaying || !isReady} onClick={() => void pay()}>תשלום חד־פעמי · ₪{intent.amount}</button>}
        {errorText && <p role="alert">{errorText}</p>}
    </section>;
}
