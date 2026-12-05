---
name: readability
description: Apply source, test, and configuration readability and organization guidance when creating, modifying, or reviewing code.
---

# Readability

Apply this skill while implementing or reviewing maintained source, tests and tooling. Assess complete affected files and relevant integration points for naming, control flow, grouping, cohesion, duplication and responsibility boundaries. Review-only work does not authorize refactoring. Formatting, lint and spacing checks do not establish semantic readability.

Apply Clean Code, SOLID, DRY, KISS and YAGNI with judgment. Favor separation of concerns, high cohesion and low coupling, meaningful names and explicit control flow. Prefer straightforward, idiomatic JavaScript and TypeScript and native features when they improve clarity. Avoid unnecessary intermediate values, wrappers, duplication, speculative abstractions, excessive nesting and artificial brevity. Maintain consistent approaches across comparable implementations and consider maintainability, testability and extensibility.

Read and apply [source conventions](references/source-conventions.md) for grouping, declaration placement and modularity. Preserve behavior, evaluation order, side effects, directives, CSS cascade and meaningful whitespace. Correct confirmed in-scope issues in bounded groups. Apply the testing skill to test design and review.

Review every modified implementation and test file in full. Follow the [checker profile](references/typescript-checker.md) and the verification skill for automated checks and evidence. A clean checker result does not establish readability or design quality.
