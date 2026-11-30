# Legacy app service mapping (draft)

The old app and its database are evidence, not installation instructions. Do not
run its billing cron jobs, copy credentials, overwrite current member accounts or
activate services during inventory. This document does not certify readiness.

## StepUp Boost

Keep the existing Duranki `loans` identity when implementing StepUp Boost so that
assignments and future pricing do not split into two competing loan services.
The current member catalogue explicitly marks loans not implemented. Do not
remove that gate until the workflow and data are reconciled.

Source entities to preserve:

- users, members, community and tenant identifiers, with an explicit crosswalk
  to current account IDs. Preserve current credentials; conflicting identities
  require review, never an automatic merge by phone number alone.
- vendor_eligibility, boost_program_application and loan_applications, including
  original principal, contracted repayment amount, rate, term and approval state.
- loan_contracts and accepted terms; private documents remain private.
- loan_repayments, repayment_schedule, payment and payment_log evidence.
- wallet and wallet_transaction disbursement/repayment references, without
  crediting/debiting current wallets merely because a historical row is imported.

Import must stage immutable source IDs, source backup hash and source dates;
validate references, duplicate provider references and currency; reconcile actual
disbursements and completed collections; then explicitly approve per-loan balances.
Do not count a payment and its matching wallet movement twice. Pending, failed,
cancelled and refunded collections must not be treated as completed repayments.
Do not infer fully paid from an empty schedule or treat every pending application
as a funded loan. Ambiguous payments remain unallocated until reviewed.

No new lending, rates, fees, scheduled collections or debit mandates are enabled
by inventory/import. Legal/compliance and operational approval are separate gates.
Historical amounts must not be recalculated using today's configurable prices.

## Other service mapping

| Legacy service | Proposed Duranki mapping | Gate |
| --- | --- | --- |
| Traders Market | Buy and Sell / marketplace | Preserve existing implementation; reconcile product ownership separately |
| Community-specific memberships | Community Membership | Retain separate membership identities and consent |
| Community-specific funeral cover | Funeral Cover | Preserve plan/policy/provider distinctions |
| Wallet variants | Wallet | Reconcile ledger and ownership; never sum duplicate balances |
| Step Up | Existing loans code, StepUp Boost experience | Inactive until loan reconciliation and implementation |
| Kwela Pulse | Taxi association and ride tracking module | Proposed only; do not assume Catch a Ride supplies this workflow |
| Lifti | Lift-club/rideshare module | Map to Catch a Ride only after workflow/assignment review |
| Tsebo | Education/training module | Review overlap with Trader Training before adding a duplicate |
| Zenzele | Grocery price comparison/savings tracker | Proposed inactive service; separate from Wholesale Ordering |
| Keytcha | Existing keycha-properties | Verify spelling, ownership and readiness |
| African Bank | Banking partner integration | Proposed inactive; no credentials or bank-account migration |
| Tyme Bank | Banking partner integration | Proposed inactive; no credentials or bank-account migration |
| EDU U | Existing education code | Preserve programme-specific operations |
| Referral Program | Existing referral code | Reconcile reward rules and attribution |
| CHGC Tithe Collection | Tithe/faith-community collections | Proposed inactive with scoped consent and provider reconciliation |

These are draft mappings, not newly activated services or a completed migration.
Duranki remains the sole service configuration/assignment authority. Tenant admins
must see only assigned services and members only ready, configured services.
