# Test implementation conventions

Each test should establish a named behavior or cohesive journey with meaningful, independently diagnosable assertions. Group setup, action and assertions with whitespace where it clarifies the flow. Use descriptive names, representative values and fixed time where relevant. Keep test data visible; share fixtures or helpers only when they clarify a real repeated responsibility.

Use type-safe mocks at the external boundary, preserve all meaningful coverage and assertions, and test observable results rather than internal implementation. Isolate mutable state and clean up resources and mocks even on failure. Avoid non-null assertions and unsafe casts in fixtures when typed mocks or explicit setup express the same contract.

Derive cases from requirements and plausible regressions. Consider success, empty and boundary inputs, repeated inputs and operations, missing data, ordering, cache hits and misses, provider failures, preserved state and recovery where the contract makes them relevant. Do not require every case for every function or chase a test count. Assert explicit outcomes and contractually significant boundary interactions; a generic success assertion may miss incorrect values. Keep fixtures and expected results visible, type them where the language supports it, and name collaborators when dense inline callbacks obscure the scenario. Reuse meaningful data and local helpers; share helpers or parameterize cases when that makes independent scenarios clearer, not merely to remove literals. Avoid needless factories or mechanical phase comments.

Keep related fixture declarations, mock configuration, service construction and initial state preparation together. Use blank lines for transitions that clarify a scenario. Traditional Arrange–Act–Assert and related operation/assertion pairs are both valid; lifecycle tests can alternate actions and observations. Keep independent test-wide inputs near initial setup, derived values near their use and later mock changes in the relevant phase. A multiline declaration, callback or awaited operation does not itself require a blank line. Preserve initialization order, asynchronous behavior and side effects. Use numeric separators consistently when they clarify long values.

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

For a cache lifecycle, make the time boundaries and expected states visible:

```ts
let now = 0;
const cache = new Cache(() => now);

cache.set('budapest', forecast, { ttlMs: 60, retentionMs: 120 });
now = 60;

const expired = cache.get('budapest');
expect(expired).toEqual({ status: 'expired', value: forecast });
```

For an asynchronous integration journey, keep setup and the initial request together, then group the later mock change and observation with their phase. The suite restores mocks and real timers in teardown:

```ts
jest.useFakeTimers();
jest.setSystemTime(new Date('2026-03-28T12:00:00Z'));
const client = new OpenMeteoClient();
const fetch = jest.spyOn(client, 'fetchForecast').mockResolvedValue(forecast);
const service = new WeatherService(new OpenMeteoWeatherProvider(client));
const original = await service.getWeather(location);

fetch.mockResolvedValue({ ...forecast, utc_offset_seconds: 'invalid' });
jest.setSystemTime(new Date('2026-03-28T12:15:00Z'));

const stale = await service.getWeather(location);
expect(stale.forecast).toMatchObject({ status: 'available', freshness: { isStale: true } });

if (original.forecast.status !== 'available' || stale.forecast.status !== 'available') {
  throw new Error('Expected available forecast');
}
expect(stale.forecast.data).toEqual(original.forecast.data);
```
