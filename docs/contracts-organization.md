# Shared contracts

`@weather-news/contracts` retains its package-root public entrypoint. Common infrastructure and geographic types live under `common`; Weather, Geocoding, and Calendar own their models, patterns, and validation where applicable. Internal modules import directly from their owning modules; consumers continue importing from the package root.

`DataFreshness` describes the retrieval time, stale time, and stale flag used by both Weather and Geocoding. `WeatherFreshness` remains an exported interface extending that shape for existing consumers. This extraction changes neither freshness calculations nor response fields.

Existing type conventions are intentionally preserved: nameday responses use readonly properties and arrays, while older Weather and Geocoding contracts generally use mutable properties and arrays. Naming also differs between `WeatherResult`, `GeocodingSearchResponse`, and `NamedaysResponse`. Harmonizing these conventions would require a separate consumer compatibility review; this refactoring does not impose a migration. The two validation error classes retain their existing names, messages, and runtime behavior, including their different `Error.name` behavior.
