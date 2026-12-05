# Jest and Vitest test practices

Use this reference for test work using the installed runner; use [test conventions](test-conventions.md) for framework-independent design and [disposable resources](disposable-resources.md) for owned infrastructure. The versions inspected for this guidance are Jest 30.4.2 with `@types/jest` and Vitest 5.1.2. Check workspace configuration and installed types when versions change. Jest's `@jest/globals` types and `@types/jest` have different generic signatures.

## Typed mocks and spies

Use the workspace's actual function type and let spies infer their signature. With this repository's Jest globals, `jest.fn<ReturnType<Provider['search']>, Parameters<Provider['search']>>()` types a boundary; with Vitest, `vi.fn<Provider['search']>()` does so. `jest.spyOn(object, 'method')` and `vi.spyOn(object, 'method')` infer the method type. Avoid assertions that conceal a mismatched fixture. Jest's `@jest/globals` uses a function-type generic instead of the two `@types/jest` generics; do not copy between them blindly.

## Mock lifecycle

For both runners, clearing removes recorded calls and results while retaining implementations; resetting also clears implementation state. Jest reset replaces an implementation with an empty function; Vitest resets `vi.fn(implementation)` to its original implementation and `vi.fn()` to an empty function. Individual spy restoration restores the original method. Jest `restoreAllMocks` restores `spyOn` spies and `replaceProperty` replacements, not manually assigned mocks. Vitest `restoreAllMocks` restores `vi.spyOn` descriptors but does not clear retained spy history or reset mock implementations, and does not restore automocks. Recreate or explicitly clear/reset standalone mocks as appropriate; restore manual assignments and stubbed globals separately. Inspect configured automatic cleanup and its timing before relying on it; avoid sharing mutable mock state between concurrent tests.

## Time, async work and cleanup

Use `jest.useFakeTimers()` / `vi.useFakeTimers()` and the corresponding `setSystemTime` for a fixed clock; return to real timers with `useRealTimers()` in teardown. Setting the clock does not itself execute scheduled timers; advance timers deliberately and await asynchronous work. Fake timers and global changes are shared within their test environment: avoid concurrent tests that mutate them.

Return or await `expect(promise).rejects` in either runner. Attach rejection assertions before triggering a deliberately deferred rejection to avoid an unhandled rejection, and await every assertion. Use `beforeEach` and `afterEach` for per-test state, and register cleanup as acquisition succeeds; a `try`/`finally` around partially acquired resources handles failures before ordinary teardown can own them. Close servers and other resources explicitly, await their closure, and restore clocks, spies, environment and globals even when assertions fail. Do not rely on mock restoration to close resources or reset module state; isolate module state deliberately when needed.

API references: [Jest mock functions](https://jestjs.io/docs/mock-function-api), [Jest object](https://jestjs.io/docs/jest-object), [Vitest mocks](https://vitest.dev/api/mock), and [Vitest vi](https://vitest.dev/api/vi).
