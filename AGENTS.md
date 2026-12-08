# Agent instructions

## Project context

Build a bilingual Hungarian and English weather and news dashboard with an Angular frontend, NestJS REST API Gateway, and independent NestJS Weather, Geocoding, Calendar and News services over private TCP. Use npm workspaces and Turborepo; local development uses native Node.js processes. Docker is optional deployment work. Do not add a database, authentication, Redis or a message broker without explicit approval.

`docs/` contains maintained architecture documentation, accepted engineering decisions, technical documentation and operational guides. `.notes/` is the planning baseline and local location for investigation reports, audits, implementation plans, temporary findings, completion reports and optional checkpoints. `.references/` contains external reference materials and reference datasets, never production runtime dependencies. Both `.notes/` and `.references/` are Git-ignored and may be absent from a checkout. Do not modify reference datasets without approval; `.references/namedays.hu.json` is the canonical name-day reference and must not be regenerated in foundation work.

## Execution

Complete authorized work through its acceptance criteria without sacrificing engineering quality. Inspect Git status and preserve existing staged, unstaged and untracked work and Git index contents. Continue through correctable failures and independent work; stop only for completion, a user stop, a genuine external blocker or a hard execution limit. Use `engineering-workflow` for execution, proportionate structural planning before significant implementation, and continuation/recovery. Do not commit or push without explicit authorization.

## Engineering standards

- Apply the [provider independence architecture](docs/contracts-organization.md#provider-independence) to all current and future external integrations; reference it in integration plans and reviews and address documented provider leaks.

- Engineering quality is mandatory during implementation. Apply the [canonical engineering-quality policy](docs/engineering-quality.md) to relevant authored changes, including its structural review and exception requirements. Respect app and package boundaries; apply `readability` during implementation, not only explicit audits. Avoid unrelated refactors and unnecessary dependencies.
- Use strict TypeScript; avoid unjustified `any`, unsafe assertions and non-null assertions. Validate external data at runtime and keep domain logic independent of presentation and transport where practical. Follow installed Angular and NestJS versions; prefer Angular Signals and RxJS where appropriate.
- Apply `readability` to maintained source, tests, tooling and configuration, and `testing` to test design, changes and quality review. Review complete changed files in context and relevant callers/consumers; correct confirmed introduced or materially worsened defects and other in-scope issues. Run the project readability checker on affected applicable files and address findings, parse errors and operational failures. Successful automated checks do not independently establish engineering quality; follow `verification` for actual evidence and acceptance reporting.
- Match verification to impact; use broader checks for shared contracts, infrastructure, security changes and release gates. Never claim a check passed unless it ran successfully. Do not run unrelated repository checks for isolated changes.
- Treat API responses and RSS content as untrusted. Prevent SSRF, unsafe redirects, XXE, XSS and resource exhaustion. Validate input and configuration and review dependencies before adding them. Keep internal ports private, use secure defaults, bounded timeouts, retries, caches and concurrency, structured logs and correlation IDs; never commit secrets or expose sensitive data in logs.
- Keep services independently recoverable and preserve valid cached data on refresh failure. Avoid needless requests, coalesce duplicates where useful, cancel obsolete requests, bound caches and avoid leaks. Do not fetch inactive optional modules; optimize based on measurement.
- Target WCAG 2.2 AA, keyboard access, visible focus, reduced motion and responsive layouts. Support Hungarian and English with localized user-facing strings, locale-aware formatting and IANA time zones; keep personal names and original news content unchanged.
- Update documentation when behavior, commands, decisions or project status change; distinguish proposals from implemented behavior and record significant architectural decisions. Preserve approved requirements. Provider validation and RSS licensing remain open integration gates until verified.

## Skills and tooling

Root instructions establish project requirements and routing; the engineering-quality policy owns quality obligations, numerical review thresholds and exceptions. Engineering workflow owns progression, checkpoints and review timing; planning and architecture owns structural decisions; readability and language skills own implementation conventions; framework skills own framework practices; testing owns test design/lifecycle; verification owns evidence, scope and acceptance reporting. Automated gates enforce configured deterministic rules. Narrower conventions cannot silently weaken mandatory requirements. Follow higher-priority instructions and explicit user requirements; load only guidance applicable to the task, without recursive skill-loading chains.

Use project-local Angular skills for Angular scaffolding and implementation, Modern Web Guidance for relevant web platform work, and the most specific applicable engineering skills in `.agents/skills/`. Consult the [project skill registry](docs/agent-skills.md) to select applicable skills, including local skills absent from the runtime catalog. Load only relevant skills and supporting references.

Identify applicable skills before implementation. If a required skill is absent from the runtime catalog, read its local `SKILL.md` directly; read its applicable mandatory references before relevant changes. Do not silently skip required guidance. Reading instructions is not evidence that the work satisfies them.

Husky runs lint-staged with Oxlint and ESLint fixes before Oxfmt, checks exact staged TypeScript content for readability, then runs checks for affected workspaces selected from staged paths. See [verification commands](docs/development.md#verification). CI uses the root lockfile with `npm ci --ignore-scripts` and does not depend on `.notes/` or `.references/`. The current npm audit reports 10 moderate development-only findings through Jest (glob/minimatch); production dependencies have no findings. Do not apply forced dependency upgrades or approve blocked install scripts without justification.
