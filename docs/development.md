# Development notes

The gateway provides liveness at `GET /api/health` and readiness at `GET /api/ready`. The connectivity routes `GET /api/v1/{weather,geocoding,calendar,news}/ping` return a service name. They do not provide domain data. Internal TCP transport requires private networking outside local development.

Husky runs lint-staged and affected workspace checks after `npm install`. Before the initial commit, lint-staged cannot create its usual backup; review staged changes and keep a separate backup of partially staged files. GitHub Actions uses the root lockfile; remote Actions, Dependabot and CodeQL runs still need verification after the first push. Local actionlint was unavailable.

The last foundation audit reported 10 moderate findings in Jest development dependencies (glob/minimatch), including resource exhaustion from hostile patterns and an escaping issue. The production-only audit reported no findings. Recheck upstream fixes before changing Jest. No forced upgrades or blocked installation scripts were approved. Provider validation and RSS licensing remain open integration gates.
