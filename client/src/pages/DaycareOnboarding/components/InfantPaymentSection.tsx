import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { createInfantPaymentIntent, getInfantCollectionState, type InfantCollectionState } from '../../../services/daycareOnboardingService';
import { buildNedarimPayload } from '../../../shared/donations/nedarimPayload';
import { useNedarimIframe } from '../../../shared/donations/useNedarimIframe';
import styles from './InfantPaymentSection.module.scss';
const labels={deposit:'מקדמת הרשמה',firstMonth:'יתרת חודש הכניסה',recurring:'הוראת קבע לחודשים המלאים'};
export default function InfantPaymentSection({token,onConfirmed}:{token:string;onConfirmed:()=>Promise<void>}) {
    const [state,setState]=useState<InfantCollectionState|null>(null);const [error,setError]=useState('');const [preparing,setPreparing]=useState(false);
    const [payload,setPayload]=useState<Record<string,unknown>|null>(null);const frame=useRef<HTMLIFrameElement>(null);
    const reload=useCallback(async()=>{try{setState(await getInfantCollectionState(token))}catch{setError('לא ניתן לטעון את מצב התשלומים כרגע.')}},[token]);
    useEffect(()=>{let alive=true;void getInfantCollectionState(token).then(data=>{if(alive)setState(data)}).catch(()=>{if(alive)setError('לא ניתן לטעון את מצב התשלומים כרגע.')});return()=>{alive=false}},[token]);
    const done=useCallback(()=>{setPayload(null);void reload();void onConfirmed()},[reload,onConfirmed]);
    const provider=useNedarimIframe({enabled:!!payload,iframeRef:frame,onSuccess:done,successDelay:4000});
    const prepare=async()=>{
        setPreparing(true);setError('');
        try{
            if(!import.meta.env.VITE_NEDARIM_MOSAD || !import.meta.env.VITE_NEDARIM_API_VALID)throw Error('שירות התשלום אינו מוגדר כרגע.');
            const intent=await createInfantPaymentIntent(token);const [firstName='',...last]=intent.payer.name.split(/\s+/);
            const data=buildNedarimPayload({Mosad:import.meta.env.VITE_NEDARIM_MOSAD,ApiValid:import.meta.env.VITE_NEDARIM_API_VALID,Amount:intent.amount,Tashlumim:intent.installments,Currency:'1',Description:'תשלום למסלול התינוקות',Groupe:'תשלומי מעון',firstName,lastName:last.join(' '),phone:intent.payer.phone,email:intent.payer.email,PaymentType:intent.paymentType,Comment:`${intent.purpose} · ${intent.installments} חיובים`,CallBack:intent.callbackUrl,Param1:intent.param1,Param2:intent.param2});
            setPayload(intent.paymentType==='HK'?{...data,Day:intent.day,StartFrom:intent.startFrom}:data);
        }catch(e){setError(axios.isAxiosError<{message?:string}>(e)?e.response?.data?.message??'לא ניתן להכין תשלום.':(e as Error).message)}finally{setPreparing(false)}
    };
    if(!state)return <p role="status">{error || 'טוען מצב תשלומים…'}</p>;
    return <section className={styles.payment} aria-label="גבייה למסלול התינוקות"><h3>תשלומי מסלול התינוקות</h3>
        {state.ready?<p>פעולות התשלום הנדרשות הושלמו. אישור הוראת קבע אינו אישור שחיובים עתידיים כבר שולמו.</p>:!state.collectionEnabled?<p>גביית מסלול התינוקות ממתינה לאישור.</p>:state.instructions.requiresEntryDate?<p>לפני גבייה יש לקבוע תאריך כניסה בתיק מול צוות המעון.</p>:<>
        <p>{state.next ? labels[state.next] : ''}{state.next==='recurring'&&state.instructions.recurring?` · ${state.instructions.recurring.installments} חיובים חודשיים, מ־${state.instructions.recurring.firstMonth} עד ${state.instructions.recurring.lastMonth}`:''}</p>
        {!payload?<button className={styles.payButton} type="button" disabled={preparing} onClick={()=>void prepare()}>{preparing?'מכינים תשלום…':'להמשך לתשלום מאובטח'}</button>:<><iframe ref={frame} className={styles.frame} title="תשלום מאובטח למסלול התינוקות" src="https://www.matara.pro/nedarimplus/iframe?language=he"/><button className={styles.payButton} type="button" disabled={!provider.isReady||provider.isPaying} onClick={()=>provider.startPayment(payload)}>ביצוע התשלום</button></>}
        </>}
        {error&&<p role="alert">{error}</p>}{provider.errorText&&<p role="alert">{provider.errorText}</p>}
    </section>;
}
