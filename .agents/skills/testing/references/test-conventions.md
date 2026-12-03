# Test implementation conventions

Each test should establish a named behavior or cohesive journey with meaningful, independently diagnosable assertions. Group setup, action and assertions with whitespace where it clarifies the flow. Use descriptive names, representative values and fixed time where relevant. Keep test data visible; share fixtures or helpers only when they clarify a real repeated responsibility.

Use type-safe mocks at the external boundary, preserve all meaningful coverage and assertions, and test observable results rather than internal implementation. Isolate mutable state and clean up resources and mocks even on failure. Avoid non-null assertions and unsafe casts in fixtures when typed mocks or explicit setup express the same contract.

Derive cases from requirements and plausible regressions. Consider success, empty and boundary inputs, repeated inputs and operations, missing data, ordering, cache hits and misses, provider failures, preserved state and recovery where the contract makes them relevant. Do not require every case for every function or chase a test count. Assert explicit outcomes and contractually significant boundary interactions; a generic success assertion may miss incorrect values. Keep fixtures and expected results visible, type them where the language supports it, and name collaborators when dense inline callbacks obscure the scenario. Reuse meaningful data and local helpers; share helpers or parameterize cases when that makes independent scenarios clearer, not merely to remove literals. Avoid needless factories or mechanical phase comments.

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

For asynchronous services, use a typed boundary and assert the behavior after awaiting it:

```ts
const fetchForecast = jest.fn<Promise<Forecast>, [Coordinates]>().mockResolvedValue(forecast);
const service = new WeatherService({ fetchForecast });

const result = await service.getWeather(budapest);

expect(result.location).toEqual(budapest);
expect(fetchForecast).toHaveBeenCalledWith(budapest);
```
