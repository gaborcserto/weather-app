# Readability checker profile

The project checker applies the [function-spacing convention](rules.md) to applicable JavaScript and TypeScript files. Run `node scripts/readability.mjs --verbose --files <paths...>` on affected applicable files, address findings and rerun after corrections. The default command inspects selected working-tree files. Parse and operational failures require correction or an explicit reported limitation.

`--write` fixes whitespace-only boundaries when safe, preserves newline style and checks syntax and tokens. It leaves comment-bearing and same-line boundaries for manual correction. Review any manual changes for behavior and comment attachment.

`npm run readability:staged` inspects exact staged TypeScript content without changing the index or working tree and fails if the index changes during inspection. Pre-commit runs it after lint-staged and before affected checks. The checker cannot determine logical grouping, naming, cohesion or design quality. Follow the verification skill for semantic review and evidence.
