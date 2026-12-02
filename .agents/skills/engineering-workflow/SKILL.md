---
name: engineering-workflow
description: Execute, continue, and recover engineering tasks; apply Git, documentation, and change-management practices.
---

# Engineering workflow

Before editing, inspect Git status, the relevant diff, target files, existing patterns and applicable scripts. Preserve staged, unstaged and untracked work; never reset, restore, stash or overwrite it. Do not commit, push, release or publish without authorization.

Carry authorized work through implementation and verification. For complex work identify dependencies and stages, then continue between them. Resolve routine choices independently. Diagnose correctable failures and use supported alternatives; continue independent work while resolving blockers. Stop only when acceptance criteria are met, the user stops the work, a genuine external blocker requires input or authorization, or a hard execution limit prevents progress. An unfinished stage is not itself a blocker.

Keep inspection and planning proportional. When a handoff, interruption or long task makes recovery valuable, keep a concise checkpoint in the project's ignored `.notes/`: record the objective, constraints, completed work and evidence, remaining work, relevant changes, owned resources and next step. On resumption reconcile it with Git status, the current diff and active resources; reuse valid evidence and continue. Do not promise automatic recovery where unavailable.

Update documentation when implementation changes documented behavior, commands, decisions or project status; avoid churn for ordinary edits. Distinguish proposals from implemented behavior and record significant architectural decisions. Do not include secrets or machine-specific private paths.

On an unavoidable interruption, preserve work and report what is complete and verified, what remains, the concrete obstacle and next step. Track owned processes to completion and clean up owned resources; report only observed results.
