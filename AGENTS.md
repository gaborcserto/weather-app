# Agent instructions

## Project context

Build a bilingual (Hungarian and English) weather and news dashboard. The planned topology is an Angular frontend, a NestJS REST API Gateway, and independent NestJS Weather, Geocoding, Calendar, and News services communicating over private TCP. Use npm workspaces and Turborepo. Local development uses native Node.js processes; Docker is deferred to optional deployment work. Do not add a database, authentication, Redis, or a message broker without explicit approval. `.notes/` is the planning baseline; `.references/` is reference material, never a production runtime dependency. Do not modify reference datasets without explicit approval.

## Execution

Complete authorized work through its acceptance criteria. For complex tasks, define stages and dependencies, continue between them, and preserve a concise checkpoint in ignored `.notes/` when work may exceed one context or execution. On resumption, inspect Git status and reconcile the checkpoint with actual changes and verification evidence. Use `engineering-workflow` for continuity, recovery, resource ownership, and interruption reporting.

## Engineering

- Apply SOLID, DRY, KISS, and YAGNI. Prefer explicit, readable, cohesive code; avoid speculative abstractions, premature optimization, unrelated refactors, and arbitrary file-length limits.
- Respect app and package boundaries. Separate types, constants, and utilities when it improves cohesion. Avoid unnecessary dependencies and barrel files.
- Use strict TypeScript. Avoid unjustified `any`, unsafe assertions, and non-null assertions. Validate external data at runtime. Keep domain logic independent of presentation and transport where practical.
- Follow modern Angular and NestJS conventions, verifying framework guidance against installed versions. Prefer Angular Signals and RxJS where appropriate.

## Testing and verification

- Test behavior, not implementation details. Use meaningful assertion-aligned names and clear Arrange–Act–Assert sections. Keep tests deterministic and independent; mock external providers.
- Review duplicate fixtures, mock setup, calls, and assertions. Extract helpers only when they improve clarity. Ensure cleanup even on failure. Preserve coverage and never weaken assertions to pass. Treat excessive test complexity as a maintainability issue, not a line-count rule.
- Match verification to the changed scope. Use broader checks for shared contracts, infrastructure, security changes, and release gates. Track long commands to their actual result; investigate failures before retrying and distinguish code failures from environment failures. Confirm temporary resource cleanup and report skipped checks and reasons.
- Never claim a check passed unless it ran successfully. Do not run unrelated repository checks for isolated changes.
- Complete the requested task when implementation is possible. Diagnose recoverable command failures with installed help and official docs, correct the cause, and verify the result; continue independent work if optional resources are unavailable. Avoid blind retries or workarounds, and report genuine blockers with attempted corrections and evidence.

## Security and resilience

- Treat API responses and RSS content as untrusted. Prevent SSRF, unsafe redirects, XXE, XSS, and resource exhaustion. Validate input and configuration; review dependencies before adding them.
- Keep internal ports private. Use bounded timeouts, retries, caches, and concurrency. Use structured logs and correlation IDs; never commit secrets or expose sensitive data in logs. Prefer secure defaults.
- Keep services independently recoverable and preserve valid cached data on refresh failure. Avoid needless requests, coalesce duplicates where useful, cancel obsolete requests, bound caches, and avoid resource leaks. Do not fetch inactive optional modules; optimize based on measurement.

## Accessibility and localization

- Target WCAG 2.2 AA, keyboard access, visible focus, reduced motion, and responsive layouts.
- Support Hungarian and English. Avoid hardcoded user-facing strings; use locale-aware formatting and IANA time zones. Keep personal names and original news content unchanged.

## Documentation and decisions

- Keep docs aligned with implementation; distinguish proposals from implemented behavior and record significant architectural decisions.
- Preserve approved requirements and do not silently change scope. Provider validation and RSS licensing checks remain open integration gates until verified; do not claim completion.
- The canonical name-day reference is `.references/namedays.hu.json`. Do not regenerate or modify it in foundation work.

## Git and change management

- Inspect Git status before edits. Preserve unrelated work; do not revert or overwrite it. Avoid destructive Git operations. Do not commit or push unless explicitly requested. Keep changes focused.

## Hooks and CI

Husky and lint-staged run focused formatting, linting, typechecking, and affected backend tests before commits. GitHub Actions uses `npm ci --ignore-scripts` with the root lockfile and does not depend on `.notes/` or `.references/`. The current npm audit reports 10 moderate development-only findings through Jest (glob/minimatch); production dependencies have no findings. Do not apply forced dependency upgrades or approve blocked install scripts without justification.

## Skills

Use the project-local Angular skills for Angular scaffolding and implementation, Modern Web Guidance for relevant web platform work, and the applicable engineering skills in `.agents/skills/` for source readability, architecture, TypeScript, NestJS, tests, verification, security, and accessibility. For substantial source edits consult `readability`; apply `testing`, `verification`, `performance-review`, `ci-performance`, and `engineering-workflow` when their scope applies. Read the applicable skill instructions when using them; project requirements take precedence. See [skill sources and selection](docs/agent-skills.md) for provenance, additional engineering references, and usage limits. Do not duplicate skill procedures here.

### Selective Skill Activation

Treat skills as a task-specific knowledge catalog. Select the most specific applicable guidance for the current stage and read only relevant skills and supporting references. Reevaluate selection as work changes; do not reload unchanged guidance or perform unrelated audits because a skill exists. Keep selection proportional to scope and risk while preserving mandatory project requirements, correctness, security, accessibility, maintainability, and verification.
