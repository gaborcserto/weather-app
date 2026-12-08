---
name: typescript-javascript
description: 'Design, implement, debug, or review TypeScript and JavaScript code, including type boundaries, async behavior, and module design. Use for language-level work; keep intentional JavaScript projects in JavaScript.'
---

# TypeScript and JavaScript

## Instructions

Use this skill for implementation or review involving TypeScript or JavaScript language choices, typing, module boundaries or interoperation. Do not activate solely because a task contains incidental JavaScript. Do not migrate JavaScript to TypeScript unless requested or needed for the scoped change. This entrypoint does not transitively require other skills; project routing determines which source, framework and testing guidance also applies.

Apply these choices while implementing, not as a later cleanup. Consult the focused [implementation examples](references/implementation-examples.md) when choosing expressions, decomposition, boundary handling or asynchronous flow; the examples are alternatives with trade-offs, not universal rewrites.

### Expressions, names and control flow

- Name values and operations for their domain purpose or responsibility, using terminology consistent with contracts and tests. Avoid misleading generic helpers, syntax-restating names and unexplained abbreviations; verbosity alone adds no clarity.
- Return directly when an intermediate value adds nothing; retain named values for domain meaning, narrowing, reuse, debugging or a clearer decision. Prefer reliable inference locally and avoid repeated transformations or forwarding wrappers without a concrete benefit.
- Choose supported destructuring, optional chaining, nullish coalescing, object/array operations, `Map`/`Set` and iteration when they express the operation clearly. Preserve missing-versus-falsy values, mutation, sparse-array behavior, early exits and side-effect order. Use `find`/`some`/`every` for their actual questions, or a loop when clearer; do not chain passes merely to avoid loops or add a utility dependency for an adequate native operation.
- Use braces consistently with configured lint. Guard clauses and early returns can reduce nesting; keep necessary cleanup and error paths intact. Use branches for multi-step decisions, switches for useful fixed alternatives and lookup tables for genuine data mappings. Readable multiline ternaries, including nested ternaries, are acceptable. Do not mechanically replace branches with helpers, polymorphism or tables to reduce a score.

When reviewing verbose or repeated work, identify the concrete operation and compare a viable simpler form before retaining it. Check whether a direct expression or native predicate avoids a temporary value, collection allocation, repeated pass or wrapper. For immutable data, compare preparation at construction with per-call derivation and check caller-visible identity and mutation semantics. Evaluate Unicode units, missing values, errors and side effects alongside runtime support, compiler library declarations and active lint. Apply the simpler form when it improves clarity and preserves those requirements. When retaining the existing form, record the specific trade-off in the coordinated review.

### Boundaries and type safety

- Read the project's `package.json`, compiler configuration, lint rules, module format, supported runtime, and neighboring code before choosing syntax or commands. For unfamiliar APIs, check installed dependency versions, their API declarations and relevant version-matched official documentation. Prefer supported, non-deprecated public APIs; introducing a deprecated API requires a documented engineering justification. Preserve the established toolchain and public API unless the task calls for changing them.
- In TypeScript, let reliable inference express local types. Add explicit types at public APIs, module boundaries, complex callbacks, and places where inference obscures intent. Avoid `any` when `unknown`, generics, or a narrower union can express the boundary; contain unavoidable unsoundness and explain why.
- Treat TypeScript types as compile-time constraints, not runtime validation. Validate untrusted input at trust boundaries using existing project mechanisms; narrow the validated value before relying on it. Avoid redundant validation of values already guaranteed by a trusted boundary.
- Use discriminated unions to express meaningful states and narrow them before access. Preserve domain types and use generics only for an actual shared type relationship; do not introduce interfaces or generic frameworks without consumers or another concrete need. Avoid unjustified assertions and non-null assertions.
- In JavaScript, use the repository's existing JSDoc, editor checks, runtime validation, and test conventions where useful; do not impose a TypeScript migration.

### Async behavior and errors

- Use `async`/`await` where it makes sequencing and error flow clearer. Return or await promises deliberately; do not leave rejected work unobserved. Use concurrency only when operations are independent and the desired failure behavior is clear.
- Handle errors at the layer that can recover, add context, or translate them into the established contract. Preserve causes where supported. Do not swallow failures or replace meaningful errors with success-shaped defaults.
- Consider cancellation, cleanup, and resource lifetime when asynchronous work owns them. Respect the runtime and library versions in the project.
- Sequence dependent work with `await`; start independent work together only when its failure/cancellation semantics are suitable. Avoid promise constructors or async forwarding functions around an existing promise without added behavior. Keep `return await` when local catch/finally must observe completion; wrap callbacks only when bridging an actual callback API. Preserve timeouts, resource acquisition/cleanup and security-sensitive transport boundaries.

### Modules and maintainability

- Use established public entry points and local ownership conventions from source conventions; do not reach into another package's private implementation. Source conventions own declaration order and import-path organization; this skill owns runtime/type module behavior.
- Follow the repository's module system (`import`/`export`, CommonJS, or mixed interop) and package boundary rules. Check how default, named, and type-only imports are emitted under the actual compiler configuration.
- Check runtime module resolution separately from TypeScript type resolution. Preserve ESM/CommonJS compatibility, package `exports` and conditional exports, declaration-file behavior, and public type contracts. In mixed JS/TS packages, verify both runtime consumers and type consumers; do not assume a successful type check proves runtime resolution. Maintain intentional JavaScript projects without forcing migration.
- Use modern syntax supported by the configured runtime and build targets. Refactor only as far as needed to make the requested change safe and understandable; preserve behavior and compatibility.

### Verification and completion

- Run the narrowest relevant type check, lint, and tests available in project scripts. For JavaScript, use the existing checks rather than inventing TypeScript-only commands. Inspect failures and the final diff; do not claim checks that were not run.
- Successful typechecking, lint, builds and tests do not establish that an API is current or recommended. Investigate applicable deprecation diagnostics against declarations and official guidance; do not suppress them merely to pass verification.
- Completion means the requested behavior is implemented within the existing language/toolchain conventions, boundary inputs and async failure paths are addressed as relevant, and actual verification results and remaining uncertainty are reported.

This skill does not prescribe a formatter, test framework, module system, package manager, or migration strategy. Follow project instructions and established conventions first.
