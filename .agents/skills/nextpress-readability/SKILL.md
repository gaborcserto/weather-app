---
name: nextpress-readability
description: Apply source, test, and configuration readability and organization guidance when creating, modifying, or reviewing code.
---

# Code readability

Read the authoritative [source conventions](references/source-conventions.md) before source edits, including logical grouping, braced control flow, named types and operation-specific asynchronous feedback. Preserve behavior and boundaries; review-only work does not authorize refactoring. Apply conventions during implementation and review all task-modified/new source before delivery.

Apply [structural organization](references/source-conventions.md#structural-organization) to new and substantially modified modules. Use the [Structural Convention Review](references/source-conventions.md#structural-convention-review) workflow only for explicit structural review, cleanup or alignment requests; it supports repository, workspace, feature and changed-file scope, and distinguishes review-only from review-and-fix.

Make the control flow and domain intent easier to understand without introducing abstraction for its own sake. First inspect nearby code and follow its established naming and organization.

- Prefer descriptive names, direct control flow, and small cohesive functions. Keep app-specific code in its owning workspace.
- Avoid generic wrappers, helper dumping grounds, speculative factories, duplicated types or validation, and comments that narrate obvious behavior.
- Review the complete affected file and directly related integration points. Correct confirmed low-risk naming, duplication, lifecycle, error, isolation, and organization defects within the authorized scope. Keep larger architectural or behavioral work separate.
- Extract helpers only for cohesive repeated behavior. Separate independent multiline object and class methods and make Arrange?Act?Assert stages visible where they clarify tests. Preserve strict TypeScript and existing error contracts.
- Keep configuration files logically grouped, readable, and aligned with existing shared configuration. Treat length and complexity as review signals, not hard limits.
