# Stage 4 local planning acceptance

| Field         | Value                                            |
| ------------- | ------------------------------------------------ |
| Status        | Release acceptance protocol                      |
| Audience      | Engineering, quality, product, nutrition science |
| Owner         | Nutrixx Quality                                  |
| Last reviewed | 2026-11-07                                       |

## Frozen corpus

The local-only audit uses the SHA-256-pinned USDA release
`food-catalog-usda-2026-04-30.1`: 8,156 foods, 14,814 portions, and 659,308
composition observations. The request represents one next meal for a US adult
age 30 with a female reference profile, 12 applicable RDA/AI nutrient targets,
an empty accepted-meal ledger, and all installed foods available. Its fixed
instant is `2026-10-14T12:00:00.000Z`. The browser and Node audits share the
same fixture and verify the compressed artifact digest
`06397f3f38e0b60aed4c677e24224b3f0835f632930fbd8afdab3ef084eaa591`.

Run `npm run acceptance:stage4` in the DevContainer after installing the
approved catalog artifact. The isolated audit writes
`.temp/stage-4-acceptance/report.json`. The normal unit suite stays fast and
keeps its fixture-sized corpus. The browser runner uses the same real catalog
bytes through the development-only `/acceptance/catalog` route:

```powershell
node scripts/stage-4-browser-runner.mjs 'C:\Program Files\Google\Chrome\Application\chrome.exe' chrome-windows-workstation
node scripts/stage-4-browser-runner.mjs 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' edge-windows-workstation
node scripts/stage-4-browser-runner.mjs 'C:\Program Files\Google\Chrome\Application\chrome.exe' chrome-windows-local-journey local
```

The runner records a named browser/device pair in
`.temp/stage-4-acceptance/<device-label>.json`. It measures five complete
worker executions, their nearest-rank p95, catalog retrieval and input
preparation, and the maximum observed main-thread timer gap. Its isolated
browser profile and localhost request keep user records outside the corpus. The
optional `local` mode installs the catalog in its temporary profile and measures
the actual create-and-reload workflow.

## Active release

The [development acceptance route](https://github.com/shari-ar/Nutrixx/blob/main/apps/web/app/acceptance/README.md)
can install the active catalog in an isolated browser profile. Pass `active`
to `scripts/stage-4-browser-runner.mjs` to measure the create-and-reload path.

Run `NUTRIXX_ACCEPTANCE_ACTIVE=1 npm run test:acceptance --workspace=@nutrixx/web`
inside the web container with the active artifact already available locally.
The command writes `.temp/stage-4-acceptance/active-report.json` separately
from the pinned USDA report.

## Exit criteria

Use the [Free next-meal contract](../engines/next-meal-contract.md) and the
[quality floor](../decisions/ADR-0019-free-next-meal-quality-floor.md) to
evaluate each release candidate.

| Gate                                    | Required evidence                                                                                                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complete catalog and independent review | Classify every entry in the advertised catalog, verify the processed count, and independently approve the published ranking.                                                                  |
| Sparse composition and hard constraints | Keep unknown nutrient values evidence-limited without a numeric rank when evidence is required. Verify hard-rule and inventory exclusions and rejection of tampered explanations.             |
| Deterministic replay                    | Repeat the pinned input under the same policy and compare the full result, including scores, order, and hash.                                                                                 |
| Rolling-horizon continuation            | Independently reproduce the continuation and its scores for the full catalog under the versioned policy.                                                                                      |
| Browser performance                     | Record worker duration, main-thread responsiveness, and full creation and reopening latency on representative supported browser/device pairs. Evaluate the results against the quality floor. |
| Typed outcomes and cancellation         | Exercise the full outcome contract, including cancellation, bounded previews, and worker limits. Verify that a global rank requires complete coverage.                                        |
| Offline user journey                    | Verify installation, offline ranking, reopening, selection, recording the actual meal, and recalculation on representative supported browser/device pairs.                                    |

Keep measured results in the generated reports. Retain the reports used for
sign-off with the release candidate, including its commit, catalog and policy
versions, browser, and device. File defects in the issue tracker.
