# Implementation choices

Use the relevant comparison while implementing. These excerpts illustrate decisions, not a feature template or replacements for existing trusted boundaries. Source conventions own organization, policy owns thresholds, and the normal engineering review covers both. Illustrations use supported TypeScript/JavaScript constructs; declarations stand for existing collaborators.

## 1. Direct returns and local inference

```ts
function parse(xml: string, parser: { parse(value: string): unknown }): unknown {
  // Redundant: const result: unknown = parser.parse(xml); return result;
  return parser.parse(xml);
}

const attempts = 2; // No need for: const attempts: number = 2;
```

The return preserves the unknown boundary; the local value is inferred. Keep an intermediate for narrowing, reuse, debugging or a meaningful name, and explicit types for public contracts or unclear inference. These address direct-return and inference decisions, not a ban on annotations.

## 2. Useful intermediate values and logical grouping

```ts
declare const user: { active: boolean; expiresAt: number; email: string };
declare const items: { visible: boolean; title: string }[];
declare function render(items: { title: string }[]): string;
declare function send(email: string, message: string): void;

if (user.active && user.expiresAt > Date.now()) {
  const visibleItems = items.filter((item) => item.visible);
  const message = render(visibleItems);

  send(user.email, message);
}
```

This retains Weather's grouping example: names expose data selection and rendering before the side effect, instead of compressing them into one long call. In a short obvious expression the intermediate may be unnecessary. Preserve related declarations, comments and evaluation order rather than spacing every statement.

## 3. Mixed responsibilities and meaningful decomposition

```ts
type Label = { title: string };

function parseLabel(raw: string): Label {
  const value: unknown = JSON.parse(raw);

  if (
    value === null ||
    typeof value !== 'object' ||
    !('title' in value) ||
    typeof value.title !== 'string'
  ) {
    throw new Error('Invalid label');
  }

  return { title: value.title };
}

async function importLabel(raw: string, save: (label: Label) => Promise<void>): Promise<Label> {
  const label = parseLabel(raw);
  await save(label);

  return label;
}
```

A growing import routine that mixes detailed field checks, normalization and storage is easier to reason about when validation has one named boundary and orchestration stays visible. Existing validators should be reused instead of this illustrative validator. Keeping a small one-use check inline may be clearer; extracting every field or forwarding `save` through another wrapper adds no responsibility. A size violation alone does not justify this split.

## 4. Local helpers, native features and file boundaries

```ts
function labels(items: { title: string }[]): string[] {
  const formatLabel = (title: string) => `Item: ${title.trim()}`;

  return items.map((item) => formatLabel(item.title));
}

const values = ['weather', 'news', 'weather'];
const uniqueValues = [...new Set(values)];
```

The local helper names formatting rather than merely forwarding a call; it need not become a shared module, class or barrel. A direct template expression is also reasonable here. Use an existing shared formatter if the contract fits. `new Set` expresses this uniqueness operation without a utility dependency or a `createSet` forwarding function. A library may still be necessary for a richer equivalence contract.

Promote a transformation to a module when it has independently meaningful ownership or real consumers; do not create types/constants/helpers/index files for every tiny implementation. NextPress's responsibility-based organization is the model, not its React directory layout. Weather's existing cache example similarly calls the established `getItem` contract instead of duplicating its cache/fetch policy.

## 5. Guards and readable conditional expressions

```ts
function readyTitle(value: { ready: boolean; title: string } | null): string | null {
  if (value === null || !value.ready) {
    return null;
  }

  return value.title.trim();
}

function resolveLink(value: string | null, parent: string): string | null {
  return value === null ? null : value === '' ? parent : new URL(value, parent).href;
}
```

The guard avoids wrapping the successful path in nested `if` blocks. The ternary distinguishes three simple results without hiding multi-step effects. Dense chains of unrelated predicates deserve named decisions or explicit branches; multiline layout alone cannot repair an obscure decision. A switch is useful for several fixed alternatives, `if` for ranges or compound conditions, and a table for genuine data mappings. No construct is mandatory solely to reduce complexity. This URL example assumes valid inputs and is not the News destination-validation contract.

## 6. Native selection and missing values

```ts
const sections = [
  { name: 'current', ready: true },
  { name: 'forecast', ready: false },
];
const firstReady = sections.find((section) => section.ready);
const name = firstReady?.name ?? 'unavailable';
const names = sections.map((section) => section.name);
const allReady = sections.every((section) => section.ready);
```

Adapted from Movie Explorer's array-selection examples: `find` expresses first match instead of `filter()[0]`, and `every` expresses the all-values question. These assume dense arrays and simple callbacks. Retain loops for early exits with accumulated state, ordered effects or clearer single-pass work. Destructure when names remain clear; use `??` rather than `||` when zero, false or empty string is valid. Do not change sparse-array visitation or add repeated passes merely to use modern syntax.

## 7. Runtime validation and state narrowing

```ts
type Result = { status: 'ready'; title: string } | { status: 'empty' };

function readResult(raw: string): Result {
  const value: unknown = JSON.parse(raw); // An assertion would not validate it.

  if (
    value !== null &&
    typeof value === 'object' &&
    'title' in value &&
    typeof value.title === 'string'
  ) {
    return { status: 'ready', title: value.title };
  }

  return { status: 'empty' };
}

function titleOf(result: Result): string | null {
  return result.status === 'ready' ? result.title : null;
}
```

`JSON.parse(raw) as Result` would merely assert a shape. Unknown input is checked before use, and the discriminant narrows the domain state. The empty fallback is appropriate only if the contract permits missing titles; otherwise throw or return a defined validation failure. Reuse an existing validated domain type instead of introducing a generic validation framework or repeating validation inside trusted consumers.

## 8. Async order and completion ownership

```ts
function load(get: () => Promise<string>): Promise<string> {
  // Unnecessary: return new Promise((resolve, reject) => get().then(resolve, reject));
  return get();
}

async function withResource<T>(
  acquire: () => Promise<{ release(): Promise<void> }>,
  work: () => Promise<T>,
): Promise<T> {
  const resource = await acquire();

  try {
    return await work();
  } finally {
    await resource.release();
  }
}
```

Returning the existing promise avoids pointless wrapping. In the lifecycle example, `return await` keeps cleanup after work completion; deleting it would release too early. This illustrates lifetime, not a new required helper; use existing resource utilities. Production cleanup must follow the established error-precedence contract if both work and release fail. Use concurrency only for independent operations with suitable failure/cancellation behavior; keep dependent requests sequential. Preserve existing timeout and security-sensitive transport contracts.

## 9. Declaration order and test/tooling clarity

The types → supporting validator → main orchestration order in example 3 exposes the boundary. Imports, constants/state and error definitions precede these where relevant. Source conventions own the default order; initialization or framework requirements may justify another arrangement. Export intentional public interfaces without adding forwarding re-export layers.

For a test or script with a fetch, parse and validation sequence, keep input/mock configuration together before execution, and expose its result near the corresponding assertion or report. Reuse a helper only for a meaningful repeated operation. Do not hide a single call behind `executeOperation()` or combine unrelated scenarios to reuse setup. A cohesive multi-step journey may alternate actions and observations; detailed fixture/isolation choices belong to testing. This is general implementation organization, not mandatory AAA spacing or a separate review cycle.

## 10. String predicates and repeated derivation

Compare a string scan that materializes a character array with a direct predicate. For a policy rejecting C0 and C1 control characters, `/\p{Cc}/u.test(value)` expresses that check without building an array. A code-unit length limit remains a separate condition. For detecting unpaired surrogates, check both runtime availability and compiler library declarations before using `value.isWellFormed()`. Retain the compatible validation when adoption would require an unrelated compiler change.

If an immutable registry repeatedly derives a sorted view, review its consumers before preparing that view at construction. Compare frequency and cost of access with eager initialization, extra retained state, freeze boundaries and the change from fresh arrays to stable identity. Verify observable behavior before making that change.

## Provenance

Retained/adapted Weather source-convention examples (grouped visible items, formatting helper, cache-contract reuse); NextPress `.agents/skills/nextpress-readability/references/source-conventions.md`, revision `822b8d7c25cdd5f6ed003ff3881df2267295bf45` (selective extraction and narrow ownership); Movie Explorer `.agents/skills/code-readability/references/typescript-react.md`, revision `0fc9186e3db9e9eb2a4511c2761cea7e1ac84d44` (native selection and semantics); Recode `skills/languages/typescript-javascript/SKILL.md`, revision `e8614844caa9fc13126d93e4e8531049a0fff4e2` (inference, unknown input, module and async boundaries). Declaration/validation/resource examples adapt those principles to self-contained excerpts; they are illustrative, not accepted application implementations.
