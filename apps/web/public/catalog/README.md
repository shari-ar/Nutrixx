# Local catalog artifacts

This directory is the same-origin development and deployment location for
verified food-catalog artifacts. Generated `.json` and `.json.gz` release files
remain outside Git; the DevContainer retrieves and verifies the active release
here during startup.

The [package builder](../../../../scripts/build-catalog-v2.mjs) writes
extensionless `<release>-v2-manifest` and `<release>-v2-<index>` assets here.
Serve these files as static bytes. The [browser worker](../../workers/catalog-install.worker.ts)
verifies and saves each part before downloading the next.

Production deployment supplies the approved immutable artifact at this same
path through release delivery infrastructure.
The tracked active-release descriptor lives in `apps/web/config/` and pins
the expected compressed artifact digest. The guarded publication command
copies reviewed release assets here before switching that descriptor.
Generated artifacts and receipts remain outside Git and are delivered through
immutable URLs for fresh development containers.

[Public Web assets](../README.md)
