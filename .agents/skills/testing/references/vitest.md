# Vitest test practices

Use this reference for test work with the repository's runner; use [test conventions](test-conventions.md) for framework-independent design and [disposable resources](disposable-resources.md) for owned infrastructure. The version inspected for this guidance is Vitest 5.1.2. Check workspace configuration and installed types when versions change.

## Runner setup and imports

Every application workspace uses Vitest. The frontend runs it through the Angular unit-test builder; backend and shared workspaces own a `vitest.config.mjs` running in Node. Import the test APIs each file uses explicitly from `vitest`, for example `import { afterEach, describe, expect, it, vi } from 'vitest';`. No tsconfig loads test globals, so a missing import is a type error, and `npm run typecheck` checks test files (backend through each workspace `tsconfig.json`, frontend through `tsconfig.spec.json`). Do not add Jest or global test types.

NestJS constructor injection depends on `emitDecoratorMetadata`, which Vite's Oxc transform reads from the nearest tsconfig, and on `reflect-metadata`, which Nest workspace configs load as a setup file. Do not add `@Inject()` to production classes to compensate for test transformation problems. The transform cache is disabled in backend configs because it is not invalidated by tsconfig changes.

## Typed mocks and spies

Type a boundary mock with a function type: `vi.fn<Provider['search']>()` or `vi.fn<(request: Request) => Promise<Result>>()`. `vi.spyOn(object, 'method')` infers the method type; `MockInstance<F>` types a stored spy. Avoid assertions that conceal a mismatched fixture.

## Module mocks

`vi.mock(path, factory)` is hoisted above imports. Factories may reference `vi` and must obtain real exports through `importOriginal`, for example `vi.mock('node:https', async (importOriginal) => ({ ...(await importOriginal<typeof import('node:https')>()), request: vi.fn() }))`. For a module re-imported with a different mock, use `vi.resetModules()`, `vi.doMock()` and a dynamic `import()`, and undo both with `vi.doUnmock()` and `vi.resetModules()` in cleanup. `vi.resetModules()` resets source modules only; externalised dependencies remain shared. Load real modules with `vi.importActual()` sequentially: concurrent loads can evaluate a shared module twice and break NestJS injection identity. Backend tsconfigs emit CommonJS, so top-level `await` is unavailable in tests; load asynchronously in `beforeAll` or the owning helper.

## Mock lifecycle

Clearing removes recorded calls and results while retaining implementations; resetting also clears implementation state, returning `vi.fn(implementation)` to its original implementation and `vi.fn()` to an empty function. Individual spy restoration restores the original method. `vi.restoreAllMocks()` restores `vi.spyOn` descriptors but does not clear retained history, reset standalone mocks or restore automocks. Recreate or explicitly reset standalone mocks; restore manual assignments and use `vi.unstubAllGlobals()` for `vi.stubGlobal`. No automatic mock cleanup is configured, so register cleanup explicitly.

## Parameterised tests

`it.each` spreads every array row into arguments. Write each row as an array when the table mixes values or contains arrays, for example `it.each([[null], [[]], ['text']])`. Title placeholders are `%s`, `%d`, `%i`, `%f`, `%j`, `%o`, `%#` and `$property`; Jest's `%p` is not supported. Prefer explicit labels when values are long.

## Time, async work and cleanup

Use `vi.useFakeTimers()` and `vi.setSystemTime` for a fixed clock; return to real timers with `vi.useRealTimers()` in teardown. Vitest does not fake `process.nextTick` or `queueMicrotask` by default. Setting the clock does not execute scheduled timers; advance timers deliberately and await asynchronous work. Fake timers and global changes are shared within a test file: avoid concurrent tests that mutate them.

Return or await `expect(promise).rejects`. Attach rejection assertions before triggering a deliberately deferred rejection to avoid an unhandled rejection, and await every assertion. Use `beforeEach` and `afterEach` for per-test state, and register cleanup as acquisition succeeds; a `try`/`finally` around partially acquired resources handles failures before ordinary teardown can own them. Test files run in parallel isolated processes: bind servers to port 0 and restore environment variables. Close servers and other resources explicitly, await their closure, and restore clocks, spies, environment and globals even when assertions fail.

## Test levels

Unit tests exercise one unit with controlled collaborators. Integration tests boot real NestJS modules, HTTP servers or TCP microservices on ephemeral ports and exercise the transport boundary; gateway journey tests run the real bootstrap against real or controlled peers. All run in each workspace's `test` task. The repository has no separate end-to-end suite; repository tooling tests use `node:test`.

API references: [Vitest mocks](https://vitest.dev/api/mock), [Vitest vi](https://vitest.dev/api/vi) and [Vitest configuration](https://vitest.dev/config/).
