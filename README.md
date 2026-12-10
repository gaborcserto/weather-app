# Weather & News Dashboard

A bilingual Hungarian and English dashboard for weather, calendar information, and news. The backend provides weather forecasts, location search, name days, public holidays, and selected news feeds. An Angular application shell is in place; connecting the dashboard features and completing the interface are planned.

## Technology and architecture

The project uses Angular, NestJS, TypeScript, npm workspaces, and Turborepo. The Angular frontend communicates with a REST API Gateway. The gateway connects to independent Weather, Geocoding, Calendar, and News services over private TCP. Shared packages contain contracts and backend utilities. Local development runs native Node.js processes.

## Getting started

Use Node.js 24.15 or later within version 24, and npm 11.11 or later within versions 11–12. The repository specifies npm 12.2.2.

```sh
npm install
npm run dev
```

When every application is ready, `npm run dev` prints the frontend, Gateway and Swagger URLs resolved from the current configuration; it stops early with a clear message when a port is already in use. With the defaults, open the frontend at <http://localhost:4200>. The gateway listens on `127.0.0.1:3000` by default. TCP services use loopback ports 3001–3004. Set any desired values from [.env.example](.env.example) in the process environment before starting the applications. The file is not loaded automatically.

## API documentation

Swagger UI is available at <http://localhost:3000/api/docs> and the OpenAPI document at <http://localhost:3000/api/openapi.json> during local development. See the [development guide](docs/development.md) for a request example, service behavior, configuration, and deployment considerations.

## Development commands

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

See the [development guide](docs/development.md) for verification details, [contract organization](docs/contracts-organization.md) for service boundaries, and [framework implementation](docs/framework-implementation.md) for implementation guidance.
