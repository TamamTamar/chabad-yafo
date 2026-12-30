import argon2 from 'argon2';
import { AdminAuthError } from '../config/adminAuth';

const parameters = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1, hashLength: 32 };
export const validLoginPassword = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value, 'utf8') <= 1024;
export const hashAdminPassword = async (password: string) => {
    if (!validLoginPassword(password) || [...password].length < 15) throw new AdminAuthError('INVALID_PASSWORD', 400, 'יש לבחור סיסמה באורך 15 תווים לפחות ועד 1,024 בתים.');
    return argon2.hash(password, parameters);
};
// A single process-local dummy hash makes absent/disabled accounts perform the same KDF.
let dummyHash: Promise<string> | undefined;
export const verifyAdminPassword = async (password: string, hash?: string | null) => {
    dummyHash ??= argon2.hash('dummy-password-never-a-real-account', parameters);
    const candidate = hash?.startsWith('$argon2id$') ? hash : await dummyHash;
    let valid = false;
    try { valid = await argon2.verify(candidate, password); }
    catch { /* A malformed stored hash must not disclose account existence. */ }
    return Boolean(hash?.startsWith('$argon2id$') && valid);
};
