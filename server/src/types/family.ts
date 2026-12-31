export interface IFamily {
    workStatus?: 'unclassified' | 'new' | 'in_progress' | 'handled';
    workRevision?: number;
    adminNotificationEvent?: unknown;
    parentName: string;
    phone: string;
    area: string;
    ages: string[];
    interests: string[];
    missing?: string;
    updates?: boolean;
}