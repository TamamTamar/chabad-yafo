// Capture once in the router loader, before concurrent/StrictMode renders.
// The credential stays in router/component memory, never browser storage or a query.
export function loadAdminPasswordResetLink() {
    const values = new URLSearchParams(window.location.hash.slice(1)).getAll('token');
    window.history.replaceState(window.history.state, '', window.location.pathname);
    return { token: values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : '' };
}
