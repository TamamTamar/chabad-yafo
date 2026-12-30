import http from './http';
import { clearLocalAdminToken } from './adminAuthService';

export const requestAdminPasswordReset = async (email: string) => {
    await http.post('/auth/forgot-password', { email: email.trim() });
};
export const validateAdminPasswordReset = async (token: string) => {
    await http.post('/auth/password-token/validate', { token });
};
export const resetAdminPassword = async (token: string, password: string): Promise<{ notificationSent: boolean }> => {
    const { data } = await http.post('/auth/reset-password', { token, password });
    clearLocalAdminToken();
    return { notificationSent: data.notificationSent === true };
};
export const changeAdminPassword = async (currentPassword: string, newPassword: string): Promise<{ notificationSent: boolean }> => {
    const { data } = await http.post('/auth/change-password', { currentPassword, newPassword });
    clearLocalAdminToken();
    return { notificationSent: data.notificationSent === true };
};
export const validateNewAdminPassword = (password: string, confirmation: string) => ({
    password: [...password].length < 15 || new TextEncoder().encode(password).length > 1024 ? 'יש לבחור סיסמה באורך 15 תווים לפחות ועד 1,024 בתים.' : undefined,
    confirmation: password !== confirmation ? 'הסיסמאות אינן תואמות.' : undefined,
});
