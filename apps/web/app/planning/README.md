# Planning route

The planning page is the Free browser-local entry point for a ranked next-meal
recommendation. Its accepted target is a complete, classified food and recipe
catalog view with optional personal inventory, evidence-qualified explanations,
and explicit logging of actual consumption. The source is being aligned during
Stage 4 steps 3–6. The
[Free next-meal contract](../../../../docs/engines/next-meal-contract.md)
governs the target behavior.

The [planning workspace](../../components/planning-workspace.tsx) shows typed
outcomes from the local worker. A validated partial result displays its
evaluated coverage separately and cannot be selected. Cancellation and search
limits report the last observed coverage.

When Planning cannot recommend a meal, it explains the reason and points to
the relevant recovery action. A confirmed constraint conflict is distinct
from a lack of nutrient or ingredient evidence. An unanswered eligibility
question and a profile outside the supported scope link to planning settings.
Local read failures identify the saved data Planning could not open.

Opening the app on any route reuses a current recommendation or starts a local
ranking. Recording a meal outside Planning also refreshes the recommendation.
The header shows the active stage across routes and tabs. Open Planning to
cancel the active search before publication.
Choose any comparable option and clear the selection whenever you want to
return to the list. Confirm the actual food or recipe, edible grams, and local
consumption time to record the meal. Planning immediately recalculates, and
the link to the recorded meal stays visible if recalculation stops.
See the [lifecycle decision](../../../../docs/decisions/ADR-0018-next-meal-lifecycle-and-inventory.md).

**Edit personal inventory** saves edible grams and optional expiration dates
in this browser when you confirm the changes. Stock remains available through
its expiration date. Use the inventory switch to restrict the next search to
sufficient matching stock, including ingredients for recipes. To adjust stock
after eating or preparing a meal, edit the quantities and confirm separately.

The [starting profile form](../../components/starter-form.tsx) lets users
exclude a specific food or recipe. Allergen restrictions require verified
candidate evidence. The [temporal policy](../../../../docs/decisions/ADR-0016-history-aware-next-meal-constraints.md)
compares the previous 24 elapsed hours of recorded intake with daily targets.
This is an interim baseline pending a permanent window decision.

The page also offers optional dated weight and user-transcribed lab feedback.
These local observations support descriptive trend review and stay separate
from meal ranking and recorded-nutrient calculations.

[Food and recipe photos](../../../../docs/data/multisource-food-catalog.md#food-and-recipe-photos)
decorate ranked suggestions without changing ranking inputs.

[Web application routes](../README.md) · [View page.tsx](page.tsx)
