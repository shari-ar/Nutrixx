# Web components

Reusable, application-local React components shared by multiple routes.

## Current shared components

| Component                     | Responsibility                                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `Navbar`                      | Responsive global navigation                                                                                                |
| `StarterForm`                 | Shared onboarding form with exact food and recipe exclusions for Planning                                                   |
| `PageHeader`                  | Consistent route introduction                                                                                               |
| `DashboardCard`               | Accessible domain entry card                                                                                                |
| `ProductIcon`                 | Small product-specific icon vocabulary                                                                                      |
| `BrandLogo`                   | Canonical brand asset rendering                                                                                             |
| `ThemeSwitch`                 | Light and dark appearance control                                                                                           |
| `FoodPicker`                  | Local food and recipe reference search                                                                                      |
| [`FoodPhoto`](food-photo.tsx) | Optional food and recipe photos, placeholders, and authoring controls                                                       |
| `CatalogInstaller`            | Dashboard-only, digest-pinned catalog installation and update                                                               |
| `DevelopmentCatalogInstaller` | Development-only local-draft synchronization                                                                                |
| `FoodWorkspace`               | Food details, categories, portions, and custom-food corrections                                                             |
| `RecipeWorkspace`             | Versioned recipes, cooking-loss inputs, steps, and output foods                                                             |
| `MealWorkspace`               | Manual local meal ledger                                                                                                    |
| `MealDetail`                  | Human-readable canonical meal nutrition and retained history                                                                |
| `NutrientFoodRanking`         | FDA-DV-based active-catalog ranking for one supported nutrient                                                              |
| `NutritionWorkspace`          | Recorded-intake results, evidence, targets, and seven-day trend                                                             |
| `NutritionDashboardSummary`   | Live local summary of recorded-meal composition coverage                                                                    |
| `PlanningWorkspace`           | Restores or starts a local ranking, manages selection and actual meal confirmation, and shows shadow review and calibration |
| `NextMealExplanation`         | Decision path, target changes, adjacent comparison, and per-nutrient evidence dossiers                                      |
| `NextMealProvenanceGraph`     | Interactive origin-to-ranking graph for every displayed planning value                                                      |
| `PaginationControls`          | Bounded previous/next navigation for large local result sets                                                                |
| `PlanningDashboardSummary`    | Current next-meal recommendation summary                                                                                    |
| `OutcomeFeedbackWorkspace`    | Optional local weight and lab history, separate from intake                                                                 |
| `Stage4AcceptanceWorkspace`   | Development-only full-catalog browser measurement                                                                           |

## Conventions

- Build on HeroUI and shared design tokens before creating custom primitives.
- Keep components accessible, typed, composable, and independent of routes.
- Keep domain calculations and direct persistence access outside UI components.
- Keep catalog download, verification, and installation in `CatalogInstaller`.
  The [installer](catalog-installer.tsx) uses the [resumable client](../lib/catalog-transfer.ts).
  Retry after an interruption to reuse saved parts. The [tests](catalog-installer.test.tsx)
  cover cancellation and rejection of incomplete downloads.
- Give every visible long-running browser operation progress and cancellation.
- The [application shell](application-shell.tsx) checks Planning on app launch
  and listens for committed meal changes. The [header indicator](planning-indicator.tsx)
  shows active progress on any route. The [Planning workspace](planning-workspace.tsx)
  uses the same progress and adds cancellation and the resulting recommendation.
- Keep [Planning guidance](planning-guidance.ts) tied to the
  [typed outcome contract](../../../docs/engines/next-meal-contract.md#typed-outcome).
  Give each cause plain language and a recovery action when available.
  [Workspace tests](planning-workspace.test.tsx) verify the displayed reasons
  and recovery links.
- Keep local workbench behavior in `.dev` modules excluded from production.
- Present nutrient names from the shared 112-component register; keep provider
  identifiers inside explicit provenance disclosures.
- Keep meal nutrient signatures inside the existing highlight grid: four stable
  macronutrient cards plus no more than two policy-selected contribution,
  distinctiveness, or watch-out cards.
- Place route-specific components beside their route instead of here.
- Add tests for behavior, keyboard interaction, and meaningful variants.

Promote a component to a shared package only after a real cross-application use
case exists.

[Nutrixx Web](../README.md)
