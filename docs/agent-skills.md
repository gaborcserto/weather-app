# Agent skills and references

Project requirements and `AGENTS.md` take precedence over generic guidance. Installed skills are under `.agents/skills/`; official upstream installations are recorded in `skills-lock.json`; manually adapted engineering sources and revisions are recorded below. Agents should load the relevant skill for the task and check version-sensitive advice against installed tools.

## Installed skills

- `angular-new-app`: Angular CLI application scaffolding. `angular-developer`: Angular implementation, configuration, and tests. Source: [Angular Skills](https://github.com/angular/skills), revision `cc8825d628a800d87cab7d7c7971f9d7f5d5c259`.
- `modern-web-guidance`: web platform guidance for HTML, CSS, client-side JavaScript, accessibility, compatibility, security, and performance. It complements Angular guidance. Source: [Google Chrome Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance), revision `9eb7c2884b645e85d6da1731fcaa96f5146f01a6`. Installed with the [documented project-local skills mechanism](https://developer.chrome.com/docs/modern-web-guidance). Its search workflow uses an `npx` CLI and may require network access; check the skill's version guidance before use.

## Integrated engineering skills

The repository includes ReCode Skills planning-and-architecture, typescript-javascript, nestjs, security-review and accessibility skills, and consolidated readability, testing and verification skills incorporating guidance from revision `e8614844caa9fc13126d93e4e8531049a0fff4e2` of [ReCode Skills](https://github.com/gaborcserto/recode-skills) and revisions `a055f52832cb20a42046773253fb12575e4a6de5` and `0e9f1667180c81903a4a9b1885dc195f6c830bda` of [NextPress](https://github.com/gaborcserto/nextpress). Project-specific commands and framework assumptions were removed. The owner authorized reuse of authored guidance. Project instructions take precedence.

The adapted `ci-performance`, `performance-review`, and `engineering-workflow` skills draw on NextPress CI performance, AGENTS.md and execution workflow (revision `0e9f1667180c81903a4a9b1885dc195f6c830bda`), plus ReCode engineering and change policies. React, Next.js, Prisma and CMS specific skills and examples were excluded; Angular and Modern Web Guidance cover the corresponding frontend platform. Source authorship reuse was authorized by the project owner; third-party Angular and Chrome skills retain their upstream license information.

The project extends `engineering-workflow` with an execution, continuity, and recovery standard. Planning, readability, testing, verification, and CI performance skills retain their focused responsibilities and refer to that workflow where appropriate. Repository-specific checkpoint placement is defined in AGENTS.md.
