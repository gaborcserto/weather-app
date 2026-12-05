---
name: engineering-workflow
description: Execute, continue, and recover engineering tasks; apply Git, documentation, and change-management practices.
---

# Engineering workflow

Before editing, inspect Git status, the relevant diff, target files, existing patterns and applicable scripts. Preserve staged, unstaged and untracked work; never reset, restore, stash or overwrite it. Do not commit, push, release or publish without authorization.

Carry authorized work through implementation and verification, preserving the original requirements and acceptance criteria as work progresses. For substantial work identify dependencies and manageable, independently verifiable stages; continue autonomously between them and resolve routine choices without unnecessary approval requests. Planning, inspection or partial implementation alone is not completion; use the verification skill's completion criteria.

Work in small cohesive groups. For each group read the relevant files, identify the improvement, implement it, review resulting files in full and run proportionate verification. Record the completed group and exact next action in a lightweight checkpoint. Assess responsibility boundaries as implementation grows, following the readability skill.

Diagnose failed commands, retry only when justified with bounded attempts, and use appropriate available alternatives. Continue independent work while resolving blockers. Distinguish recoverable errors and unrelated working-tree changes from genuine blockers; preserve those changes without treating their presence alone as a reason to stop. Stop only when acceptance criteria are met, the user stops the work, a genuine external blocker requires input or authorization, or a hard execution limit prevents progress. An unfinished stage is not itself a blocker.

Keep inspection and planning proportional. For substantial or interruption-prone work, persist a lightweight checkpoint in the project's ignored `.notes/` when useful for recovery; trivial changes need no persistent report. Update it at meaningful stage boundaries and before expensive operations or foreseeable context changes when recovery would benefit. Record the objective, original requirements and acceptance criteria, constraints, completed work, affected files, valid verification evidence, remaining tasks, blockers, owned resources and next step. Use accurate statuses: completed, in progress, verification failed, partially completed, or blocked; identify the remaining work and obstacle where applicable. On resumption reconcile the latest checkpoint with Git status, the current diff and active resources; reuse still-valid work and evidence rather than repeating it unnecessarily. A checkpoint cannot override runtime limits or guarantee uninterrupted execution or automatic recovery.

Update documentation when implementation changes documented behavior, commands, decisions or project status; avoid churn for ordinary edits. Distinguish proposals from implemented behavior and record significant architectural decisions. Do not include secrets or machine-specific private paths.

On an unavoidable interruption, preserve work and report what is complete and verified, what remains, the concrete obstacle and next step. Track owned processes to completion and clean up owned resources; report only observed results.
