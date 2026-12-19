# Existing Neon preview · provisioned · 20 December 2026

**Already provisioned. Do not rerun either script.** Owner-reported organization org-wandering-paper-31395247, project polished-hat-21377102 (travelfit-preview), branch br-divine-sound-bif46mok, AWS Singapore, PostgreSQL 18, database travelfit_preview owned by neondb_owner. Free, fixed 0.25 CU, default suspension. Auth off. AI Gateway and Object Storage enabled but unused. No service changes or new database. No data imports.

## Hosted results · 20 December 2026

Owner reports execution through ChatGPT’s Neon plugin in two separate atomic transactions. No independent rerun.

- PostgreSQL 18.7 and PostGIS 3.6.4 operational. [Provisioning](provision.sql) created both restricted roles. Neither has role memberships. Temporary administrator SET capability revoked.
- [Migration batch](prepare.mjs) applied 001–003 with matching [SHA-256 digests](SHA256SUMS). Seven catalogue tables and the migration ledger exist. RLS enabled on release, entry, claim and source.
- Runtime SELECT limited to the seven catalogue tables. No table writes or ledger access. No credentials generated or billing changes. No application login or direct TLS verification inferred from these checks.

Follow the [Render acceptance sequence](../../docs/DEPLOYMENT.md#render-acceptance-sequence). The inspection and first-install files are historical references only.
