# Test implementation conventions

## Choose the behavior and test level

Select representative success, invalid, empty, boundary, failure, recovery, concurrency and security cases where they protect the contract. Unit tests can establish normalization, validation, state derivation and cache policy without starting a framework. Integration tests exercise actual collaboration, such as a configured parser, Angular rendering, Nest DI, HTTP or TCP wiring. End-to-end tests cover critical assembled journeys, such as selecting a location and seeing the resulting weather or an error. Repeating an assertion across levels pays off only when it protects different failure modes.

Assert observable outcomes through an owning interface. Use stable failure codes or structured errors when they distinguish the intended validation path from an incidental throw. Assert calls, order and counts when they are contractual, such as skipping retrieval for a disabled News source, coalescing requests or releasing a connection. Private calls and assertions copied from fixture construction rarely establish behavior. Existence checks can establish initialization when that is the guarantee.

For a confirmed defect, add or update the smallest regression test unless existing coverage already exposes and protects against it. Establish that the old behavior violates the assertion where practical, and record other evidence and limitations when reproduction is impractical. Map removed scenarios and meaningful assertions to surviving evidence before consolidating tests. Use coverage to find missing risks or branches and preserve configured gates. A coverage percentage alone says little about assertion strength, and executing an uncovered line without a meaningful outcome adds little protection.

## Organize scenarios and fixtures

Each test should establish a named behavior or cohesive journey with meaningful, independently diagnosable assertions. Apply the [source grouping requirements](../../readability/references/source-conventions.md#logical-grouping) at distinct scenario boundaries. Use descriptive names, representative values and fixed time where relevant. Keep test data visible and share fixtures or helpers only when they clarify a real repeated responsibility.

Use type-safe mocks at the external boundary, preserve all meaningful coverage and assertions, and test observable results rather than internal implementation. Isolate mutable state and clean up resources and mocks even on failure. Avoid non-null assertions and unsafe casts in fixtures when typed mocks or explicit setup express the same contract.

Use inexpensive deterministic collaborators when they improve confidence. Substitute real network dependencies, clocks or randomness when needed and configure each double before its consumer runs. Keep failure behavior plausible and avoid reimplementing production logic in mocks. Use small synthetic data with explicit boundary values and deterministic identities. Retain realistic parser fixtures when structure matters. Shared builders should expose inputs that determine the outcome. Restore scoped mocks and prior global state according to the installed runner. See [Vitest practices](vitest.md) and [cleanup on partial setup](disposable-resources.md).

Name collaborators when dense inline callbacks obscure the scenario. Keep expected results independent of the subject's algorithm and visible alongside scenario inputs. Avoid mechanical phase comments.

Keep related fixture declarations, mock configuration, service construction and initial state preparation together. Use Arrange, Act and Assert for a single transition. For lifecycle scenarios, keep each action and its related assertions together and separate the next phase. Keep independent test-wide inputs near initial setup, derived values near their use and later mock changes in the relevant phase. A multiline declaration, callback or awaited operation does not itself require a blank line. Preserve initialization order, asynchronous behavior and side effects. Use numeric separators consistently when they clarify long values.

The Open-Meteo weather-service and resilience integration suites and the Weather cache spec contain examples of cohesive setup and lifecycle observations. Name a test for its condition and outcome. Avoid repeated calls inside assertions when naming the result clarifies the scenario; a short single call can remain inline.

Review repeated setup, fixtures, mocks, calls and assertions for a shared responsibility and for accidental state leakage. Keep scenario-specific inputs and expected values visible. Prefer a local helper for a meaningful repeated operation; share it across files only when real consumers benefit. Avoid helpers that hide the behavior under test or wrap one obvious call. Parameterize genuinely equivalent cases with readable case names and explicit expected values; keep materially different setup or failure behavior in separate tests. Before refactoring, map scenarios and meaningful assertions to surviving tests, including failure and lifecycle coverage; verify isolation and cleanup on failure.

For example, a generic assertion obscures both the collaborator and the result:

```ts
// Before
expect(await loadItems(['a'], async (id) => ({ id, title: 'Alpha' }))).toBeTruthy();

// After
const alpha: Item = { id: 'a', title: 'Alpha' };
const fetchItem = async (_id: string): Promise<Item> => alpha;

const items = await loadItems(['a'], fetchItem);
expect(items).toEqual([alpha]);
```

If the contract also promises that empty input causes no provider request, the successful case above does not cover it. Add a separate case with an empty input, an empty result assertion and a provider spy asserted not called. Likewise, test repeated misses across calls only if the cache contract specifies their behavior.

For a cache lifecycle, an injected clock exposes the exact transition without real-time delays. This unit example uses the owning workspace's cache module; Vitest imports are omitted from the excerpts:

```ts
import { BoundedTtlCache } from './bounded-ttl-cache';

it('retains the value at expiry until the retention boundary', () => {
  let now = 100;
  const cache = new BoundedTtlCache<string>(2, () => now);
  cache.set('budapest', 'forecast', 10, 30);
  expect(cache.lookup('budapest')).toMatchObject({ status: 'fresh', value: 'forecast' });

  now = 110;
  expect(cache.lookup('budapest')).toMatchObject({ status: 'expired', value: 'forecast' });

  now = 130;
  expect(cache.lookup('budapest')).toEqual({ status: 'missing' });
});
```

Keep related observations together when they establish one transition. For coalescing, hold the first request with a controlled promise, observe the second joining before release, then await both and verify the single contractual retrieval. A timer-driven debounce or deadline instead needs deliberate clock advancement and awaited work. Attach rejection assertions before triggering a rejection that could otherwise go unhandled. A stored assertion promise can be awaited after advancing timers or releasing the fixture. Await each assertion before the test completes, and keep timer restoration or fixture release under failure-safe cleanup. Investigate synchronization and ownership before changing timeouts.

For an asynchronous integration journey, keep setup and the initial request together, then group the later mock change and observation with their phase. The suite restores mocks and real timers in teardown:

```ts
vi.useFakeTimers();
vi.setSystemTime(new Date('2026-03-28T12:00:00Z'));
const client = new OpenMeteoClient();
const fetch = vi.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
const service = new WeatherService(new OpenMeteoWeatherProvider(client));
const original = await service.getWeather(location);

fetch.mockResolvedValue({ ...forecast, utc_offset_seconds: 'invalid' });
vi.setSystemTime(new Date('2026-03-28T12:15:00Z'));

const stale = await service.getWeather(location);
expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

if (original.forecast.status !== 'available' || stale.forecast.status !== 'available') {
  throw new Error('Expected available forecast');
}

expect(stale.forecast.data).toEqual(original.forecast.data);
```

## Framework and boundary examples

These are contextual test designs. Testing owns the scenarios and framework skills own the mechanics.

- **Angular.** For a location-selection component, drive an input or user interaction on the real fixture, await the scheduled rendering and assert accessible text, selected state or output. Cover stale, empty and error states, keyboard and focus, formatting or preference persistence where those are requirements. Assert the displayed derivation. For latest-selection HTTP behavior, control old and new responses and establish cancellation or protection from stale overwrites. Use the relevant Angular testing reference and installed Vitest setup. Inspect fixture scheduling before adding change-detection calls. Apply the Weather companion and platform routing for browser work.
- **NestJS.** Test normalization, leap-year validation or malformed provider payloads through owning functions or providers. For Geocoding Gateway behavior, use the actual HTTP and TCP pipelines with a synthetic provider to distinguish invalid input from a valid empty result. Check correlation, timeout mapping or continued availability of another service when in scope. Direct method calls can isolate error mapping. Routing and validation require their actual pipeline. Register clients and servers for cleanup as they are acquired, including partial setup.
- **News and tooling.** Assert zero retrieval at the provider boundary for a disabled source or startup when that is the guarantee. Exercise real RSS/Atom parsing when format behavior matters and distinguish invalid from empty feeds. For exact staged-content behavior, use the existing disposable Git fixture strategy to create different staged and working-tree bytes, assert the selected diagnostic and check index preservation. A selector-only test can establish paths and cannot establish which bytes are read.
