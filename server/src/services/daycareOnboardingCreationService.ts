import { DAYCARE_OPENING } from "../config/daycareOpening";
import { infantOnboardingEnabled } from "../config/daycareInfantRelease";
import { DaycareRegistration } from "../models/DaycareRegistration";
import { buildInfantAgreementDraft } from './daycareInfantAgreement';
import { getRegistrationSettings } from './daycareRegistrationSettingsService';
import { captureInfantTerms } from './daycareInfantTerms';
import type { InfantJoinMode } from '../types/daycareInfantTerms';
import { DAYCARE_ONBOARDING_AUDIT_ACTIONS } from "../config/daycareOnboardingAuditActions";
import { DaycareOnboarding } from "../models/DaycareOnboarding";
import { DaycareChild } from "../models/DaycareChild";
import { DaycareFamily } from "../models/DaycareFamily";
import type { IDaycareOnboardingOrigin } from "../types/daycareOnboarding";
import {
    createAuditEntries,
    createDefaultOnboarding,
    getAdminOnboarding,
    toAdminOnboardingDetail,
} from "./daycareOnboardingService";
import { DaycareOnboardingServiceError } from "./daycareOnboardingService";
import type { Types } from "mongoose";

export interface CreateDaycareOnboardingFromInquiryInput {
    schoolYear: string;
    joinMode?: InfantJoinMode;
    entryDate?: string;
    origin: IDaycareOnboardingOrigin;
    temporaryParentName: string;
    temporaryParentPhone: string;
    temporaryChildAge?: string;
    internalNote?: string;
    familyId?: Types.ObjectId;
    childId?: Types.ObjectId;
}

const isDuplicateKeyError = (error: unknown) =>
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000;

export const createDaycareOnboardingFromInquiry = async (
    input: CreateDaycareOnboardingFromInquiryInput,
    now = new Date()
) => {
    if (input.childId && !input.familyId) {
        throw new DaycareOnboardingServiceError(
            "פרטי המשפחה השמורים אינם שלמים.",
            409,
            "REGISTRATION_IDENTITY_INCOMPLETE"
        );
    }

    if (input.familyId) {
        const family = await DaycareFamily.findById(input.familyId).select("_id").exec();
        const child = input.childId
            ? await DaycareChild.findById(input.childId).select("familyId").exec()
            : null;
        if (!family || (input.childId && (!child || !child.familyId.equals(family._id)))) {
            throw new DaycareOnboardingServiceError(
                "לא ניתן לחבר את המשפחה השמורה לתיק החדש.",
                409,
                "REGISTRATION_IDENTITY_UNAVAILABLE"
            );
        }
    }

    const existing = await DaycareOnboarding.findOne({
        "origin.type": input.origin.type,
        "origin.recordId": input.origin.recordId,
        schoolYear: input.schoolYear,
    }).exec();

    if (existing) {
        return {
            created: false as const,
            data: await getAdminOnboarding(existing.id),
        };
    }

    const bundle = createDefaultOnboarding(
        {
            schoolYear: input.schoolYear,
            origin: input.origin,
            temporaryParentName: input.temporaryParentName,
            temporaryParentPhone: input.temporaryParentPhone,
            temporaryChildAge: input.temporaryChildAge,
            internalNote: input.internalNote,
            familyId: input.familyId,
            childId: input.childId,
            profileStatus: input.familyId && input.childId ? "complete" : "incomplete",
        },
        now
    );

    // Use the saved inquiry. Existing cases were returned before checking release settings.
    const registration = input.origin.type === "daycareRegistration" && input.origin.recordId
        ? await DaycareRegistration.findById(input.origin.recordId).select("openingCycle").lean()
        : null;
    const cycle = registration?.openingCycle;
    const configured = cycle ? await getRegistrationSettings() : null;
    if (cycle && (cycle === DAYCARE_OPENING.id || cycle === configured?.settings.openingCycleId)) {
        if (!infantOnboardingEnabled()) {
            throw new DaycareOnboardingServiceError("פתיחת תיק לקבוצת התינוקות ממתינה לאישור.", 409, "INFANT_ONBOARDING_NOT_AVAILABLE");
        }
        if (!configured?.initialized || configured.settings.openingCycleId !== cycle || configured.settings.schoolYear !== input.schoolYear) {
            throw new DaycareOnboardingServiceError("הגדרות מסלול התינוקות אינן זמינות למחזור ולשנת הלימודים של הפנייה.", 409, "INFANT_SETTINGS_UNAVAILABLE");
        }
        const terms = captureInfantTerms(configured.settings, input, now);
        bundle.onboarding.infantTerms = { ...terms, agreementDraft: buildInfantAgreementDraft(terms) };
        bundle.onboarding.monthlyTuitionAmount = terms.monthlyPrice;
    } else if (input.joinMode || input.entryDate) {
        throw new DaycareOnboardingServiceError("סוג ההצטרפות אינו תואם למחזור הפנייה.", 409, "INFANT_SETTINGS_UNAVAILABLE");
    }
    let onboarding;

    try {
        onboarding = await DaycareOnboarding.create(bundle.onboarding);
    } catch (error: unknown) {
        if (!isDuplicateKeyError(error)) {
            throw error;
        }

        const concurrent = await DaycareOnboarding.findOne({
            "origin.type": input.origin.type,
            "origin.recordId": input.origin.recordId,
            schoolYear: input.schoolYear,
        }).exec();

        if (!concurrent) {
            throw error;
        }

        return {
            created: false as const,
            data: await getAdminOnboarding(concurrent.id),
        };
    }

    const automaticBase = {
        onboardingId: onboarding._id,
        actorType: "automatic" as const,
        actorLabel: "system",
        createdAt: now,
    };

    await createAuditEntries([
        {
            ...automaticBase,
            action: DAYCARE_ONBOARDING_AUDIT_ACTIONS.onboardingCreated,
            newValue: {
                infantTerms: onboarding.infantTerms,
                schoolYear: input.schoolYear,
                inquiryStatus: "רוצה להירשם",
                originType: input.origin.type,
                originRecordId: input.origin.recordId?.toString(),
                createdAt: now,
            },
        },
        {
            ...automaticBase,
            action: DAYCARE_ONBOARDING_AUDIT_ACTIONS.registrationSourceLinked,
            newValue: {
                type: input.origin.type,
                recordId: input.origin.recordId?.toString(),
            },
        },
        ...(input.internalNote
            ? [
                  {
                      onboardingId: onboarding._id,
                      actorType: "admin" as const,
                      actorLabel: "shared-admin",
                      action: DAYCARE_ONBOARDING_AUDIT_ACTIONS.internalNoteChanged,
                      newValue: input.internalNote,
                      createdAt: now,
                  },
              ]
            : []),
        {
            ...automaticBase,
            action: DAYCARE_ONBOARDING_AUDIT_ACTIONS.parentLinkCreated,
            newValue: {
                expiresAt: bundle.onboarding.parentAccessTokenExpiresAt,
            },
        },
    ]);

    return {
        created: true as const,
        data: toAdminOnboardingDetail(onboarding, null, null),
        rawToken: bundle.rawToken,
    };
};
