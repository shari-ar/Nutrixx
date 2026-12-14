# Shared packages

Reusable, independently testable building blocks consumed by applications.

## Workspaces

| Path                                                          | Responsibility                                              |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| [`canonical-schema/`](canonical-schema/README.md)             | Storage-neutral canonical records and serialization         |
| [`config/`](config/README.md)                                 | Shared tool and runtime configuration contracts             |
| [`contracts/`](contracts/README.md)                           | Public machine-readable API contracts                       |
| [`consumption/`](consumption/README.md)                       | Append-only meal intake and correction ledger               |
| [`food-knowledge/`](food-knowledge/README.md)                 | Food catalog models, release tooling, and local queries     |
| [`reference-quality/`](reference-quality/README.md)           | Cross-domain reference gaps and measured work priority      |
| [`recipe-knowledge/`](recipe-knowledge/README.md)             | Immutable recipe versions, yield, and nutrition calculation |
| [`user-context/`](user-context/README.md)                     | Minimal one-time profile and local persistence service      |
| [`nutrition-engine/`](nutrition-engine/README.md)             | Deterministic nutrition-domain calculations                 |
| [`optimizer-engine/`](optimizer-engine/README.md)             | Rank next-meal candidates and validate decisions            |
| [`solver-highs/`](solver-highs/README.md)                     | Compare rankings with a separate HiGHS solver run           |
| [`persistence/`](persistence/README.md)                       | Storage-neutral repository contract and conformance suite   |
| [`persistence-indexeddb/`](persistence-indexeddb/README.md)   | Browser IndexedDB canonical-record adapter                  |
| [`persistence-postgresql/`](persistence-postgresql/README.md) | PostgreSQL canonical-record conformance adapter             |

## Dependency rules

- Packages may depend on lower-level packages but never on `apps/*`.
- Public exports must be explicit, documented, typed, and tested.
- Avoid framework coupling in domain packages.
- Add a package only when it has a clear owner and reuse boundary.

[Nutrixx](../README.md)
