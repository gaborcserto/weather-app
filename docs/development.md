# Development notes

The gateway provides liveness at `GET /api/health` and readiness at `GET /api/ready`. The connectivity routes `GET /api/v1/{weather,geocoding,calendar,news}/ping` return a service name. They do not provide domain data. Internal TCP transport requires private networking outside local development.

## Verification

Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run agents:validate`, and `npm run tooling:test` for the full local quality gate. CI runs these commands for the full workspace on pull requests, pushes to main or master, and manual dispatch. The root lockfile and npm 12.2.2 provide a reproducible installation; CI uses `npm ci --ignore-scripts`. Husky runs lint-staged and affected workspace checks after `npm install`. Before the initial commit, lint-staged cannot create its usual backup; review staged changes and keep a separate backup of partially staged files.

CI audits production dependencies with `npm audit --omit=dev`; the scheduled and manually dispatched dependency audit uses `npm audit` and fails for findings in development dependencies too. Both commands show affected paths and advisories. The current lockfile reports 10 moderate development-only findings through `jest` � `@jest/core` � `@jest/reporters`/`jest-config`/`jest-runtime` � `glob` � `minimatch`; the production audit reports none. Assess upstream fixes and upgrade deliberately; do not use forced audit fixes. Dependabot checks the root npm lockfile weekly and GitHub Actions monthly. Review security updates independently of grouped version updates.

CodeQL analyzes JavaScript and TypeScript on pull requests, branch pushes and weekly. Enable Actions, Dependabot and code scanning in repository settings, ensure the repository is eligible for CodeQL (including any required GitHub security entitlement), and verify the first hosted runs and security-event upload. Avoid enabling a second default CodeQL setup alongside this workflow. Hosted CI, CodeQL and Dependabot execution remains unverified until the repository is pushed and the required GitHub settings are available.

When a check fails, inspect the failing job and command output, reproduce its scope locally, and distinguish installation, environment and test failures. Do not retry tests merely to conceal instability. Turbo caches task results locally within a run; CI caches npm downloads but does not restore executable Turbo outputs across runs. Changes to shared packages propagate through the workspace graph; CI always verifies all workspaces. Angular internal cache is not a Turbo build output.

Future integration work should introduce service and REST contract tests, TCP interaction tests, browser and accessibility checks only when the corresponding behavior exists. Use isolated mutable fixtures, observable readiness, bounded timeouts and owned cleanup. If future behavior requires disposable databases, brokers or container environments, add them with the relevant feature and collect bounded, sanitized failure diagnostics. Provider validation and RSS licensing remain open integration gates.

## Phase 2 accessibility acceptance and Phase 12 gate

Phase 2 requires semantic controls and landmarks, localized accessible names, basic keyboard operation and visible focus, responsive layouts, reduced-motion support, sampled contrast checks, and automated accessibility checks on representative states. These checks do not establish full WCAG 2.2 AA conformance. Comprehensive screen-reader testing and a full WCAG 2.2 AA conformance audit are deferred to Phase 12. Accessibility remains a requirement for each subsequent implementation phase; do not defer newly introduced accessibility defects or ordinary feature-level verification to Phase 12.
