---
name: readability
description: Apply source, test, and configuration readability and organization guidance when creating, modifying, or reviewing code.
---

# Readability

Read [source conventions](references/source-conventions.md) for substantial source edits or structural reviews; apply their relevant guidance to the affected work. Follow nearby conventions and preserve behavior, boundaries, side effects, directives, CSS cascade, and meaningful whitespace. Review-only work does not authorize edits; ordinary feature work authorizes changes needed for that feature, not unrelated refactoring. Separate cosmetic formatting from structural changes and verify affected behavior.

Use descriptive names, explicit control flow, cohesive responsibilities, and focused helpers. Avoid speculative abstractions, generic wrappers, duplicated validation, and comments that narrate obvious behavior. Review affected files and directly related integration points; correct confirmed low-risk defects within scope and keep larger work separate. Treat file length and complexity as review signals, not hard limits. Keep configuration logically grouped and tests readable. Use the structural review in the reference only when a structural review or cleanup is requested. For large refactors inspect dependencies and boundaries first; use engineering-workflow for continuity.
