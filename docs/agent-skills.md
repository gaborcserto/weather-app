# Agent skills

Project skills are installed under `.agents/skills/`. [AGENTS.md](../AGENTS.md) sets project requirements and skill routing and takes precedence over skill guidance; the [engineering-quality policy](engineering-quality.md) owns quality obligations and review thresholds. Load only the skills a task needs, and check version-sensitive advice against the installed tools.

## Skill registry

Use this registry to select skills, including local skills a runtime catalog does not list. Read the applicable `SKILL.md` and its required references.

| Skill                     | Entrypoint                                                       | Use for                                                                         | Responsibility                                                |
| ------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| accessibility             | [SKILL.md](../.agents/skills/accessibility/SKILL.md)             | UI changes, interaction review, or accessibility audits                         | WCAG 2.2 accessibility assessment and improvement.            |
| angular-developer         | [SKILL.md](../.agents/skills/angular-developer/SKILL.md)         | Angular implementation, configuration, or tests                                 | Angular design and implementation.                            |
| angular-new-app           | [SKILL.md](../.agents/skills/angular-new-app/SKILL.md)           | Creating a new Angular application                                              | Angular CLI scaffolding.                                      |
| ci-performance            | [SKILL.md](../.agents/skills/ci-performance/SKILL.md)            | CI runtime, caching, task selection, or verification efficiency                 | CI performance.                                               |
| engineering-workflow      | [SKILL.md](../.agents/skills/engineering-workflow/SKILL.md)      | Executing, continuing, or recovering engineering work                           | Task progression, Git, documentation, and change management.  |
| modern-web-guidance       | [SKILL.md](../.agents/skills/modern-web-guidance/SKILL.md)       | HTML, CSS, or client-side JavaScript tasks                                      | Current web platform guidance.                                |
| nestjs                    | [SKILL.md](../.agents/skills/nestjs/SKILL.md)                    | Work that depends on NestJS conventions                                         | NestJS design, implementation, and review.                    |
| performance-review        | [SKILL.md](../.agents/skills/performance-review/SKILL.md)        | Measured performance issues or proposed optimizations                           | Performance investigation and optimization assessment.        |
| planning-and-architecture | [SKILL.md](../.agents/skills/planning-and-architecture/SKILL.md) | Planning or architecture where requirements, dependencies, or boundaries matter | Planning and architectural evaluation.                        |
| readability               | [SKILL.md](../.agents/skills/readability/SKILL.md)               | Creating, modifying, or reviewing code, tests, or configuration                 | Source, test, and configuration readability and organization. |
| security-review           | [SKILL.md](../.agents/skills/security-review/SKILL.md)           | Security assessment of code, design, or trust boundaries                        | Application security risks.                                   |
| testing                   | [SKILL.md](../.agents/skills/testing/SKILL.md)                   | Test design, changes, review, or execution                                      | Behavioral tests and their lifecycle.                         |
| testing-strategy          | [SKILL.md](../.agents/skills/testing-strategy/SKILL.md)          | Features, bug fixes, refactoring, adding or reviewing tests, and code reviews   | Risk-based test selection, scope and removal.                 |
| typescript-javascript     | [SKILL.md](../.agents/skills/typescript-javascript/SKILL.md)     | TypeScript or JavaScript language-level work                                    | Types, async behavior, and module design.                     |
| verification              | [SKILL.md](../.agents/skills/verification/SKILL.md)              | Selecting, running, or reporting verification                                   | Verification evidence, review, and completion reporting.      |

## Usage notes

- **Angular.** `angular-developer` is the primary skill for the frontend; use it with the [framework implementation guide](framework-implementation.md#angular) for project boundaries. Use `angular-new-app` only when a new application is requested.
- **Web platform.** For HTML, CSS and client-side JavaScript, run `modern-web-guidance` first as its skill directs. Its search uses `npx` and needs network access. Angular-specific decisions stay with `angular-developer`.
- **Tests.** Apply `testing-strategy` to decide whether and what to test when implementing features, fixing bugs, refactoring, reviewing code or changing tests. Apply `testing` and `readability` whenever tests are created, changed or reviewed.
- **Language and framework.** Select `typescript-javascript`, `nestjs` and the Angular skills by the actual scope of the work, not by file type alone.

## Sources

`angular-developer`, `angular-new-app` and `modern-web-guidance` are installed from [Angular Skills](https://github.com/angular/skills) and [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) at the revisions pinned in `skills-lock.json`. The other skills are maintained in this repository.

## Validation

`npm run agents:validate` checks `AGENTS.md`, each skill directory's `SKILL.md` frontmatter (`name` matching the directory and a non-empty `description`), this registry (one row per installed skill with its canonical entrypoint), and that local Markdown links in these files and in project-owned skill references point to existing files. It does not check anchors, external links or upstream skill content.
