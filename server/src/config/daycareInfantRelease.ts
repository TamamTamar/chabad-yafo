// Independent release switches. Existing daycare payments and donations do not use them.
export const infantOnboardingEnabled = () => process.env.DAYCARE_INFANT_ONBOARDING_ENABLED === "true";
export const infantCollectionEnabled = () => process.env.DAYCARE_INFANT_COLLECTION_ENABLED === "true";
