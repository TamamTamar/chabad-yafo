import http from './http';
import { clearLocalAdminToken } from './adminAuthService';

export type AdminUserRecord = { id: string; displayName: string; email: string; status: 'invited' | 'active' | 'disabled'; revision: number };
export type AdminUserMutation = { user: AdminUserRecord; invitationSent?: boolean };
export const getAdminUsers = async (): Promise<{ data: AdminUserRecord[]; currentUserId: string }> => (await http.get('/admin/users')).data;
export const createAdminUser = async (displayName: string, email: string, currentPassword: string): Promise<AdminUserMutation> => (await http.post('/admin/users', { displayName, email, currentPassword })).data;
export const editAdminUser = async (user: AdminUserRecord, displayName: string, email: string, currentPassword: string): Promise<AdminUserMutation> => (await http.patch(`/admin/users/${encodeURIComponent(user.id)}`, { displayName, email, currentPassword, revision: user.revision })).data;
export const setAdminUserStatus = async (user: AdminUserRecord, status: 'active' | 'disabled', currentPassword: string): Promise<AdminUserMutation> => (await http.patch(`/admin/users/${encodeURIComponent(user.id)}/status`, { status, currentPassword, revision: user.revision })).data;
export const resendAdminInvitation = async (user: AdminUserRecord, currentPassword: string): Promise<AdminUserMutation> => (await http.post(`/admin/users/${encodeURIComponent(user.id)}/invitation`, { currentPassword, revision: user.revision })).data;
export const validateAdminInvitation = async (token: string) => { await http.post('/auth/invitation-token/validate', { token }); };
export const acceptAdminInvitation = async (token: string, password: string) => {
    await http.post('/auth/accept-invitation', { token, password });
    clearLocalAdminToken();
};
export type ActiveAdminSession = { id: string; current: boolean; deviceLabel: string; createdAt: string; lastSeenAt: string; expiresAt: string; rememberMe: boolean };
export const getActiveAdminSessions = async (): Promise<ActiveAdminSession[]> => (await http.get('/auth/sessions')).data.data;
export const revokeAdminSession = async (id: string): Promise<{ currentSessionRevoked: boolean }> => {
    const { data } = await http.delete(`/auth/sessions/${encodeURIComponent(id)}`);
    if (data.currentSessionRevoked) clearLocalAdminToken();
    return data;
};
export const logoutAllAdminSessions = async () => { await http.post('/auth/logout-all', {}); clearLocalAdminToken(); };
