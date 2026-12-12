---
name: testing-strategy
description: Decide whether, what and at which level to test, and when to keep, simplify, consolidate or remove tests, by risk and value rather than test count. Use when implementing features, fixing bugs, refactoring, adding or reviewing tests, and in code reviews.
---

# Testing strategy

This skill decides whether a test is worth having. The [testing skill](../testing/SKILL.md) owns how a chosen test is designed, written and isolated; verification owns which checks run and how results are reported.

## Principles

- A test must protect meaningful behavior, a requirement, a contract or a realistic regression risk. Test count is not a quality metric.
- Coverage is a diagnostic for finding untested risk, not a target to maximize. Keep configured coverage gates, and never add assertions only to execute lines.
- Prefer fewer high-value tests over many low-value ones. Effort follows complexity, risk and business importance, weighed against maintenance cost, execution time and the freedom to refactor.
- Not every change needs a new test. Decide from the risk the change introduces; an existing test can often be extended instead.

## What to test

Prioritize:

- business logic and nontrivial calculations;
- data transformations, normalization and validation;
- public contracts and integration boundaries, such as HTTP, TCP and provider payloads;
- security, privacy and accessibility requirements, including trust boundaries and untrusted input;
- critical user journeys;
- complex state transitions, caching, concurrency, cancellation and other asynchronous behavior;
- meaningful error handling, degradation and recovery;
- realistic edge cases and boundaries, chosen as representative equivalence classes;
- previously identified regressions.

## What not to test

Unless a concrete requirement or regression risk justifies it, do not write tests that only verify:

- trivial getters, setters, wrappers or pass-through functions;
- static constants or configuration values without a behavioral or contractual requirement;
- framework, language or third-party library behavior;
- private implementation details;
- that a component or service was created, without a meaningful assertion;
- static markup, CSS classes, styling hooks or translation strings;
- mock calls that do not establish observable behavior; assert calls only when the call, its count or its absence is the contract;
- every input combination when representative equivalence classes suffice;
- a guarantee another test already protects adequately.

## Choosing the level

Test observable behavior at the most appropriate level: unit for logic and transformations, component for rendering and interaction, integration for real framework, transport and parser wiring, end-to-end for assembled critical journeys. Repeat a guarantee at another level only when that level catches a different failure, such as wiring or serialization. Parameterize genuinely equivalent cases. Keep fixtures, mocks and setup proportional to the behavior under test, and prefer deterministic tests. Do not add production abstractions solely to make trivial code testable, and do not weaken assertions to simplify a test.

## Regressions

Add a regression test when it protects against a meaningful recurrence of a defect: one that could plausibly return and would matter if it did. Extend an existing test when it already exercises the path. A styling, documentation, formatting or configuration fix does not automatically need a dedicated test.

## Reviewing and removing tests

When adding, changing or reviewing tests, classify each one in scope as keep, simplify, consolidate or remove.

- **Simplify** a test whose setup, mocks or assertions exceed the behavior it protects.
- **Consolidate** tests that protect the same guarantee, for example over-granular parameter rows of one equivalence class or near-identical scenarios, into fewer cases that keep every boundary.
- **Remove** a test that is redundant, obsolete, trivial, coupled to implementation details, already covered elsewhere or only checks framework or language guarantees.

Before consolidating or removing, name the surviving test that protects each meaningful scenario and assertion. Preserve coverage of security boundaries, provider safeguards, API contracts, error handling, accessibility, persistence and recorded regressions. Do not remove valuable tests to lower the count, shorten execution or satisfy a coverage target, and do not remove a test only because it is short, simple or one of many. Do not change production code to accommodate test cleanup, and do not skip tests, exclude files or lower thresholds to make checks pass.
