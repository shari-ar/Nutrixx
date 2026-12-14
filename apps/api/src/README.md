# API source

Production source code for the NestJS service.

## Current files

| File                             | Responsibility                                                   |
| -------------------------------- | ---------------------------------------------------------------- |
| `main.ts`                        | Production entrypoint                                            |
| `main.dev.ts`                    | Development entrypoint with operator capabilities                |
| `bootstrap.ts`                   | Shared environment loading, application creation, and listening  |
| `app.config.ts`                  | Global prefix, CORS, validation, and cross-cutting setup         |
| `app.module.ts`                  | Production dependency graph                                      |
| `app.dev.module.ts`              | Development-only operator dependency graph                       |
| `app.controller.ts`              | Initial public HTTP routes                                       |
| `app.service.ts`                 | Initial application responses                                    |
| `agent-curation.controller.ts`   | Token-protected local batch submission and persistent run status |
| `agent-curation.service.ts`      | Asynchronous curation worker launch and workbench run storage    |
| `agent-curation.service.spec.ts` | Workspace-token generation and authorization tests               |
| `*.spec.ts`                      | Unit tests beside the behavior they verify                       |

## Conventions

- Organize future capabilities by domain module, not technical layer alone.
- Keep controllers transport-focused and inject application services.
- Validate external input at boundaries and return contract-shaped responses.
- Avoid hidden global state, direct environment reads, and cross-domain imports.
- Keep unit tests deterministic and colocated with source.
- Import operator controllers and services only through `app.dev.module.ts`.
- Keep production-bundle exclusions enforced by the repository boundary gate.

[Nutrixx API](../README.md) · [View main.ts](main.ts)
