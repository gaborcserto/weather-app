# Engineering quality policy

## Mandatory requirements and discretion

Apply this policy during implementation and review of maintained production code, tests, tooling and configuration. Implementations must demonstrate correctness, security, readability, maintainability, simplicity, cohesion, clear responsibility ownership, appropriate modularity, low coupling, deliberate dependency direction, type safety, testability and consistency. Preserve project architecture, public contracts and trust boundaries. Apply SOLID, DRY, KISS and YAGNI with judgment; no principle requires speculative abstractions.

Organize directories and modules around their actual responsibilities and dependency boundaries. Keep related implementations and tests discoverable together, and separate independently owned behavior when doing so clarifies the architecture. Review directory structure as well as individual files when feature scope or responsibilities grow.

Prefer modern, supported native language and framework capabilities when sufficient. Implementation techniques remain contextual: extraction must improve ownership, cohesion, coupling, reuse, testability, control flow or maintainability. Keep related logic together when that is clearer and safer. Preferred practices may yield to a justified contextual choice; mandatory review and correction cannot be silently waived.

## Numerical targets and mandatory review

This document is the canonical owner of numerical engineering thresholds. They include preferred targets, mandatory contextual review thresholds and the automated limits below. Small implementations can still have structural defects below every threshold. Preferred targets are neither minimum nor maximum sizes.

| Metric                                 | Preferred target               | Mandatory contextual review             |
| -------------------------------------- | ------------------------------ | --------------------------------------- |
| Production file                        | 100–200 lines when cohesive    | More than 500 counted or physical lines |
| Test file                              | 200–300 lines when cohesive    | More than 500 counted or physical lines |
| Tooling file                           | Small, cohesive modules        | More than 500 counted or physical lines |
| Function, method, arrow or constructor | 10–30 counted lines when clear | More than 50 counted lines              |
| Cyclomatic complexity                  | 5 where straightforward        | Greater than 10                         |
| Control-flow nesting depth             | 2                              | Greater than 3                          |
| Parameters                             | 3                              | More than 4                             |
| Nested callbacks                       | 2                              | More than 3                             |

Physical lines include blank and comment-only lines. ESLint-compatible counted lines exclude blank and comment-only lines; inline-comment lines still count. Function spans include declarations and nested bodies, so a suite container includes its tests. Record both physical and counted measurements when materially relevant, naming the tool/options or method. A file exceeding the physical threshold requires review even when its counted total is lower. Preserve the preference for cohesive authored files generally below the physical threshold; comments and meaningful spacing must not be sacrificed to achieve it. A production file around 300 lines may prompt early responsibility reassessment, not another mandatory numerical threshold.

Use the installed ESLint rule semantics for complexity, depth, parameters and callbacks and identify relevant options. Boolean guards, switch cases and conditional expressions can increase complexity without implying poor design. Cognitive complexity remains qualitative unless a suitable measurement mechanism is separately approved.

Review framework metadata, declarative configuration, fixtures, DI constructors and suite containers in context. No blanket authored-test or tooling exemptions apply; inspect individual test implementations and setup as well as containers. Generated code and static datasets may be excluded from structural metrics while retaining applicable integrity, security and provenance obligations.

## Observable structural review

For relevant thresholds exceeded in changed or materially affected code, identify the construct and metric/value/method; examine responsibilities, dependencies and control flow; determine cohesion and maintainability; correct confirmed in-scope problems; justify retained constructs when keeping them is preferable; and verify resulting changes. Group overlapping findings under one traceable rationale. Use existing tools and available measurements proportionately; do not inventory the repository for every small edit. The configured automated limits supplement this review.

Review quality even below numerical thresholds. Complete changed-file review and affected caller/consumer inspection must address relevant structural, type, error, resource and test concerns. For substantial work, record material constructs, findings, decisions, corrections and retained exceptions; “code reviewed” alone is insufficient. A concise task note or completion record is sufficient; documentation cannot substitute for corrections.

Correct confirmed defects introduced or materially worsened by the task, including structural defects, within its authorized scope. Address directly relevant existing issues within scope; record unrelated pre-existing debt separately. Avoid-unrelated-refactoring guidance does not excuse newly introduced poor structure or authorize repository-wide cleanup. An unresolved introduced or materially worsened defect prevents completion; report an actual blocker or interruption honestly.

## Exceptions and prohibited compliance tactics

A contextual exception identifies, where applicable, the construct, metric/value/method, cohesive responsibility, why retention is clearer, safer or more maintainable, and verification evidence. It does not automatically require owner approval and does not authorize an automated suppression.

Do not split solely for thresholds, move complexity into poorly named helpers, add unnecessary forwarding layers, speculative abstractions, classes, services, interfaces or barrels, compress readable code, remove useful comments/spacing, weaken or delete meaningful tests, or move code into excluded directories to evade checks. Successful formatting, lint, types, tests and builds are necessary where applicable but do not independently establish maintainability.

Introducing or modifying automated suppressions, ignore patterns, quality rules or blocking thresholds requires explicit authorization. Do not generate suppression baselines, blanket test/tooling exemptions or automatic suppressions. Any future blocking exception must use the narrowest approved mechanism with a reason and reconsideration condition.

## Acceptance and future gates

Before completion, compare accepted requirements with implementation, contextual dispositions, corrections and actual verification evidence. Rerun affected checks after changes invalidate evidence; reuse valid unaffected evidence. Follow the engineering workflow for planning and progression and verification guidance for evidence scope/reporting. Do not claim completion while required work remains.

Oxlint blocks files above 500 counted lines and maintained test files above 1,000 counted lines, excluding blank and comment-only lines. It also blocks control-flow nesting deeper than 5. These limits apply to maintained JavaScript and TypeScript, including tooling, configuration and browser fixtures. The 500-line physical or counted contextual review threshold still applies to every test file. Function length, cyclomatic complexity, parameter count and nested callbacks remain contextual requirements. The automated ceilings are not design targets.

Type-aware ESLint enforces deprecated API use as an error on maintained TypeScript. Existing warning severities remain unchanged.

Focused Vitest tests are blocked in every application test scope; invalid Vitest expectations are blocked in frontend tests. Backend and shared-package valid-expect enforcement is deferred because the rule reports deliberately stored rejection assertions that are attached before timers advance and awaited later. Tests must still use valid assertions, correctly handle asynchronous expectations and complete their asynchronous work.
