---
name: planning-and-architecture
description: 'Plan work or evaluate architecture when requirements, dependencies, or boundaries materially affect the solution.'
---

# planning-and-architecture

## Instructions

Clarify outcome, constraints, and unknowns. Compare only plausible options using concrete trade-offs. Prefer the smallest architecture that meets demonstrated needs; define ownership and boundaries. Keep routine changes moving without approval pauses. Completion: actionable scope, justified decisions, and unresolved material questions recorded.

Inspect installed versions and version-matched documentation; compare native capabilities with functional, security and deployment constraints before choosing dependencies or custom abstractions. Justify alternatives when native support is insufficient. Trace producer and consumer contracts across deployed versions; see [API contracts](references/api-contracts.md). For persistence changes assess migration target, privileges, existing data, drift and recovery ([migrations](references/migrations.md)); choose constraints, transactions or conditional writes before more complex coordination, and account for ambiguous outcomes and external effects ([concurrency and storage](references/concurrency-and-storage.md)).

For complex work, define independently verifiable stages, dependencies and acceptance criteria. Use the engineering-workflow skill for continuity and recovery.
