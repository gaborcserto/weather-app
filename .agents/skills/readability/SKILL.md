---
name: readability
description: 'Improve code clarity through names, logical grouping, and visual structure. Use for explicit readability review or requested formatting; do not activate for unrelated feature work.'
---

# readability

## Instructions

Review-only mode reports issues without edits. Edit mode requires an explicit request to improve readability or format. Preserve behavior and local conventions. Separate cosmetic formatting from structural refactoring; justify and test structural changes separately. Formatting-only edits must preserve side-effect import order, directives such as `use client`/`use server`, JSX text and whitespace semantics, hook ordering and component behavior, CSS cascade/specificity, and module boundaries. Group related logic and make control flow legible only within scope. Never treat formatting as authorization for unrelated refactoring. Completion: scope respected, behavior-preserving intent maintained, diff reviewed.

Organize source around coherent responsibilities and existing boundaries. During structural review trace callers, exports, initialization and side effects; preserve runtime behavior and verify the affected boundary.

For large or multi-file refactors, inspect dependencies and boundaries first, then change cohesive units with targeted verification; see engineering-workflow for continuity.
