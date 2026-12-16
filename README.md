# Weather & News Dashboard

A bilingual Hungarian and English dashboard for weather, calendar information, and news. It shows current weather and forecasts, name days, public holidays, and headlines from selected news feeds. Search for a location or use your current position, save and reorder favorite locations, and choose a language, theme, and temperature unit. Preferences are stored locally in the browser.

## Screenshots

- [Dashboard — Light theme](docs/screenshots/dashboard-light.webp)
- [Dashboard — Dark theme](docs/screenshots/dashboard-dark.webp)
- [Dashboard — Mobile](docs/screenshots/dashboard-mobile.webp)
- [Dashboard — Tablet](docs/screenshots/dashboard-tablet.webp)
- [Favorite locations](docs/screenshots/favorites.webp)
- [News](docs/screenshots/news.webp)

## Technology and architecture

The project uses Angular, NestJS, TypeScript, npm workspaces, and Turborepo. The Angular frontend communicates with a REST API Gateway. The gateway connects to independent Weather, Geocoding, Calendar, and News services over private TCP. The frontend accesses the gateway through the same-origin `/api` prefix. Shared packages contain contracts and backend utilities. Local development runs native Node.js processes.

The frontend is in `apps/frontend`; the gateway and services are under `apps/backend`. Shared packages live in `packages`, development tooling in `scripts`, and maintained documentation in `docs`.

## Getting started

Use Node.js 24.15 or later within version 24, and npm 11.11 or later within versions 11–12. The repository specifies npm 12.2.2.

```sh
npm install
npm run dev
```

When every application is ready, `npm run dev` prints the frontend, Gateway and Swagger URLs resolved from the current configuration; it stops early with a clear message when a port is already in use. With the defaults, open the frontend at <http://localhost:4200>. The gateway listens on `127.0.0.1:3000` by default. TCP services use loopback ports 3001–3004. `npm run dev` loads an optional root `.env` file (copy [.env.example](.env.example) to start); variables already set in the shell take precedence. Other ways of starting the applications do not read the file.

## API documentation

Swagger UI is available at <http://localhost:3000/api/docs> and the OpenAPI document at <http://localhost:3000/api/openapi.json> during local development. See the [development guide](docs/development.md) for a request example, service behavior, configuration, and deployment considerations.

## Development commands

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run agents:validate
npm run tooling:test
npm run check:changed -- --dry-run
npm run check:all
```

Together these form the local quality gate that CI runs. Tests use Vitest. Formatting uses Oxfmt; linting uses Oxlint and ESLint. See the [development guide](docs/development.md) for verification details, [contract organization](docs/contracts-organization.md) for service boundaries, and [framework implementation](docs/framework-implementation.md) for implementation guidance.

For a human overview of agent-assisted engineering, see [agent engineering](docs/agent-engineering.md).

## Data sources and attribution

Weather, air quality, and location search use Open-Meteo; reverse geocoding uses Nominatim and OpenStreetMap data. Public holidays use Nager.Date, and news headlines come from selected publisher RSS feeds with links to the original articles. The application includes a local Hungarian name-day dataset. See the [development guide](docs/development.md) for provider configuration and attribution.

## Status and limitations

The application is intended for local, personal and non-commercial use. Before any public deployment, provider terms and limits must be validated, and publisher terms for news headlines and feed images reconsidered; see the [deployment requirements](docs/development.md#deployment-requirements). Accessibility checks so far are sampled and automated; comprehensive screen-reader testing and a full WCAG 2.2 AA audit remain outstanding.

## License

No project license is specified in this repository. Bundled weather icons have their own [license](apps/frontend/public/weather-icons/LICENSE.txt).
