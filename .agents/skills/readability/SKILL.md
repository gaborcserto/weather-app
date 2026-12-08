---
name: readability
description: Apply source, test, and configuration readability and organization guidance when creating, modifying, or reviewing code.
---

# Readability

Apply the [source conventions](references/source-conventions.md) while writing or reviewing maintained production code, tests, tooling and configuration. This entrypoint routes source organization, declaration order and logical grouping; readability is part of implementation, not a separate cleanup cycle.

The canonical policy owns engineering obligations; workflow and verification own the coordinated review and evidence. Language, framework and testing skills own their respective implementation details; links do not require recursive loading. Use the [checker profile](references/typescript-checker.md) for affected-file commands and its limited scope.

Respect the requested edit scope: review-only work reports findings without refactoring. Formatting-only work must preserve behavior, evaluation order, imports/side effects, directives, comments, template text and CSS cascade. Applying conventions during implementation does not authorize unrelated cleanup.
