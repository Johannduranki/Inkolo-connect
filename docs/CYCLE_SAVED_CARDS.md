# Saved-card pilot

Status: local implementation, mock-provider acceptance only. No real cards charged,
no real account database migrated, no deployment or automation changes.

My payments contains My payment methods. Hosted setup asks Cycle to authorise R1,
save a profile and send a signed callback. Only a verified owner/merchant/mode/
amount/authorisation, verified provider profile and confirmed reversal activate a
card. Card entry stays on Cycle. The database stores encrypted profile IDs and
masked metadata, never PAN, CVV or images. Profile IDs are not returned to browsers.

Replace updates matching subscription tokens without changing their prices or paid
periods, then removes the old profile at Cycle. Remove stops matching renewals
before provider deletion; a failure stays REMOVING and DELETE can be retried.
In-flight payments may still finish. Cancelled/removed profiles must not be restored
by delayed payment callbacks. Existing subscription-only profiles remain unchanged
unless explicitly linked through setup; this is not a bulk card migration.

## Installation and acceptance

- Back up the target database before additive migration `024_cycle_payment_methods.sql`.
  The migration creates two tables and does not edit existing account/payment data.
- Retain existing Cycle settings, token encryption key and matching merchant/mode.
  No secret values belong in documentation, source control or browser code.
- `CYCLE_CARDS_ENABLED=true` and `CYCLE_CARDS_PROVIDER_VERIFIED=true` are explicit
  gates in addition to the existing checkout/recurring configuration and live gate.
  Neither flag has been enabled by this work.
- Confirm the sandbox contract with Cycle before enabling the flags: authorise-only
  hosted setup, `paymentProfile.id` (or configured profile path), callback customer
  binding, AUTHORIZE/APPROVED transaction, profile GET customer/card display schema,
  expiry format MM/YYYY, AUTH_REVERSAL response status, and profile DELETE semantics.
  Current adapter expects REVERSED or AUTH_REVERSED for confirmed reversal.
  These response shapes were simulated, not verified with the provider.
- Unknown reversal results stop at REVIEW. No automatic retry of an uncertain
  authorisation/reversal is performed. Reconcile at Cycle before any repair.
- Hosted payment checkout enables `showPaymentProfiles` for the authenticated
  member customer ID. Subscription consent is still required for renewals;
  Trader Connect purchases still use their existing wallet flows.

## Local verification

Run `integration/cycle-payment-methods.test.js` with the existing isolated-store
harness against a dedicated test database only. Provider HTTP is injected/mocked.
`integration/prepare-card-test-db.js` accepts only `duranki_test_cards` on loopback
port 13329. Never substitute a member database. UI verification uses
`node scripts/test-payment-methods-ui.cjs <playwright-module-path>` after a build;
the browser tests intercept both local API and Cycle requests with synthetic data.
