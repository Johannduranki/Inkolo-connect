# Consolidated Local Updates

Release review based on main `370c9b3`. No deployment automation, database
records, provider credentials or private backup files are included.

## Included

- WhatsApp member password recovery and a tenant-labelled registration community
  selector, with optional joining later and atomic account/membership creation.
- Pending OCR/date/gender fixes and fixed-brand-panel login scrolling.
- Separate ride/delivery service catalogue, supplier workspace, Trader Connect
  grants, wallet checkout and wholesale batching/delivery acknowledgements.
- Saved-card pilot, existing StepUp history navigation and disabled collections.
- Ecosa public event material and the authored SOP library sources.

## Verification

- 461 backend tests passed with synthetic configuration.
- 16 disposable MariaDB saved-card/storage-recovery integration tests passed.
- Actual API recovery, old/new login, session rejection, replay prevention,
  restart persistence, community signup and invalid-community rollback passed
  against a fresh synthetic database; WhatsApp was mocked.
- Linux Node 22 frontend production build and 13 OCR/static-route tests passed.
- Stock Apache matching the workflow archive-root selection passed desktop/mobile
  recovery, registration selector and saved-card screen checks with mocked APIs.
- Actual browser OCR used synthetic images only: five fields, manual corrections,
  derived birth date/gender, preview and missing-model fallback passed.
- SOP publication tests passed. Private runtime credential matches and forbidden
  path scans were clear; the deployment workflow is unchanged.

## Activation Boundaries

WhatsApp settings remain private and are enabled locally only. Johann's server
must have the settings in WHATSAPP_PASSWORD_RECOVERY.md provisioned separately;
code deployment alone does not copy credentials or enable delivery.

Saved cards remain gated off until provider acceptance and separate installation
of migration 024. Missing card tables fail safely without changing payments.
This release does not apply migrations, import local members/prices/history,
enable collections or alter real balances. Community choices reflect the actual
active/configured community data on each environment, not the local dataset.

The existing frontend lockfile reports 25 npm audit findings (1 low, 19 moderate,
5 high) during the Linux install. Dependency versions were not changed in this
release. Existing bundle-budget, OCR CommonJS and build-time stylesheet warnings
remain. Real-account login/password recovery and provider settlement are not
certified by synthetic tests. Production promotion is not authorised here.
