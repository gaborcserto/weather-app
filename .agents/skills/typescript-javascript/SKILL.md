---
name: typescript-javascript
description: 'Design, implement, debug, or review TypeScript and JavaScript code, including type boundaries, async behavior, and module design. Use for language-level work; keep intentional JavaScript projects in JavaScript.'
---

# TypeScript and JavaScript

## Instructions

Use this skill for changes whose main concern is TypeScript or JavaScript language behavior, typing, module boundaries, or interoperation. Do not activate solely because a project contains incidental JavaScript. Do not migrate JavaScript to TypeScript unless requested or needed for the scoped change. This guidance is independently usable; React, Next.js, and NestJS work may also benefit from it, but no other skill needs to load.

### Boundaries and type safety

- Read the project's `package.json`, compiler configuration, lint rules, module format, supported runtime, and neighboring code before choosing syntax or commands. Preserve the established toolchain and public API unless the task calls for changing them.
- In TypeScript, let reliable inference express local types. Add explicit types at public APIs, module boundaries, complex callbacks, and places where inference obscures intent. Avoid `any` when `unknown`, generics, or a narrower union can express the boundary; contain unavoidable unsoundness and explain why.
- Treat TypeScript types as compile-time constraints, not runtime validation. Validate untrusted input at trust boundaries using existing project mechanisms; narrow the validated value before relying on it. Avoid redundant validation of values already guaranteed by a trusted boundary.
- In JavaScript, use the repository's existing JSDoc, editor checks, runtime validation, and test conventions where useful; do not impose a TypeScript migration.

### Async behavior and errors

- Use `async`/`await` where it makes sequencing and error flow clearer. Return or await promises deliberately; do not leave rejected work unobserved. Use concurrency only when operations are independent and the desired failure behavior is clear.
- Handle errors at the layer that can recover, add context, or translate them into the established contract. Preserve causes where supported. Do not swallow failures or replace meaningful errors with success-shaped defaults.
- Consider cancellation, cleanup, and resource lifetime when asynchronous work owns them. Respect the runtime and library versions in the project.

### Modules and maintainability

- Keep dependencies flowing through clear module boundaries. Prefer existing package exports and internal modules; do not create cycles or import private implementation details across package boundaries without a project reason.
- Follow the repository's module system (`import`/`export`, CommonJS, or mixed interop) and package boundary rules. Check how default, named, and type-only imports are emitted under the actual compiler configuration.
- Check runtime module resolution separately from TypeScript type resolution. Preserve ESM/CommonJS compatibility, package `exports` and conditional exports, declaration-file behavior, and public type contracts. In mixed JS/TS packages, verify both runtime consumers and type consumers; do not assume a successful type check proves runtime resolution. Maintain intentional JavaScript projects without forcing migration.
- Use modern syntax supported by the configured runtime and build targets. Refactor only as far as needed to make the requested change safe and understandable; preserve behavior and compatibility.

### Verification and completion

- Run the narrowest relevant type check, lint, and tests available in project scripts. For JavaScript, use the existing checks rather than inventing TypeScript-only commands. Inspect failures and the final diff; do not claim checks that were not run.
- Completion means the requested behavior is implemented within the existing language/toolchain conventions, boundary inputs and async failure paths are addressed as relevant, and actual verification results and remaining uncertainty are reported.

This skill does not prescribe a formatter, test framework, module system, package manager, or migration strategy. Follow project instructions and established conventions first.
