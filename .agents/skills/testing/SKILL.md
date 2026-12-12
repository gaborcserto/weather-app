---
name: testing
description: Choose, design, review, or maintain behavioral tests, fixtures, mocks, isolation, and test execution.
---

# Testing

Plan tests with the implementation. [Testing strategy](../testing-strategy/SKILL.md) decides whether a change needs tests, which behavior and level they protect, and whether existing tests are kept, simplified, consolidated or removed. For significant work, identify the behavior, contracts, trust boundaries, failure modes, state transitions, resource lifetimes and regressions that need evidence, and implement tests alongside the corresponding changes. Test-first development is an option. Prefer the smallest level that exercises the relevant behavior.

Read and apply [test conventions](references/test-conventions.md) when creating, modifying, refactoring, or reviewing test quality, including review-only work. For test runner work, consult the relevant sections of [Vitest practices](references/vitest.md). Existing poor patterns do not override these conventions.

Use the owning workspace's runner and select framework guidance when behavior depends on framework wiring. Isolate mutable state and await observable completion. For owned infrastructure and cleanup, read [disposable resources](references/disposable-resources.md).

For substantial test restructuring, complex UI flows, network integration, database isolation, timing, or performance investigations, read the applicable parts of [test design details](references/test-design-details.md). Map existing scenarios and meaningful assertions to surviving tests when restructuring; preserve distinct security, contract, persistence, lifecycle and integration coverage where applicable.

Apply source conventions and the [engineering policy](../../../docs/engineering-quality.md) to test code. Evaluate the intended behavior, assertions, fixture isolation, failure paths and cleanup within the coordinated engineering review. Verification owns check selection and evidence.
