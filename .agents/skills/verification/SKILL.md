---
name: verification
description: Select, run, and report proportionate verification, diagnose failures, and ensure cleanup.
---

# Change verification

Select checks based on changed behavior and risk, using the owning workspace scripts. Prefer focused lint, typechecks and tests; broaden for shared contracts, infrastructure, security, integration or explicit gates. Confirm file selections and distinguish working-tree evidence from the staged snapshot. For instruction-only changes validate metadata, affected references, formatting and diff integrity.

Track commands to their actual exit status. Diagnose failures and correct their cause; distinguish implementation, environment and test failures. Do not bypass checks or weaken assertions. Reuse successful evidence while its inputs remain valid; repeat checks invalidated by changes. Track and clean up resources owned by verification, including on failure.

Report checks actually run and their outcomes, skipped checks and reasons, and remaining uncertainty. Formatting and lint do not replace the readability review. For rendered changes distinguish visual from functional evidence; see [browser evidence](references/browser-evidence.md). For CI selection and measurement see [CI methodology](references/ci-methodology.md). For a historical or coverage-only failure, reproduce the exposing conditions where available and distinguish observed causes from inference.
