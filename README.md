# Weather & News Dashboard

A planned bilingual weather and news dashboard. The current foundation contains an Angular application shell, a NestJS gateway, and four independent TCP services; weather, geocoding, calendar, and news features are not implemented yet.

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
