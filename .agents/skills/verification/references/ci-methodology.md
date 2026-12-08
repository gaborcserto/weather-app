# CI methodology

## Select checks and identify verified content

Read the current workspace scripts, Turbo tasks, staged selectors and CI workflow when they determine scope. Account for tracked changes, untracked work and any relevant committed comparison base. Check what actually ran, including dependent consumers. An empty selection or a fail-fast command may leave required work unverified.

For a pure Weather normalization change, start with the focused owning tests and relevant lint/type checks. If an exported contract changes, include its affected service, Gateway and frontend consumers as applicable. Shared build or gate configuration can warrant wider checks. Match the claims to completed tasks rather than repeating the full suite after every increment.

In this repository, `npm run readability:staged` inspects exact staged TypeScript blobs. Other checks selected by `npm run check:staged` can read working-tree inputs even though their workspace selection starts from staged paths. Regular readability checks also read working-tree files. If an unstaged correction changes a staged file, report which bytes each check examined. Inspect intended and unrelated staged paths and missing implementation files before claiming commit readiness. Preserve the index and treat committing as separately authorized. See the [development commands](../../../../docs/development.md#verification).

## Evidence and freshness

Record the snapshot or comparison base, commands, actual files/workspaces, exit results, available test/task counts, material skips and warnings. Separate cache hits from fresh execution and local CI-equivalent commands from a hosted CI run. A shared-contract edit invalidates evidence for affected consumers. Documentation-only additions may leave prior application evidence applicable. Reuse sufficiently specific evidence for unchanged inputs and run fresh or forced checks when cached results cannot establish required behavior. Confirm cache scope with actual task output.

For example, report a completed unit run as “Owning Weather tests exited 0 on the working tree. The changed normalization cases passed. Gateway coverage relies on the earlier verified run with unchanged contract and transport inputs.” Use that last sentence only when those inputs and the affected behavior actually match. Report an interrupted or skipped check explicitly. “All checks green” omits the verified scope and can overstate completion.

## Compare CI performance

When the base is unavailable, choose a conservative scope that covers the affected work. Diagnose failed diff or selector commands before relying on their output. Preserve mandatory gates and explain skipped work. Compare performance under equivalent workloads, runner resources and configuration, with separate cold and warm cache samples and repeated measurements where practical. Report variance, critical-path duration and total runner cost. Preserve coverage while improving feedback speed.
