# Weather App framework implementation

Use the relevant section during implementation. The [engineering policy](engineering-quality.md) owns structural review thresholds and exceptions. The framework skills own supported mechanisms, and [shared contracts](contracts-organization.md#provider-independence) own application semantics.

## Planning examples

- **Small change.** A forecast panel label belongs to its presentation and the existing bilingual catalog. Inspect the panel and verify both languages. A new component or shared formatter is justified only by an independent presentation responsibility or repeated formatting contract.
- **Substantial feature.** For location search, identify who owns the draft query, who commits a selected location, who calls the Gateway and who renders loading, empty and error states. Trace selection into weather and calendar consumers. Capture request cancellation, stale-response behavior and successful-empty versus failure tests in the existing plan. Keep a cohesive selection implementation local until independent consumers need a shared contract.
- **Shared boundary.** Weather and Calendar may both consume a proven bounded transport helper from backend-common. Their freshness rules and provider mappings belong to their services. A new shared abstraction is useful when consumers share semantics and lifecycle, rather than only similar code.

## Angular

The existing app uses standalone components, explicit OnPush in the dashboard and lazy route components. Preserve the current routing, rendering and change-detection setup within ordinary feature work. Follow the [Angular skill](../.agents/skills/angular-developer/SKILL.md) and load the references for the actual decision. Apply the [language API-currency guidance](../.agents/skills/typescript-javascript/SKILL.md#boundaries-and-type-safety) to the installed Angular package and compiler. In particular, verify maturity and DI defaults before adopting examples that use newer service decorators, HTTP provisioning, resources or signal forms. Preserve suitable existing DI syntax and scope. New-app defaults apply to scaffolding.

Keep interaction and presentation local. A feature owner coordinates location selection and panel requests. Separate authoritative remote data from preferences such as units, favorites and enabled news sources. Derive local time and display values from the accepted data and locale. Keep Chart rendering and disposal with its UI owner and weather transformations with their data owner. Extract a reusable panel or service when it owns behavior, reuse or lifecycle. A component that only forwards inputs or a service that only forwards a call adds little. Scope shared state and injected services to their actual consumers.

Use signals for owned reactive state and derive presentation with computed values when appropriate. Keep suitable RxJS flows for HTTP or event streams. Convert once at the consumer when interoperation helps. Reserve effects for synchronizing with imperative systems such as storage or chart rendering and clean up owned work. Keep templates focused on rendering and interaction. Use stable list identity and inexpensive expressions. Move costly transformations out of templates and assess rendering costs before introducing memoization, caching or additional lazy boundaries.

For example, deriving a visible range keeps the chart and its controls in sync without another writable state value:

```ts
import { computed, signal } from '@angular/core';

const forecast = signal<readonly { id: string; temperature: number }[]>([]);
const visibleDays = signal(7);
const visibleForecast = computed(() => forecast().slice(0, visibleDays()));
```

Independent editable chart settings can remain writable. Keep consumption simple, for example use the derived rows in a list tracked by their stable IDs. Splitting controls and chart is useful when their rendering or lifecycle responsibilities can be understood independently. The [computed API](https://angular.dev/api/core/computed) describes the derivation.

For Gateway access, use the existing typed contract and an injectable data owner where it can own request configuration, integration or sharing. Keep provider-specific URLs and data outside the browser. Type arguments do not validate runtime data. For selection-driven reads, consider a single RxJS chain with `switchMap` when the latest selection should replace the previous request. Give the view one subscription owner, for example an async pipe or a supported Angular interop helper tied to the consumer lifecycle. Verify cancellation and duplicate request behavior with actual consumers. Mutations may need ordered completion. Interceptors belong to genuine cross-cutting behavior. See the [lifecycle API](https://angular.dev/api/core/rxjs-interop/takeUntilDestroyed).

Keep loading, refreshing, stale, successful-empty and failure states distinct where their semantics differ. Disabled optional panels must avoid requests. Use semantic HTML, accessible feedback, keyboard/focus behavior and reduced motion where applicable. Keep user-facing text bilingual with locale-aware formatting. Route browser details to Modern Web Guidance and accessibility guidance as applicable, and Angular integration to the Angular references.

## Gateway and service boundaries

The public HTTP Gateway owns request parsing, correlation, delegation over bounded private TCP, and public response/error mapping. Preserve liveness and readiness semantics. The Weather, Geocoding, Calendar and News services own their feature behavior and independent recovery. Their provider adapters validate external data and normalize it before it reaches application contracts or caches. Keep provider credentials, raw errors and protocol details within their owning boundary.

**Geocoding boundary example.** The current Gateway `src/geocoding/geocoding.controller.ts` parses the HTTP query, validates its shape and delegates through the typed search pattern with a deadline. The Geocoding service handler delegates to its application service and emits safe RPC codes. Provider normalization and positive/empty-result cache policy remain in Geocoding. A direct Gateway provider call would mix public routing with provider policy and break that ownership. An extra forwarding service is unnecessary while the route's transport handling is cohesive. Extract a shared route adapter only when there is a concrete common transport responsibility. These are contextual observations, with no endorsement of every implementation detail.

**Integration example.** A replacement forecast provider can keep retrieval, response checks and mapping in an existing adapter if each remains clear. Use the existing provider boundary for real substitution, and a concrete injected class for collaborators that do not need a token. Route stable failure reasons across TCP and translate to HTTP at the Gateway. Preserve independent sections and retained valid data on eligible refresh failures. Keep request budgets, cleanup and logging with their owners. Use the existing News registry and secured retrieval/parser boundaries for feed work.

Put genuinely shared request/response semantics and validators in contracts and genuinely shared infrastructure in backend-common. Feature policy stays in the owning service. Preserve explicit public exports and dependency direction. Keep current independent private TCP services and native Node.js development. Infrastructure such as Docker requirements, databases, Redis, brokers, discovery, Kubernetes or distributed tracing requires concrete project need and separate authorization.
