export type FormValues = {
    parentName: string;
    phone: string;
    area: string;
    ages: string[];
    interests: string[];
    missing: string;
    updates: boolean;
};

export type FamilyAdmin = FormValues & {
    _id: string;
    workStatus?: 'unclassified' | 'new' | 'in_progress' | 'handled';
    workRevision?: number;
    createdAt?: string;
    updatedAt?: string;
};
