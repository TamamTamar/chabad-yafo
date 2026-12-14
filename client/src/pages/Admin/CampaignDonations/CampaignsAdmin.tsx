import {useState} from 'react';
import {AdminDesignScope, AdminButton} from '../../../components/AdminUI';
import CampaignDonationsAdmin from './CampaignDonationsAdmin';
import CampaignSettingsSummary from './CampaignSettingsSummary';
export default function CampaignsAdmin() {
    const [tab, setTab] = useState<'settings' | 'donations'>('donations');
    return <><AdminDesignScope><nav aria-label="קמפיינים והקדשות" style={{display: 'flex', flexWrap: 'wrap', gap: '1rem', padding: '1rem'}}>{([['settings', 'הגדרות הקמפיין'], ['donations', 'תרומות והקדשות']] as const).map(([key, label]) => <AdminButton key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{label}</AdminButton>)}</nav></AdminDesignScope>{tab === 'donations' ? <CampaignDonationsAdmin /> : <AdminDesignScope><CampaignSettingsSummary /></AdminDesignScope>}</>;
}
