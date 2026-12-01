# Concurrency and storage

Define durable ownership and invariants at the persistence boundary. Prefer constraints, atomic conditional writes and transactions where sufficient; consider isolation and independent concurrent actors. Where leases are needed, define expiry, renewal and fencing tokens checked by the resource accepting writes. Expiry alone cannot stop an already-started external write; design external effects for idempotency or another enforceable guard.

A timeout or lost acknowledgement can leave commit outcome ambiguous. Inspect durable state before retry or cleanup, retain outputs that may be referenced, and delete only after verifying ownership and absence of references. Plan recovery and reconciliation for interrupted operations and orphaned resources proportional to actual risk; do not assume a database transaction includes external storage.
