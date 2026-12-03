# Hanukkah campaign payments

The new flow is disabled unless `HANUKKAH_PAYMENTS_ENABLED=true`. Do not enable
it in production until the release checks below are approved. It does not change
legacy donation records, daycare totals, public campaign totals or legacy admin screens.
The dedicated Hanukkah admin screen is documented in `hanukkah-admin.md`.
No real payment was made during development.

## Flow

```mermaid
flowchart TD
  A[Choose activity / amount] --> B[Donor / dedication / privacy]
  B --> C[POST intents: server validates catalog and saves CampaignDonationIntent]
  C -->|Sponsorship / specific dedication| D[pending_review: request only, no charge or reservation]
  C -->|Participation / units / general| E[pending: show existing Nedarim iframe]
  E --> F[POST submit: atomic single claim before returning payment payload]
  F --> G[pending_review: attempt started, outcome unknown]
  G --> H[FinishTransaction2: one-time Ragil / 1 installment]
  H -->|Explicit Ok / OK| I[Unverified success report: pending_review]
  H -->|Error| J[failed: block additional charge]
  H -->|Timeout / missing or unexpected status / lost response| G
  E -->|Explicit cancellation before submit via API| K[cancelled]
  I --> L[Authenticated admin verification with evidence and audit]
  L --> M[confirmed — no public API transition exists]
```

Closing the dialog does not claim payment failure or cancellation. Once submitted,
no further payment payload can be obtained for that intent, including after reload
or reopening. The same activity in the same browser tab reuses its intent identity;
repeated creation with identical normalized input returns the original immutable details.
Different input for the same ID is rejected using a stored request fingerprint.
An expired intent cannot be submitted. There is deliberately no automated retry,
including after a definite iframe error. Contact Chabad for review.

## Storage and privacy

`CampaignDonationIntent` uses a UUID `_id` as its public request ID. It stores the
campaign/activity/option IDs, validated amount and ILS currency, optional quantity,
location and candle, donor contact details, dedication type/text, anonymity and
separate opt-in publication permissions, status, created/updated timestamps,
30-minute expiry, submission/report timestamps and optional unverified provider ID.
There is no TTL deletion of payment evidence. Anonymity disables name publication;
no dedication disables dedication publication. No public donor/dedication list is
created. Private dedication and publication flags are not sent to the provider.

A random 256-bit capability is stored in sessionStorage alongside the request ID;
only its SHA-256 hash is stored by the server and is excluded from ordinary queries.
No donor details, dedication, card data or provider payload are stored in browser
storage. Responses expose only request ID, amount, status and payment eligibility.
Provider payload is returned only after the single atomic claim. Raw iframe data
and raw error messages are not persisted. Param1 and Comment carry the request ID; Param2 carries the existing signed
intent token used by the daycare callback transport.

The server-owned catalog is `server/src/config/hanukkahDonations.ts`. Update it
and the client display catalog together; only the server catalog authorizes price,
option, quantities and candle/location combinations. Empty candle schedules remain
unavailable. Custom amounts allow two decimal places, ILS 1–100,000; other totals
are bounded by the same limit. All sponsorship and specific dedication choices
are conservatively request-only until availability and reservation exist.

## Duplicate handling

The Mongo `_id` index ensures one document per request ID, including concurrent
creation. `submittedAt` plus conditional `findOneAndUpdate` ensures a single payload
release per intent. A unique partial index prevents assigning one reported provider
transaction ID to multiple intents. An existing intent's provider reference cannot
be replaced by another ID. Repeated reports do not create donation/finance records.
Late success supersedes failure/unknown only into pending_review; later failure
cannot erase a success report. `confirmed` is reserved for authenticated admin verification with evidence and audit;
public browser/callback reports cannot confirm a payment.

These guarantees concern local intent/report records. With an unverified iframe,
we cannot prove provider-side uniqueness, prevent a malicious client from editing
or replaying its provider payload, deduplicate reports that omit a transaction ID,
or establish that the actual paid amount equals the validated amount. Such reports
remain unconfirmed. Opening another tab/device is not a global donor-level charge
lock. Do not describe this integration as verified settlement or provider-side
idempotency.

## Provider limitations and release checks

Official sample: https://www.matara.pro/nedarimplus/iframe/sample2.html describes
server-created DebitIframe transactions. Existing project flow uses
FinishTransaction2; this task reuses that adapter rather than inventing an API.
The inspected public sample does not establish official callback authentication
or a server-side lookup contract. The implementation reuses daycare's existing
`buildSignedDaycareCallbackUrl`, signature validator and provider transaction-ID
parser unchanged. It sends a dedicated Hanukkah callback URL, Param1 (intent ID)
and Param2 (signature), using the same callback secret and PUBLIC_API_URL settings.
The callback accepts JSON and form bodies, compares the amount to the saved intent,
and stores explicit success only as pending_review. Unknown/mismatched amounts
stay under review. The signature binds the callback to our intent; it is not an
official provider signature. Raw provider/card fields are never stored.

The Hanukkah callback remains available when new payments are disabled, to receive
reports for already-started attempts. It never invokes daycare or generic payment
record creation and never updates daycare totals. The existing daycare campaign
and its callbacks are unchanged. The iframe remains the same FinishTransaction2
adapter; only the Hanukkah outcome policy differs.

Before enabling:

1. The daycare transport is already exercised by the existing campaign. Before
   opening Hanukkah, verify its dedicated callback URL is reachable, ILS / Ragil /
   one-installment payload settings, and the reviewed workflow for unverified
   reports. Provider documentation or sandbox verification is still required
   before claiming official transaction verification or provider-side idempotency.
2. Back up the database and verify restore using the established deployment process.
3. Explicitly create `campaigndonationintents` and its unique transaction index in
   the intended database through the maintenance process (no startup migration):

   ```javascript
   db.createCollection('campaigndonationintents')
   db.campaigndonationintents.createIndex(
     {externalTransactionId: 1},
     {unique: true, partialFilterExpression: {externalTransactionId: {$type: 'string'}}}
   )
   ```

   The payment API fails closed if the required unique partial index is absent.
   Do not run these commands on production without its normal deployment approval.
4. Configure `HANUKKAH_NEDARIM_MOSAD` and `HANUKKAH_NEDARIM_API_VALID` for this
   campaign. Reuse the existing `DAYCARE_DONATION_CALLBACK_SECRET` and
   `PUBLIC_API_URL` for the unchanged signed callback helper. If the secret is
   absent, submission fails closed. Leave `HANUKKAH_PAYMENTS_ENABLED=false` until
   readiness approval.
5. Review the authenticated admin workflow in `hanukkah-admin.md`, assign an
   operational reviewer, and require provider evidence before manual confirmation.
   Official automated provider verification remains a future integration.
6. Verify host/session security, campaign prices and dates, privacy access policies,
   provider sandbox errors, timeout, browser close and double clicks. Confirm that
   no unverified record changes fundraising totals or guarantees sponsorship.
7. Run server/client tests and builds. Obtain explicit production readiness approval.

## Tests

`npm test` in server includes validation and an actual isolated MongoDB + loopback
HTTP integration test. It launches its own mongod with a temporary dbpath, verifies
its process identity before writing, uses fake merchant settings and never calls
Nedarim. `mongod` must be on PATH and local socket access must be allowed. The
integration covers concurrent creation/claim, privacy/dedication persistence,
expiry, unknown/failed/cancelled states, report ordering, duplicate IDs, missing
indexes, authorization, sponsorship, signed/form callbacks, amount mismatch,
callback replay after disabling payments and the disabled flag.

Client tests include selection/dedication/privacy regression tests and fake
iframe tests for origin/source filtering, success/error/unknown/timeout and a
single submission using the server amount. These tests do not load the real
provider iframe. Live provider behavior remains a release gate, not a tested claim.
