# ADR-0018: Next-meal recommendation lifecycle and personal inventory

| Field                | Value                                      |
| -------------------- | ------------------------------------------ |
| Status               | Accepted                                   |
| Date                 | 2026-11-07                                 |
| Deciders             | Nutrixx Product                            |
| Owner                | Nutrixx Product                            |
| Resolves             | OD-011, revised; OD-015 in part            |
| Related requirements | FR-005, FR-008–010, FR-015; QR-002, QR-014 |

## Context and problem

The Free interaction centers on a ranked recommendation for the **next meal
only**, followed by optional adjustment and explicit recording of what the
user actually consumed. Some users also want suggestions limited to foods or
ingredients they report having at home.

## Decision drivers

- Make the next-meal list available with minimal user input.
- Keep a proposed recommendation separate from a consumed meal.
- Let a user select any ranked option and correct the consumed portion.
- Offer a strict, user-activated personal inventory scope.
- Preserve revision history, export, and freshness across corrections.

## Considered options

1. Keep the multi-slot day plan and rename its first item the next meal.
2. Auto-record the first-ranked food as consumed.
3. Generate one next-meal ranking, let the user choose freely, and commit a
   consumption record only after explicit confirmation.

## Decision

Adopt option 3. Opening the application on any route automatically checks
the saved ranking after the local profile is available. It reuses a valid
ranking or requests a new one. A loading state and an explicit refresh
control cover longer work. The current recommendation covers one upcoming
eating occasion. The engine may simulate later opportunities to measure the
continuation enabled by each next choice, but it publishes no later meal as a
proposal or commitment. The user can inspect the ordered list and choose any
entry; choosing records a revisable next-meal intention. The user can clear
that intention and return to the current list without recording a meal.

The action **Log as eaten** asks for the actual food or recipe, edible amount,
and consumption time before creating a meal command in the authoritative
consumption ledger. The user can change the suggested item or portion during
that confirmation. A selected intention and a recorded meal retain distinct
identities and revisions; an optional link explains which suggestion led to
the log. An unlinked meal remains fully valid. Corrections to consumed meals
update the intake context for subsequent rankings. The interface describes
logged versus suggested actions without a clinical adherence score.

After a meal is recorded, corrected, or voided in the local ledger, the
application requests a fresh rolling-horizon run regardless of the entry
point. An exclusive browser lock covers the freshness check and refresh, so
tabs reuse a ranking another tab already refreshed. A separate origin-wide
lock allows only one active Planning worker across tabs. The recorded meal remains
authoritative if that recalculation is canceled or fails; the interface reports
the separate recommendation failure and permits a retry. A successful run
replaces the expired ranking and publishes only the newly selected next action.

Personal inventory is an explicit optional filter named **Use my available
foods and ingredients**. The user can declare items, edible quantities, units,
preparation state, and optional expiry. In this mode, a direct-food suggestion
requires adequate declared stock for its proposed portion. A recipe requires
adequate quantities for every required ingredient at its versioned yield and
preparation state. Missing quantities or ambiguous ingredient matching route
an item to a visible availability-limited state. The planner generates no
unverified recipe or ingredient substitution. The mode applies only to the
next-meal request; the ordinary mode uses the full active local catalog.
Inventory is an availability assertion, while the consumption ledger remains
the dietary fact. An inventory adjustment follows a separate user-confirmed
action after preparation or consumption.
The browser retains confirmed stock and its revision separately from each
request. An optional expiration date includes that calendar day, ending at
the next midnight in the browser's time zone at entry. Later requests ignore
expired stock, and an active stock expiration invalidates a restricted result.

Changes to the profile, restrictions, meal history, inventory, time-zone
policy, food/recipe revisions, catalog release, or temporal science policy
make a cached recommendation stale. A fresh local run replaces the displayed
recommendation. The [replay artifact](../engines/planning-replay.md) retains
the decision evidence for audit.
The user-facing flow uses in-app status; scheduled notifications retain their
separate future consent boundary.

The [Planning workspace](https://github.com/shari-ar/Nutrixx/blob/main/apps/web/components/planning-workspace.tsx)
opens the most recent valid local recommendation or starts a new run when
needed. Its meal confirmation uses the browser's local time and sends the
chosen item, edible amount, and consumption instant to the ledger.

## Consequences

### Positive

- The normal path goes from opening the site to ranked next-meal options.
- Meal logging preserves what actually happened, including a changed choice
  or portion.
- Inventory mode gives user-declared stock an exact, optional scope.

### Costs and trade-offs

- Inventory entry takes time for users who enable that mode.
- Ingredient quantity, preparation, and recipe-yield matching need explicit
  evidence and user correction paths.
- Rolling-horizon simulation adds computation even though the user sees only
  the next action.

## Validation and review triggers

UI and ledger fixtures cover automatic ranking, selection of a lower-ranked
item, intention revision, actual-food and portion correction, separate meal
commit, inventory on/off, inadequate stock, incomplete ingredient matching,
meal correction, local reload, offline use, export/import, travel-zone changes,
and stale-result handling.
