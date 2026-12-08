# Source conventions

Apply these conventions while writing code. They own source organization and presentation; language semantics belong to TypeScript/JavaScript guidance, framework details to their skills, and test design to testing. Use the existing engineering review to assess the result rather than starting a separate readability pass.

## Structural organization

Prefer a feature or component directory when multiple related implementation, test, style or support files belong together. Keep a simple standalone file when that is clearer. Apply the following decisions by responsibility:

- Extract substantial, reusable or independently meaningful types into a named type module; keep small private types inline and reuse existing shared contracts instead of duplicating them.
- Put meaningful static configuration, mappings and reusable constants in the narrowest owning constants module. Trivial literals do not need a constants file.
- Extract cohesive pure transformations into focused utility modules when they are independently meaningful or testable. Keep small local helpers inline; do not collect unrelated helpers in generic utility directories or barrels.
- Extract stateful behavior, effects and subscriptions only when that clarifies responsibilities; preserve execution order, cleanup and dependencies. Keep private components and services with their owning feature. Promote code to shared ownership only when actual consumers justify it.
- Colocate specific tests and styles where that fits ownership. Preserve feature-level integration tests and shared styles at their proper level.
- Use explicit public entry points where they define an actual consumed interface. Avoid unnecessary barrels, wildcard exports, cycles and re-export chains.

Choose the narrowest feature or module that owns shared implementation. Preserve Angular, gateway, service and package boundaries. Avoid cross-feature leakage, generic dumping grounds, premature sharing, duplicated implementations, mechanical directory creation and unnecessary migrations. When substantially modifying existing code, assess directly related structure without turning ordinary feature work into unrelated restructuring.

Apply the [canonical engineering-quality policy](../../../../docs/engineering-quality.md) for numerical review, exceptions and anti-fragmentation requirements. Assess responsibility boundaries during implementation, before size becomes a concern.

## Declaration order

Use this default order in maintained TypeScript and JavaScript files, including tests, fixtures, tooling and configuration:

1. Imports.
2. Types and interfaces.
3. Constants, configuration and module state.
4. Error declarations.
5. Supporting functions.
6. Primary implementation.

Place supporting functions before the implementation they support. Group helpers by responsibility and put lower-level operations before their callers when that makes the flow easier to follow. When deviating from the default, identify the dependency, initialization, framework, architectural or readability reason in the review. Function hoisting alone does not justify placing helpers after their callers. Preserve import side effects, decorator evaluation, public exports and dependency direction.

Within classes, keep fields and initialization, the constructor, public operations and internal operations easy to locate. Static fields, instance fields and decorators can depend on evaluation order. Keep related methods together and order public, protected and private members according to the class's responsibilities and framework conventions. Separate independent methods and function-valued declarations with a blank line. Keep overload signatures with their implementations, and keep decorators and leading comments attached to their members.

## Logical grouping

Use a blank line at each boundary between independent statements or phases.

- Separate a return from preceding independent declarations, operations or completed control flow. Omit leading padding when the return is the first or only statement in its block. If the preceding declaration merely forwards a value, evaluate a direct return.
- Separate a complete `if`, `switch`, `for`, `for...of`, `for...in`, `while`, `do...while` or `try/catch/finally` from independent sibling statements before and after it. Keep connected branches and clauses together. A sequence of guards for the same prerequisite can stay together.
- Separate distinct validation, decision, transformation, mutation and result phases. Group related declarations by purpose. A later phase can consume the previous result and still deserve its own group. Keep related operations adjacent and retain each comment with the statement it explains.

```ts
function requireEnabledSource(id: string) {
  const source = sources.get(id);

  if (!source?.enabled) {
    throw new Error('Unavailable news source');
  }

  return source;
}
```

The lookup, availability decision and returned value are separate steps. When a function only returns a lookup result, use `return sources.get(id)` directly. A multiline expression or an `await` alone does not establish a new phase.

Apply these boundaries to test and configuration code too. The [test conventions](../../testing/references/test-conventions.md) cover scenario phases. The [language examples](../../typescript-javascript/references/implementation-examples.md) cover expression choices. Oxfmt owns formatting and import sorting. The [checker rule](rules.md) covers consecutive body-bearing top-level function declarations. The coordinated engineering review checks the remaining boundaries.

Reuse an existing operation when its contract fits instead of duplicating its cache and fetch logic. Extract a helper when it names a meaningful operation or removes real duplication; avoid wrappers that merely rename a single call:

```ts
// Before: duplicates the existing getItem cache and fetch behavior.
const cached = cache.get(id);
const item = cached === undefined ? await fetchItem(id) : cached;

if (cached === undefined && item !== null) {
  cache.set(id, item);
}

// After: reuse the existing contract directly, without a pass-through helper.
const item = await getItem(id, fetchItem, cache);
```

For example, name the configured lifetime and separate cache lookup, provider work and cache update:

```ts
const cachedForecast = cache.get(locationKey);

if (cachedForecast.status === 'fresh') {
  return cachedForecast.value;
}

const forecast = await provider.fetchForecast(coordinates);
cache.set(locationKey, forecast, forecastTtlMs);

return forecast;
```

## Imports and public entry points

Use relative imports within a feature where they clarify ownership. Across boundaries, use the owning module's explicit public entry point when one exists. Do not add a barrel solely to shorten paths. Avoid importing through a module's own public index, which can create a cycle. Preserve type-only imports and side-effect ordering; do not assume an alias proves a boundary is safe.

## Review scope

The workflow's normal contextual review covers these conventions for changed files and affected boundaries. An explicitly requested wider structural audit may additionally inspect existing feature organization and duplication within its authorized scope. That dedicated audit is not a prerequisite for implementing a routine change.
