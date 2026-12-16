# Agent-assisted engineering

## How the guidance is organized

[AGENTS.md](../AGENTS.md) sets repository-wide expectations and points to more specific guidance. The [skill registry](agent-skills.md) helps developers choose that guidance. Each skill covers one area of work, such as testing or accessibility. Scripts run repeatable checks.

## Checks that run automatically

Before a commit, Git runs checks on the proposed changes. These include formatting, a readability check for staged TypeScript, and checks for affected workspaces. `npm run agents:validate` checks the agent guidance and its links. CI runs the full quality gate: formatting, lint, type checking, tests, builds, agent validation, and tooling tests.

## Decisions for people

People choose which changes to stage, commit, and push. People review dependency changes and decide whether to approve them. A developer or reviewer also makes the final review of agent-generated changes.

## From task to verified change

Start with the task and inspect the relevant code and guidance. Make the change and add tests or documentation when needed. Run `npm run check:changed -- --dry-run` to see the planned checks, then run `npm run check:changed`. Run `npm run check:all` for the full local quality gate. Review the diff and check results before staging. The [development guide](development.md#verification) explains these commands.
