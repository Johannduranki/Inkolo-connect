# Duranki engineering service map

Start here to assign a developer an operation, find the code and tests, or prepare Jira. This is a local ownership and delivery blueprint for the original application, not a microservice cutover. The working checkout contains unreleased features. Presence here does not prove deployment, provider readiness or country availability.

## The units of work

- **Product**: what Duranki prices and assigns to a tenant. Keep existing product codes, member access, tenant scope and subscriptions. For example, the historical `deliveries` billing code means Catch a Ride; `parcel-deliveries` is a different product.
- **Engineering service**: one accountable team, data responsibility and public contract. It may support multiple products or be entirely internal. The JSON catalogue maps every current product to exactly one service, with code entry points, test paths, readiness, related services, operations and sub-operations. Dependencies are collaboration points, not a complete runtime import graph.
- **Operation**: a business outcome, e.g. supplier pickup. **Sub-operation**: an assignable change or verification, e.g. record the ordering trader's acknowledgement. A screen, button, SQL table or Jira issue does not need its own deployed process.
- **Deployment unit**: what can actually build, deploy and roll back separately. Today the shared Angular/Apache frontend and Express backend are release artifacts; a Jira component is not a deployment unit. Do not substitute the unfinished `duranki-separated` migration.

## Developer quick start

Run at the repository root with the existing Node environment and backend dependencies:

~~~sh
node scripts/service-map.mjs list
node scripts/service-map.mjs show wholesale
node scripts/service-map.mjs check
node --test backend/test/cycle-boundary.test.js
~~~

Use the service's entry points, then follow its routes from `backend/src/app.js` or `platform-api.js`. Identify shared frontend entry points as well as service-specific static pages. Tests listed are starting points, not certification. An empty list is a coverage gap. Never run the integration directory against the developer's actual database; some tests read DB settings directly.

## Ownership and data rules

Assign an engineering lead and backup to each Jira component before assigning delivery tickets. Small teams can own multiple components. Record the on-call contact, code reviewers and production approval owner in the team's private directory, not the public repo. Suggested first ownership groups: payments (Cycle Pay, wallet, subscriptions), trader operations (wholesale, grants, learning), member products, platform identity/tenancy, and runtime/release. Keep individual services visible even when leads overlap.

| Writer | Owns | Other services may do |
| --- | --- | --- |
| Cycle Pay | Provider intent, hosted request, authenticated callback and provider status | Request checkout and consume verified outcomes; a browser redirect is not payment proof |
| Wallet | Available balance, holds, ledger entries, debit/credit receipts and reversals | Submit a scoped, idempotent payment command; never update a balance directly |
| Subscriptions | Consent, paid-through period, cancellation and entitlement decision | Ask whether access is active; do not infer access from a pending intent |
| Wholesale | Price snapshot, order, supplier batch, invoice, pickup and trader receipt | Reference the wallet receipt and entitlement decision; delivery never recharges the trader |
| Funeral / grants | Policy application and provider confirmation / funded disbursement batch | Request ledger postings; paying a premium is not confirmation of insurance |
| Identity / tenancy / catalogue | Authenticated identity / membership and roles / product availability and pricing | Pass authenticated scope; recheck authorization server-side |

These are **target writer rules**, not a claim that all legacy paths already obey them. For other services, make the data owner and consumers explicit on the first operation ticket. Keep financial invariants atomic: checkout currently commits a debit and order together in the platform document. Do not split them into independent HTTP writes. Before extraction design reservation/commit/reversal, durable event delivery, idempotency, replay and reconciliation; test failures before moving the writer.

## Worked assignment: Cycle Pay cards

**Ticket owner:** payments developer. **Reviewers:** wallet and subscription owners for posting and consent; runtime owner for secrets, callbacks and release. Start at `backend/src/cycle-api.js`, `cycle-pay.js`, `mysql-cycle-store.js` and `frontend/public/cycle.js`; review `mysql-cycle-billing.js` as a consumer. Existing routes include `POST /api/cycle/requests`, `POST /api/cycle/requests/:id/checkout` and `POST /api/cycle/notifications`. Do not invent a token API based on these routes.

1. **Discovery:** obtain the provider's sandbox contract and confirm support for hosted card setup, token use, revocation and test cards. If unsupported, document the gap before coding. Decide what consent names the amount, purpose, frequency and cancellation path.
2. **Implement in the adapter:** keep raw card details and security codes out of Duranki forms, storage, logs and Jira. Use provider-hosted collection. Scope opaque references to the authenticated account; never expose a reusable token to unrelated clients. Introduce any new contract additively, disabled by default.
3. **Acceptance:** a sandbox success yields one verified outcome; decline/cancel/expired token yields no debit or access; duplicate, delayed and out-of-order callbacks cannot post twice; wrong amount, currency, tenant or signature cannot grant access. Revoked consent prevents reuse. Verify the member sees a truthful final status after refresh.
4. **Evidence:** run the credential-free boundary suite above; then provisioning owners run MariaDB integration tests against a disposable schema and a provider sandbox smoke test with synthetic identities. No real accounts, card details, passwords, production keys or screenshots of sensitive records. This catalogue change does not add card functionality.

## Test and release design

| Stage | Required evidence | Effect |
| --- | --- | --- |
| Local / PR | Unit suite for changed service; API contract and consumer tests for changed interfaces; authorization and tenant isolation negatives | No deployment |
| Shared change | Auth, service scope, schema, shared ledger, app shell, lockfile or build/route changes trigger broader regression; unclassified paths default to broad checks | Never skip shared checks because a ticket has one component |
| Isolated integration | Disposable MariaDB, synthetic fixtures, duplicate/retry and failure recovery; two concurrent checkouts where relevant | No local or dev data used as fixtures |
| Release candidate | Existing backend image and production Angular build; test Linux Node 22 and stock Apache packaging, direct loads, refresh, assets and same-origin API | No change to the live workflow |
| Johann's dev | After explicit release request, record commit, workflow result, API health, authenticated journey and rollback result/plan | Dev success is not production authorization |
| Production | Separate approval, compatible migration and verified backup/restore where needed, version-pinned artifact and rollback procedure | Promote only the approved release |

**Order of rollout:** (1) agree on boundaries and nominate owners, (2) pilot the Cycle Pay tickets in the existing app, (3) propose a PR-only path-aware test workflow and review it separately, (4) extract one low-risk adapter only after contract tests and observability exist. No automation edits in this phase. Before independent deploys, give the candidate a versioned contract, artifact, owner, health/readiness checks, monitoring, independent rollback and documented storage ownership. Rehearse consumers running old and new versions together on dev. Prefer keeping transactional domains together over introducing distributed failures.

For Madagascar or Comoros, start with a **deployment/market field**, not forks of the service. Capture supported currency, locale/timezone, provider, residency and consent requirements per market before enabling a product. Do not assume the South African wallet currency, ID format or ordering timezone applies there.

## Jira setup

Use one project initially, a durable **Component per engineering service**, and a component owner. The starter backlog uses **Epic = service onboarding**, **Story = operation**, **Sub-task = sub-operation**. Future feature epics can span components; the component remains the permanent owner when an epic closes. Labels use stable IDs such as `duranki-cycle-pay`. Existing functionality is an inventory to review/test, not a list of features to rebuild. Suggested fields: market, code owner, dependency, acceptance evidence and release target. Use explicit blocked-by links for delivery dependencies.

`jira-initial-backlog.csv` is the full, parent-first starter import. For a smaller pilot, run:

~~~powershell
node scripts/service-map.mjs jira cycle-pay | Set-Content -Encoding utf8 cycle-pay-pilot.csv
~~~

Have a Jira administrator select the target project and confirm work types, component names and supported hierarchy. Map Work item ID, Work type, Parent, Summary, Description, Component and Labels. Preview in a scratch project; verify the pilot has one epic, three stories and their children. CSV IDs link rows **within one export**, not across imports. Do not import both the pilot and full file into the same project without excluding existing records. Record resulting Jira keys before any synchronization; do not blindly reimport. No account or Jira token is required to use the local tools. [Atlassian CSV import and parent mapping](https://support.atlassian.com/jira-cloud-administration/docs/import-data-from-a-csv-file/).

When adding a product, update `catalogue.json`, run `node scripts/service-map.mjs check`, regenerate the CSV and review the diff. Keep tickets, examples and exported fixtures free of private data.
