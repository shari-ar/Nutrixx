# Free next-meal recommendation contract

| Field         | Value                                         |
| ------------- | --------------------------------------------- |
| Status        | Accepted target contract                      |
| Audience      | Engine, web, data, quality, nutrition science |
| Owner         | Nutrixx Optimization Engineering              |
| Last reviewed | 2026-11-07                                    |

This is the single normative Stage 4 contract for the Free local recommendation
engine. It specializes [the optimizer overview](optimizer.md) and implements
[history-aware constraints](../decisions/ADR-0016-history-aware-next-meal-constraints.md),
[complete catalog ranking](../decisions/ADR-0017-complete-local-next-meal-ranking.md),
[the next-meal lifecycle](../decisions/ADR-0018-next-meal-lifecycle-and-inventory.md),
and [the Free quality floor](../decisions/ADR-0019-free-next-meal-quality-floor.md).
The recommendation concerns **one upcoming eating occasion**. As specified by
[the normative planning doctrine](next-meal-planning.md), the engine may
simulate a multi-opportunity continuation to prevent a myopic next action, but
it publishes no commitment for later meals. The system replans from the user's
actual next intake. Capability tiers may change computation and validated model
availability without changing this product meaning.

## Boundary and identity

The application freezes a storage-neutral input snapshot. A browser worker
computes a typed outcome; an independently implemented validator verifies
published results. The application persists the immutable run and handles the
user's later selection and consumption commands. Each boundary uses canonical
decimal quantities, explicit units and edible bases, stable IDs, UTC instants,
an effective IANA time zone, exact source revisions, and versioned policies.

The target wire format is `nutrixx.next-meal-recommendation`, with
`schemaVersion: 1`. This identifies one private-MVP contract rather than a
compatibility chain. Before the first public release, the existing planner
implementation is replaced in place; Git history retains its earlier shape.

| Identity         | Meaning                                                               |
| ---------------- | --------------------------------------------------------------------- |
| `requestId`      | Idempotent identity of one requested next-meal evaluation.            |
| `runId`          | Identity of one immutable execution attempt for that request.         |
| `ownerSubjectId` | Local canonical subject; every referenced user record has this owner. |
| `candidateKey`   | Stable food-or-recipe identity plus exact revision within the run.    |
| `intentionId`    | Separate, revisable user selection from a validated run.              |
| `mealId`         | Authoritative consumed-meal identity created by explicit logging.     |

## Frozen input

`NextMealInput` is a strictly validated record. Its top-level fields and
required nested facts are:

| Field                   | Required facts                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `request`               | Format, schema version, request/owner IDs, capture instant, effective nutrition-day policy and time zone, and one upcoming eating occasion.                                                                                                                                                                         |
| `eligibility`/`profile` | Exact profile/restriction revisions, eligibility result and reasons, declared exclusions, preferences, and their evidence.                                                                                                                                                                                          |
| `recordedIntake`        | Accepted meal and correction revisions overlapping the maximum active lookback, event instants, edible quantities, resolved nutrient observations, unknown reasons, and source revisions.                                                                                                                           |
| `temporalRules`         | Exact policy release; for each active nutrient/reference comparison: nutrient, population, reference type/release, source scope, time basis, window or period count, aggregation, unit, separate reference and horizon citations, minimum known-meal count, early-history treatment, limitations, and rule version. |
| `targets`               | Applicable targets and hard limits with their source scope, units, horizon, approval state, and release IDs.                                                                                                                                                                                                        |
| `catalogManifest`       | Every active installed food/recipe release and current user-food/user-recipe revision included in the census, with stable identity and content digest.                                                                                                                                                              |
| `candidateFacts`        | For every catalog entry: source identity/revision, preparation and edible basis, supported portions and bounds, composition and provenance, restriction evidence, and recipe ingredient requirements where applicable.                                                                                              |
| `inventory`             | Explicit `ALL_CATALOG` or `AVAILABLE_ONLY` mode; the latter carries exact inventory revision, item identity, edible quantity/unit, preparation state, and material matching uncertainty.                                                                                                                            |
| `forecast`              | Planning horizon, future eating opportunities, scenario assumptions, continuation constraints and terminal-state policy; these are simulation inputs rather than promised meals.                                                                                                                                    |
| `policy`                | Exact classification, constraint, objective hierarchy, scoring, tie-break, validation, solver and worker-budget policy versions.                                                                                                                                                                                    |

The catalog snapshot may use immutable content-addressed local blobs referenced
by the manifest, while the input fingerprint covers their ordered identities
and digests. A run resolves and verifies every required blob before declaring
complete coverage. Pagination and worker batching change memory usage while
preserving the logical full-catalog snapshot.

After independent ranking review, the active adapter creates and validates the
solver-neutral State → Action → Constraint → Objective → Outcome chain. The
canonical run retains the domain-model version, adapter version, problem and
state identities, and a content hash of that exact chain.

Recorded meals are the intake authority. Suggestions, intentions, and gaps in
logging contribute no inferred intake. Each temporal comparison uses its own
source-backed window; the effective nutrition-day boundary and elapsed-time
windows are distinct. Short available history follows the rule's explicit
`provisional-comparison` or `omit-rule` treatment after its minimum known-meal
count is met. A provisional comparison retains its shorter observed span and
qualification in the explanation. Unknown nutrient composition, unmatched
units, and unsupported references produce explicit evidence states. Biological
residence time alone supplies no intake-comparison rule. A hard upper limit
uses its declared horizon and source scope, independently of earlier deficits.
The published recommendation states the assumption of complete user logging
without requesting a separate confirmation. Its dietary estimate makes no
claim about measured body stores.
An explicit `minimumKnownMeals: 0` rule can support a first-meal estimate from
an empty accepted ledger under that displayed logging assumption. A recorded
meal with unknown nutrient composition remains unresolved rather than becoming
a zero-valued observation.

The versioned temporal-policy contract classifies a rule's recorded evidence
as full-horizon available, provisional short history, omitted short history,
insufficient recorded intake, or unresolved composition. Full-horizon
availability means tracking began by the window start; it remains an
assumption about logging, rather than proof that every meal was recorded.
An unresolved meal observation stays unknown. The rule-level decision is
independent of the later full-catalog ranking, which alone publishes a
recommendation after validation.

## Catalog classification and ranking

The starting profile can exclude an exact food or recipe by canonical identity.
This excludes the item from the recommendation list and preserves unrelated
options. Allergen restrictions require verified evidence for each candidate:
a verified match is excluded, and unresolved evidence yields
`EVIDENCE_LIMITED`. Unrecognized restriction text yields `NEEDS_INPUT`.
See the [browser restriction mapping](../../apps/web/lib/next-meal-restrictions.ts).

Every entry in the frozen catalog manifest receives exactly one primary
classification. Reason codes and evidence details remain attached to the
entry.

| Classification         | Meaning                                                                                                     | Ordered by nutrition score? |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------- |
| `COMPARABLE`           | Edible, available under the chosen mode, passes verified hard rules, and has comparable supported evidence. | Yes                         |
| `EVIDENCE_LIMITED`     | Eligible in principle; material evidence for a defensible comparison is incomplete.                         | No                          |
| `UNAVAILABLE`          | The selected inventory mode lacks a verified matching quantity or preparation state.                        | No                          |
| `EXCLUDED`             | A declared exclusion or verified hard rule blocks the candidate.                                            | No                          |
| `REQUIRES_PREPARATION` | The catalog entry needs a resolved edible preparation or recipe result.                                     | No                          |

The engine evaluates supported portions for each `COMPARABLE` entry and treats
that portion as the first action of the configured planning horizon. It finds
the best feasible continuation, applies the terminal-state policy, and selects
one validated next portion per ranked food or recipe. It orders **every**
comparable entry by the versioned lexicographic objective hierarchy,
continuation quality, robustness and deterministic tie-break keys. Later
simulated actions serve solely as internal evidence; user commitments originate
from explicit selection and consumption commands.
The remaining classes follow in stable classification,
reason, and identity order, with their class displayed rather than a
nutritional suitability rank. User-declared inventory is an availability gate
only when `AVAILABLE_ONLY` is active. Recipe availability requires sufficient
verified quantity for every required ingredient at its versioned yield.

A `READY` first item means highest-ranked among evaluated comparable entries
under the frozen policy and forecast assumptions. It is a general-wellness
planning estimate rather than proof of one universally optimal food. Foods
with incomplete evidence remain discoverable through their classification.

The active `next-meal-hierarchical-robust-v1` policy scores source-backed
temporal comparisons with known recorded-meal composition, evaluates each
candidate as the first action of a multi-day continuation, and ranks against
the least favorable configured schedule scenario. The versioned uncertainty
policy distinguishes one nominal schedule from explicit opportunity-loss
stress cases. Every comparable result retains its exact per-scenario metrics,
nominal scenario identity and worst-case scenario identity; aggregate robust
scores must reproduce from that trace. The versioned terminal policy extends
the internal simulation by one tail day,
records worst-case terminal maximum and weighted gaps, and keeps every tail
action private to the decision trace. A short available history can enter the
score through a policy-permitted provisional comparison; its
applied span and qualification remain frozen with the run. Each rule supplies its own UTC window,
coverage, reference target, unit, weight, and exact accepted-meal observations.
The input builder evaluates the full eligible rule set in the active release
against comparable catalog and recorded-intake evidence. Foods with incomplete
required composition retain their evidence-limited classification.
For each supported portion, the engine first minimizes the largest normalized
horizon distance, then the weighted horizon distance, terminal maximum and
weighted distances, nominal-schedule distance, immediate distance, portion
size, horizon repetition and stable identity.
Exact rational arithmetic keeps comparisons deterministic. A `minimum`
target has zero distance after it is met; a `preferred` target measures distance
on either side. Verified hard limits already restrict supported portions. Equal
scores use the smallest maximum rule distance, then the smaller edible portion,
source identity, and portion identity. Unresolved historical evidence moves an
otherwise comparable entry to `EVIDENCE_LIMITED` when no policy-permitted
comparison remains. The independent reviewer reconstructs the full census, safety
gates and supported portions independently, then reapplies the frozen pure
objective evaluator to reconstruct exact score components and total order.
It approves only a complete, matching ranking. A rejected review carries
typed mismatch reasons and supplies no publishable explanations. For each
approved row, explanation facts identify the candidate and portion, applied
temporal rule, comparison window, reference release, accepted meal IDs, and
exact recorded, projected, and normalized amounts. Evidence-limited and
excluded rows retain classification reasons without a numeric suitability
claim. The browser integration publishes and persists only independently
approved rankings. After approval, its canonical result projection retains only
the stable candidate key, one-based rank, and exact combined score per ranked
row. Portion facts, classification reasons, and scientific details remain in
the separately integrity-protected explanation evidence instead of being
duplicated in the result. The cited temporal-policy snapshot and applied rule
spans remain frozen, selection stays separate, and actual consumption links to
the meal ledger. The planner shows a run-level summary of the recorded-intake assumption, active
nutrient count, provisional-history count, request time, and expiry. Each ranked
candidate exposes its relative order and combined target gap, followed by
per-nutrient recorded and projected amounts, target, normalized gap, weight, applied
and configured history windows, linked accepted meals, reference and horizon
citations, and food-composition provenance. The gap is identified as a ranking
comparison rather than a health score. The active baseline compares intake
over the previous 24 elapsed hours with daily reference targets, as specified
in the [interim lookback decision](../decisions/ADR-0016-history-aware-next-meal-constraints.md#interim-24-hour-lookback).

The starting profile records age and asks whether pregnancy, lactation, or
a condition or treatment affecting food choices applies. Settings can revise
these answers. An explicitly out-of-scope or undisclosed answer withholds
recommendations. The existing adult age boundary applies to profile entry.

[Meal planning settings](https://github.com/shari-ar/Nutrixx/blob/main/apps/web/app/settings/README.md)
can opt into applying provisional nutrient upper limits. The option defaults
to off. When enabled, eligible provisional numeric, compatible-unit,
all-intake limits use the same hard-constraint path as reviewed limits.
The limit uses the nutrition-day subtotal and evidence, independently of
the selected target lookback. A proposal needs sufficient evidence to show it
is within the limit. The opt-in leaves the policy's publication
status and public-release review requirements intact.
A tested
multi-day policy path accepts separately sourced horizons when such a release
is published. Measured device-envelope sign-off remains a conformance task.
Large ranked and evidence-limited sets render as bounded pages. Detailed
nutrient evidence mounts only when its disclosure is open; pagination and lazy
rendering change presentation cost without changing the complete ranking.

## Typed outcome

`NextMealOutcome` is a strict discriminated union on `status`. Each outcome
carries the matching request/run IDs, input fingerprint, status reason codes,
catalog coverage, policy versions, and completion instant. Published
candidate rows carry their source/portion snapshots, classification, stable
ordering keys, material score components, source-backed explanation facts,
and independent validation evidence.

| Status         | Required meaning and payload                                                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `READY`        | Full manifest census; every entry classified; every comparable entry ranked and independently validated; `processed = total`; complete ranking and result hash.             |
| `PARTIAL`      | A validated, explicitly incomplete view with processed/total counts, missing scope, and termination reason. Its visible order applies only to processed comparable entries. |
| `NEEDS_INPUT`  | A material user-resolvable fact or required local asset is missing; exact input/asset reason codes identify the next action.                                                |
| `INFEASIBLE`   | A complete census and verified hard rules establish that no candidate is eligible; proof and conflict reasons identify the basis.                                           |
| `SEARCH_LIMIT` | The active resource envelope ended before a publishable complete or validated partial view; limit and observed coverage are recorded.                                       |
| `OUT_OF_SCOPE` | Eligibility policy places the request outside the product's intended use; safe reason codes are provided.                                                                   |
| `CANCELLED`    | User or application cancellation ended the run; progress and cause are retained for diagnostics.                                                                            |
| `ERROR`        | A typed internal or source-integrity failure; safe diagnostic codes and affected scope are retained.                                                                        |

`PARTIAL`, `SEARCH_LIMIT`, and `CANCELLED` carry no complete-catalog or
globally first-ranked claim. A worker limit may yield `PARTIAL` when its
processed subset passes independent validation; otherwise it yields
`SEARCH_LIMIT`. A missing catalog installation yields `NEEDS_INPUT` when the
user can install the required asset. An incomplete asset within an otherwise
available manifest yields `PARTIAL` when a validated subset exists, with
explicit missing scope. Sparse food composition yields `EVIDENCE_LIMITED`,
rather than `INFEASIBLE`.

When no recommendation can be shown, the
[Planning guidance](../../apps/web/components/planning-guidance.ts) explains
the cause in plain language and points to a recovery action when available.
Keep confirmed constraint conflicts distinct from missing evidence needed to
check those constraints. Distinguish an unanswered eligibility question from
a profile outside the supported scope, and link to the eligibility settings
without suggesting that users change accurate answers. Local read failures
identify the affected data rather than borrowing another operation's message.

The browser [outcome contract](../../apps/web/lib/next-meal-outcome.ts) carries
attempt identities and the most recent progress checkpoint, even if the worker
stops. Catalog coverage and the input fingerprint are unknown until the worker
establishes them. The v1 worker budget allows a bounded preview after four
minutes and stops preparation after five minutes. A preview reranks a bounded
subset under the frozen policy, validates it independently, and records its
scope. Selection requires a complete run. Missing parts of an active catalog can also
produce a validated preview; without one, the user is directed to catalog
installation. Cancellation can stop preparation up to the start of atomic
publication. Once publication starts, the worker reports its actual outcome.

The app header and Planning page show the same active recommendation stage,
including for automatic refreshes. Navigation within the app leaves an active
recommendation running. Other tabs on the same origin see its live stage and can
request cancellation before publication from the Planning page. The shared
status carries an attempt ID, stage message, and cancellation availability;
recommendation data stays in the local Planning store.

## Cross-field invariants

1. Request, run, outcome, user-record, and inventory owners match. Exact
   referenced revisions and release digests resolve to the frozen snapshot.
2. Catalog `total` equals the manifest census. Classified counts sum to
   `processed`; `READY` has `processed = total` and zero unprocessed entries.
3. Every processed catalog entry has one unique `candidateKey` and exactly one
   primary classification. Every `COMPARABLE` entry appears exactly once in
   the ranked sequence with a source-backed, in-bounds edible portion.
4. The ranked sequence uses the policy's total ordering and stable tie-break
   keys. Identical frozen inputs and policy versions produce identical hashes.
5. Verified exclusions, source-backed hard limits, and inventory availability
   gate scoring. Missing safety-sensitive evidence routes to a limited class.
6. The independent validator recomputes hard comparisons, portion arithmetic,
   catalog coverage, ordering, and every material numeric explanation claim.
7. A cached outcome is current only while profile, restriction, meal,
   inventory, food/recipe, catalog, reference, temporal, and policy revisions
   match its frozen input and its time validity window remains open.

## Run, replay, and user commands

`NextMealRun` retains the immutable input fingerprint, catalog manifest and
content digests, engine/policy/source versions, coverage and termination trace,
typed outcome, output hash, independent validation report, and the minimum
candidate/portion facts needed to interpret a selected recommendation after
reference-cache eviction. Its canonical record envelope binds the run ID and
owner. Hashes use canonical JSON and SHA-256 under the shared canonical model.
The local Free policy expires a recommendation after 15 minutes, at the
nutrition-day boundary, when a recorded meal leaves an active elapsed-time
window, or when available stock in a restricted request expires, whichever
comes first. The exact UTC expiry is frozen with the run and
recomputed during replay. The application requires a new run before selection
or consumption once the current run expires. Replanning replaces the displayed
recommendation and retains its [replay artifact](planning-replay.md) for audit.
One run can lead to at most one recorded eating occasion, including after the
user revises their selection.
Portable export includes user-owned run records and required replay evidence;
reference releases remain identified by immutable manifest and digest.
The planning list receives only explanation summaries. Complete nutrient,
history-window, and provenance evidence remains in the canonical run and is
loaded for one candidate through a disposable browser worker when its
explanation is opened. Moving to another result page aborts that request and
terminates its worker; closing the explanation disclosure has the same effect.
Replay evidence remains unchanged by this display projection.

`SelectNextMeal` references a `READY` run and one validated ranked candidate,
then creates or revises an intention. Clearing an intention returns the
current ranked list to an unselected state without affecting intake.
`LogAsEaten` separately confirms the
actual food or recipe revision, edible amount, and consumption instant through
the consumption ledger. It may link to an intention while preserving the
actual consumed facts. Opening the application on any route reuses a valid saved ranking or
starts a new local request. Committing a meal starts a fresh ranking and the
meal receipt remains available if recalculation stops or fails. Selection
and logging are application commands, rather than
implicit effects of an engine result.

## Contract verification

The Stage 4 conformance suite must cover strict schema parsing; duplicate or
missing catalog identities; deterministic ties; complete versus partial
coverage; every outcome status; unknown nutrient and time-window facts;
source-scoped upper limits; inventory quantity and recipe-ingredient matching;
independent validation failures; stale revisions; cancellation; offline
replay; export/import integrity; and identical hashes for identical snapshots.
The acceptance corpus fixes the published catalog and reference-device
envelope before performance sign-off.
