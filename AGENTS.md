# Agent instructions

## Project context

Build a bilingual Hungarian and English weather and news dashboard with an Angular frontend, NestJS REST API Gateway, and independent NestJS Weather, Geocoding, Calendar and News services over private TCP. Use npm workspaces and Turborepo; local development uses native Node.js processes. Docker is optional deployment work. Do not add a database, authentication, Redis or a message broker without explicit approval.

`docs/` contains maintained architecture documentation, accepted engineering decisions, technical documentation and operational guides. `.notes/` is the planning baseline and local location for investigation reports, audits, implementation plans, temporary findings, completion reports and optional checkpoints. `.references/` contains external reference materials and reference datasets, never production runtime dependencies. Both `.notes/` and `.references/` are Git-ignored and may be absent from a checkout. Do not modify reference datasets without approval; `.references/namedays.hu.json` is the canonical name-day reference and must not be regenerated in foundation work.

## Execution

Complete authorized work through its acceptance criteria. Inspect Git status and preserve unrelated changes. Continue through correctable failures and independent work; stop only for completion, a user stop, a genuine external blocker or a hard execution limit. Use `engineering-workflow` for continuation and recovery when relevant. Do not commit or push without explicit authorization.

## Engineering standards

- Apply the [provider independence architecture](docs/contracts-organization.md#provider-independence) to all current and future external integrations; reference it in integration plans and reviews and address documented provider leaks.

- Apply SOLID, DRY, KISS and YAGNI. Keep code explicit, cohesive and readable; avoid speculative abstractions, arbitrary file-length limits, unrelated refactors, unnecessary dependencies and barrel files. Respect app and package boundaries.
- Use strict TypeScript; avoid unjustified `any`, unsafe assertions and non-null assertions. Validate external data at runtime and keep domain logic independent of presentation and transport where practical. Follow installed Angular and NestJS versions; prefer Angular Signals and RxJS where appropriate.
- Apply the `readability` skill to maintained source, tests and tooling. For every created or modified source and test file, review the entire file, including pre-existing code, and correct all confirmed readability violations. Run `node scripts/readability.mjs --verbose --files <paths...>` on every affected applicable file and rerun after corrections; document justified false positives. The checker is advisory at the tooling level, but review, checker execution and confirmed corrections are mandatory agent responsibilities. Perform semantic review even with zero findings, verify behavior and meaningful test coverage remain intact, and report reviewed files, findings, corrections and verification results. Apply `testing` to test design and changes.
- Match verification to impact; use broader checks for shared contracts, infrastructure, security changes and release gates. Never claim a check passed unless it ran successfully. Do not run unrelated repository checks for isolated changes.
- Treat API responses and RSS content as untrusted. Prevent SSRF, unsafe redirects, XXE, XSS and resource exhaustion. Validate input and configuration and review dependencies before adding them. Keep internal ports private, use secure defaults, bounded timeouts, retries, caches and concurrency, structured logs and correlation IDs; never commit secrets or expose sensitive data in logs.
- Keep services independently recoverable and preserve valid cached data on refresh failure. Avoid needless requests, coalesce duplicates where useful, cancel obsolete requests, bound caches and avoid leaks. Do not fetch inactive optional modules; optimize based on measurement.
- Target WCAG 2.2 AA, keyboard access, visible focus, reduced motion and responsive layouts. Support Hungarian and English with localized user-facing strings, locale-aware formatting and IANA time zones; keep personal names and original news content unchanged.
- Update documentation when behavior, commands, decisions or project status change; distinguish proposals from implemented behavior and record significant architectural decisions. Preserve approved requirements. Provider validation and RSS licensing remain open integration gates until verified.

## Skills and tooling

Root instructions define project constraints, precedence and skill routing. Engineering workflow owns progression and recovery; readability owns source quality; testing owns behavioral and test lifecycle criteria; verification coordinates review, evidence and completion. References provide detailed conventions and procedures. Follow higher-priority instructions and explicit user requirements when guidance conflicts.

Use project-local Angular skills for Angular scaffolding and implementation, Modern Web Guidance for relevant web platform work, and the most specific applicable engineering skills in `.agents/skills/`. Consult the [project skill registry](docs/agent-skills.md) to select applicable skills, including local skills absent from the runtime catalog. Load only relevant skills and supporting references.

Identify applicable skills before implementation. If a required skill is absent from the runtime catalog, read its local `SKILL.md` directly; read its applicable mandatory references before relevant changes. Do not silently skip required guidance. Reading instructions is not evidence that the work satisfies them.

Husky and lint-staged run focused formatting, linting, typechecking and affected backend tests before commits. CI uses the root lockfile with `npm ci --ignore-scripts` and does not depend on `.notes/` or `.references/`. The current npm audit reports 10 moderate development-only findings through Jest (glob/minimatch); production dependencies have no findings. Do not apply forced dependency upgrades or approve blocked install scripts without justification.
