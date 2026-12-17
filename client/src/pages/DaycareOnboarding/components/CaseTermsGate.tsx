import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getPublicDaycareOnboarding } from '../../../services/daycareOnboardingService';
import type { PublicDaycareOnboarding } from '../../../types/daycareOnboarding';
import InfantTermsSummary from './InfantTermsSummary';
import styles from '../DaycareOnboarding.module.scss';
// Personal links resolve their case first; a failed lookup must never fall back
// to the unrelated legacy price/consents in the standalone enrollment form.
export default function CaseTermsGate({children}:{children:ReactNode}) {
    const [params]=useSearchParams();const token=params.get('token');
    const [resource,setResource]=useState<{token:string;data?:PublicDaycareOnboarding;error?:boolean}|null>(null);
    useEffect(()=>{if(!token)return;const controller=new AbortController();void getPublicDaycareOnboarding(token,controller.signal).then(data=>setResource({token,data})).catch(()=>{if(!controller.signal.aborted)setResource({token,error:true})});return()=>controller.abort()},[token]);
    if(!token)return children;
    if(resource?.token!==token)return <p role="status">טוען את תנאי התיק…</p>;
    if(resource.error)return <p role="alert">לא ניתן לטעון את תנאי התיק. חזרו לקישור האישי או פנו לצוות המעון.</p>;
    if(!resource.data?.infantTerms)return children;
    return <main className={styles.page}><div className={styles.pageShell}><InfantTermsSummary terms={resource.data.infantTerms} plan={resource.data.billingPlan ?? []}/><Link to={`/daycare/onboarding/${encodeURIComponent(token)}`}>המשך לתיק ההצטרפות האישי</Link></div></main>;
}
