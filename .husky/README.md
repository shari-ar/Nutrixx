# Git hooks

| Field         | Value                                     |
| ------------- | ----------------------------------------- |
| Purpose       | Fail-closed commit and push quality gates |
| Owner         | Nutrixx Engineering                       |
| Last reviewed | 2026-10-30                                |

`pre-commit` formats every supported staged file with the repository-locked
Prettier version and restages the result safely. Filenames are passed as a
null-delimited stream, so spaces and Unicode paths remain safe.

`pre-push` runs `npm run check:push`. Routine application and package changes
receive a change-scoped gate: changed-file formatting and linting, affected
package builds and tests, Web or API type checks and tests, plus repository
policy checks. Platform, dependency, infrastructure, CI, hook, and automation
changes receive the complete `npm run check` gate. CI independently runs the
complete gate for every push.

Execution order:

1. use the local locked npm toolchain when available;
2. otherwise use the running `web` DevContainer, which has the workspace dependencies required by either gate;
3. otherwise block the push with recovery instructions.

Husky is installed by the root `prepare` lifecycle through
`scripts/install-git-hooks.mjs`. CI, production installs, and Docker build
contexts without `.git` skip hook installation; CI independently enforces
`npm run format:check` and cannot be bypassed by a local hook override.
The generated, ignored `.husky/_` runtime is excluded from the project-owned
directory README policy.

Do not place secrets, network authentication, or destructive commands in a Git
hook. Keep hook behavior deterministic and aligned with CI.

[Nutrixx](../README.md)
