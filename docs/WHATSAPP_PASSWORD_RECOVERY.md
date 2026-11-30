# WhatsApp Password Recovery

Local implementation; not deployed or production approved. The current pilot is
for ordinary active Member-only accounts in MariaDB platform-document storage.
Relational user storage, privileged/treasury identities, inactive identities,
duplicate numbers and consolidation-held identities are not eligible. They need
administrator review. MFA credentials and recovery codes are never changed.

## Configuration

Provision these values privately in the API environment, never in Git or browser
configuration. Defaults are disabled. No deployment workflow changes are required.

- `WHATSAPP_RECOVERY_ENABLED=true`
- `WHATSAPP_RECOVERY_ACCOUNT_SID`
- `WHATSAPP_RECOVERY_API_KEY`
- `WHATSAPP_RECOVERY_API_SECRET`
- `WHATSAPP_RECOVERY_FROM` (registered `whatsapp:+...` sender)
- `WHATSAPP_RECOVERY_TEMPLATE_SID` (approved authentication template, variable 1)

Use a strong existing `JWT_SECRET`; it domain-separates HMACs for codes, identity
fingerprints and rate-limit keys. No new schema migration is needed. Recovery
metadata uses the existing atomic platform document writer. No passwords, codes,
phone numbers or provider error bodies are logged by the recovery flow.

## Operations

`GET /api/auth/password-recovery/status` exposes availability, not credentials.
`POST .../request` accepts `telephoneNumber`; it returns a random challenge ID and
a generic response whether or not the identity qualifies. Provider delivery is
asynchronous. A provider-accepted request is not proof of delivery. A failed send
invalidates the challenge, with no SMS fallback or automatic resend.

`POST .../reset` accepts `challengeId`, `code` and `password`. Codes expire after
10 minutes and allow five guesses. Resending invalidates the previous challenge.
There is a 60-second cooldown, five requests per phone per hour, twenty per source
IP per hour, and a bounded global hourly queue. These limits persist in MariaDB;
an additional HTTP IP limiter protects the endpoints. Shared proxy IPs may share
limits: do not enable broad `trust proxy` to bypass them.

The new password uses the existing scrypt policy. Code consumption, password and
password session version commit atomically. The authentication guard rejects old
session versions even if SQL session revocation fails or an old login completes
concurrently. Registration and unaffected existing sessions retain version zero.
Successful recovery does not sign the member in automatically.

An API restart can interrupt a pending delivery. Such a challenge remains
unusable; the member can request another after the cooldown. Do not replay a send
automatically when its result is uncertain.

## Verification

- `node --test test/password-recovery.test.js` from backend: synthetic unit/router
  tests; no real provider requests.
- `backend/integration/password-recovery-http.test.js`: freshly bootstrapped,
  empty disposable MariaDB only, guarded by the existing integration environment.
  Real HTTP login/reset/session/restart with a mocked Twilio adapter.
- `scripts/test-password-recovery-ui.cjs`: production assets, mocked API,
  desktop/mobile. Supply `PLAYWRIGHT_MODULE` when using the bundled runtime.

No working member password was reset by these tests. No real end-to-end member
recovery or production delivery certification is implied. The separate authorised
single-message test verified provider delivery, not the application reset flow.
