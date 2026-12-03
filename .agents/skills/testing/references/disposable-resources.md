# Disposable resources

Give each run unique identities and isolated data even when infrastructure is shared. Register cleanup as each resource is acquired so a later setup failure triggers cleanup for verified run-owned resources. Record exact resources created by the run, including partial setup, and use scoped credentials where possible. Before cleanup verify identity and ownership; never delete by broad prefix or assumption. On interruption or uncertain ownership preserve resources and report exact residue for later authorized cleanup. Avoid exposing credentials in records.

Cleanup must run after setup or assertion failures, attempt each owned resource even if another disposal fails, and preserve the original failure and cleanup diagnostics. Respect dependencies (for example, stop a client before awaiting its server close), and await asynchronous disposal; a synchronous destroy call and an asynchronous close callback have different completion semantics. Use framework hooks only when their failure, ordering and async behavior are known. An acquisition routine that fails after allocating internally must clean up its own partial allocation. Restore prior mocks, timers, environment and temporary state as well. Bound operations and cleanup, diagnose timeouts and ensure owned processes and handles can terminate; a timeout alone does not release a resource.

A sequential `finally` such as `client.destroy(); await closeServer(server);` skips server cleanup if `destroy` throws. One possible JavaScript pattern below registers each disposal immediately and retains all errors; adapt ordering, timeouts and forced termination to the resource and runner:

```js
const cleanup = [];
const errors = [];
try {
  const server = await openServer();
  cleanup.push(() => closeServer(server)); // Returns a promise that settles on close.

  const client = await openClient(server);
  cleanup.push(() => client.destroy()); // Synchronous in this example.

  await exerciseAndAssert(client);
} catch (error) {
  errors.push(error);
} finally {
  for (const dispose of cleanup.reverse()) {
    try {
      await dispose();
    } catch (error) {
      errors.push(error);
    }
  }
}
if (errors.length > 0) throw new AggregateError(errors, 'Test or cleanup failed');
```

This attempts both disposals if client setup, the assertion, or client disposal fails; it cannot guarantee server closure if a live client remains. Use a resource-specific bounded fallback and report any residue. A failed acquisition before it returns remains the acquisition routine's responsibility.
