---
name: testing
description: 'Choose, write, or assess tests for software behavior and regressions. Activate when test strategy, test quality, or behavior changes are in scope.'
---

# testing

## Instructions

Select tests by risk and observable behavior. Use deterministic fixtures and assert meaningful outcomes and boundaries. For flaky tests, reproduce before editing and investigate nondeterminism, shared state, timing assumptions, and environmental dependencies. Prefer controlled promises/clocks and deterministic async synchronization over sleeps. Mock only external or nondeterministic collaborators. When consolidating tests, preserve behavior coverage and compare each removed assertion with replacement coverage. Do not use deletion quotas or update snapshots arbitrarily to silence failures. Add regression coverage for confirmed bugs. Do not chase arbitrary percentages or weaken tests to pass. TDD is optional when useful. Completion: relevant tests identified or added and limitations stated.

Shared expensive infrastructure does not imply shared mutable test state: isolate each run and its data. Register cleanup as each resource is acquired, including during partial setup. Record exact disposable resource identities and verify ownership before cleanup; preserve and report uncertain residue. See [disposable resources](references/disposable-resources.md).

Select targeted tests during implementation and broader regression checks at appropriate integration boundaries; preserve coverage and reuse valid results.
