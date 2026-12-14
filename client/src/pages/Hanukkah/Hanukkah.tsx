import {useEffect, useState} from 'react';
import DonationCampaignPage from '../Campaign/DonationCampaignPage';
import type {ActivitiesCampaignData} from '../Campaign/types';
import {getHanukkahFinance} from '../../services/hanukkahFinanceService';
import {toHanukkahPage} from './hanukkahFinance';
import styles from '../Campaign/CampaignRoute.module.scss';
export default function Hanukkah() {
    const [data, setData] = useState<ActivitiesCampaignData>();
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        getHanukkahFinance(controller.signal).then(toHanukkahPage)
            .then(result => {if (!controller.signal.aborted) setData(result);})
            .catch(() => {if (!controller.signal.aborted) setError(true);});
        return () => controller.abort();
    }, [attempt]);
    if (error) return <main dir="rtl" lang="he" className={styles.message}><p role="alert">טעינת אפשרויות התרומה לחנוכה נכשלה. אנא נסו שוב.</p><button type="button" onClick={() => {setError(false); setData(undefined); setAttempt(n => n + 1);}}>ניסיון טעינה מחדש</button></main>;
    if (!data) return <main dir="rtl" lang="he"><p role="status" className={styles.message}>טוען את קמפיין חנוכה…</p></main>;
    return <DonationCampaignPage layout="activities" data={data} />;
}
