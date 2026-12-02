---
name: verification
description: Select, run, and report proportionate verification, diagnose failures, and ensure cleanup.
---

# Change verification

Identify changed behavior, the correct comparison base, and staged, unstaged and untracked scope. Confirm change-selection commands found the intended files; investigate empty or failed selection before treating it as clean. Record the verified snapshot: working-tree checks do not certify a different index. Never bypass failing checks or hooks. Distinguish functional from visual evidence for UI changes; see [browser evidence](references/browser-evidence.md). For CI selection and measurement see [CI methodology](references/ci-methodology.md).

Review all modified/new task files against selected skills and check formatting stability. Passing formatter/lint checks is not architectural review. Report scope, actual checks, exceptions and skipped checks.

For small refactors, use focused lint, affected application typechecks and relevant existing tests; add tests only for changed behavior or a demonstrated regression. Avoid unrelated builds, audits and full suites. If changed-file detection includes unrelated work and broadens checks, run explicit targeted checks and report the scope exception.

Read root and owning workspace scripts before selecting commands. Do not claim a check passed unless it ran successfully; report skipped checks and concrete environmental reasons.

For instruction-only changes, validate agent metadata and affected references,
check task-owned formatting and diff integrity, and reuse valid application
verification when runtime inputs have not changed.

When a command fails, inspect its error, correct invalid arguments or configuration,
and retry with a suitable command or alternative tool. Continue independent work.
Use bounded, evidence-driven attempts rather than repeating a failing command blindly;
an isolated recoverable command error is not a blocker.

Before the final report, compare the original requirements and acceptance criteria
with the implementation, mandatory deliverables, verification evidence, and required
cleanup. Continue feasible outstanding work. A preliminary plan, incomplete assessment,
or NO-GO label does not substitute for completing the requested work. For a genuine
blocker, report the affected deliverable, concrete condition and evidence, recovery
attempts, why progress is prevented, and what is needed to continue. Preserve the
current state and complete independent work first; unfinished work alone is not a blocker.

Track long-running verification until it completes, fails, or reaches a justified
execution deadline. An active, responsive process is not a technical blocker; do
not issue a final verification report while a required test is progressing normally.
Retrieve the actual exit status, complete test summary, and relevant failure
diagnostics. After success, failure, or interruption, confirm cleanup of owned
disposable resources using the repository's ownership safeguards.

Treat every verification process, server, port, container, network, database,
connection, temporary artifact, and browser as an explicitly owned resource.
Register cleanup immediately after acquisition; on success, failure, cancellation,
or partial initialization, await bounded termination and cleanup, continue
independent cleanup after individual errors, and report actionable failures.
Never reuse or remove resources whose ownership is not verified. Shared setup must
be safe under concurrent/repeated initialization, recover after failed startup,
and detect unexpected process exit. Do not report a passing command until its
actual exit status and required cleanup are known.

Reproduce failures with the smallest relevant scope. Distinguish application
defects, incorrect assertions, fixture failures, test-order contamination, resource
contention, and infrastructure failures. Diagnose recurring timeouts before retrying
or changing limits. Preserve successful evidence and avoid repeating unaffected
verification. Report BLOCKED only for a concrete technical obstacle preventing safe
execution, after completing independent, unblocked work.

## Historical and coverage-only failures

Verify in the condition that exposed the failure when available. Compare focused execution with and without coverage when relevant; record runner, cache and timing conditions. Report observed mechanisms separately from inferred causes.
