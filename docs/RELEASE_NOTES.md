# TravelFit v1.0.0-beta · unreleased

**Feature freeze in effect. Hosted acceptance pending.** [D176 verification](PROGRESS.md) supersedes the restricted-only implementation at `6ab9ea4`. Tag only the accepted public SHA.

## Included

- Homepage at `/` with an original landscape, five-step guide, day and weekend demo shortcuts, verdicts, account options and privacy FAQ. The editor remains at `/audit`. Access defaults to restricted. [Public opt-in](DEPLOYMENT.md#public-beta-decision) retains ingress and independently protected readiness.
- Deterministic day and two-to-three-day audits with dated findings, explicit unknowns, budget ranges and overnight commitments. One-visit repair, ordered selection and permission-based fixed-slot sequencing have distinct limits. Review and explicitly accept proposals before a fresh audit and local export.
- Optional email/password accounts and a private dashboard. Sign-in preserves guest work. Verified users explicitly save up to 20 versioned drafts and resume across devices. Stale revisions cannot overwrite newer work. Saved results never confer current feasibility.
- Manual verification and recovery codes, fresh passwords on verification, revocable PostgreSQL sessions, CSRF checks, isolated database roles, forced trip RLS and durable credential and delivery quotas. See [engineering paths](ENGINEERING_GUIDE.md#accounts-and-private-trips).

## Evidence and limits

| Evidence | What it establishes |
|---|---|
| Local records | 12.8B at `63b0a7e` passed 962 distinct tests and 11 repeated compiled rehearsals. Later focused runs covered integration (68), manual codes (94), modal (26), navbar (9) and login (15). These overlap. The current SHA has no fresh consolidated result. |
| Owner reports | Earlier restricted Render startup, liveness and use, subsequent Phase 10 deployment and [Neon catalogue setup](../db/preview/README.md) through 003. No inference about the current hosted SHA or account readiness. |
| Pending | Exact deployed SHA, hosted 004–005 and isolated writer checks, real mail privacy and delivery, session and trip acceptance, F04 ingress, resource headroom, rollback and owner approval. |

Earlier deployments used Basic access. The live mode is unverified. Unsaved work is transient. Delivery providers can see message contents. Search can truncate, some limits reset on restart and hosting capacity is unverified. Regional references do not verify operating conditions. Live routing, catalogue expansion, LangGraph, AI orchestration and booking are deferred. No mandatory paid service is approved.

## Release gate

Follow [hosted acceptance](DEPLOYMENT.md#hosted-acceptance) and [restricted rollback](DEPLOYMENT.md#restore-restricted-access). Record the full public deployment SHA, evidence and owner sign-off before tagging. Never tag an unaccepted build or infer the accepted revision from a moving branch.
