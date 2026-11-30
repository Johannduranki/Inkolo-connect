# Read-only account consolidation

This is an opt-in review feature, not a destructive merge or permission to
activate an account. Existing users, memberships, subscriptions, tokens and
historical evidence are never moved, summed or deleted.

## Operator procedure

1. Obtain explicit approval and identity evidence for a specific pair. Shared
   phone/name values alone do not prove identity. Preserve a verified backup.
2. Restore an isolated copy with providers and collections disabled. Never point
   the test harness at the working database. Use temporary credentials only in
   the disposable copy; never reset a real account to run a test.
3. Apply additive `backend/database/026_account_identity_links.sql` only to that
   copy. No existing history or account rows are rewritten by this migration.
4. A reviewed link records primary/secondary IDs, current identity fingerprints,
   original import source IDs/batch, operator, reason and a mandatory collection
   hold. There is deliberately no member/admin API for creating links. Do not
   infer links automatically or place private link records in source control.
5. Set `ACCOUNT_IDENTITY_LINKS_ENABLED=true` only in the isolated app process.
   Both users must have matching names/phones and membership scopes, verified
   original-import provenance and Member-only roles. The secondary must remain
   inactive. Conflicting links, changed identity/scope and missing storage fail
   closed. Without an explicit link, ambiguous telephone login is rejected.
6. Verify primary login, wrong/secondary-password rejection and reversed record
   order. Account status is still enforced; a link never activates anyone.
7. Verify billing shows both owners separately and remains unavailable for
   collection. Authenticated account mutations, new requests, wallet checkout,
   fulfilment and renewals are held. No saved payment profiles are transferred.
   Previously submitted provider transactions still need independent review;
   this feature cannot undo an external charge already sent.
8. Verify StepUp exposes original source-account IDs and preserved membership
   and subscription records. Source payment/loan evidence remains separate;
   outstanding balance stays unverified and collections stay disabled.
9. Remove test fixtures/link and compare all original table hashes. Compare the
   working database read-only against its pre-test snapshot. Retain private
   evidence outside source control, stop the disposable app/database and obtain
   separate approval before any working-database change.

## Limits

Only one primary/secondary pair per link is supported; chains and privileged
roles are rejected. This read-only hold does not certify loans, grant new paid
access, consolidate billing liability, or approve live account activation.
There is no automated release, migration, link creation or collection enablement.
Keep the working process and deployment automation unchanged during rehearsal.

## Separately authorised local application

After the user explicitly approves applying the tested link locally, briefly
stop only the verified local API. Create a fresh consistent private database
backup and a copy of its private runtime configuration. Restore the backup into
a disposable database and compare every original table's row count and hash.
Do not continue if the restore, source provenance or identity checks differ.

Apply only the additive link schema and the reviewed pair's single link row.
Validate canonical resolution, disabled writes, source histories and all original
table hashes before committing. Do not alter account statuses, passwords,
membership rows, subscription records, wallet values or original history links.
Enable the identity-link feature only in the local private runtime configuration;
explicitly keep Cycle collection, recurring, wallet-top-up and card flags false.
Restart only the local API, verify health and protected routes, then stop the
disposable verification database. Keep the backup and private result report.

This approval does not authorise reactivating an inactive primary account. Report
that distinction clearly: canonical identity resolution is not sign-in approval.
No deployment configuration or automation is changed by this local procedure.

## Separately authorised primary activation

When the user explicitly approves activation, stop only the local API and take
a fresh backup. Acquire the platform writer lock and change only the approved
primary user's status in a revision-checked transaction. Keep the secondary
inactive and retain all passwords, roles, subscriptions, memberships and history.
Verify the whole document differs only at that status field and all other table
hashes are unchanged. Restart locally with collection holds still enabled.
Test primary identity, secondary rejection, both histories and blocked payments.
Clearly distinguish temporary registered-session checks from testing the member's
existing password. Remove test sessions afterwards. Never export this private
activation or the account-link row through a code release.
