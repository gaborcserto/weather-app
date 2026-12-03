## Detailed test design

Every test must protect an identifiable regression within one independently
diagnosable behavior or cohesive user journey. Several related assertions can
establish that scenario. Do not combine unrelated feature areas merely to reuse
expensive setup. Keep a cohesive integration journey together when splitting it
would repeat expensive setup with no diagnostic gain.

Before extending a suite, check where each scenario belongs and review its
responsibility boundaries again after substantial changes. Separate independent
functional, security, persistence, lifecycle and integration behaviors while
keeping complete journeys when later actions prove the same behavior.

Treat unusually long test bodies, deeply nested scenario loops, multiple unrelated
workflows, and recurring timeouts as mandatory review signals. Review cases over
approximately 100 lines for cohesion, duplication, fixture isolation, and
decomposition opportunities; this is a review threshold, not a hard limit. Also
review unclear action sequences, branching, setup noise, and failure diagnostics. Split
oversized scenarios when a failure prevents verification of unrelated behavior.
Prefer parameterized tests to manually nested loops when cases can run independently.

Name tests for the observable behavior and relevant condition. A reader should
be able to identify the failed scenario from the test name and assertion. Keep
happy paths, validation failures, authorization decisions, and persistence
outcomes separate when they represent independently diagnosable behavior.

Use an Arrange-Act-Assert structure where it fits: group related declarations,
mock configuration and fixture preparation, then separate execution and related
assertions with blank lines at meaningful boundaries. Avoid interleaving unrelated
setup and execution or adding excessive spacing. Name operation results when that
clarifies the action and outcome; separate successive action and assertion phases
in a multi-step journey. Do not require phase comments when spacing is clear.
Use `describe` groups when they improve behavioral organization. Keep setup close
to the test. Extract focused local helpers when they remove real duplication and
leave the action and expected result visible, not merely to shorten the test.
Use small, representative fixtures and keep parameterized case tables beside
their tests. Give each variant a descriptive name and account for repeated
setup or rendering when adding variants. Reuse an existing owner-local fixture or
render helper when it represents the same boundary. Keep defaults meaningful and
expose relevant overrides. Spell out exceptional setup such as provider-free
rendering, hydration, or a different authorization context. Promote support code
only when its consumers need the same contract and lifecycle. Name fixtures for
a recurring application state. Leave scenario-specific inputs, boundary values,
and expected results visible. After adding cases, revisit the suite's behavioral
groups and keep related behavior discoverable.

During review, look for repeated fixture IDs, storage keys, setup and mock
configuration, identical fixture-builder calls, and repeated assertion-data
transformations within and across related tests. Prefer named constants or
focused local fixture factories; share helpers across files only for a genuinely
reusable contract. Keep intentionally unique identities unique. Test names must
describe guarantees the assertions directly establish; narrow an overclaim or
add the missing observable assertion. Do not extract short expressions or
repeated assertions mechanically.

Assert observable outcomes such as accessible controls and text, resolved or
rejected results, HTTP contracts, or server-confirmed persisted state. Assertions
about calls are useful when the call is part of a boundary contract. Prefer
examples with explicit expected outcomes over recreating the production algorithm.
Use snapshots and structural assertions only when the captured details are part
of the contract. Where timing, order or multiplicity matters, assert the state
before the action, the exact side effect at the expected boundary, and the absence
of a duplicate after the next relevant action. Exercise a distinguishing input
or intermediate state so a test fails when the named handler is removed.
For a no-op, establish the original state and verify that it survives the
interaction, including relevant precision, metadata, or resolved identity.
Assert the absence of callbacks, requests, or writes at the boundary that owns
the side effect. When the parent accepts a controlled component's output, feed
it back as a prop if later interactions depend on that acknowledgement.

Mock external boundaries with realistic responses and errors while preserving
the behavior under test. Restore mocks, timers, globals, environment, and shared
state and clean up rendered UI and resources, including when assertions fail.
Register cleanup as soon as a
resource is acquired, before additional fixture setup can fail. Restore original
property descriptors and environment values when replacing existing state. Share
expensive infrastructure lifecycle through appropriate suite setup and teardown,
while isolating mutable scenario state. Each case must run independently without
depending on another case's order or resulting state.

For every acquired process, server, port, database connection/transaction,
temporary file/directory, browser/context/page, stream, timer, or other resource,
make ownership explicit and clean up only resources owned by the test/run. Cleanup
must cover success, failure, cancellation, and partial initialization; be bounded,
awaited when correctness depends on completion, continue after an individual
cleanup failure, and retain actionable diagnostics. Reusable shared infrastructure
may be initialized once, but guard concurrent initialization, prevent duplicate
allocation, clear failed initialization for safe retry, detect unexpected exit,
and never adopt or terminate an unrelated resource. Use idempotent setup/cleanup
where repeated calls are possible.

Restore the actual prior database, permission, configuration, and environment
values in `finally`, not assumed defaults. Await required async work; do not leave
unhandled promises or fire-and-forget operations whose completion affects the
test. Distinguish retryable startup/transient responses from permanent failures.
Use observable readiness and state transitions instead of arbitrary sleeps where
possible. Keep assertion, HTTP, startup, operation, test, and cleanup deadlines
distinct, bounded, consistent, and justified by observed work; investigate the
cause before changing a timeout. Budget cold application initialization separately
from steady-state test work where the runner permits; justify each bound from
observed startup and operation times rather than raising a whole-suite timeout.

For network integration tests, bind a dynamic port where supported and obtain the
actual assigned port from the listening server. Await readiness and message
completion with bounded waits, handling errors and premature closure. A stream
data event is not a message boundary: accumulate chunks until the protocol's
length, delimiter or end condition is met, and exercise fragmentation when it
matters. Use deterministic provider responses and await asynchronous assertions;
remove listeners and close sockets, timers and owned processes on every path.

For singleton rows and globally constrained entities, fixture isolation must
account for every matching record that can affect the behavior, not just the first
match. Restore each record's actual prior values even when intermediate setup or
assertions fail. Share expensive infrastructure only when its lifecycle is
suite-owned and concurrency-safe; isolate each scenario's mutable database,
browser, and authentication state. Initialize dependent applications sequentially
when startup order or contention requires it, while reusing an existing
suite-owned process through a guarded lifecycle helper.

Make expectations independent of execution order: establish initial state,
explicitly own fixtures, isolate mutable scenario data even when infrastructure
is shared, and use unique identities when collisions are possible. Keep
multi-step tests together only when they represent one deliberate journey.
Match complete values when partial matches could accept a defect. Derive counters,
versions, and sequence expectations from fixture state before the action plus the
specified transition; do not use unjustified constants or derive expected values
from the result under test. Preserve intentional exact contract values.

Resolve paths from the module or an explicitly established repository root, and
keep bind addresses, readiness URLs, and browser origins consistent. Use
cross-platform process-tree cleanup only where required and verified; preserve
cookie, CSRF, and trusted-origin behavior when network setup changes. Review the
complete contents of each modified existing test/tooling file and directly
related fixtures, not only the diff hunk; fix confirmed low-risk lifecycle,
isolation, state, assertion, naming, duplication, and organization defects.

Use fixed instants, explicit timezones and locales, and literal expected values when those inputs affect the contract. Control only the clock needed for the scenario. Keep timezone resolution tables in pure utility tests and test how the UI validates or commits the result.

### Review coverage and cost

Before substantial restructuring, map the original scenarios and meaningful
assertions to the intended surviving cases and review the mapping against the
resulting checks. Before consolidating or removing a test, record the original regression, the
surviving test, and evidence that the survivor fails for the same regression.
Compare initial state, input representation, event path, intermediate state and
side effects. A shared result can conceal different regressions, such as creating
from empty state, editing an existing value or reselecting it. Use parameterized
cases when the setup and assertions genuinely align. Exercise distinct dismissal,
validation and confirmation paths when they establish different behavior.
Distinguish a usable default when context is absent from explicitly unavailable
state.
Check the testing level as well as the scenario. A schema, a route, and a real
database transaction can protect different failure modes for the same feature.
Preserve distinct authorization, security, validation, API contract, persistence,
timing, cancellation, cleanup, and async lifecycle coverage.

Measure per-test and total suite runtime in comparable runs before and after performance-related refactoring, including whole-file cost when splitting an expensive test. Separate setup, worker contention and instrumentation where relevant. Investigate recurring timeouts before changing limits; do not weaken assertions, isolation or retry policies.

## Choosing a test level

Choose the cheapest level that proves the contract. Test pure transformations directly, exercise HTTP and TCP boundaries through their real wiring where needed, and mock external providers. Use the owning workspace's Jest or Angular test setup. Preserve meaningful assertions and coverage; do not require a repository-wide suite unless scope or the user requests it.
