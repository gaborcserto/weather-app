---
name: nestjs
description: 'Develop, debug, or review NestJS modules, providers, controllers, validation, security boundaries, API contracts, and tests. Use for work that depends on NestJS conventions.'
---

# NestJS

## Instructions

Activate when the requested API or service work depends on NestJS modules, decorators, providers, lifecycle, or framework request pipeline. Do not activate for unrelated Node.js services. This guidance is independently usable; TypeScript/JavaScript guidance may complement it where available, but the project may use JavaScript and no additional skill needs loading.

### Framework conventions and dependency injection

- Inspect bootstrap wiring and nearby feature patterns before choosing a Nest mechanism. Apply the [language guidance on API currency](../typescript-javascript/SKILL.md#boundaries-and-type-safety) to the exact Nest packages in the target workspace, including its selected transport. Prefer supported public Nest DI, routing, validation and lifecycle mechanisms where sufficient. Check maturity before selecting experimental features.
- Use modules to declare feature boundaries and imports/exports intentionally. Keep controllers focused on transport concerns, providers on reusable application behavior, and inject dependencies through Nest's container. Avoid exporting providers broadly or introducing module cycles without a concrete need.
- Follow the project's established provider scope and lifecycle. Request-scoped dependencies can affect performance and propagation; use them only when request-specific state requires them.
- Keep orchestration and integration details in cohesive owners. Inject concrete classes where no meaningful substitution is needed. Use a runtime token for a real boundary or alternate implementation. Constructor dependencies should express actual collaboration. Review responsibility if they grow and keep legitimate DI visible.

### Contracts, validation, and security

- Distinguish public HTTP routes from private TCP handlers. Validate untrusted input at the owning boundary using the established runtime validators or the actual configured DTO/pipe pipeline. Check transformation and whitelisting where applicable. HTTP pipes cannot be assumed to run for TCP payloads. Validate external provider responses in their integration and normalize them before exposing application contracts.
- Keep controllers, DTOs, and OpenAPI documentation aligned. Use the project's Swagger/OpenAPI tooling when present and document relevant status codes, authentication requirements, and response shapes. Do not infer a guarantee from generated docs that runtime behavior does not enforce.
- Put authentication and authorization at server-side request or resource boundaries. Guards can establish identity or broad access policy; enforce resource-specific ownership and permissions in the layer that has the needed data. Do not rely on client checks or route obscurity.
- Use pipes for input transformation/validation, guards for access decisions, interceptors for cross-cutting request/response behavior, and exception filters for deliberate exception translation, consistent with existing setup. Avoid placing domain decisions in generic framework hooks when a provider can own them clearly.
- Keep secrets in the established configuration mechanism, validate required configuration at startup where practical, and do not log credentials or sensitive payloads.

### Persistence, errors, and observability

- Respect the existing database client and repository boundaries; no ORM or database is implied. Put transaction boundaries around the complete unit of work that must be atomic, and consider isolation, retries, and side effects according to the actual database. Do not claim atomicity across external services without an explicit coordination design.
- Preserve useful error context while mapping failures to stable API responses. Avoid leaking stack traces, SQL, secrets, or internal identifiers to clients. Use the application's logging and tracing conventions with appropriate request context and data minimization.
- Handle asynchronous provider failures at boundaries that can recover or translate them. Ensure background or fire-and-forget work has explicit ownership, failure observation, and lifecycle behavior.
- Keep provider errors, RPC failures and public HTTP status mapping at their respective boundaries. Preserve correlation, bounded deadlines, partial results and independent recovery where the contract supports them. Give connections, timers, caches and in-flight work a startup and shutdown owner. Establish an actual requirement before adding startup requests, polling, retries or persistent connections.

### Testing and completion

- Use unit tests for provider logic, integration tests for module wiring and persistence boundaries, and end-to-end tests for HTTP contracts and guards as appropriate to the change. Follow existing test utilities and avoid tests coupled only to decorator metadata.
- Exercise valid and invalid requests through the actual HTTP or TCP pipeline and verify safe errors. Where relevant, verify pipe options, authenticated and denied paths including resource authorization, OpenAPI alignment, and transaction isolation and rollback. Decorator inspection alone cannot establish runtime behavior.
- Treat API evolution as a consumer contract: preserve compatible response/request behavior where required, make breaking changes explicit, and follow the project's deprecation or versioning approach rather than introducing a framework-wide versioning scheme by default.
- Check request and response compatibility against actual producer and consumer versions, including runtime validation, schemas and generated clients; plan rollout or migration for breaking changes.
- Run relevant lint, type-check, unit/integration/e2e tests, and build commands available in project scripts. Completion means contracts, validation, auth boundaries, and failure behavior are covered for the change, observed checks are reported, and unresolved assumptions are explicit.

Scope: this skill does not mandate an ORM, database, authentication package, deployment platform, or layering pattern. Follow project instructions and installed NestJS conventions first; if framework versions differ across packages, verify the exact package/API being changed.

For Weather integration and Gateway work, see the [project boundaries and examples](../../../docs/framework-implementation.md#gateway-and-service-boundaries).
