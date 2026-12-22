# Start Route

Use `/start` to create a starting profile in this browser. The [shared form](../../components/starter-form.tsx) passes the profile to the [onboarding store](../../lib/browser-onboarding.ts), which saves it locally.

The form asks for age and whether a health context outside general-wellness
Planning applies. [Settings](../settings/README.md) lets users revise those
answers. The [next-meal contract](../../../../docs/engines/next-meal-contract.md)
defines when Planning withholds a recommendation.

Use **Exclude an exact food or recipe** to keep a specific catalog item out of
[next-meal planning](../planning/README.md).

To check the flow, save a profile, reload the app in the same browser, and open [Settings](../settings/README.md) to review local storage and backup options.

[Web application routes](../README.md) · [View page.tsx](page.tsx)
