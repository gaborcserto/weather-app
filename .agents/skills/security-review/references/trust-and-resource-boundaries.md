# Trust and resource boundaries

Trace admission through shared and identity-specific budgets, including replicas and spoofable identity, and bound expensive work so one account cannot exhaust capacity for others. Check size, rate, time and concurrency limits before parsing or expensive processing, including streaming and chunked requests.

Normalize origins consistently across all trust decisions; inspect wildcard and proxy handling. Trace secrets through creation, storage, rotation, revocation and logging. Verify public projections exclude privileged fields, and browser controls do not replace server authorization. Assess what logs actually record, protect and retain; do not assume durability.

Treat file names, metadata and contents as untrusted. Validate actual format with the decoder, bound input and decoded dimensions, memory, CPU and expansion, and handle malformed or mismatched content before publication. Assess reachable paths and deployment-specific enforcement rather than assuming a limit exists.
