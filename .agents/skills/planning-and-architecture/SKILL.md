---
name: planning-and-architecture
description: 'Plan work or evaluate architecture when requirements, dependencies, or boundaries materially affect the solution.'
---

# planning-and-architecture

## Instructions

Clarify the required behavior, constraints and unknowns. Inspect existing implementations and identify what can be reused. For a small change, state the affected responsibility and boundary briefly. For significant work, identify the actual modules, files and key operations that will own behavior and data, what they expose, and who depends on them. Trace inputs, trust boundaries, failure behavior and resource lifetime. Identify security, performance, testability and complexity risks that affect the design, and the behavior that must be verified.

Compare plausible options using concrete trade-offs. Prefer the smallest architecture that meets demonstrated needs. Use composition and encapsulate details behind an existing public surface when possible. Add a layer, token, repository, factory or shared module only when it provides meaningful ownership, reuse, substitution, isolation, testability or domain modeling. Avoid forwarding services, speculative extension points, circular dependencies and generic shared modules. A size finding prompts review of the responsibility, never extraction by itself.

Inspect installed versions and version-matched documentation; compare native capabilities with functional, security and deployment constraints before choosing dependencies or custom abstractions. Justify alternatives when native support is insufficient. Trace producer and consumer contracts across deployed versions; see [API contracts](references/api-contracts.md). For persistence changes assess migration target, privileges, existing data, drift and recovery ([migrations](references/migrations.md)); choose constraints, transactions or conditional writes before more complex coordination, and account for ambiguous outcomes and external effects ([concurrency and storage](references/concurrency-and-storage.md)).

Use these decisions to guide implementation. Reassess them when implementation reveals a misplaced responsibility, unsafe dependency or unsupported assumption. Engineering workflow owns when to record the plan and how to continue. Consult the project's [framework and boundary examples](../../../docs/framework-implementation.md#planning-examples) when useful.
