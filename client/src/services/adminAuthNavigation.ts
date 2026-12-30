const fallback = '/admin/dashboard';
const base = 'https://admin-navigation.invalid';
const hasUnsafeCharacters = (value: string) => Array.from(value).some(character =>
    character === '\\' || character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127);

// Only internal admin destinations are accepted; never return to the login screen.
export function safeAdminReturnPath(value: string | null | undefined): string {
    if (!value || !value.startsWith('/') || value.startsWith('//') || hasUnsafeCharacters(value)) return fallback;
    try {
        const url = new URL(value, base);
        const pathname = decodeURIComponent(url.pathname);
        if (url.origin !== base || !/^\/admin(?:\/|$)/.test(pathname) || hasUnsafeCharacters(pathname) ||
            /%|\/\//.test(pathname) || /^\/admin\/(?:login|forgot-password|reset-password|accept-invitation)(?:\/|$)/i.test(pathname)) return fallback;
        return `${url.pathname}${url.search}${url.hash}`;
    } catch { return fallback; }
}

export function adminLoginUrl(destination: string, code?: string): string {
    const query = new URLSearchParams({ returnTo: safeAdminReturnPath(destination) });
    if (code === 'SESSION_EXPIRED') query.set('reason', 'expired');
    else if (code === 'SESSION_REVOKED') query.set('reason', 'revoked');
    return `/admin/login?${query}`;
}
