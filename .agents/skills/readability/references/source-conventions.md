# Source readability conventions

## Structural organization

Prefer a feature or component directory when multiple related implementation, test, style or support files belong together. Keep a simple standalone file when that is clearer. Apply the following decisions by responsibility:

- Extract substantial, reusable or independently meaningful types into a named type module; keep small private types inline and reuse existing shared contracts instead of duplicating them.
- Put meaningful static configuration, mappings and reusable constants in the narrowest owning constants module. Trivial literals do not need a constants file.
- Extract cohesive pure transformations into focused utility modules when they are independently meaningful or testable. Keep small local helpers inline; do not collect unrelated helpers in generic utility directories or barrels.
- Extract stateful behavior, effects and subscriptions only when that clarifies responsibilities; preserve execution order, cleanup and dependencies. Keep private components and services with their owning feature. Promote code to shared ownership only when actual consumers justify it.
- Colocate specific tests and styles where that fits ownership. Preserve feature-level integration tests and shared styles at their proper level.
- Use explicit public entry points where they define an actual consumed interface. Avoid unnecessary barrels, wildcard exports, cycles and re-export chains.

Choose the narrowest feature or module that owns shared implementation. Preserve Angular, gateway, service and package boundaries. Avoid cross-feature leakage, generic dumping grounds, premature sharing, duplicated implementations, mechanical directory creation, arbitrary file-length targets and unnecessary migrations. When substantially modifying existing code, assess directly related structure without turning ordinary feature work into unrelated restructuring.

## Logical grouping

Separate distinct stages with blank lines: guards, state setup, data preparation, requests, validation, processing, errors and returns where separation helps. Keep leading comments attached to the next statement and trailing comments attached to the preceding statement. Keep tightly related declarations together; separate independent operations without excessive whitespace. Separate independent functions and adjacent multiline class or object methods. Use descriptive names, early returns, clear control flow and braces where appropriate. Preserve evaluation order, side-effect imports and cleanup.

Apply the same judgment to tests and configuration: group related setup, action and assertions; keep configuration sections cohesive and entries readable. Formatting alone cannot establish appropriate decomposition or meaningful naming.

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

## Structural review

For a requested structural review, inspect actual responsibilities, naming, types, constants, utilities, private components, test colocation, imports, repeated logic, configuration, and unnecessary abstractions. Distinguish review-only requests from review-and-fix requests. Treat file length and complexity as review signals, not arbitrary limits.
