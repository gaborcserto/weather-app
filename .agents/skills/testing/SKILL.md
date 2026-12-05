---
name: testing
description: Choose, design, review, or maintain behavioral tests, fixtures, mocks, isolation, and test execution.
---

# Testing

Select the cheapest test level that proves the behavior. Test observable outcomes and boundaries with deterministic, independent fixtures; mock external providers and other nondeterministic boundaries. Add regression coverage for confirmed bugs. Preserve meaningful assertions and coverage; do not weaken tests, arbitrarily update snapshots, or chase coverage percentages. Use the owning workspace's test tooling.

Build test quality into implementation. Derive cases from the actual contract, including relevant boundaries and failure paths rather than applying a fixed checklist. Name tests for the behavior and condition their assertions establish. Organize setup, action, and assertions clearly, and keep each test focused on an independently diagnosable behavior or cohesive journey. Review fixture and mock duplication, assertion quality, and test complexity; extract helpers only when they improve clarity. Review test readability using the readability skill.

Read and apply [test conventions](references/test-conventions.md) when creating, modifying, refactoring, or reviewing test quality, including review-only work. For Jest or Vitest test work, consult the relevant sections of [framework testing](references/jest-vitest.md). Existing poor patterns do not override these conventions.

Isolate mutable state, restore mocks, clocks, environment and globals, await relevant async work, and register cleanup as resources are acquired, including on failure. Prefer controlled clocks and observable readiness to sleeps. For owned infrastructure and cleanup, read [disposable resources](references/disposable-resources.md).

For substantial test restructuring, complex UI flows, network integration, database isolation, timing, or performance investigations, read the applicable parts of [test design details](references/test-design-details.md). Map existing scenarios and meaningful assertions to surviving tests when restructuring; preserve distinct security, contract, persistence, lifecycle and integration coverage where applicable.

Apply the verification skill's scoped semantic review to complete affected test files and relevant fixtures. A passing run alone does not establish meaningful coverage, determinism, readability, cleanup or failure-path handling.

Review complete modified test files and correct confirmed violations. Use the same cohesion and modularity guidance as production code; a successful checker does not replace semantic review or behavioral verification.
