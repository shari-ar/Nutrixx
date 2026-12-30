# Web runtime services

The [catalog client](catalog-transfer.ts) runs the [worker installer](catalog-v2-install.ts).
The [catalog cache](catalog-v2-cache.ts) stores one bounded payload per part and
tracks the next part. See the [transfer standard](../../../docs/data/multisource-food-catalog.md#catalog-v2-browser-installation).
Clearing local data also removes partial transfers.

This directory contains browser-only service boundaries used by client
components. Services may coordinate approved Web Platform APIs and Nutrixx
adapters, but they must not contain presentation code or silently transmit
local-authority data.

`browser-storage.ts` is the single web boundary for storage status,
user-initiated persistence, verified export download and restore, and explicit
local-data clearing. Restore checks integrity and the starting profile before
offering an explicit replacement confirmation.

`browser-onboarding.ts` owns the one-time starting profile. `browser-stage-two.ts`
owns verified catalog installation and the local custom-food, recipe, and meal
workflows. Both remain browser-only and use the shared canonical repository.
`local-catalog-draft.ts` validates the development-only runtime draft pointer.
While the development workbench is active, the dashboard polls this pointer,
automatically verifies and activates each new revision, and visibly identifies
the exact local artifact without changing the tracked deployment catalog.
`next-meal-catalog.ts` enumerates the entire active installed food catalog and
current user-food and recipe revisions for next-meal classification. Its sorted
manifest covers every source entry, including entries with incomplete evidence.
The incremental catalog builder reuses the mapped immutable release inside the
short-lived planning worker and remaps only changed custom-food and recipe
revisions. `next-meal-catalog-cache.ts` keeps the verified mapping across page
visits as disposable IndexedDB data, keyed by release and mapping version. A
release change or owner change resets the worker mapping; low storage falls
back to rebuilding it from the authoritative reference release.
Catalog replacement first releases the mapped-catalog and planning-view
projections and drops the in-memory mapping. A verified already-active release
is idempotent. This prevents an update from retaining disposable copies of the
old catalog while IndexedDB stores the new authority.
`browser-nutrition-state.ts` connects the meal ledger and starting profile to
versioned local daily and rolling calculations. The optional US/Canada
reference-region choice and effective-dated nutrition-day time zone are retained
as canonical user-context records. The device's travel zone is proposed for
user review; only explicit confirmation schedules it at the next boundary.
Starting-profile edits preserve the original zone to keep historical days stable. Meal
corrections refresh derived snapshots; opening Nutrition reconciles them again
from authoritative meal history.
The same service stores the chosen activity category as canonical user context
and exposes the NASEM-based maintenance-energy estimate to the Activity route.
Nutrition snapshot recomputation shares an in-flight request within one store
and holds an exclusive origin-wide Web Lock per subject across tabs. Meal-change
recomputations use the same lock. A secure browser context provides the Web
Locks API used by the supported browser matrix.
`nutrition-context.ts` resolves exact catalog, custom-food, and recipe-version
composition for publication. It normalizes recognized observations to the
112-component register at this boundary, follows the verified catalog's source
order when equivalent observations exist, preserves unknown values, and
supports local recipe and meal nutrition snapshots entirely in the browser.
`meal-nutrition-presentation.ts` gives retained historical meals the same
canonical, human-readable view without rewriting their immutable revisions.
`food-component-presentation.ts` is the shared consumer-label boundary for
Food and Recipe views; source identifiers remain available only inside explicit
provenance disclosures.
`nutrient-prominence.ts` defines the catalog-comparison policy behind the two
dynamic Meal Detail highlights and nutrient food-ranking routes. It uses FDA
Daily Values, preserves limiting nutrients as watch-outs, rejects tiny rare
amounts, and separates stable food comparison from personalized planning.
`nutrient-prominence-cache.ts` retains only a disposable index keyed by the
active catalog manifest and policy version. `nutrient-prominence-client.ts`
owns the cancellable worker boundary so full-catalog analysis never blocks the
route UI.

`usda-cooking.ts` exposes pinned USDA Release 6 nutrient-retention treatments,
Release 2 meat/poultry weight yields, and a small, audited set of Handbook 102
weight yields for legumes, vegetables, and grains. The generated
`usda-ndb-crosswalk.json` maps catalog FDC IDs to SR Legacy NDB numbers; yield
rows match raw-food NDB identity and preparation method. Linked preparation
steps suggest a treatment and yield only when each match is unique. Published
recipes retain each USDA rule and version. A measured final weight supports
recipes without a defensible weight-yield match.

`food-price-examples.ts` adds three illustrative USD-per-100-g prices to exact
foods in the pinned catalog at read time. The verified USDA artifact remains
unchanged; custom foods can store the same optional field in local user data.
The examples are Fuji apple (`$0.4`), fresh whole egg (`$0.6`), and whole milk
without added vitamins (`$0.2`) per 100 g. These values demonstrate the field
as fixed product examples.

`next-meal-input.ts` builds the one-next-meal request from the local catalog,
accepted meals within each cited temporal-rule window, applicable reference
targets, and optional inventory. It applies the versioned temporal-policy
contract, keeps short-history qualification with the frozen run, and uses the
[interim rolling 24-hour baseline](../../../docs/decisions/ADR-0016-history-aware-next-meal-constraints.md#interim-24-hour-lookback)
for comparisons against daily reference targets.
`browser-planning.ts` delegates recommendation creation and saved-run loading
to the browser worker. A Web Lock covers the automatic freshness check and
refresh across tabs, and the worker client holds a separate origin-wide lock
until it terminates the worker. The [meal store](browser-stage-two.ts) notifies
Planning after committed meal changes. See the
[lifecycle decision](../../../docs/decisions/ADR-0018-next-meal-lifecycle-and-inventory.md).
`browser-planning-core.ts` owns the local recommendation,
selection, data and time freshness, independent review, persistence, and the
explicit actual-consumption handoff to the meal ledger. The core runs inside
the worker for creation and loading. After independent review, the persisted
ranking contains only each candidate key, exact score, and rank; actionable
portion data and scientific details remain in the separately verified evidence.
`next-meal-catalog.ts` groups records for each food in one pass while
preserving input order. The [Stage 4 acceptance protocol](../../../docs/quality/stage-4-local-planning-acceptance.md#exit-criteria)
defines how to verify the complete ranking.
The [onboarding store](browser-onboarding.ts) saves eligibility and Planning
preferences as a profile revision. The [input builder](next-meal-input.ts)
freezes the chosen lookback and applicable daily limits for independent review
and replay. See the [next-meal contract](../../../docs/engines/next-meal-contract.md).
The [planning core](browser-planning-core.ts) distinguishes undisclosed
eligibility from a declared out-of-scope profile in its outcome. The
[workspace guidance](../components/planning-guidance.ts) presents the reason
and links to settings.
Clearing a selection revises its intention under the planning lock. Actual
meal logging keeps the chosen food or recipe and consumption time separate
from the proposed item and selection time. See the
[next-meal lifecycle](../../../docs/decisions/ADR-0018-next-meal-lifecycle-and-inventory.md).
The planning store saves explicitly confirmed personal inventory as a separate
local revision. The request builder freezes that revision and its expiration
instants for restricted ranking and replay.
A run expires after 15 minutes or an
earlier applicable temporal boundary. `next-meal-preparation-client.ts` carries
only compact outcomes across the UI boundary. Each serialized operation owns a
disposable worker that terminates as soon as its result arrives, releasing the
mapped catalog immediately. A newer recommendation aborts and terminates its
still-running predecessor before entering the serialized worker boundary, so a
superseded result cannot reach the UI or survive the replacement run. The
disposable `next-meal-display-cache.ts` stores a digest-checked UI projection
that omits unranked candidate composition and full per-candidate comparison
evidence. A canonical transaction, active
catalog release, policy release, or expiry invalidates its fast-load path;
canonical data remains the authority and rebuilds a missing or invalid
projection. Saving a projection evicts every prior local owner view, and a
failed revision, release, policy, or digest check removes the stale entry
instead of retaining dead IndexedDB data. The mapped-catalog cache follows the
same single-active-release rule and evicts a mismatched or invalid mapping.
Disposable planning projections expire after seven days and are removed on
their next read. Device-specific chunk hints expire after 30 days and are
relearned from conservative measurements.
`next-meal-evidence-report.ts` turns one independently validated candidate
explanation into a local-only, versioned JSON audit report. Its RFC 8785
canonical content is sealed with SHA-256; verification detects any later
change to the decision, calculation, source, policy, window, or meal evidence.
The client retains only bounded, non-sensitive classification and scoring
chunk recommendations in origin-local storage. A first run starts at eight
entries; later runs start at half the last measured recommendation and continue
adapting inside the worker, avoiding both a blind cold start and stale trust in
an earlier device-load measurement.
The planning view renders ranked and evidence-limited entries in fixed-size
pages, replacing rather than accumulating DOM rows. Opening a ranking
disclosure asks a disposable worker for that candidate's verified evidence;
the detailed data and DOM remain absent until requested and are reused while
that mounted row remains open. Leaving its result page aborts and terminates an
unfinished explanation worker before the row unmounts. Closing the disclosure
does the same; reopening it starts a fresh bounded request.
Leaving the Planning workspace cancels its reload and selection workers. An
active recommendation continues and reports through the
[shared activity store](planning-activity.ts), which keeps the header and
Planning in sync across routes and tabs. See the
[progress and cancellation contract](../../../docs/engines/next-meal-contract.md#typed-outcome).
A newer snapshot load cancels its predecessor, and the
Dashboard summary cancels its load when it unmounts. Completed, failed, timed
out, and canceled clients detach worker handlers before termination. The
development-only acceptance workspace applies the same lifecycle boundary to
benchmark workers and superseded measurements.
Planning and catalog-installation progress surfaces provide explicit Cancel
actions. Cancellation aborts downloads and disposable workers before
activation; an activation already committed completes its derived-cache
cleanup and remains authoritative.
`browser-outcome-feedback.ts` stores optional weight and transcribed lab
observations as separate local user-context records. Its descriptive summaries
stay outside the next-meal input and recorded-intake calculation paths.
`browser-planning-core.ts` records each READY publication as a canonical
feedback trial. Append-only selection, consumption, and supersession events
feed an observation-only engine-version cohort report. Meal-ledger
reconciliation restores a derived consumption link before reporting or
replanning.
The same atomic publication stores a canonical HiGHS MILP Shadow Solver
comparison. The disposable planning worker loads the pinned same-origin
WebAssembly asset, solves the binary lexicographic model, and terminates after
publication. The active run retains a compact agreement summary, while the
complete immutable report records engine and model identity, optimality,
status, feasible-set, recommendation, order, top-k, and rank-delta evidence
under primary-only publication authority.
See the
[Free next-meal contract](../../../docs/engines/next-meal-contract.md).
The [outcome contract](next-meal-outcome.ts) links request and run identities
to results and progress. The [worker client](next-meal-preparation-client.ts)
returns a typed cancellation or search limit with its last checkpoint.
Bounded previews are independently validated and remain display-only.
The [restriction mapper](next-meal-restrictions.ts) freezes exact profile
exclusions and supported allergen labels into the
[Planning contract](../../../docs/engines/next-meal-contract.md#catalog-classification-and-ranking).
The input builder requires a separately sourced target amount for an elapsed
window; the bundled policy uses daily references.
`next-meal-acceptance-fixture.ts` pins the adult request and catalog digest
shared by the isolated full-catalog Node audit and development-browser
measurement. `next-meal-acceptance-client.dev.ts` is the development-only
browser boundary for that measurement and is absent from production builds.
`next-meal-full-catalog.acceptance.ts` writes a private result to
`.temp/stage-4-acceptance/` when `npm run acceptance:stage4` runs.

[Food photo handling](food-photos.ts) prepares local attachments and resolves
static catalog assets according to the
[photo contract](../../../docs/data/multisource-food-catalog.md#food-and-recipe-photos).

[Nutrixx Web](../README.md)
