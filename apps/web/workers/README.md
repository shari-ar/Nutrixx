# Browser workers

This directory contains browser-only background computations.
The [catalog installer](catalog-install.worker.ts) verifies and stores one
static part at a time. See [catalog delivery](../public/catalog/README.md).
`nutrient-prominence.worker.ts` builds or reuses the active-catalog nutrient
prominence index and returns only two meal signature cards or one bounded food
ranking. Its disposable client terminates the worker after success, failure,
cancellation, or timeout.
`next-meal-preparation.worker.ts` opens local IndexedDB, prepares the active
catalog and nutrition context, ranks and independently reviews the next meal,
and saves the validated run. The UI receives only its compact outcome. The
same worker validates and reloads saved runs for the planning page.
The [Planning workspace](../components/planning-workspace.tsx) uses failure
codes to offer recovery for unreadable inputs, ranking, review, and local saves.
Verified saved views are read without rewriting the same projection. On a
cache miss, the worker reuses the rebuilt projection for storage and display.
Recommendation work reports checkpoints and asks the caller for permission to
begin the atomic local write. The caller can cancel preparation before that
boundary; after it, the worker reports the publication result. See the
[typed outcome contract](../../../docs/engines/next-meal-contract.md#typed-outcome).
It also reads one candidate's verified explanation from the canonical run only
when the user opens that ranking disclosure.
Pagination unmounts the previous result rows and aborts any unfinished
explanation request, which terminates its disposable worker immediately.
Closing an explanation disclosure uses the same cancellation boundary.
Planning workspace teardown terminates active recommendation, reload, and
selection operations. Repeated snapshot loads replace and terminate their
predecessors. Dashboard summary teardown also aborts its disposable load. The
development acceptance panel cancels its benchmark worker on teardown or
before starting a replacement measurement.
`next-meal-acceptance.worker.dev.ts` exclusively owns development acceptance
measurement and is absent from production builds.
The caller serializes planning operations and gives each operation a disposable
worker. It terminates the worker immediately after a result, an error, or the
watchdog limit so large catalog graphs cannot remain attached to the UI. A
newer recommendation also aborts the active recommendation worker before its
replacement starts. A saved-run load first compacts and refreshes its
disposable display view, then falls back to canonical validation when the view
is unavailable or invalid.
Catalog classification and scoring begin with a conservative eight-entry cold
start, time their real work independently, and adapt subsequent chunk sizes to
the current device. A later run starts at half its locally retained phase hint
and benchmarks again. The worker yields between chunks and reports actual
processed and total entry counts without changing ranking quality.

[Nutrixx Web](../README.md)
