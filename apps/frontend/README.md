# Frontend

The Angular frontend uses SCSS with semantic custom properties in `src/styles/`. Components own their layout styles. The theme preference supports system, light and dark modes and stores explicit choices locally when storage is available. The language selector currently uses a small centralized English/Hungarian message catalog; the longer-term Angular localization decision remains open.

Ng Icons provides selectively registered Lucide interface icons. Error-page weather illustrations are local static Meteocons by Bas Milius, distributed under the MIT license in `public/weather-icons/LICENSE.txt`.

The dashboard currently shows unconnected empty states. Location search, live weather, forecasts, favorites, news and calendar integrations are not implemented. Client-side error routes display a page but do not set HTTP response status codes.

From the repository root, use `npm run dev --workspace web` for development and `npm run test --workspace web` or `npm run build --workspace web` for verification.

Dashboard panels accept presentation data and module state through component inputs; the production route does not supply demonstration data. Tests provide deterministic examples for all optional section combinations. The weather panel can show loading, refresh, stale, offline and error messages while keeping supplied cached data visible. Provider integration must validate and localize its content before passing it to the UI.

The responsive layout uses grid for panels and optional sections, with flex layouts for controls. Native selects, labeled controls, a skip link, focus-visible outlines, semantic landmarks and reduced-motion styles form the accessibility baseline. Browser and assistive-technology verification remains necessary; this implementation is not a claim of WCAG conformance.

For visual development, `npm run dev --workspace web -- --configuration fixtures` serves a separate Angular entry in `browser-fixtures/`. Add `?favorites`, `?news`, or `?favorites&news` to choose optional panels. The fixtures are illustrative, contain no live data, and are not imported by the production entry point.

The fixture dashboard was checked in Edge at 320, 768 and 1440 CSS pixels in light and dark themes. Automated axe-core checks on the populated dashboard found no violations for the selected WCAG tags; keyboard focus and reduced-motion behavior were also sampled. These checks do not establish full WCAG conformance or replace assistive-technology testing.
