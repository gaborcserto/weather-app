# Test implementation conventions

Each test should establish a named behavior or cohesive journey with meaningful, independently diagnosable assertions. Group setup, action and assertions with whitespace where it clarifies the flow. Use descriptive names, representative values and fixed time where relevant. Keep test data visible; share fixtures or helpers only when they clarify a real repeated responsibility.

Use type-safe mocks at the external boundary, preserve all meaningful coverage and assertions, and test observable results rather than internal implementation. Isolate mutable state and clean up resources and mocks even on failure. Avoid non-null assertions and unsafe casts in fixtures when typed mocks or explicit setup express the same contract.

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
