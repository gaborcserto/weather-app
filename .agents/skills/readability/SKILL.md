---
name: readability
description: Apply source, test, and configuration readability and organization guidance when creating, modifying, or reviewing code.
---

# Readability

Apply this skill during implementation of maintained source, test and tooling changes, not just as cleanup. Apply the verification skill?s scoped semantic review to complete affected files and directly related integration points, assessing logical whitespace, imports, braced control flow, names, constants, responsibility boundaries, repeated expressions and justified decomposition. Formatting, lint and spacing checks do not establish semantic readability. Distinguish confirmed violations of applicable requirements from context-dependent preferences.

During implementation group related declarations and separate distinct initialization, operations, control flow and returns where it clarifies the stages. Name values when literals obscure their meaning; use feature-local types, constants and configuration when they have a distinct responsibility. Prefer descriptive names and direct expressions; avoid unnecessary assertions, duplication, complex inline expressions, speculative abstractions and generic wrappers. Treat length and complexity as review signals, not hard limits. Follow nearby conventions and preserve behavior, boundaries, side effects, directives, CSS cascade and meaningful whitespace. Review-only work does not authorize refactoring. During implementation, correct confirmed readability violations throughout every created or modified source and test file, including pre-existing code; keep unrelated files out of scope and perform nontrivial corrections in bounded steps.

Read and apply [source conventions](references/source-conventions.md) when implementing meaningful source changes. Existing poor patterns do not override these conventions. Use the structural review in that reference only when requested; review test design with the testing skill when applicable.
