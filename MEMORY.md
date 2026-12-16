# Nutrixx project memory

Use this file to carry verified lessons between conversations. The [agent rules](AGENTS.md) define how to work, the [technical specs](docs/README.md) define intended behavior, and the [roadmap](docs/roadmap/delivery-roadmap.md) defines the delivery sequence. Check Git and GitHub for current implementation and release status.

## Lessons worth carrying forward

| When working on       | Remember                                                                                                                                                               | Recheck here                                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Next-meal performance | A faster response is only an improvement if it preserves ranking quality. Compare candidate ordering on a fixed case and verify cancellation or navigation separately. | [Planning design](docs/engines/next-meal-planning.md), [planning replay](docs/engines/planning-replay.md)                    |
| Catalog coverage      | A missing cell and an evidence-backed zero mean different things. Adding a provider should preserve food identity, preparation state, and provenance per value.        | [Catalog policy](docs/data/multisource-food-catalog.md), [reference completion](docs/data/reference-completion.md)           |
| Data export           | Editable files and full backups serve different purposes. Check the file kind before changing transaction log handling, encryption, or import validation.              | [Portability contract](docs/data/local-portability.md)                                                                       |
| Stage 4 changes       | Static catalog delivery does not make computation server-side. Recheck where storage, search, validation, and planning run before proposing a fix.                     | [Delivery roadmap](docs/roadmap/delivery-roadmap.md), [local-first architecture](docs/architecture/local-first-evolution.md) |

## Keep memory useful

After a change, add a short entry only if a verified finding would save a future investigation or prevent a repeat mistake. Record the situation, the takeaway, and a stable source such as a specification, test, commit, or issue. Update stale entries when evidence changes. Keep secrets, user data, transcripts, and temporary task status out of this file.

Use the [delivery skill](.agents/skills/nutrixx-delivery/SKILL.md) to decide whether a finding belongs here. This file is shared repository context; it works through explicit links from `AGENTS.md`.
