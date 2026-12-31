# Approved lint baseline

The site owner explicitly approved this release exception on 2026-12-31. It is limited to the existing, unchanged file:

`client/src/pages/Campaign/components/CampaignDonationModal/CampaignIntentPayment.tsx`

| Location | Rule | Existing report |
|---|---|---|
| 9:23 | react-refresh/only-export-components | Shared function exported with the component |
| 43:70 | react-hooks/set-state-in-effect | Synchronous state update in the existing effect failure path |
| 64:55 | react-hooks/refs | Ref read during render |
| 64:55 | react-hooks/refs | Second diagnostic for the same expression |

No payment code, lint configuration or lint rule is changed or suppressed by this exception. The general lint command still exits nonzero with these four reports. New or changed diagnostics are outside the waiver and must stop release review. Targeted lint for the notification UI must pass.

This exception does not authorize changes to payment processing or activation of excluded notification modules.
