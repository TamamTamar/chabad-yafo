import { rebbeLetter } from "../models/RebbeLetterModel";
import { Types } from 'mongoose';
import { captureNotificationEvent } from './adminNotifications/registry';

type CreateRebbeLetterArgs = {
    fullName: string;
    motherName: string;
    phone?: string;
    email?: string;
    letter?: string;
    occasion?: string;
    wantsUpdates?: boolean;
};

export const createRebbeLetter = async (args: CreateRebbeLetterArgs) => {
    const {
        fullName,
        motherName,
        phone,
        email,
        letter,
        occasion,
        wantsUpdates,
    } = args;

    const id = new Types.ObjectId();
    return rebbeLetter.create({
        _id: id,
        adminNotificationEvent: captureNotificationEvent('letters', String(id)),
        fullName: fullName.trim(),
        motherName: motherName.trim(),
        phone: phone?.trim() || "",
        email: email?.trim() || "",
        letter: letter?.trim() || "",
        occasion: occasion || "general",
        wantsUpdates: !!wantsUpdates,
        status: "new",
    });
};
