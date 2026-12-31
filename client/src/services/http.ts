import axios from "axios";
import { adminLoginUrl } from './adminAuthNavigation';

export const apiBaseUrl = import.meta.env.VITE_API_URL
    ?? "/api";

const http = axios.create({
    baseURL: apiBaseUrl,
    headers: {
        "Content-Type": "application/json",
    },
    withCredentials: true,
});

http.interceptors.request.use((config) => {
    if (config.url?.startsWith("/surveys/")) return config;

    let localAdminToken: string | null = null;
    if (import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
        try { localAdminToken = window.sessionStorage.getItem('local_admin_token'); } catch { /* Cookie-only authentication. */ }
    }

    // Bodyless admin/auth mutations still need JSON for the server's CSRF policy.
    // Multipart uploads retain their own content type and body unchanged.
    if (
        ['post', 'put', 'patch', 'delete'].includes(config.method?.toLowerCase() ?? '') &&
        (config.url?.startsWith('/admin/') || config.url?.startsWith('/auth/')) &&
        config.data === undefined
    ) {
        config.data = {};
        config.headers["Content-Type"] = "application/json";
    }

    if (localAdminToken) {
        config.headers.Authorization = `Bearer ${localAdminToken}`;
    }

    return config;
});

http.interceptors.response.use(
    (response) => {
        const url = response.config.url ?? '';
        if (url.startsWith('/admin/') && !url.startsWith('/admin/notifications') && ['post', 'patch', 'put', 'delete'].includes(response.config.method ?? '')) window.dispatchEvent(new Event('admin-data-changed'));
        return response;
    },
    (error) => {
        if (error.response?.status === 401) {
            const isAdminPage = /^\/admin(?:\/|$)/.test(window.location.pathname);
            const isLoginPage = /^\/admin\/(?:login|forgot-password|reset-password|accept-invitation)\/?$/.test(window.location.pathname);
            // Session probes are handled by React so outages never become forced logouts.
            const isSessionProbe = error.config?.url === '/auth/me';
            const isLogout = error.config?.url === '/auth/logout';

            if (isAdminPage && !isLoginPage && !isSessionProbe && !isLogout) {
                window.location.replace(adminLoginUrl(`${window.location.pathname}${window.location.search}${window.location.hash}`, error.response?.data?.code));
            }
        }

        return Promise.reject(error);
    }
);

export default http;
