# User Context source

Optional Planning eligibility and preferences are stored on the same local
profile revision as age. The [settings route](../../../apps/web/app/settings/README.md)
edits them; the [next-meal contract](../../../docs/engines/next-meal-contract.md)
defines their effect.

| File                             | Responsibility                                      |
| -------------------------------- | --------------------------------------------------- |
| `model.ts`                       | Starting-profile and canonical-record schemas       |
| `service.ts`                     | Versioned profile save and load workflow            |
| `index.ts`                       | Public package surface                              |
| `user-context.test.ts`           | IndexedDB persistence and invariant tests           |
| `outcome-observation.ts`         | Weight and transcribed-lab canonical schemas        |
| `outcome-observation-service.ts` | Local observation save, list, and deletion workflow |
| `outcome-observation.test.ts`    | Observation validation and persistence tests        |

[User Context](../README.md) · [View index.ts](index.ts)
