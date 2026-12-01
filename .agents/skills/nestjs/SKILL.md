---
name: nestjs
description: 'Develop, debug, or review NestJS modules, providers, controllers, validation, security boundaries, API contracts, and tests. Use for work that depends on NestJS conventions.'
---

# NestJS

## Instructions

Activate when the requested API or service work depends on NestJS modules, decorators, providers, lifecycle, or framework request pipeline. Do not activate for unrelated Node.js services. This guidance is independently usable; TypeScript/JavaScript guidance may complement it where available, but the project may use JavaScript and no additional skill needs loading.

### Framework conventions and dependency injection

- Inspect installed NestJS packages and their versions, compiler configuration, bootstrap code, module structure, and nearby feature patterns before choosing APIs. Confirm version-sensitive conventions against the project's dependency versions and documentation.
- Use modules to declare feature boundaries and imports/exports intentionally. Keep controllers focused on transport concerns, providers on reusable application behavior, and inject dependencies through Nest's container. Avoid exporting providers broadly or introducing module cycles without a concrete need.
- Follow the project's established provider scope and lifecycle. Request-scoped dependencies can affect performance and propagation; use them only when request-specific state requires them.

### Contracts, validation, and security

- Define request and response contracts deliberately. Use DTOs and the configured validation/transformation pipeline for untrusted inputs; verify that global or route-level pipes are actually enabled and that transformation/whitelisting behavior matches the contract. Type annotations alone do not validate runtime data.
- Keep controllers, DTOs, and OpenAPI documentation aligned. Use the project's Swagger/OpenAPI tooling when present and document relevant status codes, authentication requirements, and response shapes. Do not infer a guarantee from generated docs that runtime behavior does not enforce.
- Put authentication and authorization at server-side request or resource boundaries. Guards can establish identity or broad access policy; enforce resource-specific ownership and permissions in the layer that has the needed data. Do not rely on client checks or route obscurity.
- Use pipes for input transformation/validation, guards for access decisions, interceptors for cross-cutting request/response behavior, and exception filters for deliberate exception translation, consistent with existing setup. Avoid placing domain decisions in generic framework hooks when a provider can own them clearly.
- Keep secrets in the established configuration mechanism, validate required configuration at startup where practical, and do not log credentials or sensitive payloads.

### Persistence, errors, and observability

- Respect the existing database client and repository boundaries; no ORM or database is implied. Put transaction boundaries around the complete unit of work that must be atomic, and consider isolation, retries, and side effects according to the actual database. Do not claim atomicity across external services without an explicit coordination design.
- Preserve useful error context while mapping failures to stable API responses. Avoid leaking stack traces, SQL, secrets, or internal identifiers to clients. Use the application's logging and tracing conventions with appropriate request context and data minimization.
- Handle asynchronous provider failures at boundaries that can recover or translate them. Ensure background or fire-and-forget work has explicit ownership, failure observation, and lifecycle behavior.

### Testing and completion

- Use unit tests for provider logic, integration tests for module wiring and persistence boundaries, and end-to-end tests for HTTP contracts and guards as appropriate to the change. Follow existing test utilities and avoid tests coupled only to decorator metadata.
- For endpoint verification, exercise the actual configured DTO validation pipeline with invalid and valid requests; exercise authentication and resource authorization through guard/controller/provider wiring; compare observed runtime responses with OpenAPI; and test transaction isolation and failure/rollback behavior where persistence changes. Do not claim runtime behavior from decorator inspection alone.
- For endpoint changes, use this bounded integration checklist where applicable: (1) submit invalid DTO values and confirm the actual `ValidationPipe` is active with the configured transform/whitelist behavior; decorators alone do not enforce runtime validation; (2) verify authentication establishes identity and separately test resource-level ownership/permission decisions; (3) exercise the real guard/controller pipeline, including unauthenticated, forbidden, and allowed requests; (4) compare generated OpenAPI schemas/status responses with observed runtime responses; (5) assess compatibility for existing consumers and document intentional contract changes/migration expectations; (6) exercise persistence and transaction boundaries using the project's integration test setup, including rollback/failure behavior relevant to the change; (7) confirm exceptions map to stable safe response shapes without leaking internals.
- Treat API evolution as a consumer contract: preserve compatible response/request behavior where required, make breaking changes explicit, and follow the project's deprecation or versioning approach rather than introducing a framework-wide versioning scheme by default.
- Check request and response compatibility against actual producer and consumer versions, including runtime validation, schemas and generated clients; plan rollout or migration for breaking changes.
- Run relevant lint, type-check, unit/integration/e2e tests, and build commands available in project scripts. Completion means contracts, validation, auth boundaries, and failure behavior are covered for the change, observed checks are reported, and unresolved assumptions are explicit.

Scope: this skill does not mandate an ORM, database, authentication package, deployment platform, or layering pattern. Follow project instructions and installed NestJS conventions first; if framework versions differ across packages, verify the exact package/API being changed.
