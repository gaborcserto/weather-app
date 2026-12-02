---
name: readability
description: Apply source, test, and configuration readability and organization guidance when creating, modifying, or reviewing code.
---

# Readability

Apply this skill to maintained source, test and tooling changes. Review complete affected files and directly related integration points, including logical whitespace, imports, braced control flow, names, constants, responsibility boundaries, repeated expressions and justified decomposition. Formatting, lint and spacing checks do not replace this review.

During implementation group related declarations and separate distinct initialization, operations, control flow and returns where it clarifies the stages. Name values when literals obscure their meaning; use feature-local types, constants and configuration when they have a distinct responsibility. Prefer descriptive names and direct expressions; avoid unnecessary assertions, duplication, complex inline expressions, speculative abstractions and generic wrappers. Treat length and complexity as review signals, not hard limits. Follow nearby conventions and preserve behavior, boundaries, side effects, directives, CSS cascade and meaningful whitespace. Keep ordinary changes scoped; correct confirmed low-risk defects within scope and leave larger work separate.

Read and apply [source conventions](references/source-conventions.md) when implementing meaningful source changes. Existing poor patterns do not override these conventions. Use the structural review in that reference only when requested; review test design with the testing skill when applicable.
