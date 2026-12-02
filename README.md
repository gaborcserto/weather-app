# Weather & News Dashboard

A planned bilingual weather and news dashboard. The current foundation contains an Angular application shell, a NestJS gateway, and four independent TCP services. Weather provider integration and resilience are implemented in the Weather Service; gateway weather routes and the other data integrations remain future work.

## Architecture

The Angular frontend communicates through the HTTP gateway, which connects to the Weather, Geocoding, Calendar, and News services over private TCP. npm workspaces and Turborepo coordinate the applications and shared packages. Local development runs native Node.js processes; Docker is deferred to optional deployment work.

- `apps/frontend`: Angular application
- `apps/backend/api-gateway`: HTTP gateway
- `apps/backend/services/`: independent TCP services
- `packages/`: shared contracts, backend utilities, and lint configuration

## Getting started

Requirements: Node.js `>=24.15.0 <25` and npm `>=11.11.0 <13` (the repository specifies npm 12.2.2).

```sh
npm install
npm run dev
```

Open <http://localhost:4200>. The gateway defaults to `127.0.0.1:3000` and the four TCP services to loopback ports 3001 through 3004. The [environment example](.env.example) lists overrides; set them in the process environment before starting the applications, as the example is not loaded automatically.

## Development commands

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

See [development notes](docs/development.md) for connectivity endpoints, hooks, and verification limitations, and [agent skills](docs/agent-skills.md) for engineering guidance.

## Weather Service resilience

The Weather Service implements provider access, normalization, a bounded per-process cache and stale fallback. The gateway exposes the Weather API documented below. Frontend integration remains future work. The default cache TTL is 15 minutes; on refresh failure current weather is retained for less than six hours and forecast for less than 24 hours from retrieval. A forecast-only `WeatherResult` identifies unavailable current data with `current: null` and `currentStatus: 'unavailable'`; section freshness keeps original retrieval times. Successful refresh replaces the cached response.

Configuration is read from the Weather Service process environment:

| Variable                         |                 Default | Bounds or meaning                                                    |
| -------------------------------- | ----------------------: | -------------------------------------------------------------------- |
| `WEATHER_CACHE_TTL_MS`           |                  900000 | 1–900000                                                             |
| `WEATHER_CACHE_RETENTION_MS`     |                86400000 | 86400000–604800000, at least TTL                                     |
| `WEATHER_CACHE_MAX_ENTRIES`      |                     500 | 1–10000                                                              |
| `WEATHER_PROVIDER_CONCURRENCY`   |                       4 | 1–100                                                                |
| `WEATHER_PROVIDER_PENDING`       |                      20 | 0–1000                                                               |
| `WEATHER_PROVIDER_DEADLINE_MS`   |                    2800 | Positive integer, less than `TCP_TIMEOUT_MS`                         |
| `WEATHER_PROVIDER_BUDGET_MINUTE` |                      60 | 1–600 attempts per rolling minute                                    |
| `WEATHER_PROVIDER_BUDGET_HOUR`   |                    1000 | 1–5000 attempts per rolling hour                                     |
| `WEATHER_PROVIDER_BUDGET_DAY`    |                    4000 | 1–10000 attempts per rolling day                                     |
| `OPEN_METEO_TIMEOUT_MS`          |                    5000 | 1–30000 per provider request, also bounded by the operation deadline |
| `OPEN_METEO_BASE_URL`            | Open-Meteo forecast URL | HTTPS outside tests; redirects are rejected                          |

Configure the same `TCP_TIMEOUT_MS` in gateway and Weather Service environments, leaving transport overhead between the operation deadline and gateway timeout. Each provider attempt consumes budget, including retries. A 429 starts a cooldown using `Retry-After`, or 60 seconds when absent; fresh cache hits continue during cooldown. Limits and cooldown are process-local, reset on restart and do not coordinate replicas or other applications sharing an IP. They count requests, not provider-specific weighted request units, so they cannot guarantee compliance with provider quotas. Check [Open-Meteo terms](https://open-meteo.com/en/terms) and the account's actual usage before deployment; provider validation remains open. No live exhaustion tests have been performed.

## Weather API

Both `GET /api/v1/weather` and `GET /api/v1/weather/current` require `latitude`, `longitude`, `name`, `country`, and an uppercase two-letter `countryCode`. Use decimal WGS84 coordinates in the ranges −90 to 90 and −180 to 180. Names and countries must contain 1–100 characters without surrounding whitespace.

The full route returns current weather and the daily forecast. When only stale forecast data is available, it returns `current: null` and `currentStatus: "unavailable"`. The current route returns a compact summary with current freshness, or HTTP 503 if current data is unavailable. Fallback preserves original retrieval timestamps.

`POST /api/v1/weather/current/batch` accepts a JSON object with a `locations` array of 1–10 location objects using the same fields and JSON numbers for coordinates. HTTP 200 returns an ordered `results` array. Each entry has either `status: "available"` and summary `data`, or `status: "unavailable"`.

Invalid input returns HTTP 400 (`INVALID_REQUEST`), service errors return 503 (`SERVICE_UNAVAILABLE`), and gateway TCP timeouts return 504 (`SERVICE_TIMEOUT`). Error bodies contain `statusCode`, `code`, `message`, `requestId`, and `retryable`. The gateway forwards a valid `x-request-id` or generates one, and returns it in the response header.

The local Phase 3 acceptance run used the built gateway and all four TCP services with a deterministic loopback provider. A separate single-request Open-Meteo smoke test for Budapest returned 14 daily forecasts and normalized the location timezone and solar times. When running through Turbo, export the Weather Service settings above in the launching environment. Turbo forwards the Open-Meteo settings and the WEATHER_CACHE_* and WEATHER_PROVIDER_* families to development processes.
