# Hungarian nameday data foundation

The accepted reference is `.references/namedays.hu.json`; the byte-identical runtime copy is `apps/backend/services/calendar-service/src/namedays/data/namedays.hu.json`. It is UTF-8 JSON with ordered `MM-DD` keys and `primary` and `secondary` arrays of names. Nest copies it to `dist/namedays/data/namedays.hu.json`. Consumers should resolve it relative to their compiled module, not the current working directory. The Namedays module loads and validates the asset when its service is constructed.

The runtime asset is excluded from Oxfmt because its accepted SHA-256 verifies the exact reference bytes, including JSON whitespace. The exclusion also applies to explicit formatter paths and lint-staged. The integrity test checks the original bytes.

The planning records attribute the collection to [MEK / OSZK Kisokos – Névnapok](https://mek.oszk.hu/00000/00056/html/196.htm). The exact compilation process and redistribution permission have not been independently established; attribution alone is not permission. Redistribution and release remain blocked on rights verification. The original source comparison was not repeated, per the accepted planning baseline.

Inspection found 366 sorted date keys, 486 primary and 4,640 secondary entries, NFC names, no within-collection duplicates or primary/secondary overlap. Repeated names on different dates are valid. Both collections are empty only on February 29; this is a source characteristic, not proof of its intended convention. Multiple primary names occur, for example on February 27. The file is copied without modification; source array order is preserved and is not assumed to be alphabetical.

The dataset labels Mátyás February 24, Géza February 25, Edina February 26, Ákos and Bátor February 27, and Elemér February 28; February 29 is empty. This is consistent with ordinary-year labels, but the dataset itself does not establish a leap-year policy. The [OSZK-hosted calendar study](https://www.mek.oszk.hu/18700/18779/18779.pdf#page=32) describes historical variations, and the [OSZK-hosted Hungarian publication](https://epa.oszk.hu/02000/02024/00056/pdf/EPA02024_bortonujsag_2024_01.pdf#page=48) describes Mátyás moving to February 25. Tradition is not universal.

CAL-01B implements the existing planning baseline mapping once to dataset keys, independently for both collections:

| Actual date | Ordinary year source | Leap year source |
| ----------- | -------------------- | ---------------- |
| February 23 | 02-23                | 02-23            |
| February 24 | 02-24                | 02-29 (empty)    |
| February 25 | 02-25                | 02-24            |
| February 26 | 02-26                | 02-25            |
| February 27 | 02-27                | 02-26            |
| February 28 | 02-28                | 02-27            |
| February 29 | nonexistent          | 02-28            |
| March 1     | 03-01                | 03-01            |

The original empty 02-29 entry represents the inserted empty day in this implementation; retain it and do not merge it with 02-28. If its meaning or contents change, revisit the policy instead of silently discarding names. This interpretation is not a confirmed statement of the source's intent.

## Domain implementation

The Calendar module imports the independent Namedays module. Its service accepts a strict Gregorian YYYY-MM-DD date (years 0001 to 9999) and an uppercase two-letter country code. It validates the date even for unsupported countries, returns null for a valid unsupported country, and returns separate copied arrays for Hungary. The daily calendar aggregate always asks for Hungary, so every location receives Hungarian namedays; the standalone namedays endpoint keeps its country parameter. Leap years use the mapping above; ordinary dates and March 1 retain their keys. Validation runs when the asset is loaded, including date coverage, collection structure, NFC, duplicates, overlap, and the empty February 29 entry. Invalid or missing data prevents service initialization.

## Transport contract

`GET /api/v1/calendar/namedays?date=2024-02-24&countryCode=HU` calls the private TCP pattern `calendar.namedays.get`. The shared TCP request carries `date`, `countryCode`, and the gateway's `requestId`. Both boundaries validate the date and uppercase two-letter country code; missing, repeated, non-scalar, malformed, or unexpected HTTP query parameters are rejected. The supplied date is the selected location's local calendar date: the caller determines it using the location's time zone. Neither service substitutes its own date.

Successful HTTP and TCP responses include `date`, `countryCode`, and `supported`. Supported countries return `supported: true` and `primary` and `secondary` arrays, including empty arrays for the inserted Hungarian leap day. Unsupported countries return `supported: false` without arrays. HTTP returns 200 for either result. Validation failures produce HTTP 400; the Calendar TCP validation error is `INVALID_NAMEDAYS_REQUEST`. Unavailable downstream services map to 503 and TCP timeouts to 504, using the existing gateway error format and correlation ID. Unexpected internal details are not exposed.

Calendar integration tests exercise the real TCP handler, including mapping, invalid requests and safe unexpected errors. Gateway HTTP tests cover response variants, query validation, downstream failures and a nonresponsive call. A production-build smoke test exercised the gateway and Calendar processes together, including correlation and safe error responses.

The runtime build was exercised from a temporary directory containing the copied build, with production dependencies resolved from the workspace. This verifies asset path independence from the working directory and reference dataset; a standalone deployment package has not been verified. Redistribution permission remains a release blocker.
