---
name: verification
description: 'Select and run impact-appropriate checks, inspect changes, and report evidence before completion claims.'
---

# verification

## Instructions

Identify changed behavior and available project scripts; select checks based on actual impact. Establish the correct comparison base and inspect staged, unstaged, and untracked changes as applicable. Confirm the change-selection command found the intended files; detect empty or failed selection and determine why before treating it as a clean result. Never report empty selection as successful verification without confirming its cause. Inspect actual command output and final diff. Report exact commands, scope, results, and limitations; distinguish passed, failed, skipped, and unavailable checks. Never bypass a failing check or hook. Metadata validation is not behavioral validation. Completion: evidence and remaining uncertainty clearly reported.

Record the verified snapshot, including staged versus working-tree content and relevant configuration. A working-tree check does not certify a different index snapshot. Reuse earlier evidence only while its inputs and scope remain applicable; relevant changes invalidate it, and mandatory gates still apply. Report running or interrupted checks separately from completed results. For UI changes distinguish functional from visual evidence and inspect relevant rendered states where needed; see [browser evidence](references/browser-evidence.md). For CI selection and measurement see [CI methodology](references/ci-methodology.md).

Track long-running checks to actual exit status, classify failures, recover with bounded attempts and clean up owned resources. Use engineering-workflow for checkpoints and interrupted work.
