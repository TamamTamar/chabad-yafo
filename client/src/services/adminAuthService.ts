import http from "./http";
import { adminAuthFailure } from './adminAuthErrors';

export type AdminLoginOptions = { personalLoginAvailable: boolean; legacyLoginAvailable: boolean };
export type AdminSession = { success: true; admin: true; user?: { id?: string; label?: string; email?: string }; authKind?: 'legacy' | 'personal' };
export type AdminLoginCredentials = { email: string; password: string; rememberMe: boolean } | { password: string; legacy: true };

export const getAdminLoginOptions = async (): Promise<AdminLoginOptions> => {
    const { data } = await http.get('/auth/options');
    if (typeof data.personalLoginAvailable !== 'boolean' || typeof data.legacyLoginAvailable !== 'boolean' ||
        (!data.personalLoginAvailable && !data.legacyLoginAvailable)) throw new Error('AUTH_OPTIONS_UNAVAILABLE');
    return data;
};

export const loginAdmin = async (credentials: AdminLoginCredentials) => {
    const payload = 'legacy' in credentials ? { password: credentials.password }
        : { email: credentials.email.trim(), password: credentials.password, rememberMe: credentials.rememberMe };
    const response = await http.post("/auth/login", payload);

    // Production authentication uses HttpOnly cookies exclusively.
    if (import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
        try {
            if (typeof response.data.token === 'string') window.sessionStorage.setItem('local_admin_token', response.data.token);
            else window.sessionStorage.removeItem('local_admin_token');
        } catch { /* Cookies remain usable when browser storage is unavailable. */ }
    }

    return response.data;
};

export const getAdminSession = async (): Promise<AdminSession> => {
    const response = await http.get("/auth/me");
    if (response.data?.success !== true || response.data?.admin !== true) throw new Error('AUTH_SESSION_UNAVAILABLE');
    return response.data;
};

export const logoutAdmin = async () => {
    try {
        await http.post("/auth/logout", {});
    } catch (error) {
        if (adminAuthFailure(error).status !== 401) throw error;
    }
    clearLocalAdminToken();
};

export const clearLocalAdminToken = () => {
    try { window.sessionStorage.removeItem('local_admin_token'); } catch { /* Cookie-only clients need no storage. */ }
};
