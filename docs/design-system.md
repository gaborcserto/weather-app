# Frontend design system

Weather App uses the Ocean & Sky visual direction. Global SCSS in `apps/frontend/src/styles/` defines semantic color and spacing tokens; component styles remain with their components. Controls use a distinct contrast-aware border token. Layouts use responsive grid for dashboard panels and flexbox for controls. System fonts avoid external requests.

The theme service stores explicit light and dark choices in local storage when available. System mode removes the explicit choice and uses `prefers-color-scheme`; CSS custom properties apply the same component styles to both themes. Reduced-motion preferences shorten transitions and animations.

The shell uses native labeled controls, a skip link, visible focus, and a footer that follows the main content. Dashboard panels accept presentation data through inputs; no fixture data is loaded by the production entry. `PanelStatus` supplies loading, empty, unavailable, refresh, stale, offline and error presentation. Current weather and forecast state are independent; optional favorites and news sections are hidden when inactive or empty. The forecast controls prepare the future chart integration.

Lucide interface icons use selective Ng Icons registration. Local static Meteocons SVGs and their license are in `apps/frontend/public/weather-icons/`. Weather-specific data mapping and provider attribution belong to integration phases. English and Hungarian interface messages are centralized in the language service; data providers must supply appropriately localized presentation values without translating names or original news content. The longer-term localization architecture remains an integration decision.

Fixture-based Edge checks covered four optional-section combinations at mobile, tablet and desktop widths in both themes. Sampled keyboard focus, select operation, color contrast, reduced motion and automated axe-core checks passed after the control-border contrast fix. These checks do not establish full WCAG conformance. Comprehensive screen-reader testing and the full WCAG 2.2 AA audit are Phase 12 gates; accessibility requirements and feature-level checks continue in every phase.
