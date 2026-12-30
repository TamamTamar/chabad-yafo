import axios from 'axios';

export function adminAuthFailure(error: unknown) {
    if (!axios.isAxiosError(error)) return { status: undefined, code: undefined, retryAfter: undefined };
    const retry = error.response?.headers?.['retry-after'];
    const seconds = typeof retry === 'string' && /^\d+$/.test(retry) ? Number(retry) : undefined;
    return { status: error.response?.status,
        code: typeof error.response?.data?.code === 'string' ? error.response.data.code as string : undefined,
        retryAfter: seconds };
}

export function adminLoginErrorMessage(error: unknown, loginSucceeded: boolean, legacy: boolean): string {
    const { status, retryAfter } = adminAuthFailure(error);
    if (status === 429) return retryAfter
        ? `יותר מדי ניסיונות התחברות. נסו שוב בעוד ${Math.max(1, Math.ceil(retryAfter / 60))} דקות.`
        : 'יותר מדי ניסיונות התחברות. המתינו מספר דקות ונסו שוב.';
    if (status === 401 && !loginSucceeded) return legacy ? 'סיסמת הניהול שגויה.' : 'כתובת המייל או הסיסמה שגויות.';
    if (status === 401 && loginSucceeded) return 'ההתחברות לא נשמרה בדפדפן. נסו שוב. אם הבעיה נמשכת, פנו למנהל האתר.';
    if (status === 403) return 'לא ניתן להשלים את ההתחברות. רעננו את העמוד ונסו שוב.';
    return 'שירות ההתחברות אינו זמין כרגע. בדקו את החיבור ונסו שוב בעוד מעט.';
}

export function adminPasswordErrorMessage(error: unknown): string {
    const { status, code } = adminAuthFailure(error);
    if (status === 429) return 'יותר מדי בקשות. המתינו מספר דקות ונסו שוב.';
    if (code === 'CURRENT_PASSWORD_INCORRECT') return 'הסיסמה הנוכחית שגויה.';
    if (code === 'INVALID_PASSWORD') return 'יש לבחור סיסמה באורך 15 תווים לפחות ועד 1,024 בתים.';
    if (code === 'PASSWORD_CHANGED_CONCURRENTLY') return 'פרטי החשבון השתנו. יש להתחבר מחדש.';
    if (code === 'PERSONAL_ACCOUNT_REQUIRED') return 'שינוי סיסמה זמין לחשבונות אישיים בלבד.';
    return 'לא ניתן להשלים את הפעולה כרגע. בדקו את החיבור ונסו שוב בעוד מעט.';
}

export function adminManagementErrorMessage(error: unknown): string {
    const { status, code } = adminAuthFailure(error);
    if (status === 429) return 'יותר מדי בקשות. המתינו מספר דקות ונסו שוב.';
    const messages: Record<string, string> = {
        ADMIN_REAUTHENTICATION_REQUIRED: 'לא ניתן לאמת את הסיסמה שלכם. נסו שוב או התחברו מחדש.',
        ADMIN_EMAIL_IN_USE: 'כתובת המייל כבר משויכת לחשבון מנהל.',
        ADMIN_REVISION_CONFLICT: 'פרטי החשבון השתנו. רעננו את הרשימה ונסו שוב.',
        SELF_DISABLE_FORBIDDEN: 'לא ניתן להשבית את החשבון המחובר.',
        LAST_ACTIVE_ADMIN: 'לא ניתן להשבית את המנהל הפעיל האחרון.',
        SELF_EMAIL_CHANGE_FORBIDDEN: 'לשינוי כתובת המייל שלכם יש לפנות למנהל אחר.',
        ADMIN_NOT_FOUND: 'חשבון המנהל לא נמצא.',
        ADMIN_NOT_INVITED: 'ניתן לשלוח הזמנה רק לחשבון שממתין להפעלה.',
        ADMIN_INVITATION_REQUIRED: 'יש להשלים את ההזמנה ולבחור סיסמה כדי להפעיל את החשבון.',
        PERSONAL_ACCOUNT_REQUIRED: 'פעולה זו זמינה לחשבונות אישיים בלבד.',
        INVALID_ADMIN_DETAILS: 'יש להזין שם וכתובת מייל תקינים.',
        SESSION_NOT_FOUND: 'ההתחברות לא נמצאה או שכבר הסתיימה.',
        INVALID_PASSWORD: 'יש לבחור סיסמה באורך 15 תווים לפחות ועד 1,024 בתים.',
    };
    return (code && messages[code]) || 'לא ניתן להשלים את הפעולה כרגע. נסו שוב בעוד מעט.';
}
