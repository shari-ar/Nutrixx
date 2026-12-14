# Web application routes

Next.js App Router tree, including route UI, layouts, providers, loading/error
boundaries, and route-level metadata.

## Current files

| File            | Responsibility                                   |
| --------------- | ------------------------------------------------ |
| `layout.tsx`    | Root document, metadata, fonts, and shared shell |
| `page.tsx`      | Product landing route and shared starter form    |
| `providers.tsx` | Client-side provider boundary                    |
| `error.tsx`     | Route error recovery UI                          |
| `page.test.tsx` | User-visible landing-page behavior               |

## Route map

| Route                                                 | Responsibility                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------- |
| [`/start`](start/README.md)                           | Dedicated starting-profile form                                       |
| [`/dashboard`](dashboard/README.md)                   | Install the catalog and review the accepted meal plan                 |
| [`/meals`](meals/README.md)                           | Local meal ledger, manual logging, correction, and removal            |
| [`/meals/[mealId]`](meals/%5BmealId%5D/README.md)     | Retained item snapshots and revision history                          |
| [`/nutrients/[slug]`](nutrients/%5Bslug%5D/README.md) | Active-catalog foods notable for one supported nutrient               |
| [`/foods`](foods/README.md)                           | Search the local catalog and create custom foods                      |
| [`/recipes`](recipes/README.md)                       | Versioned local recipes with exact ingredient references              |
| [`/nutrition`](nutrition/README.md)                   | Action-oriented nutrient coverage                                     |
| [`/planning`](planning/README.md)                     | Compare next-meal options and review the reasons for a recommendation |
| [`/activity`](activity/README.md)                     | Save an activity category and view estimated maintenance energy       |
| [`/hydration`](hydration/README.md)                   | Preview a fixed example of water intake                               |
| [`/settings`](settings/README.md)                     | Profile, local data, backup, and advanced controls                    |

## Conventions

- Use Server Components by default and minimize client boundaries.
- Keep route segments cohesive; colocate route-only tests and components.
- Provide accessible loading, empty, not-found, and error states.
- Fetch through contract-aware clients rather than ad hoc request shapes.

[Nutrixx Web](../README.md) · [Stage 4 development acceptance route](acceptance/README.md) · [Nutrient routes](nutrients/README.md) · [View page.tsx](page.tsx)

[Technical documentation](../../../docs/README.md)
