# Read-only account links and StepUp history

This release contains the account-link guard, owner-labelled billing history,
read-only StepUp archive queries and the static `/stepup-history.html` review
screen. It does not include unrelated pending local wallet, wholesale, cards,
OCR or dashboard changes.

The feature is off unless `ACCOUNT_IDENTITY_LINKS_ENABLED=true`. Before a
separately authorised environment enables it, an operator must back up that
database, apply the reviewed additive schema and insert an explicitly approved
link. A code deployment does not import history, activate accounts or perform
that cutover. Missing history tables return an unavailable response, not invented
balances. Follow `ACCOUNT_IDENTITY_LINKS.md` for local operational safeguards.

No private accounts, credentials, backups, link rows or repayment records are
included. The migrations contain schema only and are not invoked by deployment.
No workflow or server configuration changes are required for this code release.

## Verification (2026-11-30)

- 18 focused synthetic tests passed against this release checkout.
- 22 actual-app HTTP/database checks passed on an isolated MariaDB copy, with
  temporary credentials/activation only in the copy and external calls blocked.
  Original copied table hashes matched after removing fixtures.
- Production build passed; existing bundle, OCR CommonJS and stylesheet warnings
  remain. No package/lockfile upgrades are included. npm audit still reports
  existing dependency advisories; this release does not remediate them.
- Stock Apache desktop/mobile checks passed using these production assets and
  synthetic mocked APIs: source-account tables, reload and no page overflow.
- No fresh Linux Node 22 build or live payment-provider certification is claimed.
  The build workflow and static-route generator are unchanged.
