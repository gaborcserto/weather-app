---
name: performance-review
description: Investigate measured frontend, backend, or test performance issues and assess proposed optimizations.
---

# Performance

Start with the user-visible symptom and inspect the owning application's existing rendering and data-loading path. Measure or reproduce before optimizing; avoid speculative memoization and broad rewrites. Inspect repeated rendering, expensive derived work, list size, image loading, client bundle imports, unnecessary requests and concurrency. Keep data access within the owning workspace and preserve authorization and response contracts.

Verify with the narrowest reliable reproduction or profiling evidence, then run relevant workspace checks. Compare equivalent conditions and separate setup, cache and execution costs. Preserve correctness, accessibility, recovery and useful failure visibility while optimizing. For web platform decisions use the installed Modern Web Guidance and Angular skills; for CI timing use ci-performance.
