---
name: engineering-workflow
description: Execute, continue, and recover engineering tasks; apply Git, documentation, and change-management practices.
---

# Engineering workflow

Before implementing, check Git status and inspect the relevant diff so existing user work is preserved. Inspect target files and search for existing implementations. Verify paths, package scripts, configuration, and runtime assumptions; do not invent APIs, fields, variables, dependencies, or abstractions. Follow an existing good pattern when it fits; fix an unsafe or obsolete pattern rather than copying it.

Existing staged or unstaged changes are expected context. Build on them incrementally; never reset, restore, stash, or overwrite existing work. Do not commit, push, release, or publish without explicit authorization. Review the actual scope and run proportionate checks, including whitespace checks when relevant. Report only checks actually run.

Keep tracked documentation aligned with verified behavior: update feature status after implementation is completed and tested, roadmap phases when completed or reprioritized, and development or deployment guidance when commands or configuration change. Record significant architectural decisions. Keep documentation proportionate; trivial edits do not require documentation churn. Distinguish implemented behavior from proposals. Never include credentials or machine-specific private paths in tracked documentation.

## Autonomous execution and continuity

Accept the task at its requested level. For complex work, identify acceptance criteria, dependencies and logical stages; execute stages in order or in parallel when safe. Continue without repeated confirmation. Clarify only decisions that materially affect correctness, security, architecture or scope. Keep work focused and do not treat inspection or a plan as completion.

For work unlikely to fit one execution context, maintain a concise durable checkpoint at the location specified by the project. Record original requirements and acceptance criteria, current stage, completed and verified work, remaining work, modified files, decisions, actual results, blockers, risks and the next concrete step. Include the baseline revision and ownership of active processes and temporary resources when relevant. Update after meaningful stages and before a known execution or context limit when practical. Keep checkpoints free of secrets; simple tasks need no persistent checkpoint. A checkpoint is not a completed deliverable.

After interruption or compaction, preserve the original requirements and decisions. Inspect current status, changes and relevant active resources, reconcile the checkpoint with the actual repository and verification evidence, and resume the next unfinished step. Preserve other work. Reuse earlier successful results while their inputs remain valid; repeat only checks invalidated by subsequent changes or required gates. Promise automatic recovery only when the environment supports it.

## Efficient execution and recovery

Inspect relevant files, dependencies and existing behavior before changing them. For large or multi-file refactors, identify responsibilities, boundaries and coupling, then change one logical unit at a time unless a coordinated change is justified. Preserve public contracts, behavior, security and coverage. Extract components, services, utilities, types or constants only when justified; length and complexity are review signals rather than hard limits. Verify meaningful stages with targeted checks, then broader integration checks when related stages are complete.

Keep inspection and plans proportional to the task. Avoid rereading unchanged material, unnecessary rewrites, repeated summaries, installations or expensive checks. Reuse verified evidence and select affected workspaces and tests where appropriate. Never trade correctness, security or required coverage for speed.

Classify failures as tool, environment, dependency, test, implementation, permission or usage-limit failures. Investigate actual causes; make bounded, evidence-based corrections and use supported alternatives where suitable. Continue independent work. Do not bypass security, permissions, repository safeguards or required checks, and never weaken assertions or suppress failures to obtain a pass.

Track owned processes to their actual exit status and diagnostics; distinguish execution timeouts from failed checks. Avoid duplicate processes and clean up owned temporary files, processes, ports and other resources. Report only observed results. Stop only when acceptance criteria are met, a genuine blocker requires input or authorization, or a hard execution limit prevents progress. On interruption, preserve the state where possible and report completed and verified work, unfinished work, the exact blocker and next step. Never claim completion or update a roadmap to complete while required work remains.
