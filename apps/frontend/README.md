# Frontend

The Angular frontend (workspace `web`) renders the dashboard, Favorites and News pages and a full-page error route. It calls the Gateway only through the same-origin `/api` prefix; `ng serve` proxies it to `http://127.0.0.1:3000` (`proxy.conf.json`). Feature data comes from the Gateway's Weather, Geocoding, Calendar and News endpoints, and Chart.js is loaded lazily for the forecast chart.

Styles are SCSS with semantic custom properties in `src/styles/`; components own their layout styles. The theme follows the system preference until the user picks light or dark. English and Hungarian interface messages are a centralized catalog in `src/app/i18n/`. Language, theme, temperature unit, last location, favorites and enabled news sources are stored in one versioned localStorage document. Lucide interface icons use selective Ng Icons registration; the weather icons are local Meteocons by Bas Milius under the MIT license in `public/weather-icons/LICENSE.txt`.

From the repository root, use `npm run dev` to start the frontend with the Gateway and services, or `npm run dev --workspace web` for the frontend alone. Verify with `npm run test --workspace web`, `npm run typecheck --workspace web` and `npm run build --workspace web`.

For visual development without the backend, `npm run dev --workspace web -- --configuration fixtures` serves a separate Angular entry in `browser-fixtures/`, which replaces the Gateway with invented data selected by query parameters (for example `?favorites`, `?news=all`, `?theme=dark` or `?lang=hu`). The fixtures are not imported by the production entry point. See the [design system](../../docs/design-system.md) for the full parameter list and the [development guide](../../docs/development.md) for Gateway access, preferences and verification.

Client-side error routes display a page but do not set HTTP response status codes. Accessibility checks so far are sampled and automated (see the [design system](../../docs/design-system.md)); they do not establish WCAG 2.2 AA conformance or replace assistive-technology testing.
