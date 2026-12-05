# Source readability conventions

## Structural organization

Prefer a feature or component directory when multiple related implementation, test, style or support files belong together. Keep a simple standalone file when that is clearer. Apply the following decisions by responsibility:

- Extract substantial, reusable or independently meaningful types into a named type module; keep small private types inline and reuse existing shared contracts instead of duplicating them.
- Put meaningful static configuration, mappings and reusable constants in the narrowest owning constants module. Trivial literals do not need a constants file.
- Extract cohesive pure transformations into focused utility modules when they are independently meaningful or testable. Keep small local helpers inline; do not collect unrelated helpers in generic utility directories or barrels.
- Extract stateful behavior, effects and subscriptions only when that clarifies responsibilities; preserve execution order, cleanup and dependencies. Keep private components and services with their owning feature. Promote code to shared ownership only when actual consumers justify it.
- Colocate specific tests and styles where that fits ownership. Preserve feature-level integration tests and shared styles at their proper level.
- Use explicit public entry points where they define an actual consumed interface. Avoid unnecessary barrels, wildcard exports, cycles and re-export chains.

Choose the narrowest feature or module that owns shared implementation. Preserve Angular, gateway, service and package boundaries. Avoid cross-feature leakage, generic dumping grounds, premature sharing, duplicated implementations, mechanical directory creation and unnecessary migrations. When substantially modifying existing code, assess directly related structure without turning ordinary feature work into unrelated restructuring.

Prefer cohesive authored production, test and tooling files below 500 lines whenever reasonably practical. Assess responsibility boundaries as the file grows. When it approaches or exceeds 500 lines, consider whether independently understandable and testable responsibilities can be separated to improve maintainability. Keep related behavior together when decomposition would reduce clarity, and record a concise justification for substantially larger files. This is a review threshold, not a blocking maximum or a target to fill. Do not split mechanically, add needless helpers, wrappers or barrels, compress formatting, or move complexity without improving the design. Generated artifacts, datasets and lockfiles are excluded.

## Logical grouping

Use blank lines to show meaningful transitions. Keep related declarations and operations together and place derived values close to their use. Keep independent inputs near their initial setup. A multiline declaration, callback or awaited operation does not itself establish a logical boundary. Keep leading comments attached to the next statement and trailing comments attached to the preceding statement. Use descriptive names, clear control flow and braces where appropriate. Preserve evaluation order, side-effect imports and cleanup.

Apply the same judgment to tests and configuration: group related setup, action and assertions; keep configuration sections cohesive and entries readable. Formatting alone cannot establish appropriate decomposition or meaningful naming.

Use consistent braces for conditional bodies. Break up dense expressions or calls when their arguments, conditions or effects are hard to follow; introduce a descriptive intermediate value when it explains a decision. Prefer an early return when it simplifies the remaining path without obscuring cleanup. Comments should explain intent or constraints that code cannot readily convey; update or remove misleading comments. Preserve explicit types and validated data boundaries rather than trading safety for brevity. These are contextual readability choices except where project rules mandate them; do not insert blank lines mechanically.

For example, grouping and naming can expose a decision without changing it:

```ts
// Before
if (u.active && u.expiresAt > now) send(u.email, render(u.name, items.filter(i => i.visible)));

// After
if (user.active && user.expiresAt > now) {
  const visibleItems = items.filter((item) => item.visible);
  const message = render(user.name, visibleItems);

  send(user.email, message);
}
```

Reuse an existing operation when its contract fits instead of duplicating its cache and fetch logic. Extract a helper when it names a meaningful operation or removes real duplication; avoid wrappers that merely rename a single call:

```ts
// Before: duplicates the existing getItem cache and fetch behavior.
const cached = cache.get(id);
const item = cached === undefined ? await fetchItem(id) : cached;
if (cached === undefined && item !== null) cache.set(id, item);

// After: reuse the existing contract directly, without a pass-through helper.
const item = await getItem(id, fetchItem, cache);
```

For a cohesive transformation, a named helper can explain the result; splitting every step into a pass-through helper obscures it:

```ts
// Before
const labels = items.map((item) => addLabelPrefix(readTitle(item)));

// After
const labels = items.map((item) => formatItemLabel(item));

function formatItemLabel(item: Item): string {
  return `Item: ${item.title}`;
}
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

## Structural review

For a requested structural review, inspect actual responsibilities, naming, types, constants, utilities, private components, test colocation, imports, repeated logic, configuration, and unnecessary abstractions. Distinguish review-only requests from review-and-fix requests.
