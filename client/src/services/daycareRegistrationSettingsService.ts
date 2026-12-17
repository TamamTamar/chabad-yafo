import http from './http';
import type { RegistrationSettingsChanges, RegistrationSettingsResult } from '../types/daycareRegistrationSettings';
const path = '/admin/daycare/registration-settings';
export async function getRegistrationSettings(signal?: AbortSignal) {
    return (await http.get<{ data: RegistrationSettingsResult }>(path, { signal })).data.data;
}
export async function saveRegistrationSettings(revision: number, changes: RegistrationSettingsChanges) {
    const result = (await http.patch<{ data: RegistrationSettingsResult }>(path, { revision, changes })).data.data;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('daycare-public-settings-changed'));
        if (typeof BroadcastChannel !== 'undefined') { const channel = new BroadcastChannel('daycare-public-settings'); channel.postMessage('updated'); channel.close(); }
    }
    return result;
}

// One public transport shared by the registration page and its home-page promo.
export async function getPublicDaycareSettings(signal?: AbortSignal) {
    const response = await http.get<{ data: import('../types/daycareRegistrationSettings').PublicDaycareSettings }>(
        '/daycare/public-settings', { signal, timeout: 10000 }
    );
    return response.data.data;
}

export async function getInfantAgreementPreview(joinMode: import('../types/daycareInfantTerms').InfantJoinMode, signal: AbortSignal) {
    const response = await http.get<{ data: import('../types/daycareInfantTerms').InfantTermsSnapshot }>(
        path + '/infant-agreement-preview', { params: { joinMode }, signal },
    );
    return response.data.data;
}
